"use client";

import { useShallow } from "zustand/react/shallow";
import { useAppStore } from "@/lib/store";
import type { CapacidadesDominio } from "@/lib/dominios/tipos";
import { useDominioActivo } from "@/lib/hooks/useDominioActivo";
import { useLocale } from "@/lib/i18n/navegacion";

/** Sin dominio, o uno que no las declara: todo se puede. */
const TODAS: CapacidadesDominio = Object.freeze({ simulable: true, editable: true, motivo: null });

/**
 * Qué se puede hacer con lo que se mira (`Dominio.capacidades` del dominio activo; sin dominio,
 * todo): lo preguntan los paneles del núcleo para decidir qué ofrecen. Se recalcula con el estado
 * (el dominio lee de él lo suyo) y solo re-renderiza si cambia alguna capacidad o su motivo.
 */
export function useCapacidadesDominio(): CapacidadesDominio {
  const dominio = useDominioActivo();
  const locale = useLocale();
  return useAppStore(useShallow((s) => dominio?.capacidades?.({ estado: s, locale }) ?? TODAS));
}
