"use client";

// ─────────────────────────────────────────────────────────────────────────────
// Datos de las UBICACIONES INFERIORES de la ubicación enfocada: las que la
// componen un nivel más abajo (provincias de una comunidad, municipios de una
// provincia, secciones de un municipio, regiones de Francia…).
//
// El QUIÉN es puro (`lib/core/inferiores.ts`); aquí va el DE DÓNDE. Por el camino general
// (fase 3, C12b, NIV-45 y NIV-65), para cualquier país y cualquier nivel:
//
//  · QUIÉNES son: las hijas que la BD le da a la ubicación, de su `/api/ubicaciones` (la misma
//    consulta con la que la jerarquía, el cargador y los padres servidos nombran un ámbito: entrar
//    después en ella no pide nada). Unos KB sin geometría; antes se enumeraban con la geometría
//    (`/api/geom`) o, mirando una elección, con `/api/results`, y las divisiones del mundo y los
//    países distintos de la raíz no se desglosaban.
//  · SU DATO: el dato activo pedido al nivel de las hijas, por la entidad de cada fila
//    (`useDatoActivo` con `nivelOtro`). Si la vista ya tiene las filas de ese nivel
//    (`filasNivel`: las provincias de la base, las comunidades que se componen de ellas), sus
//    valores son los suyos, los mismos que pinta el mapa; y una unidad que se compone de sus hijas
//    (una comunidad, de sus provincias) se compone igual que en el mapa. Mirando una elección (el
//    dominio electoral, `useResultadoActivo`), las filas de resultados de las hijas que se piden
//    por padre (municipios, secciones) salen de `/api/results` del ámbito, que es su dato.
//
// REASIGNACIONES (un municipio movido a otra provincia en el escenario). La lista efectiva
// de hijos de P es: hijos de P según el servidor − las SALIDAS + las ENTRADAS (+ las virtuales que
// cuelgan de P). El servidor acota por la pertenencia de la BD, así que las ENTRADAS se piden en
// su ORIGEN (con su misma consulta) y solo se toman los códigos que entran. Las salidas no
// necesitan lógica propia: `hijosDe` filtra por el padre EFECTIVO (`parentOf`), y el movido ya
// no cuelga de P. El «N de M» se explica en `totalEfectivo`.
//
// Los items salen con el mismo tratamiento que en el mapa: escenario activo
// (la operación del escenario, `filasSimuladas`, solo con resultados) y dato activo pegado al nivel de los hijos
// (`useDatoActivo`), de modo que el desglose no puede contar algo distinto de lo que se pinta.
// ─────────────────────────────────────────────────────────────────────────────

import { useMemo } from "react";
import { useQueries, useQuery } from "@tanstack/react-query";
import { useAppStore } from "@/lib/store";
import { useHierarchy } from "@/lib/query/useHierarchy";
import { useUnidadesDeLaRaiz } from "@/lib/query/territorio/useUnidadesDeLaRaiz";
import { useTerritoryData } from "@/lib/query/useTerritoryData";
import { useDatoActivo } from "@/lib/query/useDatoActivo";
import { useEscenarioEfectivo } from "@/lib/dominios/electoral/useEscenarioEfectivo";
import { useResultadoActivo } from "@/lib/dominios/electoral/useResultadoActivo";
import { filasSimuladas } from "@/lib/dominios/electoral/simulacion";
import { codigoOficial, esVirtual } from "@/lib/core/ambito";
import { agregarEnSusPadres } from "@/lib/core/padres";
import { profundidadDeNivel } from "@/lib/core/clave";
import { enLaRamaDeLaRaiz } from "@/lib/core/raiz";
import type { Hierarchy } from "@/lib/core/hierarchy";
import { esNivelPorPadre } from "@/lib/query/useMovidos";
import { ambitoKey, type AmbitoRef } from "@/lib/core/ambitoPeticion";
import {
  etiquetaDeHijas,
  hijasServidas,
  hijosDe,
  nivelesValenEnLaVista,
  profundidadDelNivel,
  totalEfectivo,
  type FocoInferiores,
} from "@/lib/core/inferiores";
import type { Miembro } from "@/lib/types";
import type { Fila } from "@/lib/core/fila";
import { partidosDeVista } from "@/lib/dominios/electoral/vista";
import { CARTOGRAFIA_DE_LA_RAIZ, consultaResultadosDeAmbito, nivelPedido } from "@/lib/query/consultasAmbito";
import { consultaUbicaciones, filasDeUbicaciones, tokenDeAmbito, urlUbicaciones } from "@/lib/query/territorio/nivelServido";
import { pedirJSON } from "@/lib/query/territorio/red";
import { asOfEfectivo, parametroAsOf } from "@/lib/core/asOf";
import { reintentarSiTransitorio } from "@/lib/query/errorHttp";
import type { Locale } from "@/lib/i18n";
import type { RespuestaUbicaciones } from "@/lib/territorios/ubicaciones";
import type { ResultadoAmbito } from "@/lib/dominios/electoral/tipos";
import { useLocale } from "@/lib/i18n/navegacion";
import { useEleccionVista } from "@/lib/dominios/electoral/useEleccionVista";

export interface UbicacionesInferiores {
  /** Nivel de las ubicaciones inferiores, o `null` si la enfocada es hoja. */
  nivelHijos: string | null;
  /** Cómo se llaman, en plural («Regiones», «Municipios»): `etiquetaDeHijas`. `null` sin nivel. */
  etiquetaHijos: string | null;
  /** Las hijas, bajo el escenario activo y con el dato activo pegado. */
  hijos: Fila[];
  /** Cuántas EXISTEN según la jerarquía (cobertura «N de M»), o null si no consta. */
  total: number | null;
  loading: boolean;
}

const VACIO: Fila[] = [];
const SIN_RESULTADOS: ResultadoAmbito[] = [];
const SIN_MIEMBROS: Miembro[] = [];

/**
 * Con qué cartografía se pregunta por una ubicación: la de la raíz para la raíz y su rama (España solo
 * admite la suya, § 0.3 del plan: la misma con que la piden la jerarquía y los padres servidos); para
 * lo demás (un país del mundo, una división, una subregión), la del mapa. Pura.
 */
export function fuenteDeUbicacion(ref: AmbitoRef, hierarchy: Hierarchy, fuenteMapa: string | null): string | null {
  const raiz = hierarchy.raiz;
  const delaRaiz = raiz !== null && codigoOficial(ref.codigo).trim() === raiz.codigo.trim();
  return delaRaiz || enLaRamaDeLaRaiz(ref.nivel, hierarchy) ? CARTOGRAFIA_DE_LA_RAIZ.fuente : fuenteMapa;
}

/**
 * Una ubicación en `/api/ubicaciones` (su nombre, su código para mostrar, los niveles que tiene por
 * debajo con sus etiquetas y sus hijas del primero), con la cartografía de `fuenteDeUbicacion`. Sin
 * ubicación (o una virtual, que la BD no conoce), nada. La comparten el desglose, el «ver …» y el
 * código del ámbito del Inspector: una sola petición por unidad.
 *
 * En una vista con fecha (una cartografía histórica y su año, `asOfEfectivo`) se pregunta por esa
 * cartografía y esa fecha, y `enLaVista` dice si sus niveles valen para la vista
 * (`nivelesValenEnLaVista`: los de una cartografía de hoy no existían ese año).
 */
export function useUbicacionDe(ref: AmbitoRef | null): {
  data: RespuestaUbicaciones | undefined;
  isLoading: boolean;
  /** ¿Valen sus niveles en la cartografía y la fecha de la vista? `null` mientras no se sabe. */
  enLaVista: boolean | null;
} {
  const locale = useLocale();
  const { hierarchy } = useHierarchy();
  const fuenteMapa = useAppStore((s) => s.fuenteFronteras);
  const asOf = useAppStore((s) => s.asOf);
  const fecha = asOfEfectivo(fuenteMapa, asOf);
  const real = ref !== null && !esVirtual(codigoOficial(ref.codigo).trim());
  const token = real ? tokenDeAmbito(ref) : null;
  const fuente = real ? (fecha !== null ? fuenteMapa : fuenteDeUbicacion(ref, hierarchy, fuenteMapa)) : null;
  // Un fallo pasajero (un 5xx, la red) se reintenta: sin respuesta, la unidad parecería no tener hijas.
  const q = useQuery({
    ...consultaUbicacionesEnLaFecha(token, fuente, locale, fecha),
    enabled: token !== null,
    retry: reintentarSiTransitorio,
  });
  return {
    data: q.data,
    isLoading: token !== null && q.isLoading,
    enLaVista: nivelesValenEnLaVista(q.data, fecha !== null),
  };
}

/**
 * `consultaUbicaciones` (la misma clave y la misma petición sin fecha) con el año de la vista cuando
 * la cartografía lo tiene: otra entrada de caché por año. La usa también la ficha «Ámbito» para saber si
 * entra en la unidad elegida en una vista con fecha (`useEntraAlElegir`, fase 3, C12a).
 */
export function consultaUbicacionesEnLaFecha(
  token: string | null,
  fuente: string | null,
  locale: Locale,
  fecha: string | null,
): { queryKey: readonly unknown[]; queryFn: () => Promise<RespuestaUbicaciones>; staleTime: number } {
  const base = consultaUbicaciones(token, fuente, locale);
  if (fecha === null) return base;
  const url = `${urlUbicaciones(token, fuente, locale)}${token || fuente || locale !== "es" ? "&" : "?"}${parametroAsOf(fecha)}`;
  return { ...base, queryKey: [...base.queryKey, "asOf", fecha], queryFn: () => pedirJSON<RespuestaUbicaciones>(url) };
}

/**
 * Ubicaciones inferiores de `foco`. `null` (o una ubicación hoja) devuelve la
 * respuesta vacía sin pedir nada.
 */
export function useUbicacionesInferiores(foco: FocoInferiores | null): UbicacionesInferiores {
  const eleccionId = useEleccionVista();
  const fuenteMapa = useAppStore((s) => s.fuenteFronteras);
  const locale = useLocale();
  const { hierarchy, base, afectados } = useHierarchy();
  // Las comunidades (el primer nivel bajo la raíz): su nombre, de `/api/ubicaciones` de la raíz; sus
  // provincias, de las aristas efectivas (fase 3, C5b: ya no hay `/api/ccaa`).
  const { nivel: nivelBajoRaiz, nombreDe: nombreBajoRaiz } = useUnidadesDeLaRaiz();
  // El escenario que se resuelve: el mismo criterio que el mapa (`useEscenarioEfectivo`, el
  // único), para que el desglose no pueda contar algo simulado bajo una coropleta de un
  // indicador ni una simulación que el mapa no aplica.
  const { operacion } = useEscenarioEfectivo();
  // ¿Se enumeran las hijas con sus resultados (mirando una elección)?
  const resultado = useResultadoActivo();
  const territorio = useTerritoryData();
  const { filasNivel } = territorio;
  const partidos = partidosDeVista(territorio);
  const autocompletar = useAppStore((s) => s.autocompletar);

  const codigoPadre = foco ? codigoOficial(foco.codigo) : null;
  // El nivel de las hijas lo dice la jerarquía CON el código: es lo que elige la rama (España baja a
  // sus comunidades, Francia a sus regiones). Su profundidad, la que se pide a `/api/ubicaciones`.
  const nivelDeLaJerarquia = useMemo(
    () => (foco && codigoPadre ? hierarchy.childLevel(foco.nivel, codigoPadre) : null),
    [foco, codigoPadre, hierarchy],
  );
  const focoReal = foco && nivelDeLaJerarquia && codigoPadre && !esVirtual(codigoPadre) ? foco : null;

  // QUIÉNES: las hijas de la enfocada en la BD. En una vista con fecha, solo si sus niveles existían
  // ese año (`enLaVista`): si no, la enfocada no tiene ubicaciones por debajo en el mapa que se mira.
  const ubicacion = useUbicacionDe(focoReal);
  const nivelHijos = ubicacion.enLaVista === false ? null : nivelDeLaJerarquia;
  const profundidad = nivelHijos ? profundidadDelNivel(nivelHijos, hierarchy) : null;
  const servidas = useMemo(() => hijasServidas(ubicacion.data, profundidad), [ubicacion.data, profundidad]);

  // Mirando una elección, las filas de resultados de unas hijas que se piden por padre (municipios,
  // secciones): las de `/api/results` del ámbito (`nivelPedido`), con la clave del drill.
  const pedido = useMemo(() => nivelPedido(nivelHijos, base), [nivelHijos, base]);
  const porPadre = !!nivelHijos && esNivelPorPadre(nivelHijos, base) && profundidadDeNivel(nivelHijos) === null;
  const ambitoRes = resultado && porPadre && focoReal ? { nivel: focoReal.nivel, codigo: codigoOficial(focoReal.codigo) } : null;
  const hijosRes = useQuery({
    ...consultaResultadosDeAmbito(pedido, eleccionId, ambitoRes),
    enabled: ambitoRes !== null,
  });

  // Hijos que el escenario ha MOVIDO a este foco y los ámbitos de origen donde hay que ir a
  // buscarlos. Un ámbito por origen, no uno por hijo: dos municipios que salen de la misma
  // provincia son una petición.
  const { entradas, origenes } = useMemo(() => {
    if (!foco || !nivelHijos || !codigoPadre) return { entradas: SIN_MIEMBROS, origenes: [] as AmbitoRef[] };
    const entradas = afectados
      .entradasDe({ nivel: foco.nivel, codigo: codigoPadre })
      .filter((m) => m.nivel === nivelHijos);
    if (entradas.length === 0) return { entradas: SIN_MIEMBROS, origenes: [] as AmbitoRef[] };
    const vistos = new Set<string>([ambitoKey({ nivel: foco.nivel, codigo: codigoPadre })]); // el del foco ya se pide arriba
    const origenes: AmbitoRef[] = [];
    for (const h of entradas) {
      const o = afectados.origenDe(h);
      if (!o || vistos.has(ambitoKey(o))) continue;
      vistos.add(ambitoKey(o));
      origenes.push({ nivel: o.nivel, codigo: o.codigo });
    }
    return { entradas, origenes };
  }, [foco, nivelHijos, codigoPadre, afectados]);

  // Las de los orígenes: su `/api/ubicaciones` (la misma consulta que la del foco) y, mirando una
  // elección, sus resultados (la misma clave que el drill).
  const origenesUbi = useQueries({
    queries: origenes.map((o) => ({
      ...consultaUbicaciones(tokenDeAmbito(o), fuenteDeUbicacion(o, hierarchy, fuenteMapa), locale),
      enabled: !esVirtual(codigoOficial(o.codigo)),
      retry: reintentarSiTransitorio,
    })),
  });
  const origenesRes = useQueries({
    queries: (ambitoRes ? origenes : []).map((o) => consultaResultadosDeAmbito(pedido, eleccionId, o)),
  });
  // `useQueries` devuelve un array nuevo en cada render: la identidad de los datos manda.
  const origenesKey =
    origenesUbi.map((r) => r.dataUpdatedAt).join(",") + "|" + origenesRes.map((r) => r.dataUpdatedAt).join(",");

  // Las filas de las hijas que conoce la vista (`filasNivel`, fase 3, C6b: las de la base, las
  // provincias de una comunidad, o las comunidades en su vista) o, si no, las de sus hijas (las
  // provincias, para las comunidades de la raíz), con las que se componen por la jerarquía.
  const filasHijas = nivelHijos ? filasNivel(nivelHijos) : VACIO;
  const nivelNietas = nivelHijos && filasHijas.length === 0 ? hierarchy.childLevel(nivelHijos) : null;
  const nietas = nivelNietas ? filasNivel(nivelNietas) : VACIO;
  // El dato activo, pedido al nivel de las hijas: el de cada una lo sirve el servidor por su entidad
  // (autocompletado, S7). Solo las que el escenario cambia se recomponen de las suyas (el valor del
  // servidor es el de la pertenencia de la BD), y para eso hace falta además el dato al nivel de
  // ellas: autocompletar de abajo arriba, con su interruptor.
  const hijasRecompuestas = nivelHijos !== null && (afectados.porNivel.get(nivelHijos)?.size ?? 0) > 0;
  const {
    metrica,
    enriquecerPiezas,
    enriquecerOtro,
    loading: datoLoading,
  } = useDatoActivo({
    nivelOtro: nivelHijos,
    nivelPiezas: autocompletar && hijasRecompuestas && nietas.length > 0 ? nivelNietas : null,
  });

  // Las CANDIDATAS, una por código y con la mejor fila que haya de cada una: la de la vista (sus
  // valores son los del mapa), la compuesta de sus hijas, la de resultados del ámbito o, si no, la
  // de su ubicación (identidad, a la que el dato activo pega su valor). Quién de ellas cuelga del foco
  // lo decide después `hijosDe` con la pertenencia efectiva.
  const crudos = useMemo<readonly Fila[]>(() => {
    if (!foco || !nivelHijos) return VACIO;
    const porCodigo = new Map<string, Fila>();
    const poner = (filas: readonly Fila[], pisa: boolean) => {
      for (const f of filas) {
        const c = codigoOficial(f.clave);
        if (pisa || !porCodigo.has(c)) porCodigo.set(c, f);
      }
    };
    // Las entradas vienen de OTRO ámbito: solo se toman los códigos movidos (el resto del origen no
    // es de este foco ni `hijosDe` lo dejaría pasar).
    const codigosEntrada = new Set(entradas.map((m) => codigoOficial(m.codigo)));
    const deEntrada = (f: Fila) => codigosEntrada.has(codigoOficial(f.clave));
    // De menos a más: la identidad de la BD, la de resultados, la compuesta y la de la vista.
    poner(filasDeUbicaciones(servidas), false);
    if (codigosEntrada.size > 0) {
      poner(origenesUbi.flatMap((r) => filasDeUbicaciones(r.data?.ubicaciones)).filter(deEntrada), false);
    }
    if (ambitoRes) {
      const propios = hijosRes.data?.items ?? SIN_RESULTADOS;
      const ajenos =
        codigosEntrada.size === 0 ? SIN_RESULTADOS : origenesRes.flatMap((r) => (r.data?.items ?? SIN_RESULTADOS).filter(deEntrada));
      const items = ajenos.length === 0 ? propios : [...propios, ...ajenos];
      if (items.length > 0) poner(filasSimuladas(operacion, items, partidos), true);
    }
    if (filasHijas.length === 0 && nietas.length > 0) {
      const compuestas = agregarEnSusPadres(enriquecerPiezas(nietas), hierarchy, {
        nivelPadre: nivelHijos,
        nombreDe: (c) => (nivelHijos === nivelBajoRaiz ? nombreBajoRaiz(c) : undefined),
      });
      poner([...compuestas.values()], true);
    }
    poner(filasHijas, true);
    return porCodigo.size === 0 ? VACIO : [...porCodigo.values()];
    // `origenesUbi` y `origenesRes` se vigilan por `origenesKey`: son arrays nuevos en cada render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    foco,
    nivelHijos,
    servidas,
    filasHijas,
    nietas,
    enriquecerPiezas,
    nivelBajoRaiz,
    nombreBajoRaiz,
    hierarchy,
    ambitoRes,
    hijosRes.data,
    entradas,
    origenesKey,
    operacion,
    partidos,
  ]);

  // Las que la BD da al foco son suyas: sin arista (un municipio, una división: su nivel no viaja en
  // la jerarquía), su padre servido es el foco. Las que el escenario mueve llevan arista en la
  // efectiva, que manda.
  const propias = useMemo(() => {
    const out = new Set((servidas ?? []).map((u) => u.clave));
    for (const it of hijosRes.data?.items ?? SIN_RESULTADOS) out.add(codigoOficial(it.clave));
    return out;
  }, [servidas, hijosRes.data]);
  const hijos = useMemo(() => {
    if (!foco || !nivelHijos || crudos.length === 0) return VACIO;
    const padreFoco = codigoOficial(foco.codigo);
    return enriquecerOtro(hijosDe(crudos, foco, nivelHijos, hierarchy, (c) => (propias.has(c) ? padreFoco : null)));
  }, [foco, nivelHijos, crudos, hierarchy, enriquecerOtro, propias]);

  const total = useMemo(
    () => (foco && nivelHijos ? totalEfectivo(foco, nivelHijos, base, afectados) : null),
    [foco, nivelHijos, base, afectados],
  );
  const etiquetaHijos = useMemo(
    () => (nivelHijos ? etiquetaDeHijas(nivelHijos, hierarchy, ubicacion.data?.niveles, locale) : null),
    [nivelHijos, hierarchy, ubicacion.data, locale],
  );

  return {
    nivelHijos,
    etiquetaHijos,
    hijos,
    total,
    // Sin coropleta (sin dato, o el resultado electoral) el dato no se pide: no es carga pendiente.
    loading:
      ubicacion.isLoading ||
      hijosRes.isLoading ||
      origenesUbi.some((r) => r.isLoading) ||
      origenesRes.some((r) => r.isLoading) ||
      (metrica !== null && datoLoading),
  };
}
