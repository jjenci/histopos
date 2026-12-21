"use client";

// ─────────────────────────────────────────────────────────────────────────────
// Resolución CENTRAL del slice (Fase 6, paso 1). Un único hook que, dada la lista
// de métricas que una proyección necesita, produce la tabla resuelta sobre el eje
// Ámbito (territorios de la coordenada activa) + el `CrossContext` de las elecciones
// referenciadas. Elimina el `useTerritoryData` + `useCrossEleccionData` +
// `getMetricValue`/`resolveExpr` repetido en cada visor y reusa la caché de React
// Query (no recarga por proyección). Las proyecciones presentacionales lo consumen.
// ─────────────────────────────────────────────────────────────────────────────

import { useMemo } from "react";
import { useTerritoryData } from "./useTerritoryData";
import { useCrossEleccionData } from "./useCrossEleccionData";
import {
  useIndicadorData, enriquecerConIndicadores, SIN_DATOS_FUERA, useEscaleraDeLaVista, useNivelDatoActivo, useOverridesIndicador,
} from "./useIndicadorData";
import { useFilasDeFuera } from "./territorio/miembrosDeFuera";
import { useDatoCombinado } from "./useDatoCombinado";
import { useSavedMetrics } from "./useSavedMetrics";
import { completarPeriodosFormula, reqDe } from "./useDatoActivo";
import { claveEfectiva } from "@/lib/core/claveIndicador";
import { eleccionesDeMetricas, indicadoresConPeso, type CrossContext } from "./evaluateQuery";
import { baseMetricsOf, type MetricExpr, type MetricRegistry } from "@/lib/core/expr";
import { proyectarAmbito, type FilaAmbito } from "@/lib/core/projection";
import { fusionarUbicaciones } from "@/lib/core/fusion";
import {
  itemMundo,
  NIVEL_MUNDO,
  resolverSujeto,
  sujetoDeCodigo,
  type CtxSujetos,
  type Sujeto,
} from "@/lib/core/sujeto";
import { publicaEnNivel } from "@/lib/core/serie";
import { useIndicadores } from "./useIndicadores";
import { useSujetos } from "./useSujetos";
import { useAppStore } from "@/lib/store";
import type { Fila } from "@/lib/core/fila";
import { useLocale } from "@/lib/i18n/navegacion";

export interface AmbitoSlice {
  /** Tabla resuelta: una fila por territorio, valores alineados a `metricas`. */
  rows: FilaAmbito[];
  /**
   * Filas de los sujetos AGREGADOS (total del ámbito y grupos visibles), aparte de
   * `rows` para que el visor las fije donde quiera. Las fusiones visibles ya van en
   * `rows` como una ubicación más. Vacío si no se pidió `conSujetos`.
   */
  filasSujetos: FilaAmbito[];
  /** Territorios crudos de la coordenada activa (por si el visor necesita más). */
  items: Fila[];
  /** Los items enriquecidos SIN fusionar: la base con la que se resuelven los sujetos y sus miembros. */
  itemsBase: Fila[];
  /**
   * La base con que se resuelven los GRUPOS: `itemsBase` más las filas de sus miembros de otro nivel con
   * su dato (fase 4, D6b; la misma lista si no hay ninguno).
   */
  itemsGrupos: Fila[];
  /** Contexto con el que se resolvieron los sujetos (grupos, fusiones, jerarquía, nivel). */
  ctxSujetos: CtxSujetos;
  ctx: CrossContext;
  registry: MetricRegistry;
  /** Periodo mostrado de cada indicador (el que lleva una edición hecha aquí). */
  periodoByCodigo: Map<string, string | null>;
  /** `source_id` que sirvió cada clave o ranura (la traza de una fórmula). */
  fuenteResueltaByCodigo: Map<string, string | null>;
  loading: boolean;
}

/**
 * Slice "ámbito varía": territorios del coord activo (nivel/elección) ya proyectados
 * a filas sobre `metricas`, con el `ctx` cross-elección de las métricas temporales
 * referenciadas cargado automáticamente. `metricas` debe venir memoizada por el
 * llamante (su identidad gobierna la recarga del `ctx` y la reproyección).
 */
export function useAmbitoSlice(
  metricas: MetricExpr[],
  opts: { conSujetos?: boolean } = {},
): AmbitoSlice {
  const locale = useLocale();
  const { itemsBase, loading: dataLoading } = useTerritoryData();
  const { registry } = useSavedMetrics();
  const { ctx: ctxSujetos, sujetos } = useSujetos();
  const conSujetos = opts.conSujetos ?? false;

  const baseMetrics = useMemo(
    () => metricas.flatMap((m) => baseMetricsOf(m, registry)),
    [metricas, registry],
  );
  const refElecciones = useMemo(() => eleccionesDeMetricas(baseMetrics), [baseMetrics]);
  const { ctx, loading: crossLoading } = useCrossEleccionData(refElecciones);

  // Indicadores no electorales referenciados → enriquecen los items por ubicación.
  //
  // El TIEMPO lo manda el dato activo: una columna de indicador sin periodo propio
  // se pide en el periodo que el usuario tiene en la cinta, y el indicador activo
  // además con su recorte y su edición (`reqDe`), igual que el mapa. Antes las
  // peticiones iban sin periodo y la Tabla enseñaba el más reciente que hubiera
  // (una proyección a 2031 mientras el mapa pintaba 2020), y una edición hecha aquí
  // se guardaba bajo ese otro periodo.
  const dato = useAppStore((s) => s.dato);
  // El nivel del DATO (el de un nivel servido es su `nivelDato`, fase 3 C2b): pregunta al catálogo.
  const nivel = useNivelDatoActivo();
  const escalera = useEscaleraDeLaVista();
  const { indicadores: fichas } = useIndicadores();
  const reqIndicadores = useMemo(() => {
    // El activo es código + EXPRESIÓN: una columna con otra expresión del mismo
    // código (PIB total junto al per cápita del mapa) es otro dato y conserva la suya.
    const activo =
      dato.metrica?.kind === "indicador"
        ? claveEfectiva(dato.metrica.codigo, dato.dimensiones)
        : null;
    // Con sus PESOS, como el mapa y el Inspector: sin ellos, las filas agregadas
    // (Total, grupos, fusiones) de un per cápita o una tasa caían a media simple y la
    // Tabla daba otra cifra que el Inspector para lo mismo.
    const reqs = indicadoresConPeso(baseMetrics).map((r) => {
      const base = r.periodo || !dato.periodo ? r : { ...r, periodo: dato.periodo };
      return !r.slot && claveEfectiva(r.codigo, r.dimensiones) === activo
        ? { ...base, ...reqDe(dato, r.codigo) }
        : base;
    });
    // Una columna FÓRMULA con la cinta en «el más reciente»: sus operandos, en el
    // último año común (como en el mapa), no cada uno en el suyo.
    return completarPeriodosFormula(reqs, baseMetrics, fichas, nivel, escalera);
  }, [baseMetrics, dato, fichas, nivel, escalera]);
  // Combinado como en el mapa (`useDatoCombinado`): sin esto, la Tabla enseñaba solo
  // la primaria mientras el mapa pintaba la lista entera de fuentes.
  const {
    byCodigo, procedenciaByCodigo, licenciasByCodigo, periodoByCodigo, fuentesByCodigo, fuenteResueltaByCodigo,
    loading: indLoading, fuera = SIN_DATOS_FUERA,
  } = useDatoCombinado(reqIndicadores);
  const overrides = useOverridesIndicador();

  // Las columnas que también existen para el MUNDO (nivel `mundo`, sin geometría)
  // traen una fila «Mundo» entre los sujetos: es el único sitio donde la Tabla puede
  // enseñar un precio internacional, que no es de ninguna fila del mapa.
  const reqMundo = useMemo(
    () =>
      conSujetos
        ? reqIndicadores.filter((r) => publicaEnNivel(fichas.find((f) => f.codigo === r.codigo), NIVEL_MUNDO))
        : [],
    [conSujetos, reqIndicadores, fichas],
  );
  const mundo = useIndicadorData(reqMundo, NIVEL_MUNDO);
  // Se parte de los items SIN fusionar y se fusiona AQUÍ, después de enriquecer con las
  // métricas de estas vistas (que no son las del dato activo). Es la MISMA función pura
  // que usa el mapa —no una segunda implementación—, de modo que la fila de una fusión
  // en la Tabla y su ficha en el Inspector no pueden divergir en las reglas; solo
  // agregan los indicadores que cada superficie ha cargado de verdad.
  const fusiones = useAppStore((s) => s.fusiones);
  const fusionesVisibles = useAppStore((s) => s.fusionesVisibles);
  const itemsEnriqBase = useMemo(
    () =>
      enriquecerConIndicadores(
        itemsBase,
        byCodigo,
        overrides,
        procedenciaByCodigo,
        licenciasByCodigo,
        periodoByCodigo,
        fuentesByCodigo,
      ),
    [itemsBase, byCodigo, overrides, procedenciaByCodigo, licenciasByCodigo, periodoByCodigo, fuentesByCodigo],
  );
  const itemsEnriq = useMemo(() => {
    if (!fusionesVisibles || fusiones.length === 0) return itemsEnriqBase;
    return fusionarUbicaciones({ features: [], items: itemsEnriqBase }, fusiones, {
      reparto: ctxSujetos.reparto,
    }).items;
  }, [itemsEnriqBase, fusiones, fusionesVisibles, ctxSujetos.reparto]);

  // Cada fila sabe de qué es (una fusión visible es una fila más, pero se edita como
  // agregado): lo que permite a la Tabla enrutar la edición sin mirar prefijos.
  const rows = useMemo(
    () =>
      proyectarAmbito(itemsEnriq, metricas, { registry, ctx }).map((r) => ({
        ...r,
        sujeto: sujetoDeCodigo(r.clave),
      })),
    [itemsEnriq, metricas, registry, ctx],
  );

  // Los miembros de otro nivel de los grupos (fase 4, D6b), con el dato de estas columnas: vienen en las
  // mismas peticiones del nivel de la vista (`IndicadorData.fuera`). Solo cuentan para los GRUPOS: el
  // total del ámbito es el de sus ubicaciones.
  const filasFuera = useFilasDeFuera();
  const baseGrupos = useMemo(() => {
    if (filasFuera.length === 0) return itemsEnriqBase;
    const conDato = enriquecerConIndicadores(
      filasFuera, fuera.byCodigo, overrides, fuera.procedenciaByCodigo, fuera.licenciasByCodigo, fuera.periodoByCodigo,
    );
    return [...itemsEnriqBase, ...conDato];
  }, [filasFuera, itemsEnriqBase, fuera, overrides]);

  // Los sujetos agregados se resuelven sobre la base SIN fusionar (un grupo que
  // contenga un miembro fusionado debe encontrarlo), con las MISMAS funciones que
  // componen esos agregados en el Inspector.
  const filasSujetos = useMemo(() => {
    if (!conSujetos) return [];
    const out: FilaAmbito[] = [];
    for (const s of sujetos) {
      if (s.tipo !== "ambito" && s.tipo !== "grupo") continue;
      const item = resolverSujeto(s, s.tipo === "grupo" ? baseGrupos : itemsEnriqBase, ctxSujetos);
      if (!item) continue;
      const [fila] = proyectarAmbito([item], metricas, { registry, ctx });
      out.push({ ...fila, sujeto: s });
    }
    if (reqMundo.length > 0 && mundo.byCodigo.size > 0) {
      const [item] = enriquecerConIndicadores(
        [itemMundo(locale)], mundo.byCodigo, undefined, mundo.procedenciaByCodigo, mundo.licenciasByCodigo,
        mundo.periodoByCodigo,
      );
      const [fila] = proyectarAmbito([item], metricas, { registry, ctx });
      out.push({ ...fila, sujeto: { tipo: "mundo" } });
    }
    return out;
  }, [
    conSujetos, sujetos, itemsEnriqBase, baseGrupos, ctxSujetos, metricas, registry, ctx, reqMundo, locale,
    mundo.byCodigo, mundo.procedenciaByCodigo, mundo.licenciasByCodigo, mundo.periodoByCodigo,
  ]);

  return {
    rows, filasSujetos, items: itemsEnriq, itemsBase: itemsEnriqBase, itemsGrupos: baseGrupos, ctxSujetos, ctx, registry,
    periodoByCodigo,
    fuenteResueltaByCodigo: fuenteResueltaByCodigo ?? SIN_FUENTES,
    loading: dataLoading || crossLoading || indLoading || mundo.loading,
  };
}

const SIN_FUENTES = new Map<string, string | null>();

/** Re-export para que los visores que consumen el slice no importen el núcleo aparte. */
export type { Sujeto };
