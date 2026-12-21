"use client";

// ─────────────────────────────────────────────────────────────────────────────
// Editar el número de un SUJETO desde una celda (Tabla o rejilla temporal), por la
// misma vía que el Inspector: una ubicación va a `setCampo` con los argumentos del
// solver; un agregado (grupo, fusión, total) va a `setCampoAgregado`, que reparte a
// sus miembros. Aquí se decide también POR QUÉ una celda no se puede editar, para que
// la celda lo diga en vez de no hacer nada; si el campo es de un dominio, lo decide su
// dominio (`bloqueoEdicionDe`, ELL-27).
// ─────────────────────────────────────────────────────────────────────────────

import { useCallback, useMemo } from "react";
import { useAppStore } from "@/lib/store";
import { useVersionesResueltas } from "./useVersionesResueltas";
import { argumentosDeEdicion } from "@/lib/core/edicion";
import { bloqueoEdicionDe } from "@/lib/dominios/edicion";
import { indicadorAgg } from "@/lib/core/indicadores";
import { partirClaveEfectiva } from "@/lib/core/claveIndicador";
import { bloqueadoLabel, esBloqueado, type Procedencia } from "@/lib/core/procedencia";
import { origenDeCampo, origenMasFuerte } from "@/lib/core/origen";
import { motivoRepartoLabels, type MotivoReparto } from "@/lib/core/repartoEdicion";
import { useLocale, useT } from "@/lib/i18n/navegacion";
import { claveCampo, codigoIndicador, type CampoKey, type Conflicto } from "@/lib/core/relaciones";
import { esSujetoAgregado, miembrosDeSujeto, type CtxSujetos, type Sujeto } from "@/lib/core/sujeto";
import type { Origen } from "@/lib/core/types";
import type { QueryMetric } from "@/lib/store/types";
import { claveDeRanura, numeroDe, type Fila } from "@/lib/core/fila";

export interface ResultadoEdicion {
  conflictos: Conflicto[];
  motivo?: MotivoReparto;
}

export interface EdicionCampo {
  /**
   * Motivo por el que la celda (sujeto × métrica) NO se edita, o `undefined` si sí.
   * `proc` es la procedencia del valor en esa celda (bloqueado por licencia = no).
   */
  bloqueoDe: (sujeto: Sujeto, metrica: QueryMetric, proc?: Procedencia | null) => string | undefined;
  /**
   * Escribe `valor` en la celda. `item` es la fila del sujeto tal como se
   * está viendo (para calibrar el solver y para el valor actual del agregado);
   * `itemsBase` los items sin fusionar con los que se resuelven sus miembros.
   */
  editar: (args: {
    sujeto: Sujeto;
    metrica: QueryMetric;
    valor: number;
    periodo: string | null;
    item: Fila | null;
    itemsBase: readonly Fila[];
    ctx: CtxSujetos;
  }) => ResultadoEdicion;
  /** Procedencia del valor de la celda bajo el escenario activo (punto rojo/violeta). */
  origenDe: (sujeto: Sujeto, metrica: QueryMetric, periodo: string | null, miembros?: string[]) => Origen;
  /** Etiqueta legible de un motivo de rechazo del store. */
  etiquetaMotivo: (m: MotivoReparto) => string;
}

export function useEdicionCampo(): EdicionCampo {
  const t = useT();
  const locale = useLocale();
  const setCampo = useAppStore((s) => s.setCampo);
  const setCampoAgregado = useAppStore((s) => s.setCampoAgregado);
  const { activeVersion, versionsById } = useVersionesResueltas();

  const bloqueoDe = useCallback<EdicionCampo["bloqueoDe"]>((sujeto, metrica, proc) => {
    // El mundo es un dato de referencia (un precio internacional): no hay escenario
    // que lo recalcule ni ubicación del mapa a la que colgarle la edición.
    if (sujeto.tipo === "mundo") return t("datos.edicion.mundoSoloLectura");
    // Una fórmula no es un campo: su valor sale de sus operandos (tarea 10).
    if (metrica.kind === "formula") return t("datos.edicion.esCalculo");
    const campo = claveCampo(metrica);
    if (campo === null) return t("datos.edicion.sinRelacion");
    if (esBloqueado(proc)) return bloqueadoLabel(locale);
    if (esSujetoAgregado(sujeto)) {
      const cod = codigoIndicador(campo);
      // Un campo de dominio no lo reparte el núcleo entre los miembros: el motivo, el de
      // su dominio (con una elección, que se edita en «Editar»).
      if (cod === null) {
        const clave = bloqueoEdicionDe(null, campo);
        return clave ? t(clave) : motivoRepartoLabels(locale).dominio;
      }
      const { codigo, dimensiones } = partirClaveEfectiva(cod);
      if (indicadorAgg(codigo, dimensiones).modo === "no_agregable") return motivoRepartoLabels(locale).no_agregable;
    }
    // Una ubicación cuyo dominio no edita ahí ese campo (con una elección, una CCAA:
    // sus cifras electorales son la suma de sus provincias) lo dice.
    if (sujeto.tipo === "ubicacion") {
      const clave = bloqueoEdicionDe(sujeto.codigo, campo);
      if (clave) return t(clave);
    }
    return undefined;
  }, [t, locale]);

  const editar = useCallback<EdicionCampo["editar"]>(
    ({ sujeto, metrica, valor, periodo, item, itemsBase, ctx }) => {
      const campo = claveCampo(metrica) as CampoKey | null;
      if (campo === null || !item || sujeto.tipo === "mundo") return { conflictos: [] };
      if (!esSujetoAgregado(sujeto)) {
        if (bloqueoEdicionDe(item.clave, campo) !== null) return { conflictos: [], motivo: "dominio" };
        const { valores, noDerivables } = argumentosDeEdicion(item);
        return { conflictos: setCampo(item.clave, campo, valor, valores, noDerivables, periodo) };
      }
      const cod = codigoIndicador(campo);
      const actual = cod === null ? null : (numeroDe(item, claveDeRanura(cod)) ?? null);
      const miembros = miembrosDeSujeto(sujeto, itemsBase, ctx).flatMap((m) => {
        if (m.item === null) return [];
        const { valores, noDerivables } = argumentosDeEdicion(m.item);
        return [{ codigo: m.codigo, valores, noDerivables, directo: m.directo }];
      });
      return setCampoAgregado({ campo, valor, valorActual: actual, periodo, miembros });
    },
    [setCampo, setCampoAgregado],
  );

  const origenDe = useCallback<EdicionCampo["origenDe"]>(
    (sujeto, metrica, periodo, miembros) => {
      const campo = claveCampo(metrica);
      if (!campo || !activeVersion) return "real";
      if (sujeto.tipo === "ubicacion" && !esSujetoAgregado(sujeto)) {
        return origenDeCampo(activeVersion, sujeto.codigo, campo, periodo, versionsById);
      }
      // Un agregado hereda la marca más fuerte de sus miembros: si alguno está
      // editado, el número del conjunto ya no es el observado.
      let peor: Origen = "real";
      for (const codigo of miembros ?? []) {
        peor = origenMasFuerte(peor, origenDeCampo(activeVersion, codigo, campo, periodo, versionsById));
      }
      return peor;
    },
    [activeVersion, versionsById],
  );

  return useMemo(
    () => ({ bloqueoDe, editar, origenDe, etiquetaMotivo: (m: MotivoReparto) => motivoRepartoLabels(locale)[m] }),
    [bloqueoDe, editar, origenDe, locale],
  );
}
