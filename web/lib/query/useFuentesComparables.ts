"use client";

// Las fuentes con las que se puede CONTRASTAR el dato activo (eje de comparación
// «fuente») y cómo se llaman. La A es la primaria —la elegida o, si es automática, la
// que resolvió el servidor—; las candidatas son las que `fuentesCombinables` daría por
// buenas (misma expresión, mismo nivel, misma unidad): comparar dos cosas medidas
// distinto no sería una diferencia entre fuentes.

import { useMemo } from "react";
import { useAppStore } from "@/lib/store";
import type { FuenteElegida } from "@/lib/store/types";
import {
  agruparPorDataset,
  fuenteDeSourceId,
  fuentesCombinables,
  idFuente,
  nombreFuente,
  primariaDe,
} from "@/lib/core/fuentes";
import { useIndicadores } from "./useIndicadores";
import { anioDeEtiqueta } from "@/lib/core/etiquetaPeriodo";
import { useDatoActivo } from "./useDatoActivo";
import { useLocale } from "@/lib/i18n/navegacion";
import { useNivelDatoActivo } from "@/lib/query/useIndicadorData";

export interface FuenteNombrada {
  id: string;
  fuente: FuenteElegida;
  nombre: string;
}

export interface FuentesComparables {
  /** La A: la primaria. `null` = aún no se sabe (automática y sin respuesta). */
  a: FuenteNombrada | null;
  /** Candidatas a B (sin la A). Vacío = el eje «fuente» no se ofrece. */
  candidatas: FuenteNombrada[];
  /** Nombre legible de cualquier fuente del indicador activo. */
  nombreDe: (f: FuenteElegida) => string;
}

export function useFuentesComparables(): FuentesComparables {
  const locale = useLocale();
  const dato = useAppStore((s) => s.dato);
  // El nivel del DATO (el de un nivel servido es su `nivelDato`, fase 3 C2b): pregunta al catálogo.
  const nivel = useNivelDatoActivo();
  const { indicadores } = useIndicadores();
  const { fuenteResuelta, periodoActivo } = useDatoActivo();

  return useMemo(() => {
    const ficha =
      dato.metrica?.kind === "indicador"
        ? indicadores.find((i) => i.codigo === (dato.metrica as { codigo: string }).codigo)
        : undefined;
    const datasets = agruparPorDataset(ficha?.fuentes ?? []);
    const nombreDe = (f: FuenteElegida) => nombreFuente(datasets, f);
    const primaria = primariaDe(dato) ?? fuenteDeSourceId(ficha?.fuentes ?? [], fuenteResuelta);
    const a = primaria ? { id: idFuente(primaria), fuente: primaria, nombre: nombreDe(primaria) } : null;
    // Sin lista de elegidas: también se contrasta contra una extra de la lista.
    // Con el año de la A: una B sin dato ese año no tiene nada que contrastar.
    const anio = anioDeEtiqueta(dato.periodo ?? periodoActivo);
    const candidatas = fuentesCombinables(ficha, dato.dimensiones, nivel, primaria, [], anio, locale)
      .filter((o) => !o.motivo)
      .map((o) => ({ id: idFuente(o.fuente), fuente: o.fuente, nombre: o.nombre }));
    return { a, candidatas, nombreDe };
  }, [dato, nivel, indicadores, fuenteResuelta, periodoActivo, locale]);
}
