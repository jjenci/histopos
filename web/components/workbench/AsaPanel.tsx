"use client";

// El asa del panel de datos en la vista «solo mapa», por debajo de `lg` (§8): la tira de
// pestañas, plegada bajo el mapa, para que el panel se pueda volver a abrir con el dedo sin
// pasar por el ⋯ de la cabecera. Tocar una pestaña la pide (`setWbPanelTab` ya saca de «solo
// mapa» a la vista dividida). Es un hermano del lienzo, no un overlay: el mapa encoge lo que
// mide el asa y nada se pisa con la cinta.
//
// No es un `aside`: el landmark del panel de datos (F6, e2e) sigue siendo el panel entero.

import { ChevronUp } from "lucide-react";
import { IconButton } from "@/components/ui/IconButton";
import { useT } from "@/lib/i18n/navegacion";
import { PestanasPanel, usePestanasPanel } from "./PestanasPanel";

export default function AsaPanel() {
  const t = useT();
  const pestanas = usePestanasPanel();
  return (
    <div
      role="group"
      aria-label={t("lienzo.panel.pestanasPlegadas")}
      className="lg:hidden flex shrink-0 items-center border-t border-border bg-surface-0"
    >
      <PestanasPanel {...pestanas} className="min-w-0 flex-1" />
      <div className="flex shrink-0 items-center pr-1">
        <IconButton
          size="sm"
          label={t("lienzo.panel.ampliar")}
          icon={<ChevronUp className="h-4 w-4" aria-hidden />}
          tooltip={false}
          onClick={() => pestanas.setTab(pestanas.tab)}
        />
      </div>
    </div>
  );
}
