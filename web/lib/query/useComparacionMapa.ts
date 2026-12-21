"use client";

// ─────────────────────────────────────────────────────────────────────────────
// TODO lo que el lienzo necesita saber de la comparación activa, en un solo sitio:
// la B resuelta (`useItemsB`), la escala común, los colores del espejo, los nombres
// de A y B, la Δ del total y el rótulo. `MapCanvas` queda como adaptador fino.
// ─────────────────────────────────────────────────────────────────────────────

import { etiquetaVuelta, tiersDe, vueltasDe } from "@/lib/core/eleccion";
import { etiquetaTier } from "@/lib/dominios/electoral/rotulos";
import { useCallback, useMemo } from "react";
import { useAppStore } from "@/lib/store";
import { useItemsB } from "./useItemsB";
import { useFuentesComparables } from "./useFuentesComparables";
import { useElecciones } from "@/lib/dominios/electoral/useElecciones";
import { useIndicadores } from "./useIndicadores";
import { aggregateNacional } from "./aggregateNacional";
import { CODIGO_SUJETO_AMBITO } from "@/lib/core/sujeto";
import { computeGradientColors, getMetricValue, type CrossContext } from "./evaluateQuery";
import {
  deltaAgregado,
  escalaComun,
  rotuloComparacion,
  type Comparison,
  type CompareResult,
  type NombresComparacion,
  type ValorDe,
} from "@/lib/core/compare";
import { escalaDe, getDescriptor, type MetricTipo } from "@/lib/core/metrics";
import { pintaPorLente } from "@/lib/core/datoActivo";
import { nombreMetrica } from "@/lib/core/nombreMetrica";
import type { QueryMetric } from "@/lib/store/types";
import type { Fila } from "@/lib/core/fila";
import { useTokensMapa } from "@/lib/map/tokensMapa";
import type { DominioRobusto } from "@/lib/map/rampas";
import { useLocale } from "@/lib/i18n/navegacion";
import { t } from "@/lib/i18n";
import { etiquetaCatalogo } from "@/lib/i18n/catalogo";
import { rotuloGuardado } from "@/lib/store/rotulos";
import { useEleccionVista } from "@/lib/dominios/electoral/useEleccionVista";
import { eleccionDeB } from "@/lib/dominios/electoral/comparacion";
import { tierDeResultado, vueltaDeResultado } from "@/lib/dominios/electoral/resultado";

const SIN_ITEMS: readonly Fila[] = [];

export interface ComparacionMapa {
  comparacion: Comparison | null;
  /** Hay comparación y el lienzo sabe pintarla (la B se resuelve). */
  comparando: boolean;
  itemsB: readonly Fila[];
  loading: boolean;
  sinDato: boolean;
  /** Por qué no hay B, si se sabe (ver `ItemsB.motivo`). */
  motivoSinDato?: string;
  /** Escala común de la coropleta, o `null` si no hay gradiente que compartir. */
  dominio: [number, number] | null;
  /** La misma escala con su mediana y lo que queda fuera de ella, para la leyenda. Con un Δ,
   *  la divergente (`DominioDivergente`: centro 0 y semiancho comunes a A y B). */
  escala: DominioRobusto | null;
  /** Colores del espejo (coropleta de la B con la escala común); `null` = lens base. */
  coloresOverrideB: Array<{ clave: string; color: string }> | null;
  nombres: NombresComparacion;
  tipo: MetricTipo;
  delta: CompareResult | null;
  rotulo: string;
  /**
   * Lee el valor comparado de un item: la métrica de la coropleta o, si el mapa lo pinta una
   * lente, el de su medida (el ganador, con el resultado electoral). Sin dato, nada.
   */
  valorDe: ValorDe;
  /** El valor de la B para un código, o `null` si la B no lo tiene. */
  valorBDe: (codigo: string) => number | string | null;
}

/**
 * La B del eje UBICACIÓN, que no resuelve `useItemsB` (es otra geometría): la trae el
 * lienzo, que ya tiene el pipeline de la coordenada (`useTerritoryDataDe`), con los
 * nombres de los dos ámbitos para el rótulo.
 */
export interface UbicacionB {
  items: readonly Fila[];
  loading: boolean;
  nombreA: string;
  nombreB: string;
}

export function useComparacionMapa(args: {
  itemsA: readonly Fila[];
  metrica: QueryMetric | null;
  crossCtx: CrossContext;
  /** Color propio de la coropleta (`colorDelDato`); `null` = la rampa por defecto del tema. */
  color: string | null;
  ubicacion?: UbicacionB | null;
}): ComparacionMapa {
  const locale = useLocale();
  const { itemsA, metrica, crossCtx, color, ubicacion = null } = args;
  const tokens = useTokensMapa();
  const comparacion = useAppStore((s) => s.comparacion);
  const dato = useAppStore((s) => s.dato);
  const eleccionId = useEleccionVista();
  // Por circunscripciones (una elección de fuera), A y B pueden ser la MISMA elección en
  // dos vueltas o dos tiers: el rótulo los dice, o los dos mapas se llamarían igual.
  const enCircunscripciones = useAppStore((s) => s.nivel) === "circunscripcion";
  const vueltaA = useAppStore((s) => vueltaDeResultado(s.resultado));
  const tierA = useAppStore((s) => tierDeResultado(s.resultado));
  const simVersions = useAppStore((s) => s.simVersions);
  const activeVersionId = useAppStore((s) => s.activeVersionId);
  const comparables = useFuentesComparables();
  const raizNombre = useAppStore((s) => s.hierarchy.raiz?.nombre);
  const { elecciones } = useElecciones();
  const { indicadores } = useIndicadores();
  const porB = useItemsB(comparacion);
  const esUbicacion = comparacion?.eje === "ubicacion";
  const activo = esUbicacion ? ubicacion !== null : porB.activo;
  const itemsB = esUbicacion ? (ubicacion?.items ?? SIN_ITEMS) : porB.itemsB;
  const loading = esUbicacion ? (ubicacion?.loading ?? false) : porB.loading;
  const sinDato = esUbicacion ? activo && !loading && itemsB.length === 0 : porB.sinDato;
  const motivoSinDato = esUbicacion ? undefined : porB.motivo;

  const comparando = comparacion !== null && activo;
  const tipo: MetricTipo = metrica ? getDescriptor(metrica).tipo : "texto";
  // Sin coropleta, lo que se compara es lo que pinta la lente: el valor de la medida de lente
  // (el resultado electoral vale su ganador). Sin dato no hay nada que comparar.
  const medidaDeLente = !metrica && pintaPorLente(dato.metrica) ? dato.metrica : null;

  const valorDe = useCallback<ValorDe>(
    (it) => {
      const m = metrica ?? medidaDeLente;
      return m ? getMetricValue(it, m, crossCtx) : null;
    },
    [metrica, medidaDeLente, crossCtx],
  );

  // Un Δ (escala divergente) comparte con la B el centro y el semiancho, no solo los extremos.
  const escala = useMemo(
    () => (comparando && metrica ? escalaComun(itemsA, itemsB, valorDe, escalaDe(metrica)) : null),
    [comparando, metrica, itemsA, itemsB, valorDe],
  );
  const dominio = useMemo<[number, number] | null>(
    () => (escala ? [escala.min, escala.max] : null),
    [escala],
  );

  const coloresOverrideB = useMemo(
    () =>
      comparando && metrica
        ? computeGradientColors(itemsB, metrica, color, crossCtx, {
            dominio,
            pasos: tokens.seq,
            div: tokens.div,
            tema: tokens.tema,
          })
        : null,
    [comparando, metrica, itemsB, color, crossCtx, dominio, tokens],
  );

  const nombres = useMemo<NombresComparacion>(() => {
    const nombreEleccion = (id: string) => {
      const denominacion = elecciones.find((e) => e.id === id)?.denominacion;
      return denominacion ? etiquetaCatalogo("eleccion", id, "denominacion", denominacion, locale) : id;
    };
    const nombreVersion = (id: string) => {
      if (id === "real") return t("datos.rotulos.real", undefined, locale);
      const label = simVersions.find((v) => v.id === id)?.label;
      return label ? rotuloGuardado(label, locale) : id;
    };
    const etiquetaMetrica = metrica
      ? nombreMetrica(metrica, indicadores, locale)
      : medidaDeLente
        ? t("datos.comparacion.ganador", undefined, locale)
        : t("datos.comparacion.sinDato", undefined, locale);
    if (!comparacion) return { a: "", b: "", metrica: etiquetaMetrica };
    const b = comparacion.b;
    // Otro periodo del dominio electoral: otra elección, con su vuelta y su tier (fase 5, P8c1).
    const otra = eleccionDeB(b);
    if (otra) {
      if (!enCircunscripciones)
        return { a: nombreEleccion(eleccionId), b: nombreEleccion(otra.eleccionId), metrica: etiquetaMetrica };
      const rotulo = (id: string, v: number, tier: number) => {
        const e = elecciones.find((x) => x.id === id);
        return [
          nombreEleccion(id),
          vueltasDe(e).length > 1 ? etiquetaVuelta(v === 2 ? 2 : 1, locale) : null,
          tiersDe(e).length > 1 ? etiquetaTier(e, tier === 2 ? 2 : 1, locale) : null,
        ]
          .filter(Boolean)
          .join(" · ");
      };
      return {
        a: rotulo(eleccionId, vueltaA, tierA),
        b: rotulo(otra.eleccionId, otra.vuelta ?? 1, otra.tier ?? tierA),
        metrica: etiquetaMetrica,
      };
    }
    if ("periodo" in b)
      return { a: dato.periodo ?? t("datos.comparacion.ultimoPeriodo", undefined, locale), b: b.periodo, metrica: etiquetaMetrica };
    if ("versionId" in b)
      return { a: nombreVersion(activeVersionId), b: nombreVersion(b.versionId), metrica: etiquetaMetrica };
    if ("fuente" in b)
      return { a: comparables.a?.nombre ?? t("datos.comparacion.fuentePrincipal", undefined, locale), b: comparables.nombreDe(b.fuente), metrica: etiquetaMetrica };
    return {
      a: ubicacion?.nombreA ?? raizNombre ?? t("datos.comparacion.aqui", undefined, locale),
      b: ubicacion?.nombreB ?? `${b.ambito.nivel} ${b.ambito.codigo}`,
      metrica: etiquetaMetrica,
    };
  }, [comparacion, elecciones, simVersions, indicadores, metrica, medidaDeLente, eleccionId, dato.periodo, activeVersionId, raizNombre, ubicacion?.nombreA, ubicacion?.nombreB, comparables, enCircunscripciones, vueltaA, tierA, locale]);

  // La Δ del TOTAL: agregado de lo que se ve en A contra agregado de lo que se ve en B,
  // con las reglas de agregación de cada indicador (suma / media ponderada).
  const delta = useMemo(() => {
    if (!comparando) return null;
    return deltaAgregado(
      aggregateNacional(itemsA, { codigo: CODIGO_SUJETO_AMBITO, nombre: raizNombre }, locale),
      aggregateNacional(itemsB, { codigo: CODIGO_SUJETO_AMBITO, nombre: raizNombre }, locale),
      tipo,
      valorDe,
    );
  }, [comparando, itemsA, itemsB, raizNombre, tipo, valorDe, locale]);

  const rotulo = useMemo(() => rotuloComparacion(nombres, delta, tipo, locale), [nombres, delta, tipo, locale]);

  const valorBDe = useMemo(() => {
    const porCodigo = new Map(itemsB.map((it) => [it.clave, it]));
    return (codigo: string) => {
      const it = porCodigo.get(codigo);
      return it ? valorDe(it) : null;
    };
  }, [itemsB, valorDe]);

  return {
    comparacion,
    comparando,
    itemsB,
    loading,
    sinDato,
    ...(motivoSinDato ? { motivoSinDato } : {}),
    dominio,
    escala,
    coloresOverrideB,
    nombres,
    tipo,
    delta,
    rotulo,
    valorDe,
    valorBDe,
  };
}
