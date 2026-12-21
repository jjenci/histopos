"use client";

// ─────────────────────────────────────────────────────────────────────────────
// LA COORDENADA B, RESUELTA (Bloque 3). Dada la comparación activa, produce las
// filas (`Fila[]`) de la B al mismo nivel que la A, para que el segundo mapa (y
// después tabla y export) los pinte con la MISMA geometría.
//
// Cubre los ejes que comparten geometría con la A:
// - tiempo · otro periodo de un DOMINIO (otra elección; `eleccionDeB`) → `useCrossEleccionData`, que ya
//   carga otra elección al nivel activo (provincia, o municipio acotado al drill) con la misma caché que A.
// - tiempo · otro PERIODO del dato → `useIndicadorData` con el periodo cambiado en las mismas
//   peticiones del dato activo (indicador + peso), y `enriquecerConIndicadores` sobre
//   los items de A DESPOJADOS de su indicador: si no, una ubicación sin dato en B
//   heredaría en silencio el valor de A.
// - fuente · otra FUENTE    → igual que el periodo: las mismas peticiones, con la
//   fuente del dato activo cambiada y el periodo que RESOLVIÓ la A (si no, cada fuente
//   enseñaría «su último año» y la diferencia mezclaría años). La A es la primaria sola.
// - escenario · otra SIMULACIÓN → la misma operación del módulo electoral que la A
//   (`operacionSimulacion`, pura) sobre las provincias reales, con la misma cadena de
//   versiones (`useVersionesResueltas`).
//
// Las reasignaciones del escenario valen para la B igual que para la A (son del
// escenario, no de la elección): la base de la simulación se ajusta con `useBaseSimulacion`
// —en la de otra elección, con los movidos pedidos para ESA elección— y en «Real» se
// re-reparten las provincias que cambian (`simulacionAjustada`).
//
// El eje UBICACIÓN no está aquí: es otra geometría, y lo resuelve `useTerritoryDataDe`.
//
// Los agregados (CCAA, nación) se rehacen con las MISMAS funciones que usa
// `useTerritoryData` para la A (`agregarEnSusPadres` del módulo electoral, por la jerarquía
// efectiva, y `aggregateNacional`), y las fusiones se aplican con `fusionarUbicaciones`, como
// hace `useAmbitoSlice`.
// ─────────────────────────────────────────────────────────────────────────────

import { useMemo } from "react";
import { useAppStore } from "@/lib/store";
import { useTerritoryData } from "./useTerritoryData";
import { useCrossEleccionData } from "./useCrossEleccionData";
import { useIndicadorData, enriquecerConIndicadores, useOverridesIndicador } from "./useIndicadorData";
import { useDatoActivo } from "./useDatoActivo";
import { useVersionesResueltas } from "./useVersionesResueltas";
import { baseAfectada, operacionSimulacion, simulacionAjustada } from "@/lib/dominios/electoral/simulacion";
import { useBaseSimulacion } from "@/lib/dominios/electoral/useSimulacion";
import { useHierarchy } from "./useHierarchy";
import { useUnidadesDeLaRaiz } from "./territorio/useUnidadesDeLaRaiz";
import { aggregateNacional } from "./aggregateNacional";
import { nivelBaseDeLaRaiz } from "@/lib/core/raiz";
import { esVirtual } from "@/lib/core/ambito";
import type { Hierarchy } from "@/lib/core/hierarchy";
import { agregarEnSusPadres } from "@/lib/core/padres";
import { claveEfectiva } from "@/lib/core/claveIndicador";
import { fusionarUbicaciones } from "@/lib/core/fusion";
import { esBDeDominio, type Comparison } from "@/lib/core/compare";
import { eleccionDeB } from "@/lib/dominios/electoral/comparacion";
import { tierDeResultado } from "@/lib/dominios/electoral/resultado";
import type { FuenteElegida } from "@/lib/store/types";
import { conPeriodoCinta, type IndicadorReq } from "./evaluateQuery";
import { reqActivaDe } from "./useDatoCombinado";
import { motivoSinDato, sustituidaPorOtra } from "@/lib/core/fuentes";
import { reqsDeFuentes } from "./useFuentesExtra";
import type { UbicacionFusionada, RaizDesc } from "@/lib/types";
import { EditorValores, celdaDe, celdasDeFila, claveDeRanura, conValores, type Fila } from "@/lib/core/fila";
import { useLocale } from "@/lib/i18n/navegacion";
import { t } from "@/lib/i18n";

const SIN_ITEMS: Fila[] = [];

export interface ItemsB {
  /** Hay una comparación activa que este hook sabe resolver. */
  activo: boolean;
  /** Los items de la B al nivel activo (vacío si no hay comparación o aún carga). */
  itemsB: Fila[];
  loading: boolean;
  /** Se pidió una B y no hay NADA que enseñar (periodo sin dato, nivel sin resultados…). */
  sinDato: boolean;
  /**
   * Por qué no hay B, cuando se sabe: la fuente B no llega al año de la A («no cubre
   * 2023»: el servidor sirvió otra, que no se acepta como B) o aún no se sabe el
   * periodo de la A («esperando el periodo de la fuente principal»).
   */
  motivo?: string;
}

/**
 * Las comunidades (el primer nivel bajo la raíz) para `itemsAlNivel`: la jerarquía EFECTIVA (quién
 * cuelga de quién), su nivel y su nombre (fase 3, C5b: ya no hay lista propia, `/api/ccaa`).
 */
export interface PadresAlNivel {
  hierarchy: Hierarchy;
  nivel: string | null;
  nombreDe: (codigo: string) => string | undefined;
}

/**
 * Lleva unos items a NIVEL PROVINCIA al nivel que se está mirando: CCAA como agregado de
 * sus provincias (por la jerarquía efectiva), nación como agregado de todas; en el resto se
 * devuelven tal cual (a nivel provincia son ellos mismos; a municipio ya vienen al nivel
 * pedido). Es la misma escalera que `useTerritoryData` aplica a la A.
 */
export function itemsAlNivel<T extends Fila>(
  items: T[],
  nivel: string,
  padres: PadresAlNivel,
  raiz?: Pick<RaizDesc, "codigo" | "nombre" | "nivelComoUnidad"> | null,
): T[] {
  if (padres.nivel !== null && nivel === padres.nivel) {
    return [...agregarEnSusPadres(items, padres.hierarchy, { nivelPadre: nivel, nombreDe: padres.nombreDe }).values()];
  }
  // La vista de la raíz como una sola unidad (la nación): su agregado, por su clave, la de su fila en
  // la A (España, fase 3, C9a). Su nivel lo dice la jerarquía, no un literal.
  if (raiz?.nivelComoUnidad != null && nivel === raiz.nivelComoUnidad) {
    const agg = aggregateNacional(items, raiz);
    return agg ? [agg] : [];
  }
  return items;
}

/**
 * Recorta la B a las ubicaciones que enseña la A. La B de «otra elección» y de «otra
 * simulación» sale de TODAS las provincias, pero la A obedece al ámbito: dentro de
 * Andalucía, la diferencia de la barra era Andalucía contra España entera, y la escala
 * de color se hacía con las 52 provincias.
 *
 * Si no casa NINGUNA, la B no está al nivel de la A (provincias contra secciones):
 * no hay comparación que hacer y se devuelve vacío, que se rotula «sin dato».
 */
export function alAmbitoDeA<T extends Fila>(itemsB: T[], itemsA: readonly Fila[]): T[] {
  if (itemsA.length === 0) return itemsB;
  const codigosA = new Set(itemsA.map((it) => it.clave));
  return itemsB.filter((it) => codigosA.has(it.clave));
}

/**
 * Quita a los items de A el indicador que traen, para que la B parta de cero: lo que
 * no tenga dato en B se queda SIN dato, no con el de A. El resultado electoral se
 * conserva (en el eje periodo no cambia).
 */
export function sinIndicadores(items: readonly Fila[]): Fila[] {
  return items.map((it) => {
    // De cada celda solo se queda su licencia (como antes, cuando se quitaban las columnas del
    // valor, la procedencia, la fuente y lo que publica cada fuente).
    const editor = EditorValores.de(it);
    for (const [clave] of celdasDeFila(it)) {
      editor.cambiar(clave, { v: null, origen: undefined, fuente: undefined, porFuente: undefined });
    }
    return editor.cambiado ? conValores({ ...it }, editor.valores()) : it;
  });
}

function conFusiones<T extends Fila>(
  items: T[],
  fusiones: UbicacionFusionada[],
  visibles: boolean,
): T[] {
  if (!visibles || fusiones.length === 0) return items;
  return fusionarUbicaciones({ features: [], items }, fusiones).items;
}

/**
 * Las peticiones de la B de «otra fuente»: las de la A, con la del dato activo pedida a
 * `fuente` en el `periodo` de la A. Sin periodo todavía, ninguna (se espera). Pura.
 */
export function reqsDeFuenteB(
  reqs: IndicadorReq[],
  activa: { clave: string; req: IndicadorReq } | null,
  fuente: FuenteElegida,
  periodo: string | null,
): IndicadorReq[] {
  if (!activa) return [];
  const [p] = reqsDeFuentes(activa.req, [fuente], periodo);
  if (!p) return [];
  return reqs.map((r) => (r === activa.req ? p.req : r));
}

export function useItemsB(cmp: Comparison | null): ItemsB {
  const locale = useLocale();
  const nivel = useAppStore((s) => s.nivel);
  const raiz = useAppStore((s) => s.hierarchy.raiz);
  const fusiones = useAppStore((s) => s.fusiones);
  const fusionesVisibles = useAppStore((s) => s.fusionesVisibles);
  const { itemsBase, filasNivel, loading: loadingA } = useTerritoryData();
  const { afectados, hierarchy } = useHierarchy();
  // Las filas REALES de la base (las circunscripciones: las provincias), con las VIRTUALES (su fila,
  // sin bloque electoral), para que la B las resuelva contra su circunscripción como la A: es de ella
  // de donde les sale el bloque (`filasNivel`, fase 3, C6b; antes `provItemsEf`).
  const nivelBase = nivelBaseDeLaRaiz(hierarchy);
  const provItems = nivelBase ? filasNivel(nivelBase, { real: true }) : SIN_ITEMS;
  // Las comunidades se componen de las provincias por la jerarquía y con el nombre de
  // `/api/ubicaciones`: mientras no llega, ninguna (una sin nombre no se compone).
  const { nivel: nivelBajoRaiz, nombreDe: nombreBajoRaiz } = useUnidadesDeLaRaiz();
  const padres = useMemo<PadresAlNivel>(
    () => ({ hierarchy, nivel: nivelBajoRaiz, nombreDe: nombreBajoRaiz }),
    [hierarchy, nivelBajoRaiz, nombreBajoRaiz],
  );

  const b = cmp?.b ?? null;
  // El eje tiempo es otro periodo (fase 5, P8c1): de un dominio —otra elección, con su vuelta y su
  // tier en la medida que se lee— o de la medida activa (otro periodo del indicador).
  const bEleccion = useMemo(() => eleccionDeB(b), [b]);
  const eleccionB = bEleccion?.eleccionId ?? null;
  const periodoB = b && "periodo" in b && !esBDeDominio(b) ? b.periodo : null;
  const versionB = b && "versionId" in b ? b.versionId : null;
  const fuenteB = b && "fuente" in b ? b.fuente : null;

  // ── tiempo · otra elección ────────────────────────────────────────────────
  const idsB = useMemo(() => (eleccionB ? [eleccionB] : []), [eleccionB]);
  // Por circunscripciones (una elección de fuera), la B lleva su vuelta y su tier: la
  // 2.ª vuelta francesa contra la 1.ª, o el tier de lista contra el de distrito. Sin
  // decirlos, la 1.ª vuelta y el tier de la A. En España no se pasa nada.
  const tierA = useAppStore((s) => tierDeResultado(s.resultado));
  const optsB = useMemo(
    () =>
      nivel === "circunscripcion" && bEleccion
        ? { vuelta: bEleccion.vuelta ?? 1, tier: bEleccion.tier ?? tierA }
        : undefined,
    [nivel, bEleccion, tierA],
  );
  const { ctx: ctxB, loading: loadingEleccion } = useCrossEleccionData(idsB, optsB);
  // La baseline de ESA elección con las reasignaciones, y sus municipios movidos (pedidos
  // en su origen con los resultados de B): sin ellos, la B diría que Treviño sigue en
  // Burgos mientras la A lo pinta en Álava. Solo si la baseline tiene algo que ajustar
  // (el mismo criterio que la de la A: provincias afectadas, virtuales o secciones).
  const hayProvinciasAfectadas = baseAfectada(afectados, hierarchy, nivelBase);
  const baselineEleccionB = useBaseSimulacion(eleccionB !== null && hayProvinciasAfectadas, {
    eleccionId: eleccionB,
  });

  // ── tiempo · otro periodo ─────────────────────────────────────────────────
  // Las MISMAS peticiones que resuelven la A (indicador + peso + edición), con el
  // periodo cambiado: así la B se pide con el mismo recorte y la misma edición.
  const { reqs, metrica, periodoDe, loading: loadingDatoA } = useDatoActivo();
  const dato = useAppStore((s) => s.dato);
  const activaFuenteB = useMemo(() => (fuenteB ? reqActivaDe(dato, reqs) : null), [fuenteB, dato, reqs]);
  // ── fuente · otra fuente ──────────────────────────────────────────────────
  // Misma vía que el periodo: las peticiones de la A con la fuente cambiada.
  const reqsB = useMemo(() => {
    // Un operando de fórmula con periodo FIJADO no se mueve (el 2008 de un rebase).
    if (periodoB) return reqs.map((r) => conPeriodoCinta(r, periodoB));
    if (fuenteB) {
      // El MISMO periodo que pide la A (el año de la línea temporal); en automático,
      // el que le sirvieron.
      const activa = activaFuenteB;
      const periodo = activa ? (activa.req.periodo ?? periodoDe(activa.clave)) : null;
      return reqsDeFuenteB(reqs, activa, fuenteB, periodo);
    }
    return [];
  }, [reqs, periodoB, fuenteB, activaFuenteB, periodoDe]);
  const {
    byCodigo, procedenciaByCodigo, licenciasByCodigo, periodoByCodigo: periodoB_ByCodigo,
    resolucionByCodigo: resolucionB, loading: loadingPeriodo,
  } = useIndicadorData(reqsB);
  // La B de fuente NO admite la sustitución del servidor: si la fuente B no llega a
  // ese año y el servidor sirvió otra, eso no es «lo que dice B».
  const resFuenteB = useMemo(
    () => (activaFuenteB ? (resolucionB.get(activaFuenteB.clave) ?? null) : null),
    [activaFuenteB, resolucionB],
  );
  const fuenteBSustituida = useMemo(
    () => fuenteB !== null && sustituidaPorOtra(resFuenteB),
    [fuenteB, resFuenteB],
  );
  // Sin periodo de la A (automático y la A sin responder) no se puede pedir la B.
  const esperandoA = fuenteB !== null && reqsB.length === 0 && !loadingA && !loadingDatoA;
  // La B de «otro periodo» también obedece al escenario: una edición hecha en ESE
  // periodo se ve en su mapa (antes se pasaba `undefined` y la B era siempre real).
  const overrides = useOverridesIndicador();

  // ── escenario · otra simulación ───────────────────────────────────────────
  const { versionsById, globalVersion } = useVersionesResueltas();
  const baseline = useBaseSimulacion(versionB !== null);

  const itemsB = useMemo<Fila[]>(() => {
    if (!b) return SIN_ITEMS;
    if (eleccionB) {
      const porCodigo = ctxB.get(eleccionB);
      if (!porCodigo) return SIN_ITEMS;
      let deB: Fila[] = [...porCodigo.values()];
      if (nivel === "municipio") {
        // Los municipios que entran en el ámbito vienen de su origen; `alAmbitoDeA` se
        // queda luego con los que pinta la A (y suelta los que salieron).
        const movidosB = baselineEleccionB.movidos.items;
        if (movidosB.size > 0) {
          deB = [...deB.filter((it) => !movidosB.has(it.clave)), ...movidosB.values()];
        }
      } else if (baselineEleccionB.cambiadas.size > 0 && baselineEleccionB.data) {
        // Provincias de B: los resultados oficiales, re-repartidos donde la reasignación
        // cambia la circunscripción (las demás conservan su reparto). Las virtuales no
        // vienen en los resultados de B: van con su fila (identidad, sin bloque), que se
        // resuelve contra la circunscripción inyectada y sale con el bloque que le da.
        const yaEnB = new Set(deB.map((it) => it.clave));
        const virtualesB = provItems.filter((it) => esVirtual(it.clave) && !yaEnB.has(it.clave));
        if (virtualesB.length > 0) deB = [...deB, ...virtualesB];
        deB = simulacionAjustada(null, baselineEleccionB.data.circunscripciones, deB, [], afectados, baselineEleccionB.cambiadas, nivelBase ?? "");
      }
      return conFusiones(
        alAmbitoDeA(itemsAlNivel(deB, nivel, padres, raiz), itemsBase),
        fusiones,
        fusionesVisibles,
      );
    }
    if (periodoB || fuenteB) {
      if (byCodigo.size === 0 || fuenteBSustituida) return SIN_ITEMS;
      return conFusiones(
        enriquecerConIndicadores(
          sinIndicadores(itemsBase), byCodigo, overrides, procedenciaByCodigo, licenciasByCodigo,
          periodoB_ByCodigo,
        ),
        fusiones,
        fusionesVisibles,
      );
    }
    if (versionB) {
      // Municipios y secciones no tienen aquí su base real (la A los resuelve con el
      // escenario activo dentro de `useTerritoryData`): se rotula «sin dato».
      if (nivel !== "provincia" && nivel !== padres.nivel && nivel !== raiz?.nivelComoUnidad) return SIN_ITEMS;
      const version = versionB === "real" ? globalVersion : (versionsById.get(versionB) ?? null);
      const provB = simulacionAjustada(
        operacionSimulacion(version, versionsById),
        baseline.data?.circunscripciones ?? [],
        // El escenario se resuelve sobre cada provincia: la real con su resultado, la virtual
        // con su fila, a la que el bloque se lo da su circunscripción de la base.
        [...provItems],
        baseline.data?.partidos ?? [],
        afectados,
        baseline.cambiadas,
        nivelBase ?? "",
      );
      return conFusiones(
        alAmbitoDeA(itemsAlNivel(provB, nivel, padres, raiz), itemsBase),
        fusiones,
        fusionesVisibles,
      );
    }
    return SIN_ITEMS;
  }, [
    b, eleccionB, periodoB, fuenteB, fuenteBSustituida, versionB, ctxB, byCodigo, procedenciaByCodigo, licenciasByCodigo, periodoB_ByCodigo,
    overrides, itemsBase, provItems,
    nivel, padres, raiz, fusiones, fusionesVisibles, versionsById, globalVersion, baseline.data,
    baseline.cambiadas, baselineEleccionB, afectados, nivelBase,
  ]);

  const activo = eleccionB !== null || periodoB !== null || fuenteB !== null || versionB !== null;
  const loading =
    activo &&
    (loadingA ||
      (eleccionB !== null && (loadingEleccion || (hayProvinciasAfectadas && !baselineEleccionB.movidos.listo))) ||
      ((periodoB !== null || fuenteB !== null) && (loadingPeriodo || (reqsB.length === 0 && !esperandoA))) ||
      (versionB !== null && baseline.isLoading));

  // «Sin dato»: se pidió una B y, ya cargada, no hay nada que pintar. En el eje periodo
  // se mira además que el propio indicador activo traiga algún valor (el peso puede
  // venir aunque la serie no cubra ese año).
  const sinDato =
    activo &&
    !loading &&
    (itemsB.length === 0 ||
      ((periodoB !== null || fuenteB !== null) &&
        metrica?.kind === "indicador" &&
        !itemsB.some(
          (it) => (celdaDe(it, claveDeRanura(claveEfectiva(metrica.codigo, metrica.dimensiones)))?.v ?? null) !== null,
        )));

  const motivo = esperandoA
    ? t("datos.combinacion.esperandoPeriodo", undefined, locale)
    : fuenteB !== null && sinDato && (fuenteBSustituida || resFuenteB?.sinDato)
      ? motivoSinDato(resFuenteB, locale)
      : undefined;

  return { activo, itemsB, loading, sinDato, ...(motivo ? { motivo } : {}) };
}
