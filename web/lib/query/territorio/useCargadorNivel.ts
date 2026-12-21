"use client";

/**
 * EL CARGADOR GENÉRICO POR NIVEL (generalización, fase 3, § B.1, pieza 1): las ubicaciones y la
 * geometría de un nivel bajo un ámbito, en una cartografía y una fecha, con lo que el escenario
 * les hace y la frontera de detalle compuesta. Es el cargador de las divisiones del mundo de
 * siempre dicho sin nombres de nivel: todo lo que distingue a un nivel sale de la jerarquía (su
 * padre, sus hijas) o de la respuesta (el padre de cada unidad).
 *
 *  1. El PLAN de peticiones por ámbito (`planPeticionesAmbito`): la del propio ámbito si es real
 *     y una por cada unidad intermedia que ha entrado en él; de todas se caen las piezas que
 *     cuelgan de una unidad que ha salido, sabiendo el padre de cada una (profundidad k−1, el que
 *     dice su feature: `padreDe`).
 *  2. Las unidades EFECTIVAS: las del servidor − las que el escenario saca + las que mete
 *     (pedidas en su origen, `useMovidos`), con el contorno servido de las que pierden o ganan
 *     hijas (`geomPadresEfectiva`).
 *  3. Las HIJAS DESPLEGADAS: de cada unidad desplegada en la frontera de detalle (las del nivel
 *     pedido, las expansiones profundas de sus hijas y las que despliega un nivel que el cargador
 *     no pinta: los países del mundo, hasta C3), pedidas por padre y efectivas igual.
 *  4. La FRONTERA (`componerFrontera` y, encima, `expandirDescendientes` con las profundas): lo
 *     que se pinta y sus filas.
 *  5. Un único resultado `{geom, items, cargando, error}` por nivel (NIV-59), la unidad del ámbito
 *     nombrada y la capa de padres (el contorno del ámbito cuando es el padre directo del nivel).
 *
 * Lo usan los niveles SERVIDOS (C2b: las divisiones de los países, cuya clave es su profundidad) y,
 * desde C5a, las comunidades de España: un nivel con nombre (`ccaa`, hasta C9) que se pide por su
 * profundidad declarada (la de la jerarquía, `NivelDesc.profundidad`) bajo la raíz, sin ámbito
 * (`raiz`: todas sus unidades, como la ruta vieja). Los demás niveles siguen por su camino hasta
 * C6–C13. Pide por el camino general
 * (`./nivelServido`): `/api/geom?ambito=<token>&nivel=<profundidad>&cartografia=<id>` con la clave
 * de caché `["geom", nivel, código del ámbito, fuente, año]` (`claveGeom`), la que comparten el
 * drill, el despliegue, las piezas movidas y el diálogo de reasignar: entrar en una unidad ya
 * desplegada no vuelve a pedir nada. Cada unidad llega con su clave (`id:N`) y su padre; el
 * nombre del ámbito, de `/api/ubicaciones` (la misma petición que los niveles del país).
 *
 * Las filas son de identidad (`itemsDesdeGeom`): el valor de cada una lo ponen las celdas
 * (`useCeldas`) y lo que aporte un dominio, no el cargador.
 */

import { useMemo } from "react";
import { useQueries, useQuery } from "@tanstack/react-query";
import type { AmbitoRef } from "@/lib/core/ambitoPeticion";
import { PLAN_SIN_AMBITO, planPeticionesAmbito, type PlanPeticion } from "@/lib/core/ambitoEfectivo";
import { codigoOficial, esVirtual } from "@/lib/core/ambito";
import { componerFrontera, expandirDescendientes, type ExpansionProfunda } from "@/lib/core/frontera";
import { itemsDesdeGeom } from "@/lib/core/itemsDesdeGeom";
import type { Fila } from "@/lib/core/fila";
import { destinoDentroDe, featuresHijosEfectivos, geomPadresEfectiva } from "@/lib/query/useMovidos";
import type { AmbitoDivision } from "@/lib/query/contratoVista";
import type { GeoFeatureCollection, Miembro } from "@/lib/types";
import { useLocale } from "@/lib/i18n/navegacion";
import { nivelDeProfundidad, profundidadDeNivel } from "@/lib/core/clave";
import type { BBox } from "@/lib/core/bbox";
import {
  NivelDemasiadoGrandeError,
  consultaGeomEnBbox,
  consultaGeomNivel,
  consultaGeomNivelEnEncuadre,
  consultaUbicaciones,
  tokenDeAmbito,
} from "./nivelServido";
import { COLECCION_VACIA, geomDelPlan } from "./plan";
import type { Cartografia } from "./red";
import type { EscenarioResuelto } from "./useEscenarioResuelto";

type GeoFeature = GeoFeatureCollection["features"][number];

/** Una unidad desplegada cuyas hijas sirve el cargador, y el nivel de esas hijas. */
export interface DespliegueNivel {
  /** La unidad (con su nivel): es el ámbito de la petición de sus hijas. */
  padre: AmbitoRef;
  nivelHijos: string;
  /** La unidad es a su vez una hija pintada por otra expansión (clave `nivel:codigo`). */
  profundo: boolean;
}

/** Las hijas desplegadas de cada unidad, solo las ya cargadas y no vacías. */
export interface HijasDesplegadas {
  /** Hijas EFECTIVAS (− salidas + entradas, contorno efectivo), por el código de la unidad. */
  childFeaturesByParent: Map<string, GeoFeature[]>;
  childItemsByParent: Map<string, Fila[]>;
  /**
   * Las unidades no profundas con hijas ya listas: las que compone `componerFrontera`. Una cuyas
   * hijas aún cargan (o no tiene) sigue como polígono, sin dejar un hueco.
   */
  expandidasListas: string[];
  /**
   * Lo que sirve el camino general de cada unidad desplegada, tal cual, ya llegado (una virtual, la
   * colección vacía): para quien compone sus hijas a su manera (la rama de la raíz, con sus unidades
   * virtuales y sus filas con el resultado; fase 3, C9g).
   */
  respuestas: Map<string, GeoFeatureCollection>;
}

/** Lo que el cargador lee del escenario resuelto. */
export type EscenarioDelCargador = Pick<
  EscenarioResuelto,
  "hierarchy" | "hierarchyBase" | "afectados" | "esperando" | "virtuales" | "movidos" | "servidas"
>;

export interface PeticionNivel {
  /**
   * El nivel (su clave) que la vista pinta con el cargador, o `null` si la vista no lo pinta:
   * entonces solo sirve las hijas de `desplieguesDeFuera` y de `profundas`.
   */
  nivel: string | null;
  /**
   * La unidad en la que se ha entrado; `null` = ninguna: entonces el nivel se pide bajo `raiz` (si
   * la hay) o no se pide.
   */
  ambito: AmbitoRef | null;
  /**
   * Sin ámbito, la unidad de la que cuelga el nivel pedido (la raíz de la jerarquía, por su clave):
   * se piden todas sus unidades de ese nivel, sin plan por ámbito (un escenario no las recorta: las
   * que salen siguen siendo del nivel, como en la ruta vieja). Sin ella y sin ámbito no se pide nada.
   */
  raiz?: AmbitoRef | null;
  cartografia: Cartografia;
  /** Las unidades del nivel pedido desplegadas en la frontera de detalle (código a secas). */
  expandidas: readonly string[];
  /** Las expansiones por debajo del nivel base cuyas hijas sirve el cargador, de arriba abajo. */
  profundas: readonly Miembro[];
  /**
   * Unidades de un nivel que el cargador no pinta y cuyas hijas sí sirve (los países desplegados
   * desde el mundo, hasta que los países pasen por aquí en C3). Vacío si `nivel` no es `null`.
   */
  desplieguesDeFuera: readonly DespliegueNivel[];
  /**
   * El código del padre (profundidad k−1, nivel `nivelPadre`) de una unidad del nivel pedido, como
   * lo dice su feature. Estable: es dependencia de un memo.
   */
  padreDe: (f: GeoFeature, nivelPadre: string) => string | null;
  /**
   * El contorno del ámbito, ya recortado a él, si lo trae otro camino (el país, hasta C3): es la
   * capa de padres cuando el ámbito es el padre directo del nivel pedido.
   */
  contornoAmbito: GeoFeatureCollection | null | undefined;
  escenario: EscenarioDelCargador;
  /**
   * Nombrar la unidad en la que se está (`ambitoNombrado`) con su `/api/ubicaciones`. Por defecto sí
   * (las divisiones: la cabecera lo enseña); `false` donde nadie lo lee (los municipios de una
   * provincia: su `/api/ubicaciones` lista todos sus municipios para nada).
   */
  nombrarAmbito?: boolean;
  /**
   * El encuadre del mapa (el `viewportBbox` del store, que la navegación por zoom fija desde el zoom del
   * nivel), para un nivel que no cabe ni por padres (`NivelDemasiadoGrandeError`, `porEncuadre`): sus
   * unidades de la pantalla (fase 3, C9g). Sin él, ese nivel es solo el contorno del ámbito y el aviso.
   */
  encuadre?: BBox | null;
}

export interface NivelCargado {
  /** La vista se pinta con el cargador (`nivel` no es `null`). */
  activo: boolean;
  /** Lo que se pinta: las unidades efectivas del nivel, con la frontera de detalle compuesta. */
  geom: GeoFeatureCollection | undefined;
  /** Una fila de identidad por feature pintada. */
  items: Fila[];
  /** Las hijas de cada unidad desplegada (también las de `desplieguesDeFuera`). */
  hijas: HijasDesplegadas;
  /** La unidad en la que se está, con su nombre, tal como la nombra la respuesta. */
  ambitoNombrado: AmbitoDivision | null;
  /** La capa de fronteras superiores: el contorno del ámbito si es el padre directo; si no, `null`. */
  padres: GeoFeatureCollection | null;
  /**
   * El nivel no cabe ni por padres (`error` es el aviso, `NivelDemasiadoGrandeError`) y se pinta por el
   * encuadre: el contorno del ámbito y, encima, sus unidades de la pantalla (`encuadre`); sin encuadre,
   * solo el contorno, para poder acercarse (fase 3, C9g).
   */
  porEncuadre: boolean;
  cargando: boolean;
  error: Error | null;
}

/** Identidad estable: una lista vacía nueva por render invalidaría memos ajenos. */
const SIN_FILAS: Fila[] = [];

/**
 * El nivel como lo entiende el camino general: su profundidad declarada. La de un nivel servido es
 * su clave; la de uno con nombre (las comunidades, hasta C9), la que le pone la jerarquía; la de uno
 * que aporta la cartografía de un dominio, el suyo en ella (`NivelDesc.cartografia`, fase 3, C13). `""`
 * si no se sabe (no se pide).
 */
export function nivelEnCable(
  nivel: string,
  hierarchy: { level(n: string): { profundidad?: number; cartografia?: { nivel: string } } | null },
): string {
  if (profundidadDeNivel(nivel) !== null) return nivel;
  const aportado = hierarchy.level(nivel)?.cartografia;
  if (aportado) return aportado.nivel;
  const p = hierarchy.level(nivel)?.profundidad;
  return p === undefined ? "" : nivelDeProfundidad(p);
}
/** El ámbito de las consultas apagadas (su clave no se usa: no se piden). */
const SIN_AMBITO: AmbitoRef = { nivel: "", codigo: "" };

export function useCargadorNivel(p: PeticionNivel): NivelCargado {
  const { nivel, ambito, cartografia, expandidas, profundas, desplieguesDeFuera, padreDe } = p;
  const { hierarchy, hierarchyBase, afectados, esperando, virtuales, movidos, servidas } = p.escenario;
  const activo = nivel !== null;
  const conAmbito = nivel !== null && ambito != null;
  // La unidad por la que se piden las del nivel: el ámbito o, sin él, la raíz.
  const peticion = ambito ?? (nivel !== null ? (p.raiz ?? null) : null);
  const conBase = nivel !== null && peticion !== null;
  const locale = useLocale();

  // ── 1. El plan de peticiones por ámbito ────────────────────────────────────────────────
  // Un ámbito VIRTUAL no se manda nunca (sería un 400): se pide por las unidades reales que han
  // entrado en él. Uno real que ha GANADO unidades intermedias se pide además por cada una, y de
  // todas las respuestas se caen las piezas de las que ha PERDIDO. Sin reasignaciones, el plan es
  // la petición de siempre.
  const plan = useMemo<PlanPeticion>(
    () => (conAmbito ? planPeticionesAmbito(ambito, nivel, hierarchy, afectados, virtuales) : PLAN_SIN_AMBITO),
    [conAmbito, ambito, nivel, hierarchy, afectados, virtuales],
  );
  const ambitoVirtual = ambito != null && esVirtual(codigoOficial(ambito.codigo));
  // Los ancestros BASE de una pieza, que es como respondió el servidor: con ellos
  // `filtrarRespuesta` quita lo que cuelga de una unidad que salió del ámbito. Basta el padre
  // inmediato (profundidad k−1), que es el único intermedio en la práctica.
  const ancestrosBase = useMemo<(f: GeoFeature) => readonly Miembro[]>(() => {
    const nivelPadre = nivel !== null ? hierarchyBase.parentLevel(nivel) : null;
    return (f) => {
      const codigo = nivelPadre ? padreDe(f, nivelPadre) : null;
      return nivelPadre && codigo ? [{ nivel: nivelPadre, codigo: codigo.trim() }] : [];
    };
  }, [nivel, hierarchyBase, padreDe]);

  // Las unidades de `nivelPedido` bajo `ref`, con la clave que comparten el drill y el despliegue. Un
  // nivel con nombre se pide por su profundidad declarada (la de la jerarquía): el camino general
  // no sabe de nombres de nivel.
  const pedir = (nivelPedido: string, ref: AmbitoRef) =>
    consultaGeomNivel(nivelEnCable(nivelPedido, hierarchy), ref, cartografia);
  // La del propio ámbito (o la de la raíz), si es real, y una por cada unidad que ha ENTRADO (lista
  // vacía si no toca).
  const baseQ = useQuery({
    ...pedir(nivel ?? "", peticion ?? SIN_AMBITO),
    enabled: conBase && !ambitoVirtual && nivelEnCable(nivel ?? "", hierarchy) !== "",
  });
  // Un nivel que no cabe ni por padres (más de `VECES_TOPE_POR_PADRES` veces el tope bajo el ámbito: las
  // aldeas de la India, 649.707) no se queda en el aviso: se pinta por el encuadre (abajo, 1b).
  const porEncuadre = conBase && baseQ.error instanceof NivelDemasiadoGrandeError;
  // El nombre de la unidad en la que se está (o de la raíz): el de su `/api/ubicaciones` (con el
  // país, la misma petición que sus niveles en la jerarquía). Por el encuadre, de ella sale además el
  // área y el número de unidades del nivel (su lado: el recorte del bbox).
  const ambitoQ = useQuery({
    ...consultaUbicaciones(peticion ? tokenDeAmbito(peticion) : null, cartografia.fuente, locale),
    enabled: conBase && !ambitoVirtual && ((p.nombrarAmbito ?? true) || porEncuadre),
  });
  const porHijo = useQueries({ queries: plan.porHijo.map((ref) => pedir(nivel!, ref)) });
  // `useQueries` devuelve un array nuevo en cada render: el avance se sigue por `dataUpdatedAt`.
  const porHijoKey = porHijo.map((q) => q.dataUpdatedAt).join(",");
  const porHijoError = porHijo.find((q) => q.error)?.error ?? null;
  const delPlan = useMemo(
    () =>
      conBase
        ? geomDelPlan(plan, ambitoVirtual ? null : { ref: peticion, datos: baseQ.data }, porHijo.map((q) => q.data), ancestrosBase)
        : undefined,
    // porHijoKey captura el avance de las consultas por hijo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [conBase, peticion, plan, ambitoVirtual, baseQ.data, porHijoKey, ancestrosBase],
  );

  // ── 1b. Un nivel que no cabe ni por padres, por el ENCUADRE (fase 3, C9g) ────────────────
  // Lo que se pinta es el contorno del ámbito (la unidad misma: `/api/geom?ambito=<token>&nivel=<su
  // profundidad>`), para que haya mapa al que acercarse, y encima las unidades del nivel de la pantalla:
  // las del bbox del encuadre (`consultaGeomNivelEnEncuadre`: recortado al lado que el servidor sirve de
  // una vez y redondeado a la rejilla del nivel). El encuadre lo fija la navegación por zoom desde el zoom
  // del nivel (`planZoom`, `porBbox` = la vista); por debajo, ninguno y queda el aviso. Al moverse, las de
  // la pantalla anterior siguen pintadas hasta que llegan las nuevas. El contorno no lleva fila: las filas
  // son las de las unidades del nivel.
  const nivelDelAmbito = peticion ? nivelEnCable(peticion.nivel, hierarchy) : "";
  const fondoQ = useQuery({
    ...consultaGeomNivel(nivelDelAmbito, peticion ?? SIN_AMBITO, cartografia),
    enabled: porEncuadre && nivelDelAmbito !== "",
  });
  const profundidadNivel = nivel !== null ? profundidadDeNivel(nivelEnCable(nivel, hierarchy)) : null;
  const datosNivel = ambitoQ.data?.niveles.find((n) => n.clave === nivelEnCable(nivel ?? "", hierarchy));
  const consultaPantalla =
    porEncuadre && peticion && profundidadNivel !== null
      ? consultaGeomNivelEnEncuadre(profundidadNivel, peticion, cartografia, p.encuadre ?? null, datosNivel)
      : null;
  const pantallaQ = useQuery({
    ...(consultaPantalla ?? consultaGeomEnBbox(0, SIN_AMBITO, cartografia, null)),
    enabled: consultaPantalla !== null,
    // Lo de la pantalla anterior (del mismo nivel y ámbito: la clave sin el bbox) mientras llega la nueva.
    placeholderData: (previa: GeoFeatureCollection | undefined, consulta?: { queryKey: readonly unknown[] }) =>
      consulta && consultaPantalla && mismaCapa(consulta.queryKey, consultaPantalla.queryKey) ? previa : undefined,
  });
  const fondo = porEncuadre ? fondoQ.data : undefined;
  const deLaPantalla = consultaPantalla ? pantallaQ.data : undefined;
  const enEncuadre = useMemo<GeoFeatureCollection | undefined>(() => {
    if (!fondo || !deLaPantalla || deLaPantalla.features.length === 0) return fondo;
    return { ...fondo, features: [...fondo.features, ...deLaPantalla.features] };
  }, [fondo, deLaPantalla]);

  // ── 2. Las unidades efectivas del ámbito ───────────────────────────────────────────────
  // Las del servidor − las que el escenario saca de él + las que mete (pedidas en su origen), y
  // con el contorno de las que a su vez han perdido o ganado hijas. Conserva el envoltorio (y
  // `ambito`).
  const dentroDelAmbito = useMemo(() => (ambito ? destinoDentroDe(ambito, hierarchy) : () => true), [ambito, hierarchy]);
  const basePlan = useMemo(() => {
    if (!delPlan || nivel === null) return delPlan;
    const hijas = featuresHijosEfectivos(delPlan.features, nivel, dentroDelAmbito, movidos);
    const features = geomPadresEfectiva(hijas, nivel, movidos, servidas);
    return features === delPlan.features ? delPlan : { ...delPlan, features };
  }, [delPlan, nivel, dentroDelAmbito, movidos, servidas]);
  // Por el encuadre, el contorno del ámbito con las unidades de la pantalla encima (1b); sus filas, solo
  // las de esas unidades.
  const base = porEncuadre ? enEncuadre : basePlan;
  const filas = useMemo(
    () => itemsDesdeGeom(porEncuadre ? deLaPantalla?.features : base?.features),
    [porEncuadre, deLaPantalla, base],
  );
  const codigosBase = useMemo(() => new Set(base?.features.map((f) => f.properties.clave) ?? []), [base]);

  // ── 3. Las hijas desplegadas ───────────────────────────────────────────────────────────
  // Se piden por padre (un nivel entero de todo el mundo de una vez no lo quiere nadie). Del nivel
  // pedido solo cuentan las que están en la base: la frontera se recuerda por nivel y una unidad
  // desplegada en otro ámbito no tiene que aparecer en éste. El nivel de las hijas lo dice la
  // jerarquía.
  const despliegues = useMemo<DespliegueNivel[]>(() => {
    const out = [...desplieguesDeFuera];
    const nivelHijos = nivel !== null ? hierarchy.childLevel(nivel) : null;
    if (nivel !== null && nivelHijos) {
      for (const c of expandidas) {
        if (codigosBase.has(c)) out.push({ padre: { nivel, codigo: c }, nivelHijos, profundo: false });
      }
    }
    for (const e of profundas) {
      const deEsta = hierarchy.childLevel(e.nivel);
      if (deEsta) out.push({ padre: { nivel: e.nivel, codigo: e.codigo }, nivelHijos: deEsta, profundo: true });
    }
    return out;
  }, [desplieguesDeFuera, nivel, hierarchy, expandidas, codigosBase, profundas]);
  const hijasQ = useQueries({
    queries: despliegues.map((d) => ({
      ...pedir(d.nivelHijos, d.padre),
      // Una unidad VIRTUAL no existe en la BD: sus hijas son piezas movidas (`useMovidos`).
      enabled: !esVirtual(codigoOficial(d.padre.codigo)),
    })),
  });
  const hijasKey = hijasQ.map((q) => q.dataUpdatedAt).join(",");
  const hijas = useMemo<HijasDesplegadas>(() => {
    const childFeaturesByParent = new Map<string, GeoFeature[]>();
    const childItemsByParent = new Map<string, Fila[]>();
    const expandidasListas: string[] = [];
    const respuestas = new Map<string, GeoFeatureCollection>();
    despliegues.forEach((d, i) => {
      const fc = esVirtual(codigoOficial(d.padre.codigo)) ? COLECCION_VACIA : hijasQ[i]?.data;
      if (!fc) return;
      respuestas.set(d.padre.codigo, fc);
      // Hijas EFECTIVAS de la unidad desplegada (− salidas + entradas) y, como pueden ser a su vez
      // origen o destino de piezas más finas, con su contorno efectivo.
      const efectivas = featuresHijosEfectivos(fc.features, d.nivelHijos, destinoDentroDe(d.padre, hierarchy), movidos);
      const features = geomPadresEfectiva(efectivas, d.nivelHijos, movidos, servidas);
      if (features.length === 0) return;
      childFeaturesByParent.set(d.padre.codigo, features);
      childItemsByParent.set(d.padre.codigo, itemsDesdeGeom(features));
      if (!d.profundo) expandidasListas.push(d.padre.codigo);
    });
    return { childFeaturesByParent, childItemsByParent, expandidasListas, respuestas };
    // hijasKey captura el avance de las consultas (array nuevo cada render).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [despliegues, hijasKey, hierarchy, movidos, servidas]);

  // ── 4. La frontera de detalle ──────────────────────────────────────────────────────────
  // Base = las unidades del ámbito; hijas = las del nivel siguiente de cada una desplegada. Sin
  // padres que colapsar: el padre es el ámbito en el que ya se está. Las expansiones profundas
  // (una hija que se despliega a su vez) van encima, de arriba abajo; una cuyas hijas aún cargan
  // se omite (la hija sigue pintada como estaba).
  const frontera = useMemo(() => {
    if (nivel === null || !base || hijas.expandidasListas.length === 0) return null;
    const compuesta = componerFrontera({
      hierarchy,
      baseNivel: nivel,
      baseFeatures: base.features,
      baseItems: filas,
      childFeaturesByParent: hijas.childFeaturesByParent,
      childItemsByParent: hijas.childItemsByParent,
      parentFeatures: new Map(),
      parentItems: new Map(),
      expandidas: hijas.expandidasListas,
      colapsadas: [],
    });
    const expansiones: ExpansionProfunda<Fila>[] = [];
    for (const e of profundas) {
      const features = hijas.childFeaturesByParent.get(e.codigo);
      if (features) expansiones.push({ ...e, features, items: hijas.childItemsByParent.get(e.codigo) ?? [] });
    }
    return expansiones.length > 0 ? expandirDescendientes(compuesta, expansiones, hierarchy) : compuesta;
  }, [nivel, base, filas, hijas, profundas, hierarchy]);

  // ── 5. El resultado del nivel ──────────────────────────────────────────────────────────
  const geom = useMemo(
    () => (frontera && base ? { ...base, features: frontera.features } : base),
    [frontera, base],
  );
  const nombreAmbito = ambitoQ.data?.ambito?.nombre ?? null;
  const ambitoNombrado = useMemo<AmbitoDivision | null>(
    () => (activo && ambito && nombreAmbito !== null ? { codigo: ambito.codigo, nombre: nombreAmbito } : null),
    [activo, ambito, nombreAmbito],
  );
  const nivelPadre = nivel !== null ? hierarchy.parentLevel(nivel) : null;
  const padres = activo && nivelPadre !== null && ambito?.nivel === nivelPadre ? (p.contornoAmbito ?? null) : null;
  const error = activo ? ((baseQ.error ?? porHijoError ?? null) as Error | null) : null;
  return {
    activo,
    geom,
    items: activo ? (frontera ? frontera.items : filas) : SIN_FILAS,
    hijas,
    ambitoNombrado,
    padres,
    porEncuadre,
    // Ámbito virtual con la jerarquía (o el escenario del enlace) aún sin llegar: sin ellos la
    // virtual «no existe», su plan no pide nada y la unión es una colección vacía «ya cargada».
    // Con un error ya no se espera nada: no se queda «cargando» (fase 3, C2b-C7). El aviso de un nivel
    // que no cabe ni por padres (`NivelDemasiadoGrandeError`) se pinta por el encuadre: se espera a su
    // contorno y, con encuadre, a las primeras unidades de la pantalla (fase 3, C9g).
    cargando: porEncuadre
      ? (!fondo && !fondoQ.error) || (consultaPantalla !== null && !deLaPantalla && !pantallaQ.error)
      : activo && error === null && (!base || (ambitoVirtual && esperando)),
    error,
  };
}

/** Dos claves de la consulta por bbox del mismo nivel, ámbito y cartografía (todo menos el bbox). */
function mismaCapa(a: readonly unknown[], b: readonly unknown[]): boolean {
  return a.length === b.length && a.slice(0, -1).every((x, i) => x === b[i]);
}
