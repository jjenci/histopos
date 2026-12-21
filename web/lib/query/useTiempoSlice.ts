"use client";

// ─────────────────────────────────────────────────────────────────────────────
// Resolución CENTRAL del slice "tiempo varía" (Fase 6, paso 3). Las series (visores
// que fijan métrica·ámbito·escenario y varían el TIEMPO) compartían ~80 líneas de
// maquinaria: cargar todas las elecciones a nivel provincia + store, agregar el
// total nacional y las CCAA por elección, resolver un objeto (España/CCAA/provincia/
// municipio) en una elección dada (`getItem`), y las listas de opciones de objeto.
// Este hook la unifica; las Series por elecciones (`SeriesElectoral`, modos métrica/bloques)
// lo consumen. Reusa la caché de React Query (no recarga por panel).
// ─────────────────────────────────────────────────────────────────────────────

import { useCallback, useMemo } from "react";
import { useAppStore } from "@/lib/store";
import { useElecciones } from "@/lib/dominios/electoral/useElecciones";
import { nombrePais } from "@/lib/core/eleccion";
import { useCrossEleccionData } from "./useCrossEleccionData";
import { useUnidadesDeLaRaiz } from "./territorio/useUnidadesDeLaRaiz";
import { useHierarchy } from "./useHierarchy";
import { aggregateNacional } from "./aggregateNacional";
import { evaluateQuery } from "./evaluateQuery";
import { agregarEnSusPadres } from "@/lib/core/padres";
import { CODIGO_SUJETO_AMBITO, etiquetaSujeto, resolverSujeto, sujetoDeClave } from "@/lib/core/sujeto";
import { useSujetos } from "./useSujetos";
import type { QueryDef } from "@/lib/store/types";
import type { Eleccion } from "@/lib/types";
import type { Fila } from "@/lib/core/fila";
import { useLocale } from "@/lib/i18n/navegacion";
import { t } from "@/lib/i18n";
import { compararTexto } from "@/lib/i18n/formato";
import type { ResultadoAmbito } from "@/lib/dominios/electoral/tipos";
import { useEleccionVista } from "@/lib/dominios/electoral/useEleccionVista";

export interface TiempoObjeto {
  codigo: string;
  nombre: string;
}

export interface TiempoSliceOpts {
  /** Si se da, el agregado nacional (España) suma solo las provincias que pasan esta
   *  query en cada elección. Las CCAA/provincias/municipios no se filtran. */
  filtroNacional?: QueryDef | null;
}

export interface TiempoSlice {
  /** Elecciones ordenadas por fecha ascendente. */
  sorted: Eleccion[];
  allIds: string[];
  loading: boolean;
  /**
   * Resuelve un objeto en una elección concreta: el total (el sujeto «ámbito», `CODIGO_SUJETO_AMBITO`:
   * España, o el país de una elección de fuera), una CCAA, una provincia, el
   * municipio seleccionado, o —por su clave de sujeto (`g:<id>`, `f:<id>`)— un grupo o
   * una fusión del usuario, agregados sobre las provincias de esa elección. Un agregado solo
   * lleva el bloque electoral si lo agrega su dominio: se lee con `esResultado`.
   */
  getItem: (eleccionId: string, codigo: string) => Fila | null;
  /** Grupos y fusiones ofrecidos como objeto, con su clave de sujeto y su etiqueta. */
  sujetoOpts: TiempoObjeto[];
  /** Nombre legible de un objeto, buscado en cualquier elección cargada. */
  nombreDe: (codigo: string) => string;
  /** Opciones de objeto para los selectores (de la elección más reciente con datos). */
  comunidadOpts: TiempoObjeto[];
  provinciaOpts: TiempoObjeto[];
  /** Municipio seleccionado en el mapa, ofrecido como objeto extra (o null). */
  muniOpt: TiempoObjeto | null;
  /** Provincias que pasan `filtroNacional` en la elección activa (null sin filtro). */
  provFiltradas: { pasan: number; total: number } | null;
}

/** La base de la serie en España: las provincias, sin ámbito (identidad estable). */
const PROVINCIA_SIN_AMBITO = { nivel: "provincia" as const, provincia: null };

export function useTiempoSlice(opts: TiempoSliceOpts = {}): TiempoSlice {
  const locale = useLocale();
  const filtroNacional = opts.filtroNacional ?? null;
  const selectedCodigo = useAppStore((s) => s.selectedCodigo);
  const eleccionActiva = useEleccionVista();
  const raizNombre = useAppStore((s) => s.hierarchy.raiz?.nombre);
  // La raíz seleccionada en el mapa (España, por su clave) es el total: no es un objeto aparte.
  const claveRaiz = useAppStore((s) => s.hierarchy.raiz?.codigo.trim()) ?? null;
  const { elecciones } = useElecciones();

  // Elecciones ordenadas por fecha ascendente.
  const sorted = useMemo(
    () => [...elecciones].sort((a, b) => a.fecha.localeCompare(b.fecha)),
    [elecciones],
  );
  const allIds = useMemo(() => sorted.map((e) => e.id), [sorted]);

  // Datos a nivel provincia (España + provincias + CCAA), independientes del nivel
  // activo del mapa; y datos al nivel del store (para un municipio seleccionado).
  // Por circunscripciones (una elección de fuera, tarea 12) la base no son las provincias
  // españolas sino las circunscripciones de cada elección, emparejadas por entidad: se
  // piden al nivel de la vista, y «el total» es el del país de la elección.
  const enCircunscripciones = useAppStore((s) => s.nivel) === "circunscripcion";
  const paisFuera = useAppStore((s) => s.eleccionActiva?.pais) ?? null;
  const nombreRaiz = enCircunscripciones && paisFuera ? nombrePais(paisFuera, locale) : raizNombre;
  const { ctx: provCtx, loading: provLoading } = useCrossEleccionData(
    allIds,
    enCircunscripciones ? undefined : PROVINCIA_SIN_AMBITO,
  );
  const { ctx: storeCtx, loading: storeLoading } = useCrossEleccionData(allIds);
  const loading = provLoading || storeLoading;

  // Agregado nacional por elección. Si hay `filtroNacional`, suma solo las provincias
  // que pasan la query en esa elección (el resto de objetos no se filtran). Es el total: su clave, la
  // del sujeto «ámbito» (neutra; hasta la fase 3, C9a, la de España en la escalera).
  const nacionalPorEleccion = useMemo(() => {
    const m = new Map<string, ResultadoAmbito>();
    for (const id of allIds) {
      let provs = [...(provCtx.get(id)?.values() ?? [])];
      if (filtroNacional) provs = evaluateQuery(provs, filtroNacional, provCtx);
      const agg = aggregateNacional(provs, { codigo: CODIGO_SUJETO_AMBITO, nombre: nombreRaiz }, locale);
      if (agg) m.set(id, agg);
    }
    return m;
  }, [allIds, provCtx, filtroNacional, nombreRaiz, locale]);

  // Agregados por CCAA y elección (jerarquía oficial, Fase 4 paso 3): suma de sus
  // provincias vía la `agregar()` del núcleo, por la jerarquía EFECTIVA (el adaptador de la base
  // provincial del módulo electoral, fase 3, C5b: sin lista propia de comunidades). Clave externa =
  // la de cada comunidad (`id:N`, fase 3, C5a); su nombre, el de `/api/ubicaciones` de la raíz.
  const { hierarchy } = useHierarchy();
  const { nivel: nivelBajoRaiz, unidades: bajoLaRaiz, nombreDe: nombreBajoRaiz } = useUnidadesDeLaRaiz();
  const ccaaPorEleccion = useMemo(() => {
    const m = new Map<string, Map<string, ResultadoAmbito>>();
    // Las comunidades son de España: con circunscripciones de fuera no agrupan nada.
    if (!nivelBajoRaiz || bajoLaRaiz.length === 0 || enCircunscripciones) return m;
    for (const id of allIds) {
      const provs = [...(provCtx.get(id)?.values() ?? [])];
      if (provs.length > 0) {
        m.set(id, agregarEnSusPadres(provs, hierarchy, { nivelPadre: nivelBajoRaiz, nombreDe: nombreBajoRaiz }));
      }
    }
    return m;
  }, [allIds, provCtx, hierarchy, nivelBajoRaiz, bajoLaRaiz, nombreBajoRaiz, enCircunscripciones]);

  // Grupos y fusiones del usuario: se resuelven por elección con las MISMAS funciones
  // que los componen en Tabla e Inspector, sobre las provincias de esa elección (y lo
  // cargado al nivel del store, para miembros que no sean provincias). Sus miembros se
  // buscan a nivel provincia, que es la base que siempre está.
  const { ctx: ctxSujetos, sujetos } = useSujetos();
  const ctxProv = useMemo(() => ({ ...ctxSujetos, nivel: "provincia" }), [ctxSujetos]);
  const itemsDeEleccion = useCallback(
    (eleccionId: string): ResultadoAmbito[] => {
      const porCodigo = new Map<string, ResultadoAmbito>();
      for (const it of provCtx.get(eleccionId)?.values() ?? []) porCodigo.set(it.clave, it);
      for (const it of storeCtx.get(eleccionId)?.values() ?? []) if (!porCodigo.has(it.clave)) porCodigo.set(it.clave, it);
      return [...porCodigo.values()];
    },
    [provCtx, storeCtx],
  );

  const getItem = useCallback(
    (eleccionId: string, codigo: string): Fila | null => {
      if (codigo === CODIGO_SUJETO_AMBITO) return nacionalPorEleccion.get(eleccionId) ?? null;
      const sujeto = sujetoDeClave(codigo);
      if (sujeto && (sujeto.tipo === "grupo" || sujeto.tipo === "fusion")) {
        return resolverSujeto(sujeto, itemsDeEleccion(eleccionId), ctxProv);
      }
      const ca = ccaaPorEleccion.get(eleccionId)?.get(codigo);
      if (ca) return ca;
      return provCtx.get(eleccionId)?.get(codigo) ?? storeCtx.get(eleccionId)?.get(codigo) ?? null;
    },
    [nacionalPorEleccion, ccaaPorEleccion, provCtx, storeCtx, itemsDeEleccion, ctxProv],
  );

  const sujetoOpts = useMemo<TiempoObjeto[]>(
    () =>
      sujetos
        .filter((s) => s.tipo === "grupo" || s.tipo === "fusion")
        .map((s) => ({
          codigo: s.tipo === "grupo" ? `g:${s.id}` : `f:${(s as { id: string }).id}`,
          nombre: etiquetaSujeto(s, ctxSujetos, [], locale).nombre,
        })),
    [sujetos, ctxSujetos, locale],
  );

  // Opciones de CCAA para el selector (de la elección más reciente con datos).
  const comunidadOpts = useMemo(() => {
    for (let i = sorted.length - 1; i >= 0; i--) {
      const m = ccaaPorEleccion.get(sorted[i].id);
      if (m && m.size) {
        return [...m.values()]
          .map((it) => ({ codigo: it.clave, nombre: it.nombre }))
          .sort((a, b) => compararTexto(a.nombre, b.nombre, locale));
      }
    }
    return [];
  }, [sorted, ccaaPorEleccion, locale]);

  // Opciones de objeto: España + provincias (de la elección más reciente con datos).
  const provinciaOpts = useMemo(() => {
    for (let i = sorted.length - 1; i >= 0; i--) {
      const m = provCtx.get(sorted[i].id);
      if (m && m.size) {
        return [...m.values()]
          .map((it) => ({ codigo: it.clave, nombre: it.nombre }))
          .sort((a, b) => compararTexto(a.nombre, b.nombre, locale));
      }
    }
    return [];
  }, [sorted, provCtx, locale]);

  // Si hay un municipio seleccionado en el mapa, ofrecerlo como objeto extra.
  // (Sin useMemo: lo memoiza el React Compiler; evita preserve-manual-memoization.)
  const muniOpt = ((): TiempoObjeto | null => {
    if (!selectedCodigo || selectedCodigo === claveRaiz) return null;
    if (provinciaOpts.some((p) => p.codigo === selectedCodigo)) return null;
    for (const id of allIds) {
      const it = storeCtx.get(id)?.get(selectedCodigo);
      if (it) return { codigo: selectedCodigo, nombre: t("datos.tiempo.municipio", { nombre: it.nombre }, locale) };
    }
    return null;
  })();

  // Nombre de un objeto (buscado en cualquier elección cargada).
  const nombreDe = useCallback(
    (codigo: string): string => {
      if (codigo === CODIGO_SUJETO_AMBITO) return nombreRaiz ?? t("workbench.fichas.espana", undefined, locale);
      const sujeto = sujetoDeClave(codigo);
      if (sujeto && (sujeto.tipo === "grupo" || sujeto.tipo === "fusion")) {
        return etiquetaSujeto(sujeto, ctxSujetos, [], locale).nombre;
      }
      for (const id of allIds) {
        const it = getItem(id, codigo);
        if (it) return it.nombre;
      }
      return codigo;
    },
    [allIds, getItem, nombreRaiz, ctxSujetos, locale],
  );

  // Provincias que pasan el filtro en la elección activa (para la UI del filtro).
  const provFiltradas = useMemo(() => {
    if (!filtroNacional) return null;
    const items = [...(provCtx.get(eleccionActiva)?.values() ?? [])];
    return { pasan: evaluateQuery(items, filtroNacional, provCtx).length, total: items.length };
  }, [filtroNacional, provCtx, eleccionActiva]);

  return { sorted, allIds, loading, getItem, nombreDe, comunidadOpts, provinciaOpts, muniOpt, sujetoOpts, provFiltradas };
}
