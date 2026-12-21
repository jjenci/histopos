"use client";

// ─────────────────────────────────────────────────────────────────────────────
// Las piezas que el escenario cambia de padre cuando el padre se pide POR PADRE.
//
// Un municipio movido a otra provincia, una sección movida a otro municipio o una
// división ADM movida a otro país / a otra división no está en la respuesta del
// servidor para su padre NUEVO: `/api/geom` y `/api/results` solo acotan por UN padre,
// y lo hacen con la FK de la base. Para que la pieza aparezca en su destino hay que
// pedir el ámbito de ORIGEN —con EXACTAMENTE las claves de caché y las `queryFn` que ya
// usa el drill (`useTerritoryData`), así que entrar luego en el origen no vuelve a pedir
// nada— y sacar de ahí:
//
//   · la pieza movida (feature + item), con su `padre` REESCRITO al padre efectivo: es lo que
//     leen «provincias visibles» del mapa, `menuUbicacion.padreDeHijoDesplegado` y la
//     interacción para saber de quién es hija una pieza desplegada;
//   · los hijos RESTANTES del origen, para re-disolver su contorno sin la pieza.
//
// El destino puede ser VIRTUAL (Treviño → «Independizar» → una provincia virtual): la
// pieza sale del origen igual y entra en la virtual, cuyas piezas recoge
// `entradasPorDestino` para su contorno (`padresVirtualesEfectivos`) y cuyo dato compone
// el llamante (la baseline la convierte en circunscripción de 0 escaños).
//
// Los items de las piezas se enriquecen con el dato activo a SU nivel (`nivelOtro`):
// es lo que necesita el ajuste por delta del padre observado (`ajustarPorReasignacion`).
// Eso carga el indicador de TODO el nivel (los ~8.100 municipios: `/api/indicadores` no
// acota por lista de códigos). Coste aceptado; `codigos=` en el servidor queda como
// optimización posterior (riesgo 10 del plan).
//
// El origen sale SOLO de `afectados.origenDe`. Un movimiento sin origen (la base no
// sabe de quién era) se salta: sin origen no hay ámbito que pedir, y adivinarlo desde
// las propiedades de una feature cacheada daría resultados distintos según por dónde
// hubiera navegado el usuario.
//
// Contornos: el contorno SERVIDO (unido en PostGIS, `useContornoEfectivo`) manda para todo
// padre que lo tenga —origen, destino, ancestros no directos, virtuales—. Mientras no
// llega queda el respaldo en cliente: el origen se re-disuelve y el destino directo anexa
// (`geomPadresEfectiva`); una virtual se disuelve de sus piezas; los ancestros no directos
// (la provincia que pierde una sección) conservan el contorno del servidor, porque
// re-disolverlos en cliente exige vértices compartidos que la simplificación por nivel no
// garantiza.
// ─────────────────────────────────────────────────────────────────────────────

import { useMemo } from "react";
import { useQueries } from "@tanstack/react-query";
import { useAppStore } from "@/lib/store";
import { cartografiaDe } from "@/lib/core/cartografia";
import { profundidadDeNivel } from "@/lib/core/clave";
import { codigoOficial, esVirtual, idDeVirtual } from "@/lib/core/ambito";
import type { Hierarchy } from "@/lib/core/hierarchy";
import { enLaRamaDeLaRaiz } from "@/lib/core/raiz";
import { consultaGeomNivel } from "@/lib/query/territorio/nivelServido";
import { consultaGeomDeAmbito, consultaResultadosDeAmbito, nivelPedido } from "@/lib/query/consultasAmbito";
import { useHierarchy } from "@/lib/query/useHierarchy";
import { itemsDesdeGeom } from "@/lib/core/itemsDesdeGeom";
import { ajustarPorReasignacion, claveUnidad, sinBloquesDeDominio, type Afectados } from "@/lib/core/reasignacion";
import type { Aproximar } from "@/lib/core/aproximacion";
import { featureVirtual, geometriaEfectiva, type CambioPadre } from "@/lib/core/reasignacionGeom";
import type { GeometriasServidas } from "./useContornoEfectivo";
import { useDatoActivo } from "@/lib/query/useDatoActivo";
import { useResultadoActivo } from "@/lib/dominios/electoral/useResultadoActivo";
import { electoralEncendido } from "@/lib/dominios/electoral/encendido";
import type {
  GeoFeatureCollection,
  Miembro,
  RaizDesc,
  UbicacionVirtual,
} from "@/lib/types";
import { tieneValores, type Fila } from "@/lib/core/fila";

type GeoFeature = GeoFeatureCollection["features"][number];

/** La respuesta de los resultados de un ámbito de origen: sus filas (con el bloque del dominio). */
type RespuestaFilas = { readonly items: readonly Fila[] };

/** Un movimiento de un nivel pedido por padre, con su origen resuelto (canónicos). */
export interface Movido {
  hijo: Miembro;
  origen: Miembro;
  destino: Miembro;
}

/** Lo que entra en UN padre efectivo (real o `VIR:`): sus piezas movidas aplicadas. */
export interface EntradasDestino {
  features: GeoFeature[];
  items: Fila[];
}

/**
 * Por qué una pieza movida (`claveUnidad(hijo)`) está o no aplicada. Distingue lo
 * transitorio de lo permanente, porque el remedio es distinto:
 *  · `aplicado`        está en el mapa y en las cifras.
 *  · `cargando`        su unidad de origen aún no ha respondido.
 *  · `error`           su unidad de origen ha fallado (tras los reintentos): no llegará sola.
 *  · `dependiente`     llegó, pero se descarta (`movimientosConsistentes`) hasta que se
 *                      aplique otra unidad movida de su cadena de origen o destino.
 *  · `sin_cartografia` es una división y la cartografía histórica no las tiene: no se pide.
 */
export type EstadoMovido = "aplicado" | "cargando" | "error" | "dependiente" | "sin_cartografia";

export interface Movidos {
  /** Features de las unidades movidas, con su `padre` YA reescrito al padre efectivo. Clave:
   *  clave. */
  features: Map<string, GeoFeature>;
  /** Filas de las unidades movidas (su resultado electoral, que lleva el bloque, o su
   *  identidad desde la geometría, sin él), enriquecidas con el dato activo a SU nivel.
   *  Clave: clave. */
  items: Map<string, Fila>;
  /** Hijos RESTANTES de cada padre de origen (sin los que salieron), para re-disolver su
   *  contorno: codigo del padre → features. Solo los orígenes ya cargados. */
  restantesDe: Map<string, GeoFeature[]>;
  /**
   * Los movimientos APLICADOS: los de niveles por padre cuyo origen ha respondido CON
   * dato, y cuyos padres movidos (de origen o de destino) también están aplicados. Los
   * demás (origen aún cargando, en error o sin cartografía) están sin aplicar en TODA la
   * composición —contornos, hijos, delta—: aplicar la mitad dejaría la pieza en los dos
   * sitios o en ninguno.
   */
  movimientos: Movido[];
  /** Todos los movimientos por padre con origen conocido, aplicados o no: lo que hace
   *  falta para saber si una vista está esperando a alguno. */
  todos: Movido[];
  /** Todas las peticiones de origen han respondido (con dato o con error). */
  listo: boolean;
  /** Piezas por destino: codigo del padre efectivo (real o VIR:) → features/items de lo
   *  que entra. Solo los movimientos aplicados; items enriquecidos como `items`. */
  entradasPorDestino: Map<string, EntradasDestino>;
  /** Estado de cada movimiento de `todos`, por `claveUnidad(hijo)`: por qué está o no
   *  aplicado (ver `EstadoMovido`). */
  estados: Map<string, EstadoMovido>;
}

const SIN_MOVIMIENTOS: Movido[] = [];
const SIN_NIVELES: string[] = [];
/** Niveles distintos de lo movido a cuyo nivel se pide el dato activo (ver `useMovidos`). */
const HUECOS_DATO = 3;

/** Identidad estable para «no hay nada movido por padre» (los memos comparan referencias). */
export const SIN_MOVIDOS: Movidos = Object.freeze({
  features: new Map<string, GeoFeature>(),
  items: new Map<string, Fila>(),
  restantesDe: new Map<string, GeoFeature[]>(),
  movimientos: SIN_MOVIMIENTOS,
  todos: SIN_MOVIMIENTOS,
  listo: true,
  entradasPorDestino: new Map<string, EntradasDestino>(),
  estados: new Map<string, EstadoMovido>(),
});

/**
 * ¿Se piden las unidades de este nivel POR PADRE? Las de un nivel que la jerarquía no ENUMERA: sus
 * aristas no viajan en `/api/hierarchy` (los municipios, las secciones, las divisiones de un país), así
 * que solo están en la respuesta de su padre. Las de uno que enumera (las provincias, las comunidades,
 * los países) están enteras en sus listas y sus movimientos los resuelve la jerarquía efectiva sin
 * pedir nada. Lo dice el dato (qué niveles sirve enteros el servidor), no una lista de niveles
 * (fase 3, C7, NIV-52); si una de esas respuestas pasa del tope del servidor, se parte por padres
 * (`consultaGeomNivel`). El nivel más alto (sin padre) no se mueve. `hierarchy` es la de la BD.
 */
export function esNivelPorPadre(nivel: string, hierarchy: Pick<Hierarchy, "parentLevel" | "unidadesDe">): boolean {
  return hierarchy.parentLevel(nivel) !== null && hierarchy.unidadesDe(nivel).length === 0;
}

/**
 * ¿Tiene el nivel resultados electorales propios en `/api/results`? Los de la rama de la raíz (los
 * municipios y las secciones; las divisiones de otro país son identidad + geometría, como en el
 * drill). Por la jerarquía, sin nombres de nivel.
 */
const conResultados = (nivel: string, hierarchy: Hierarchy) => enLaRamaDeLaRaiz(nivel, hierarchy);

const canonico = (m: Miembro): Miembro => ({ nivel: m.nivel, codigo: codigoOficial(m.codigo).trim() });

/**
 * La raíz por su clave, sin prefijo ni espacios. Antes la nombraban dos códigos (el del grafo, `ES`,
 * y el del mapa, `codigoMapa`); desde C9b es uno (C14b quitó el segundo nombre).
 */
function aCodigoDeMapa(m: Miembro, raiz: RaizDesc | null): Miembro {
  if (!raiz || m.nivel !== raiz.nivel) return m;
  return codigoOficial(m.codigo).trim() === raiz.codigo.trim()
    ? { nivel: m.nivel, codigo: raiz.codigo.trim() }
    : m;
}

/**
 * Los movimientos por padre de `afectados`, con origen. Los sin origen se saltan, y los
 * de origen virtual también (nunca se manda un `VIR:` al servidor; tampoco pasa: el
 * origen es el padre BASE). El destino puede ser virtual: la pieza sale de su origen y
 * entra en la virtual (`entradasPorDestino`), y la suma se conserva porque quien compone
 * el dato de la virtual (la baseline, `circunscripcionesVirtuales`) la recoge.
 */
export function movimientosPorPadre(afectados: Afectados, porPadre: (nivel: string) => boolean): Movido[] {
  const out: Movido[] = [];
  for (const m of afectados.movimientos) {
    const hijo = canonico(m.r.hijo);
    if (!porPadre(hijo.nivel)) continue;
    const origen = afectados.origenDe(hijo);
    if (!origen || esVirtual(codigoOficial(origen.codigo))) continue;
    out.push({
      hijo,
      origen: aCodigoDeMapa(canonico(origen), afectados.raiz),
      destino: aCodigoDeMapa(m.destino, afectados.raiz),
    });
  }
  return out.length > 0 ? out : SIN_MOVIMIENTOS;
}

/**
 * La feature movida con su pertenencia reescrita al padre efectivo: su `padre`, el destino (la clave
 * con que lo nombra el servidor en cada feature; un municipio desde la fase 3, C7, una sección desde
 * C8, que ya no nombra su municipio ni su provincia por su código).
 */
function reescribir(f: GeoFeature, m: Movido): GeoFeature {
  return { ...f, properties: { ...f.properties, padre: m.destino.codigo } };
}

/** Un ámbito de origen que pedir, con los hijos que salen de él. */
interface Pedido {
  nivelHijo: string;
  origen: Miembro;
  movidos: Movido[];
}

function pedidosDe(movimientos: Movido[]): Pedido[] {
  const porClave = new Map<string, Pedido>();
  for (const m of movimientos) {
    const k = `${m.hijo.nivel}|${m.origen.nivel}:${m.origen.codigo}`;
    const p = porClave.get(k);
    if (p) p.movidos.push(m);
    else porClave.set(k, { nivelHijo: m.hijo.nivel, origen: m.origen, movidos: [m] });
  }
  return [...porClave.values()];
}

/**
 * Pura: de las respuestas de los orígenes, las piezas movidas (reescritas), sus items
 * SIN enriquecer y los restantes de cada origen. Un origen sin geometría aún no aporta
 * nada; uno sin resultados (electoral) aporta la geometría pero no el item, y un movido
 * sin item no se aplica en ningún lado (`ajustarCircunscripciones`).
 *
 * `conResultadosDe`: si el nivel de las piezas tiene resultados electorales propios (los de la rama
 * de la raíz).
 */
export function extraerMovidos(
  pedidos: ReadonlyArray<{ nivelHijo: string; origen: Miembro; movidos: Movidos["todos"] }>,
  geoms: ReadonlyArray<GeoFeatureCollection | undefined>,
  resultados: ReadonlyArray<RespuestaFilas | undefined>,
  electoral: boolean,
  conResultadosDe: (nivel: string) => boolean = () => true,
): Pick<Movidos, "features" | "items" | "restantesDe"> {
  const features = new Map<string, GeoFeature>();
  const items = new Map<string, Fila>();
  const restantesDe = new Map<string, GeoFeature[]>();
  pedidos.forEach((p, i) => {
    const fc = geoms[i];
    if (!fc) return;
    const porCodigo = new Map(p.movidos.map((m) => [m.hijo.codigo, m]));
    const piezas: GeoFeature[] = [];
    const restantes: GeoFeature[] = [];
    for (const f of fc.features) {
      const m = porCodigo.get(codigoOficial(f.properties.clave).trim());
      if (m) piezas.push(reescribir(f, m));
      else restantes.push(f);
    }
    for (const f of piezas) features.set(f.properties.clave, f);
    restantesDe.set(p.origen.codigo, restantes);
    // Los resultados electorales solo existen en la rama de la raíz (municipios, secciones); las
    // divisiones del mundo son identidad + geometría, como en el drill.
    const electoralAqui = conResultadosDe(p.nivelHijo) && electoral;
    const res = electoralAqui ? resultados[i] : undefined;
    if (res) {
      for (const it of res.items) {
        if (porCodigo.has(codigoOficial(it.clave).trim())) items.set(it.clave, it);
      }
    } else if (!electoralAqui) {
      for (const it of itemsDesdeGeom(piezas)) items.set(it.clave, it);
    }
  });
  return { features, items, restantesDe };
}

/**
 * Los movimientos APLICABLES: los de los pedidos cuyo origen ha respondido CON dato
 * (geometría y, si se piden, resultados). Un origen que carga o que falla deja a sus
 * piezas en su sitio de siempre: aplicar solo una parte de la composición las pintaría
 * en los dos sitios, o en ninguno.
 */
export function movimientosAplicables(
  pedidos: ReadonlyArray<{ movidos: Movido[] }>,
  geoms: ReadonlyArray<GeoFeatureCollection | undefined>,
  resultados: ReadonlyArray<RespuestaFilas | undefined>,
  pideResultados: ReadonlyArray<boolean>,
): Movido[] {
  const out: Movido[] = [];
  pedidos.forEach((p, i) => {
    if (geoms[i] && (!pideResultados[i] || resultados[i])) out.push(...p.movidos);
  });
  return out.length > 0 ? out : SIN_MOVIMIENTOS;
}

/**
 * De `aplicables`, los que no dependen de un movimiento SIN aplicar: si en la cadena
 * efectiva de su origen o de su destino hay una unidad movida cuyo origen aún no ha
 * respondido, se quedan también sin aplicar. Ejemplo: Treviño (municipio) va de Burgos a
 * Álava y una de sus secciones se queda en Burgos (a otro municipio). Mientras el item de
 * Treviño no llega, Burgos lo sigue contando entero —con la sección dentro—; sumarle la
 * sección la contaría dos veces. Se itera hasta el punto fijo (quitar uno puede dejar
 * colgado a otro). La MISMA lista si no se quita ninguno.
 */
export function movimientosConsistentes(
  aplicables: Movido[],
  todos: readonly Movido[],
  afectados: Afectados,
): Movido[] {
  if (aplicables.length === todos.length) return aplicables;
  const pendientes = new Set(todos.map((m) => claveUnidad(m.hijo)));
  for (const m of aplicables) pendientes.delete(claveUnidad(m.hijo));
  const cadena = (u: Miembro) => [u, ...afectados.ancestrosDe(u)];
  let out = aplicables;
  for (;;) {
    const quedan = out.filter(
      (m) => ![...cadena(m.origen), ...cadena(m.destino)].some((u) => pendientes.has(claveUnidad(u))),
    );
    if (quedan.length === out.length) return out.length > 0 ? out : SIN_MOVIMIENTOS;
    const siguen = new Set(quedan);
    for (const m of out) if (!siguen.has(m)) pendientes.add(claveUnidad(m.hijo));
    out = quedan;
  }
}

/** Cómo va la petición de un ámbito de origen: sin respuesta aún, fallida o con dato. */
export type FasePedido = "cargando" | "error" | "listo";

/**
 * Pura: el estado de cada movimiento de `todos` (ver `EstadoMovido`). `pedidos[i]` y
 * `fases[i]` van emparejados; un movimiento que no está en ningún pedido es una división
 * que la cartografía histórica no sirve. De los que sí, el origen manda: en error o
 * cargando, así se dice; si ha respondido, está aplicado o lo descartó
 * `movimientosConsistentes` (`dependiente`).
 */
export function estadosDeMovidos(
  todos: readonly Movido[],
  pedidos: ReadonlyArray<{ movidos: Movido[] }>,
  fases: ReadonlyArray<FasePedido>,
  aplicados: readonly Movido[],
): Map<string, EstadoMovido> {
  const out = new Map<string, EstadoMovido>();
  const fasePorClave = new Map<string, FasePedido>();
  pedidos.forEach((p, i) => {
    for (const m of p.movidos) fasePorClave.set(claveUnidad(m.hijo), fases[i]);
  });
  const ok = new Set(aplicados.map((m) => claveUnidad(m.hijo)));
  for (const m of todos) {
    const k = claveUnidad(m.hijo);
    const fase = fasePorClave.get(k);
    out.set(
      k,
      fase === undefined ? "sin_cartografia"
        : fase !== "listo" ? fase
        : ok.has(k) ? "aplicado"
        : "dependiente",
    );
  }
  return out;
}

export interface OpcionesMovidos {
  /** Elección de los resultados (por defecto, la activa). La B de otra elección pasa la suya. */
  eleccionId?: string | null;
  /**
   * Pedir `/api/results` de los orígenes (por defecto, si se mira una elección: `useResultadoActivo`).
   * Con el dominio electoral apagado, nunca.
   */
  electoral?: boolean;
  /** Cartografía de las divisiones (por defecto, las del store). */
  fuenteFronteras?: string | null;
  asOf?: string | null;
  /** Enriquecer los items con el dato activo (por defecto sí). La baseline no lo necesita. */
  enriquecer?: boolean;
  /** `false` no pide nada y devuelve `SIN_MOVIDOS`. */
  habilitado?: boolean;
}

/**
 * Las piezas movidas por padre del escenario (ver la cabecera). `SIN_MOVIDOS` (la misma
 * referencia) cuando no hay movimientos de niveles por padre.
 */
export function useMovidos(afectados: Afectados, opts: OpcionesMovidos = {}): Movidos {
  const eleccionStore = useAppStore((s) => s.eleccionId);
  const fuenteStore = useAppStore((s) => s.fuenteFronteras);
  const asOfStore = useAppStore((s) => s.asOf);
  const resultadoActivo = useResultadoActivo();
  const habilitado = opts.habilitado ?? true;
  const eleccionId = opts.eleccionId === undefined ? eleccionStore : opts.eleccionId;
  const electoral = (opts.electoral ?? resultadoActivo) && electoralEncendido();
  const fuenteFronteras = opts.fuenteFronteras === undefined ? fuenteStore : opts.fuenteFronteras;
  const asOf = opts.asOf === undefined ? asOfStore : opts.asOf;
  const conDato = opts.enriquecer ?? true;

  // La jerarquía de la BD: qué niveles se piden por padre (`esNivelPorPadre`), cuáles se nombran por
  // su clave (`nivelPedido`) y cuáles tienen resultados propios (`conResultados`).
  const { base: hierarchy } = useHierarchy();
  const todos = useMemo(
    () => (habilitado ? movimientosPorPadre(afectados, (n) => esNivelPorPadre(n, hierarchy)) : SIN_MOVIMIENTOS),
    [habilitado, afectados, hierarchy],
  );
  // La cartografía histórica no tiene divisiones (la API las rechaza con un 400): esas
  // piezas no se piden y su movimiento queda sin aplicar, como el resto de la frontera.
  const pedidos = useMemo(
    () =>
      pedidosDe(
        cartografiaDe(fuenteFronteras)?.conFecha === true
          ? todos.filter((m) => profundidadDeNivel(m.hijo.nivel) === null)
          : todos,
      ),
    [todos, fuenteFronteras],
  );

  // Las de la rama de la raíz: las claves y la consulta del drill (`consultaGeomDeAmbito`: el camino
  // general, por su clave: los municipios desde C7, las secciones desde C8), sin fuente: la cartografía
  // de la raíz no cambia con ella. Los niveles servidos: la consulta del cargador genérico
  // (`consultaGeomNivel`), con su cartografía.
  const geoms = useQueries({
    queries: pedidos.map((p) =>
      profundidadDeNivel(p.nivelHijo) === null
        ? consultaGeomDeAmbito(nivelPedido(p.nivelHijo, hierarchy), p.origen)
        : consultaGeomNivel(p.nivelHijo, p.origen, { fuente: fuenteFronteras, asOf }),
    ),
  });
  const pideResultados = (p: Pedido) => conResultados(p.nivelHijo, hierarchy) && electoral && !!eleccionId;
  // Los resultados de su origen, con la clave y la forma del drill (`consultaResultadosDeAmbito`: los
  // de un municipio, por su entidad y re-clavados).
  const resultados = useQueries({
    queries: pedidos.map((p) => ({
      ...consultaResultadosDeAmbito(nivelPedido(p.nivelHijo, hierarchy), eleccionId, p.origen),
      enabled: pideResultados(p),
    })),
  });

  // `useQueries` devuelve un array nuevo en cada render: el avance se sigue por
  // `dataUpdatedAt`, como en `useTerritoryData`.
  const readyKey =
    geoms.map((q) => q.dataUpdatedAt).join(",") + "|" + resultados.map((q) => q.dataUpdatedAt).join(",");
  const crudos = useMemo(() => {
    const geomsData = geoms.map((q) => q.data);
    const resData = resultados.map((q) => q.data);
    const aplicables = movimientosAplicables(pedidos, geomsData, resData, pedidos.map(pideResultados));
    return {
      ...extraerMovidos(pedidos, geomsData, resData, electoral, (n) => conResultados(n, hierarchy)),
      aplicados: movimientosConsistentes(aplicables, todos, afectados),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pedidos, readyKey, electoral, eleccionId, afectados, todos, hierarchy]);
  // Un origen con dato manda aunque un refetch posterior fallara; sin dato, fallido es
  // `error` (React Query ya agotó los reintentos) y lo demás, `cargando`.
  const fases: FasePedido[] = pedidos.map((p, i) => {
    const dato = geoms[i].data !== undefined && (!pideResultados(p) || resultados[i].data !== undefined);
    if (dato) return "listo";
    return geoms[i].isError || (pideResultados(p) && resultados[i].isError) ? "error" : "cargando";
  });
  const fasesKey = fases.join(",");
  const estados = useMemo(
    () => estadosDeMovidos(todos, pedidos, fasesKey ? (fasesKey.split(",") as FasePedido[]) : [], crudos.aplicados),
    [todos, pedidos, fasesKey, crudos],
  );
  const listo =
    geoms.every((q) => q.data !== undefined || q.isError) &&
    resultados.every((q, i) => !pideResultados(pedidos[i]) || q.data !== undefined || q.isError);

  // El dato activo al nivel de las piezas: el de cada nivel presente entre lo movido, sin nombrar
  // ninguno (antes, tres llamadas fijas: municipio, sección y «la primera división»; NIV-63). Los
  // hooks no pueden ser dinámicos: hay `HUECOS_DATO` huecos, uno por nivel distinto en orden; un
  // escenario con más niveles movidos a la vez deja los de más sin el dato (se ve «sin datos»).
  const niveles = useMemo(
    () => (conDato ? [...new Set(todos.map((m) => m.hijo.nivel))].sort().slice(0, HUECOS_DATO) : SIN_NIVELES),
    [conDato, todos],
  );
  const { enriquecerOtro: enriquecer0 } = useDatoActivo({ nivelOtro: niveles[0] ?? null });
  const { enriquecerOtro: enriquecer1 } = useDatoActivo({ nivelOtro: niveles[1] ?? null });
  const { enriquecerOtro: enriquecer2 } = useDatoActivo({ nivelOtro: niveles[2] ?? null });

  const items = useMemo(() => {
    if (crudos.items.size === 0 || niveles.length === 0) return crudos.items;
    const enriquecedores = [enriquecer0, enriquecer1, enriquecer2];
    const nivelDe = new Map(todos.map((m) => [m.hijo.codigo, m.hijo.nivel]));
    const porNivel = new Map<string, Fila[]>();
    for (const it of crudos.items.values()) {
      const n = nivelDe.get(codigoOficial(it.clave).trim()) ?? "";
      (porNivel.get(n) ?? porNivel.set(n, []).get(n)!).push(it);
    }
    const out = new Map<string, Fila>();
    for (const [n, its] of porNivel) {
      const k = niveles.indexOf(n);
      const enr = k >= 0 ? enriquecedores[k](its) : its;
      for (const it of enr) out.set(it.clave, it);
    }
    return out;
  }, [crudos, todos, niveles, enriquecer0, enriquecer1, enriquecer2]);

  const entradasPorDestino = useMemo(() => {
    const out = new Map<string, EntradasDestino>();
    for (const m of crudos.aplicados) {
      const f = crudos.features.get(m.hijo.codigo);
      const it = items.get(m.hijo.codigo);
      if (!f && !it) continue;
      const e = out.get(m.destino.codigo) ?? out.set(m.destino.codigo, { features: [], items: [] }).get(m.destino.codigo)!;
      if (f) e.features.push(f);
      if (it) e.items.push(it);
    }
    return out;
  }, [crudos, items]);

  return useMemo(
    () =>
      todos.length === 0
        ? SIN_MOVIDOS
        : {
            features: crudos.features,
            items,
            restantesDe: crudos.restantesDe,
            movimientos: crudos.aplicados,
            todos,
            listo,
            entradasPorDestino,
            estados,
          },
    [todos, crudos, items, listo, entradasPorDestino, estados],
  );
}

/**
 * Los items de las piezas APLICADAS por `claveUnidad` (`"nivel:codigo"`), que es como los
 * pide `ajustarCircunscripciones`. Un movido sin aplicar no tiene item aquí: no se aplica
 * en ningún lado.
 */
export function itemsPorUnidad(movidos: Movidos): Map<string, Fila> {
  const out = new Map<string, Fila>();
  for (const m of movidos.movimientos) {
    const it = movidos.items.get(m.hijo.codigo);
    if (it) out.set(claveUnidad(m.hijo), it);
  }
  return out;
}

const SIN_FEATURES: GeoFeature[] = [];
const SIN_SERVIDAS: GeometriasServidas = new Map();

/** El contorno servido de una unidad (`servidas` por la CLAVE de la unidad, `useContornoEfectivo`;
 *  también la raíz, el país España por su clave desde C9a): `undefined` si no lo hay, `null` si el
 *  servidor dice que no queda nada. Desde la fase 3, C10, la clave basta (`id:N` no se repite entre
 *  niveles): `nivel` ya no distingue y se queda en la firma de quien lo llama (la capa que pinta). */
export function servidaDe(
  servidas: GeometriasServidas,
  _nivel: string,
  codigo: string,
): GeoJSON.MultiPolygon | null | undefined {
  return servidas.get(codigoOficial(codigo).trim());
}

/**
 * Solo los contornos SERVIDOS de `features` (nivel `nivel`), sin respaldo en cliente: para
 * los niveles cuyo contorno no se recompone aquí (un municipio que pierde o gana
 * secciones conserva el del servidor hasta que llega el unido). Una feature servida como
 * vacía se quita. La MISMA lista si ninguna tiene contorno servido.
 */
export function aplicarServidas(
  features: GeoFeature[],
  nivel: string,
  servidas: GeometriasServidas = SIN_SERVIDAS,
): GeoFeature[] {
  if (servidas.size === 0) return features;
  const cambios = new Map<string, CambioPadre>();
  for (const f of features) {
    const g = servidaDe(servidas, nivel, f.properties.clave);
    if (g !== undefined) cambios.set(f.properties.clave, { geometria: g });
  }
  return cambios.size === 0 ? features : geometriaEfectiva(features, cambios);
}

/**
 * El contorno de cada virtual de `nivelPadre` (provincia, municipio, división…) disuelto
 * de las piezas movidas a ella —y de las de sus virtuales hijas, si las tiene: una
 * provincia virtual con un municipio virtual dentro se dibuja entera—. `codigoRender(v)`
 * es el código con el que la pinta la vista (el `VIR:x` a secas o con prefijo de
 * agregado). Una virtual sin piezas aplicadas (su origen aún carga) no se incluye: es un
 * hueco que se llena al llegar, no un polígono vacío. Las virtuales hechas de unidades
 * siempre cargadas (comunidad de provincias, país de comunidades) no pasan por aquí: sus
 * piezas no son por padre.
 *
 * `servidas`: si una virtual de `nivelPadre` tiene contorno servido, ése manda (y si es
 * vacío, no se pinta); las demás, el respaldo de arriba.
 */
export function padresVirtualesEfectivos(
  virtuales: readonly UbicacionVirtual[],
  nivelPadre: string,
  movidos: Movidos,
  codigoRender: (v: UbicacionVirtual) => string,
  servidas: GeometriasServidas = SIN_SERVIDAS,
): GeoFeature[] {
  if (movidos.entradasPorDestino.size === 0 && servidas.size === 0) return SIN_FEATURES;
  const porId = new Map(virtuales.map((v) => [v.id, v]));
  const piezasDe = new Map<string, GeoFeature[]>(); // id de la virtual de `nivelPadre` → piezas
  for (const [destino, e] of movidos.entradasPorDestino) {
    // Sube por las virtuales desde el destino hasta la de `nivelPadre` (con visitados: la
    // cadena es dato del usuario).
    let id = idDeVirtual(codigoOficial(destino));
    const vistos = new Set<string>();
    while (id !== null && !vistos.has(id)) {
      vistos.add(id);
      const v = porId.get(id);
      if (!v) break;
      if (v.nivel === nivelPadre) {
        (piezasDe.get(id) ?? piezasDe.set(id, []).get(id)!).push(...e.features);
        break;
      }
      id = v.padre ? idDeVirtual(codigoOficial(v.padre.codigo)) : null;
    }
  }
  const out: GeoFeature[] = [];
  for (const v of virtuales) {
    if (v.nivel !== nivelPadre) continue;
    const servida = servidaDe(servidas, nivelPadre, `VIR:${v.id}`);
    const piezas = piezasDe.get(v.id);
    if (servida === undefined && (!piezas || piezas.length === 0)) continue;
    const f = featureVirtual(v, codigoRender(v), piezas ?? SIN_FEATURES, servida);
    if (f) out.push(f);
  }
  return out.length > 0 ? out : SIN_FEATURES;
}

// ─── Composición con lo que sirve el servidor (puras) ─────────────────────────

/**
 * ¿Cae el destino efectivo de un movido dentro de `ambito`? Es el padre directo o un
 * ancestro suyo en la jerarquía EFECTIVA (un municipio movido a Álava está dentro del
 * País Vasco aunque la FK diga Castilla y León).
 */
export function destinoDentroDe(ambito: Miembro, hierarchy: Hierarchy): (m: Movido) => boolean {
  const raiz = hierarchy.raiz;
  // La raíz por su código del GRAFO (`ES`): el destino de un movimiento puede venir con
  // el del mapa (`ESP`), el ámbito de la vista con cualquiera de los dos, y las aristas
  // de `ancestros` solo conocen el primero.
  const delGrafo = (m: Miembro): Miembro => {
    const c = codigoOficial(m.codigo).trim();
    return raiz && m.nivel === raiz.nivel && c === raiz.codigo.trim()
      ? { nivel: m.nivel, codigo: raiz.codigo.trim() }
      : { nivel: m.nivel, codigo: c };
  };
  const { nivel, codigo } = delGrafo(ambito);
  return (m) => {
    const destino = delGrafo(m.destino);
    if (destino.nivel === nivel && destino.codigo === codigo) return true;
    return hierarchy
      .ancestros(destino.codigo, destino.nivel)
      .some((a) => a.nivel === nivel && codigoOficial(a.codigo).trim() === codigo);
  };
}

function componer<T>(
  lista: T[],
  codigoDe: (t: T) => string,
  nivelHijo: string,
  dentro: (m: Movido) => boolean,
  movidos: Movidos,
  piezas: Map<string, T>,
): T[] {
  const delNivel = movidos.movimientos.filter((m) => m.hijo.nivel === nivelHijo);
  if (delNivel.length === 0) return lista;
  const porCodigo = new Map(delNivel.map((m) => [m.hijo.codigo, m]));
  const vistos = new Set<string>();
  let cambiado = false;
  const out: T[] = [];
  for (const t of lista) {
    const c = codigoOficial(codigoDe(t)).trim();
    const m = porCodigo.get(c);
    if (!m) {
      out.push(t);
      continue;
    }
    vistos.add(c);
    cambiado = true;
    // Sigue dentro (se movió entre dos padres del mismo ámbito): la pieza reescrita, que
    // sabe de quién es hija ahora. Si no, fuera.
    if (dentro(m)) out.push(piezas.get(c) ?? t);
  }
  for (const m of delNivel) {
    if (vistos.has(m.hijo.codigo) || !dentro(m)) continue;
    const p = piezas.get(m.hijo.codigo);
    if (!p) continue; // su origen aún carga: entrará cuando llegue
    out.push(p);
    cambiado = true;
  }
  return cambiado ? out : lista;
}

/** Hijos EFECTIVOS de un ámbito: los del servidor − los que salieron + los que entraron.
 *  La MISMA lista si ningún movido de `nivelHijo` la toca. */
export function featuresHijosEfectivos(
  features: GeoFeature[],
  nivelHijo: string,
  dentro: (m: Movido) => boolean,
  movidos: Movidos,
): GeoFeature[] {
  return componer(features, (f) => f.properties.clave, nivelHijo, dentro, movidos, movidos.features);
}

/** Lo mismo para las filas (resultados del servidor o identidades desde la geometría). */
export function itemsHijosEfectivos(
  items: Fila[],
  nivelHijo: string,
  dentro: (m: Movido) => boolean,
  movidos: Movidos,
): Fila[] {
  return componer(items, (it) => it.clave, nivelHijo, dentro, movidos, movidos.items);
}

/**
 * Contornos efectivos de padres con hijos pedidos por padre (provincia, país, una
 * división). Un padre con contorno SERVIDO (`servidas`: origen, destino o ancestro no
 * directo, como la provincia que pierde una sección) lleva ése. Los demás, el respaldo: el
 * ORIGEN se re-disuelve desde sus restantes (más lo que le entre), el DESTINO anexa las
 * piezas que entran (ver `core/reasignacionGeom.ts`). Solo cuentan los movimientos
 * APLICADOS (origen respondido con dato): un origen aún en camino, o en error, deja el
 * contorno del servidor, así que nunca se anexa sin poder re-disolver. La MISMA lista si
 * nada cambia.
 */
export function geomPadresEfectiva(
  padres: GeoFeature[],
  nivelPadre: string,
  movidos: Movidos,
  servidas: GeometriasServidas = SIN_SERVIDAS,
): GeoFeature[] {
  const salen = new Set<string>();
  const entran = new Map<string, GeoFeature[]>();
  for (const m of movidos.movimientos) {
    if (m.origen.nivel === nivelPadre) salen.add(m.origen.codigo);
    if (m.destino.nivel === nivelPadre) {
      const f = movidos.features.get(m.hijo.codigo);
      if (f) (entran.get(m.destino.codigo) ?? entran.set(m.destino.codigo, []).get(m.destino.codigo)!).push(f);
    }
  }
  if (salen.size === 0 && entran.size === 0 && servidas.size === 0) return padres;
  const cambios = new Map<string, CambioPadre>();
  for (const f of padres) {
    const c = codigoOficial(f.properties.clave).trim();
    const servida = servidaDe(servidas, nivelPadre, c);
    if (servida !== undefined) {
      cambios.set(f.properties.clave, { geometria: servida });
      continue;
    }
    const entrantes = entran.get(c) ?? [];
    const restantes = salen.has(c) ? movidos.restantesDe.get(c) : undefined;
    if (restantes) cambios.set(f.properties.clave, { redisolverCon: [...restantes, ...entrantes] });
    else if (entrantes.length > 0) cambios.set(f.properties.clave, { anexar: entrantes });
  }
  return cambios.size === 0 ? padres : geometriaEfectiva(padres, cambios);
}

/** `geomPadresEfectiva` sobre una colección, conservando su envoltorio (y su identidad). */
export function coleccionPadresEfectiva(
  fc: GeoFeatureCollection | undefined,
  nivelPadre: string,
  movidos: Movidos,
  servidas: GeometriasServidas = SIN_SERVIDAS,
): GeoFeatureCollection | undefined {
  if (!fc) return fc;
  const features = geomPadresEfectiva(fc.features, nivelPadre, movidos, servidas);
  return features === fc.features ? fc : { ...fc, features };
}


/**
 * Delta del dato de los padres OBSERVADOS (provincia, país, división) por lo que les
 * entra y sale a CUALQUIER profundidad de los niveles `nivelesHijos`: una provincia se
 * ajusta por los municipios Y las secciones que entran en su subárbol o salen de él
 * (`afectados.entradasProfundasDe`/`salidasProfundasDe`), filtradas a lo APLICADO
 * (`movidos.movimientos`) y con item. Un movido sin item no cuenta en ningún lado (la
 * suma del conjunto se conserva).
 *
 * Nunca cuenta dos veces: las profundas siguen la regla «cuenta la hoja movida más
 * externa» (ver `Afectados.entradasProfundasDe`). Una sección cuyo municipio entero se ha
 * ido no figura en la provincia que el municipio deja: viaja dentro del item del
 * municipio, que el servidor ya da con ella.
 *
 * `sinVotos`: el bloque del dominio ya viene ajustado por otra vía (los votos, por la base de la
 * simulación: `useBaseSimulacion`), así que de las piezas solo cuentan los indicadores; sumarlos
 * otra vez los contaría dos veces. La marca `reasignacion` que ya traiga el padre (la
 * del re-reparto de «Real») se conserva en vez de duplicarse.
 *
 * La MISMA lista si ningún padre del nivel cambia.
 */
export function ajustarPadresObservados<T extends Fila>(
  padres: T[],
  o: {
    nivelPadre: string;
    nivelesHijos: readonly string[];
    movidos: Movidos;
    afectados: Afectados;
    sinVotos: boolean;
    /** La aproximación por proxy de la pieza sin el indicador (`lib/core/aproximacion.ts`). */
    aproximar?: Aproximar;
  },
): T[] {
  const aplicados = new Map<string, Movido>();
  for (const m of o.movidos.movimientos) {
    if (o.nivelesHijos.includes(m.hijo.nivel)) aplicados.set(claveUnidad(m.hijo), m);
  }
  if (aplicados.size === 0) return padres;
  const nivelDe = new Map<string, string>(); // clave de la pieza → su nivel
  const pieza = (h: Miembro): Fila | undefined => {
    if (!o.nivelesHijos.includes(h.nivel) || !aplicados.has(claveUnidad(h))) return undefined;
    const it = o.movidos.items.get(h.codigo);
    if (!it) return undefined;
    nivelDe.set(it.clave, h.nivel);
    // Sin votos: la pieza sin el bloque de su dominio (no aporta votos ni le pone uno al padre).
    return o.sinVotos ? sinBloquesDeDominio(it) : it;
  };
  const piezas = (hs: Miembro[]) => hs.map(pieza).filter((x): x is Fila => x !== undefined);
  let cambiado = false;
  const out = padres.map((p) => {
    const yo = { nivel: o.nivelPadre, codigo: p.clave };
    const s = piezas(o.afectados.salidasProfundasDe(yo));
    const e = piezas(o.afectados.entradasProfundasDe(yo));
    if (s.length === 0 && e.length === 0) return p;
    // Sin votos que mover y sin indicadores que ajustar no hay nada que cambiar.
    if (o.sinVotos && !tieneValores(p)) return p;
    cambiado = true;
    const ajustado = ajustarPorReasignacion(p, s, e, {
      nivelHijos: o.nivelesHijos[0],
      nivelDe: (it) => nivelDe.get(it.clave) ?? o.nivelesHijos[0],
      ...(o.aproximar ? { aproximar: o.aproximar } : {}),
    });
    return p.reasignacion ? { ...ajustado, reasignacion: p.reasignacion } : ajustado;
  });
  return cambiado ? out : padres;
}
