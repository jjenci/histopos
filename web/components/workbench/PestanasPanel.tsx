"use client";

// La tira de pestañas del panel de datos: las de la ubicación seleccionada (Inspector, y las
// que aporte el dominio que se mira: con una elección, Reparto · Pactos · Editar) y las de
// análisis de toda la vista (Tabla · Series · Dispersión). La pintan dos sitios: la cabecera
// de `PanelDatos` y, en móvil y tablet con la vista «solo mapa», `AsaPanel`, la tira plegada
// bajo el mapa que devuelve el panel (§8).
// Un solo componente para que las dos digan las mismas pestañas con las mismas reglas.

import { useAppStore } from "@/lib/store";
import { PANEL_REGISTRY, panelesVisibles } from "@/components/panels/registry";
import { pestanaVisible } from "@/lib/core/dominioActivo";
import { useDominioActivo } from "@/lib/hooks/useDominioActivo";
import { cn } from "@/components/ui/cn";
import { useT } from "@/lib/i18n/navegacion";
import type { WbPanelTab } from "@/lib/store/types";

/**
 * Qué pestañas se ofrecen y cuál está activa. Las compone el registro de paneles: las del núcleo
 * y las del dominio de lo que se mira (con una elección, Reparto, Pactos y Editar votos), cada una
 * en su zona y su orden. La activa se DERIVA de las visibles para no escribir en el store desde el
 * render y para que volver a un dominio devuelva al usuario a la pestaña que tenía.
 */
export function usePestanasPanel() {
  const tabPersistida = useAppStore((s) => s.wbPanelTab);
  const setTab = useAppStore((s) => s.setWbPanelTab);
  const activo = useDominioActivo()?.id ?? null;
  const deUbicacion: WbPanelTab[] = panelesVisibles(PANEL_REGISTRY, "ubicacion", activo).map((p) => p.id);
  const deAnalisis: WbPanelTab[] = panelesVisibles(PANEL_REGISTRY, "analisis", activo).map((p) => p.id);
  const tab: WbPanelTab = pestanaVisible<WbPanelTab>(tabPersistida, [...deUbicacion, ...deAnalisis]) ?? "inspector";
  return { deUbicacion, deAnalisis, tab, setTab };
}

export function PestanasPanel({
  deUbicacion,
  deAnalisis,
  tab,
  setTab,
  className,
}: ReturnType<typeof usePestanasPanel> & { className?: string }) {
  const t = useT();
  const pestana = (id: WbPanelTab) => {
    const meta = PANEL_REGISTRY[id];
    const Icon = meta.icon;
    const activa = tab === id;
    return (
      <button
        key={id}
        // En móvil la fila mide 44 px y cada pestaña la ocupa entera: objetivo táctil real,
        // no un `::after` (la fila es un contenedor con scroll y lo recortaría).
        className={`inline-flex items-center gap-1 px-2 py-1 rounded text-2xs font-medium transition-colors max-sm:h-11 max-sm:px-3 ${
          activa ? "bg-surface-2 text-fg" : "text-fg-muted hover:text-fg"
        }`}
        onClick={() => setTab(id)}
        title={t(meta.claveBlurb)}
        aria-pressed={activa}
      >
        <Icon className="h-3 w-3" />
        {t(meta.claveTitulo)}
      </button>
    );
  };

  return (
    // Dos familias de pestañas: las de la ubicación seleccionada y las de análisis de toda
    // la vista. En un panel estrecho la segunda baja a otra fila; en móvil (§8) no bajan: la
    // fila se desliza en horizontal.
    <div
      className={cn(
        "flex items-center gap-x-1 gap-y-0.5 px-1.5 py-1 flex-wrap max-sm:h-11 max-sm:py-0 max-sm:flex-nowrap max-sm:overflow-x-auto max-sm:overflow-y-hidden",
        className,
      )}
    >
      <div role="group" aria-label={t("workbench.panelDatos.grupoUbicacion")} className="flex shrink-0 items-center gap-0.5">
        {deUbicacion.map(pestana)}
      </div>
      <div role="group" aria-label={t("workbench.panelDatos.grupoAnalisis")} className="flex shrink-0 items-center gap-0.5 border-l border-border pl-1">
        {deAnalisis.map(pestana)}
      </div>
    </div>
  );
}
