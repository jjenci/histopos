"use client";

import { useEffect } from "react";
import { useAppStore } from "@/lib/store";
import { useIndicadores } from "@/lib/query/useIndicadores";
import { reconciliarVista } from "@/lib/core/vistas";
import { firmaPreguntaDe } from "@/lib/vista/urlVista";
import { localeDelDocumento } from "@/lib/i18n";

/**
 * Contrasta la vista activa con el catálogo de indicadores en cuanto este llega (cuesta
 * unos segundos en frío, por eso la vista se aplica antes tal cual). Si algo ha dejado de
 * existir, lo cambia por su sustituto y lo cuenta en `avisosVista`.
 *
 * Solo corrige si el usuario no ha tocado la pregunta mientras tanto: si ya la ha movido,
 * lo que mira es suyo, no de la vista, y se limita a dar la vista por contrastada.
 * Montado una vez (en el menú de vistas, que no se desmonta).
 */
export function useReconciliarVista() {
  const activa = useAppStore((s) => s.vistaActiva);
  const { indicadores, completo } = useIndicadores();

  useEffect(() => {
    if (!activa || activa.reconciliada || !completo) return;
    const st = useAppStore.getState();
    if (st.vistaActiva !== activa) return;
    const { paquete, avisos } = reconciliarVista(activa.paquete, indicadores, localeDelDocumento());
    if (avisos.length === 0 || firmaPreguntaDe(st) !== activa.firma) {
      useAppStore.setState({ vistaActiva: { ...activa, reconciliada: true } });
      return;
    }
    st.aplicarVista(paquete, { origen: activa.origen, reconciliada: true, avisos, reaplicar: true });
  }, [activa, indicadores, completo]);
}
