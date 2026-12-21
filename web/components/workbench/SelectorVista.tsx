"use client";

// Qué enseña el lienzo: solo el mapa, el mapa con el panel de datos a su derecha, o
// solo el panel de datos. El mapa ya no es intocable: quien lee una tabla larga o una
// serie puede darle toda la pantalla, y quien mira el mapa puede quitarse el panel.
//
// En móvil (§8) no cabe en la fila de la cabecera: las mismas opciones salen en su ⋯.

import { Columns2, Map as IconoMapa, Table2 } from "lucide-react";
import { useAppStore } from "@/lib/store";
import { IconButton } from "@/components/ui/IconButton";
import type { ClaveI18n } from "@/lib/i18n";
import { useT } from "@/lib/i18n/navegacion";
import type { WbVista } from "@/lib/store/types";

/** Las tres vistas del lienzo, en orden, con su nombre y su icono. */
export const OPCIONES_VISTA: { vista: WbVista; etiqueta: ClaveI18n; Icono: typeof IconoMapa }[] = [
  { vista: "mapa", etiqueta: "lienzo.vista.mapa", Icono: IconoMapa },
  { vista: "dividida", etiqueta: "lienzo.vista.dividida", Icono: Columns2 },
  { vista: "datos", etiqueta: "lienzo.vista.datos", Icono: Table2 },
];

export default function SelectorVista() {
  const t = useT();
  const vista = useAppStore((s) => s.wbVista);
  const setVista = useAppStore((s) => s.setWbVista);

  return (
    <div role="group" aria-label={t("lienzo.vista.grupo")} className="flex items-center gap-0.5 rounded-md border border-border p-0.5">
      {OPCIONES_VISTA.map(({ vista: v, etiqueta, Icono }) => (
        <IconButton
          key={v}
          size="sm"
          label={t(etiqueta)}
          icon={<Icono className="h-4 w-4" />}
          active={vista === v}
          aria-pressed={vista === v}
          onClick={() => setVista(v)}
        />
      ))}
    </div>
  );
}
