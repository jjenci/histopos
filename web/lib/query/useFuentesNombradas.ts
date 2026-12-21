"use client";

// La lista de fuentes del dato activo con su nombre legible (el del dataset), por
// orden de prioridad. Vacía con una sola fuente: así quien la use puede decidir con
// `length > 1` si hay algo que contar. La comparten la leyenda, la cabecera, la ficha
// del mapa, el Inspector, la Tabla, las Series y la exportación.
//
// La primaria se nombra por la fuente que DE VERDAD sirve el año que se mira: si el
// servidor la sustituyó por otra que no está en la lista (la preferida no llega a ese
// año), sus territorios se rotulan «INE (en lugar de Eurostat)». Si la sustituta sí
// está en la lista, sus territorios ya llevan su id (`useDatoCombinado`).

import { useMemo } from "react";
import { useAppStore } from "@/lib/store";
import type { FuenteElegida } from "@/lib/store/types";
import { agruparPorDataset, fuentesActivas, idFuente, nombreFuente } from "@/lib/core/fuentes";
import { useIndicadores } from "./useIndicadores";
import { useDatoActivo } from "./useDatoActivo";
import { useT } from "@/lib/i18n/navegacion";

export interface FuenteNombrada {
  id: string;
  fuente: FuenteElegida;
  nombre: string;
}

export function useFuentesNombradas(): FuenteNombrada[] {
  const t = useT();
  const dato = useAppStore((s) => s.dato);
  const comparacion = useAppStore((s) => s.comparacion);
  const { indicadores } = useIndicadores();
  const { combinacion } = useDatoActivo();
  const sustituta = combinacion?.fuentes[0]?.sustituidaPor ?? null;
  return useMemo(() => {
    const lista = fuentesActivas(dato, comparacion);
    if (lista.length < 2 || dato.metrica?.kind !== "indicador") return SIN_FUENTES;
    const codigo = dato.metrica.codigo;
    const datasets = agruparPorDataset(indicadores.find((i) => i.codigo === codigo)?.fuentes ?? []);
    const enLista = sustituta !== null && lista.some((f) => !f.sourceId && f.dataset === sustituta);
    return lista.map((f, i) => {
      const nombre = nombreFuente(datasets, f);
      return {
        id: idFuente(f),
        fuente: f,
        nombre:
          i === 0 && sustituta && !enLista
            ? t("datos.fuentes.enLugarDe", { sustituta: nombreFuente(datasets, { dataset: sustituta }), nombre })
            : nombre,
      };
    });
  }, [dato, comparacion, indicadores, sustituta, t]);
}

const SIN_FUENTES: FuenteNombrada[] = [];
