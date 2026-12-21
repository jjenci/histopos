"use client";

// Punto ÚNICO de resolución del dato activo: del `DatoActivo` del gestor a los
// `IndicadorReq` que hay que cargar y al enriquecedor que los pega a los items.
//
// Antes esto estaba replicado cuatro veces —`useTerritoryData`, `MapCanvas`,
// `InspectorPanel` y el panel de Grupos— y las cuatro copias no coincidían:
//
//   · el mapa usaba `indicadoresDeMetricas` (SIN los indicadores de peso) mientras
//     los agregadores usaban `indicadoresConPeso`, así que pedían claves de caché
//     distintas para el mismo dato;
//   · `useTerritoryData` era el único que NO inyectaba el año de la vista mundial,
//     de modo que el agregado nacional podía venir de otro periodo que la coropleta.
//
// Aquí hay una sola respuesta, y las dos invariantes se cumplen siempre.

import { useMemo } from "react";
import { useAppStore } from "@/lib/store";
import type { DatoActivo, QueryMetric } from "@/lib/store/types";
import type { Fila } from "@/lib/core/fila";
import {
  enriquecerConIndicadores,
  SIN_DATOS_FUERA,
  useEscaleraDeLaVista,
  useNivelDatoActivo,
  useOverridesIndicador,
} from "@/lib/query/useIndicadorData";
import { useDatoCombinado, type ResumenCombinacion } from "@/lib/query/useDatoCombinado";
import { claveDato, indicadoresConPeso, type IndicadorReq } from "@/lib/query/evaluateQuery";
import { useCatalogoSiHace } from "@/lib/query/useIndicadores";
import { esRanura, periodoComunFormula } from "@/lib/core/formula";
import type { IndicadorDisponible } from "@/lib/types";
import { indicadoresRelacionados } from "@/lib/core/relaciones";
import { claveEfectiva, partirClaveEfectiva } from "@/lib/core/claveIndicador";
import type { FlagsLicencia } from "@/lib/core/licencias";
import { tramasDeItems, type PatronFuente } from "@/lib/core/fuentes";
import { metricaCoropleta } from "@/lib/core/datoActivo";
import type { ResolucionFuente } from "@/lib/core/resolucionFuente";

export interface OpcionesDatoActivo {
  /** Métricas EXTRA del llamante (el Inspector pide además los campos de su vista). */
  extra?: QueryMetric[];
  /**
   * Pide el dato además al nivel de las PIEZAS con que se componen agregados (el de la base de
   * composición de la raíz, `nivelBaseDeLaRaiz`: la raíz por defecto del Inspector, los padres que el
   * escenario recompone). `null` = no se pide nada. Hasta la fase 3 (C6b) era `conNivelProvincia`,
   * con el nivel escrito; es la misma vía que `nivelOtro`.
   */
  nivelPiezas?: string | null;
  /**
   * Pide el dato además a OTRO nivel cualquiera (el de las ubicaciones inferiores de
   * la enfocada, p. ej.). `null` = no se pide nada. La caché de React Query comparte la
   * petición si coincide con la de otra superficie.
   */
  nivelOtro?: string | null;
  /**
   * Añade los indicadores que el solver de relaciones necesita para despejar. Solo el
   * Inspector: es la superficie donde se edita, y mostrar el PIB per cápita debe bastar
   * para poder editarlo (el PIB y la población se cargan detrás).
   */
  relacionados?: boolean;
}

/** Lo que necesita una ficha de procedencia, sin recomponerlo a mano. */
export interface ReqProcedenciaDato {
  codigo: string;
  variante?: Record<string, string>;
  dimensiones?: Record<string, string>;
  periodo?: string;
  fuente?: string;
  dataset?: string;
}

export interface DatoActivoResuelto {
  /**
   * La métrica que el mapa pinta como coropleta, o `null`: sin dato, o una medida que pintan
   * las lentes (el resultado electoral, `lib/core/datoActivo.ts`), que no pide indicadores.
   */
  metrica: QueryMetric | null;
  /** Peticiones ya completas (variante + periodo + edición + PESO). Memoizadas. */
  reqs: IndicadorReq[];
  loading: boolean;
  /** Enriquece items del NIVEL ACTIVO con el indicador (aplica overrides del escenario). */
  enriquecer: <T extends Fila>(items: readonly T[]) => T[];
  /** Enriquece items al nivel `nivelPiezas` (sin él, solo las ediciones del escenario). */
  enriquecerPiezas: <T extends Fila>(items: readonly T[]) => T[];
  /** Enriquece items al nivel `nivelOtro` (identidad si no se pidió). */
  enriquecerOtro: <T extends Fila>(items: readonly T[]) => T[];
  /**
   * Enriquece las filas de los miembros de otro nivel de la vista (`useFilasDeFuera`, fase 4, D6b) con
   * su dato, el que viene en la misma petición del nivel de la vista (`IndicadorData.fuera`). Es lo que
   * suman los grupos con esos miembros en todas las superficies.
   */
  enriquecerFuera: <T extends Fila>(items: readonly T[]) => T[];
  /** Lo que pide una ficha de fuente para el dato activo; `null` si no es indicador. */
  reqProcedencia: ReqProcedenciaDato | null;
  /** Con varias fuentes: los territorios de cada fuente no primaria, con su trama. */
  tramasDe: (items: readonly Fila[]) => { id: string; patron: PatronFuente; codigos: string[] }[];
  /**
   * Periodo que se está MOSTRANDO de cada indicador al nivel activo (el pedido o el
   * que el servidor resolvió). Es el que lleva una edición hecha mirando esto.
   */
  periodoByCodigo: Map<string, string | null>;
  /** El periodo mostrado de un indicador (`null` si aún no se sabe). */
  periodoDe: (codigo: string) => string | null;
  /**
   * `source_id` que sirvió cada clave (y cada ranura de fórmula) al nivel activo: es
   * la fuente que la traza de una fórmula atribuye a cada operando.
   */
  fuenteResueltaByCodigo: Map<string, string | null>;
  /**
   * Licencia efectiva de la fuente que sirve el dato activo, si NO es permisiva del
   * todo (Bloque 5); `null` = permisiva o no aplica. Es lo que apaga «Completar» y
   * avisa en el Gestor.
   */
  licenciaActiva: FlagsLicencia | null;
  /**
   * Con varias fuentes: la lista con el estado y lo que aportó cada una al nivel
   * activo. `null` = una sola fuente, como siempre.
   */
  combinacion: ResumenCombinacion | null;
  /**
   * `source_id` que sirvió de verdad el dato activo (la usada de la resolución, que
   * puede sustituir a la preferida). Es la primaria cuando se eligió «automático», y
   * la que se materializa al añadir otra.
   */
  fuenteResuelta: string | null;
  /**
   * Qué fuente sirve el dato activo en el año que se mira: la usada, la preferida,
   * si hay sustitución y qué otras lo tienen. `null` si no es un indicador o si no
   * se ha fijado año (entonces se sirve el último de la fuente de defecto).
   */
  resolucionActiva: ResolucionFuente | null;
  /** El periodo que se está sirviendo del dato activo (`null` si aún no se sabe). */
  periodoActivo: string | null;
}

/**
 * `reqs` sale memoizada de aquí a propósito: `useIndicadorData` documenta que su
 * llamante debe memoizarla porque su identidad gobierna la recarga, y ese contrato
 * era implícito en cada copia.
 */
export function useDatoActivo(opts: OpcionesDatoActivo = {}): DatoActivoResuelto {
  const dato = useAppStore((s) => s.dato);
  const { extra, nivelPiezas = null, relacionados = false, nivelOtro = null } = opts;

  const { metrica: metricaBase, dimensiones } = dato;
  const metrica = useMemo(
    () => metricaDelDato({ metrica: metricaBase, dimensiones }),
    [metricaBase, dimensiones],
  );
  const extraKey = JSON.stringify(extra ?? []);

  // El dato activo manda sobre variante/periodo/edición. Las métricas EXTRA del
  // llamante conservan las suyas, salvo que pidan el mismo indicador que el activo:
  // ahí gana el gestor, porque `useIndicadorData` solo admite una variante por
  // indicador en pantalla y si no la colisión se resolvería "por la última".
  // Con una FÓRMULA en el mapa y la cinta en «el más reciente», cada operando se
  // pediría en su último año (PIB 2031 frente a población 2022): se fija el último año
  // en el que todos tienen dato. Una fórmula en `extra` o en la Tabla hace lo mismo
  // con el suyo (`periodosDeFormulas`).
  const hayFormula = metrica?.kind === "formula" || (extra ?? []).some((m) => m.kind === "formula");
  const fichas = useCatalogoSiHace(hayFormula);
  // El nivel del DATO (el de un nivel servido es su `nivelDato`, fase 3 C2b): pregunta al catálogo.
  const nivel = useNivelDatoActivo();
  // Los niveles de los que un operando que no se publica a ese nivel toma sus años (`aniosComunes`).
  const escalera = useEscaleraDeLaVista();
  const periodoCinta = useMemo(
    () => dato.periodo ?? (metrica?.kind === "formula" ? periodoComunFormula(metrica.formula, fichas, nivel, escalera) : null),
    [dato.periodo, metrica, fichas, nivel, escalera],
  );

  const reqs = useMemo(() => {
    const metricas: QueryMetric[] = [
      ...(metrica ? [aplicarDato(metrica, dato)] : []),
      ...(extra ?? []),
    ];
    if (metricas.length === 0) return [];
    const base = completarPeriodosFormula(
      indicadoresConPeso(metricas, periodoCinta ?? undefined),
      metricas, fichas, nivel, escalera,
    );
    if (relacionados) {
      const presentes = new Set(base.map((r) => claveDato(r)));
      for (const clave of indicadoresRelacionados([...presentes].filter((c) => !esRanura(c)))) {
        if (presentes.has(clave)) continue;
        const { codigo, dimensiones } = partirClaveEfectiva(clave);
        base.push({ codigo, ...(dimensiones ? { dimensiones } : {}), periodo: periodoCinta ?? undefined });
      }
    }
    if (!metrica || metrica.kind !== "indicador") return base;
    // Deduplica por clave EFECTIVA dejando delante la petición del gestor: la
    // densidad y la población que pondera otro dato son el mismo código y dos
    // peticiones distintas. Las ranuras de una fórmula van aparte (`claveDato`).
    const activa = claveEfectiva(metrica.codigo, dato.dimensiones);
    const vistos = new Set<string>();
    const out: IndicadorReq[] = [];
    for (const r of base) {
      const clave = claveDato(r);
      if (vistos.has(clave)) continue;
      vistos.add(clave);
      out.push(clave === activa ? { ...r, ...reqDe(dato, metrica.codigo) } : r);
    }
    return out;
    // `dato` entero y `extraKey` gobiernan la identidad; el resto se deriva.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dato, metrica, extraKey, relacionados, periodoCinta, fichas, nivel, escalera]);

  const reqsPiezas = useMemo(() => (nivelPiezas ? reqs : []), [nivelPiezas, reqs]);
  const reqsOtro = useMemo(() => (nivelOtro ? reqs : []), [nivelOtro, reqs]);

  // Las tres pasan por `useDatoCombinado`: con varias fuentes, un agregado se construye con sus
  // piezas YA combinadas, igual que la coropleta.
  const {
    byCodigo, procedenciaByCodigo, licenciasByCodigo, periodoByCodigo, fuentesByCodigo,
    fuenteResueltaByCodigo, resolucionByCodigo, combinacion, loading, fuera = SIN_DATOS_FUERA,
  } = useDatoCombinado(reqs);
  const {
    byCodigo: piezasByCodigo, procedenciaByCodigo: piezasProc, licenciasByCodigo: piezasLic,
    periodoByCodigo: piezasPeriodo, fuentesByCodigo: piezasFuentes,
  } = useDatoCombinado(reqsPiezas, nivelPiezas ?? undefined);
  const {
    byCodigo: otroByCodigo, procedenciaByCodigo: otroProc, licenciasByCodigo: otroLic,
    periodoByCodigo: otroPeriodo, fuentesByCodigo: otroFuentes,
  } = useDatoCombinado(reqsOtro, nivelOtro ?? undefined);
  const overrides = useOverridesIndicador();

  const enriquecer = useMemo(
    () => <T extends Fila>(items: readonly T[]) =>
      enriquecerConIndicadores(
        items, byCodigo, overrides, procedenciaByCodigo, licenciasByCodigo, periodoByCodigo, fuentesByCodigo,
      ),
    [byCodigo, overrides, procedenciaByCodigo, licenciasByCodigo, periodoByCodigo, fuentesByCodigo],
  );
  // Sin `nivelPiezas` no hay valores que pegar, pero sí las ediciones del escenario (como siempre).
  const enriquecerPiezas = useMemo(
    () => <T extends Fila>(items: readonly T[]) =>
      enriquecerConIndicadores(items, piezasByCodigo, overrides, piezasProc, piezasLic, piezasPeriodo, piezasFuentes),
    [piezasByCodigo, overrides, piezasProc, piezasLic, piezasPeriodo, piezasFuentes],
  );

  const enriquecerOtro = useMemo(
    () => <T extends Fila>(items: readonly T[]): T[] =>
      nivelOtro
        ? enriquecerConIndicadores(items, otroByCodigo, overrides, otroProc, otroLic, otroPeriodo, otroFuentes)
        : (items as T[]),
    [nivelOtro, otroByCodigo, overrides, otroProc, otroLic, otroPeriodo, otroFuentes],
  );

  const enriquecerFuera = useMemo(
    () => <T extends Fila>(items: readonly T[]): T[] =>
      items.length === 0
        ? (items as T[])
        : enriquecerConIndicadores(items, fuera.byCodigo, overrides, fuera.procedenciaByCodigo, fuera.licenciasByCodigo, fuera.periodoByCodigo),
    [fuera, overrides],
  );

  const periodoDe = useMemo(
    () => (codigo: string) => periodoByCodigo.get(codigo) ?? null,
    [periodoByCodigo],
  );

  const claveActiva =
    metrica?.kind === "indicador" ? claveEfectiva(metrica.codigo, dato.dimensiones) : null;
  const resolucionActiva = claveActiva ? (resolucionByCodigo.get(claveActiva) ?? null) : null;
  // De una fórmula se está mirando el año de la cinta (o el último común).
  const periodoActivo = claveActiva
    ? (periodoByCodigo.get(claveActiva) ?? null)
    : metrica?.kind === "formula" ? periodoCinta : null;

  // Lleva la PREFERENCIA del Gestor, no la fuente resuelta: `/api/procedencia`
  // aplica la misma regla que los valores (`resolverConsulta`), así que la ficha y
  // los créditos describen la edición que sirve el año sin que nadie tenga que
  // pasársela — y vale igual para el periodo de la B de una comparación.
  const reqProcedencia = useMemo<ReqProcedenciaDato | null>(
    () => (metrica?.kind === "indicador" ? reqDe(dato, metrica.codigo) : null),
    [dato, metrica],
  );

  // Con varias fuentes, `licenciasByCodigo` ya trae la combinada de las que APORTAN
  // (`combinarDatos`): es lo que apaga «Completar» si alguna no es derivable.
  const tramasDe = useMemo(
    () => (items: readonly Fila[]) =>
      combinacion
        ? tramasDeItems(items, combinacion.clave, combinacion.fuentes.map((f) => f.id))
        : [],
    [combinacion],
  );

  const licenciaActiva = useMemo(
    () =>
      metrica?.kind === "indicador"
        ? (licenciasByCodigo.get(claveEfectiva(metrica.codigo, dato.dimensiones)) ?? null)
        : null,
    [metrica, dato.dimensiones, licenciasByCodigo],
  );

  const fuenteResuelta =
    metrica?.kind === "indicador"
      ? (fuenteResueltaByCodigo?.get(claveEfectiva(metrica.codigo, dato.dimensiones)) ?? null)
      : null;

  return {
    metrica,
    reqs,
    loading,
    enriquecer,
    enriquecerPiezas,
    enriquecerOtro,
    enriquecerFuera,
    reqProcedencia,
    tramasDe,
    periodoByCodigo,
    periodoDe,
    fuenteResueltaByCodigo: fuenteResueltaByCodigo ?? SIN_FUENTES,
    licenciaActiva,
    combinacion,
    fuenteResuelta,
    resolucionActiva,
    periodoActivo,
  };
}

/**
 * Da a cada ranura de fórmula SIN periodo el último año común de su fórmula. Solo
 * hace falta cuando la cinta no fija año: con año, `conPeriodoCinta` ya lo puso.
 * Pura; la comparten el mapa (aquí) y la Tabla (`useSlice`).
 */
export function completarPeriodosFormula(
  reqs: IndicadorReq[],
  metricas: readonly QueryMetric[],
  fichas: readonly IndicadorDisponible[],
  nivel: string,
  escalera: readonly string[] | null,
): IndicadorReq[] {
  if (!reqs.some((r) => r.slot && !r.periodo)) return reqs;
  const porFormula = new Map<string, string | null>();
  for (const m of metricas) {
    if (m.kind === "formula" && !porFormula.has(m.formula.id)) {
      porFormula.set(m.formula.id, periodoComunFormula(m.formula, fichas, nivel, escalera));
    }
  }
  return reqs.map((r) => {
    if (!r.slot || r.periodo || !r.formulaId) return r;
    const p = porFormula.get(r.formulaId);
    return p ? { ...r, periodo: p } : r;
  });
}

const SIN_FUENTES = new Map<string, string | null>();

/** La petición del dato activo para un indicador: recorte + edición del gestor. */
export function reqDe(dato: DatoActivo, codigo: string): ReqProcedenciaDato {
  return {
    codigo,
    ...(dato.variante ? { variante: dato.variante } : {}),
    ...(dato.dimensiones && Object.keys(dato.dimensiones).length > 0
      ? { dimensiones: dato.dimensiones }
      : {}),
    ...(dato.periodo ? { periodo: dato.periodo } : {}),
    // La EDICIÓN fijada manda sobre el dataset (el servidor aplica el mismo orden).
    ...(dato.vintage.modo === "fijado"
      ? { fuente: dato.vintage.sourceId }
      : dato.dataset
        ? { dataset: dato.dataset }
        : {}),
  };
}

/**
 * La métrica activa CON su expresión. El gestor guarda la expresión aparte
 * (`dato.dimensiones`), pero los valores se indexan por la clave efectiva
 * (`pib#normalizacion=per_capita,…`): quien lea un valor con la métrica pelada
 * busca `pib`, no lo encuentra y pinta el mapa en blanco. Todo el que resuelva
 * valores del dato activo tiene que usar esta, no `dato.metrica`.
 *
 * Es la métrica de la COROPLETA: `null` sin dato y con una medida que pintan las lentes (el
 * resultado electoral), que el mapa pinta por su lente (`metricaCoropleta`).
 */
export function metricaDelDato(
  dato: Pick<DatoActivo, "metrica" | "dimensiones">,
): QueryMetric | null {
  return conExpresion(metricaCoropleta(dato.metrica), dato.dimensiones);
}

/**
 * La medida `m` con la expresión `dimensiones` del dato, si es un indicador y hay expresión; si
 * no, la misma. Es la de cualquier medida del dato, también la que pintan las lentes (la medida
 * que mira la vista del punto único, `Vista.medidas`).
 */
export function conExpresion(
  m: QueryMetric | null,
  dimensiones: DatoActivo["dimensiones"],
): QueryMetric | null {
  if (!m || m.kind !== "indicador") return m;
  if (!dimensiones || Object.keys(dimensiones).length === 0) return m;
  return { ...m, dimensiones };
}

/** Vuelca el recorte y la edición del gestor sobre la métrica activa. */
function aplicarDato(metrica: QueryMetric, dato: DatoActivo): QueryMetric {
  if (metrica.kind !== "indicador") return metrica;
  return { ...metrica, ...reqDe(dato, metrica.codigo) };
}

/**
 * Color propio de la coropleta del dato activo: el que el usuario le dio al dato, o el del
 * partido si la métrica es por-partido (% partido, votos, escaños). `null` = la rampa por
 * defecto del tema (`--seq-*`). Con color, la coropleta es la rampa de un tono de ese color
 * (`rampaDeColor` en `lib/map/rampas.ts`).
 */
export function colorDelDato(
  metrica: QueryMetric | null,
  color: string | undefined,
  partidos: { sigla: string; color: string }[],
): string | null {
  if (!metrica) return null;
  if (color) return color;
  const sigla = (metrica as { sigla?: string }).sigla;
  if (sigla) return partidos.find((p) => p.sigla === sigla)?.color ?? null;
  return null;
}
