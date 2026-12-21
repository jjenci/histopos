"use client";

// Avisa de que lo que se está viendo llegó por un enlace, y de que por eso las
// ubicaciones fusionadas y las opciones de dibujo propias están en pausa: sin este
// chip, esa suspensión sería magia silenciosa. «Volver a lo mío» la deshace y deja
// en la URL lo que se ve después. Un primer visitante no tiene nada suspendido: el chip
// solo avisa de dónde viene la vista, sin botón de volver.

import { Link2, Loader2, RotateCcw, TriangleAlert, X } from "lucide-react";
import { Tooltip } from "@/components/ui/Tooltip";
import { useT } from "@/lib/i18n/navegacion";
import { useEnlaceCompartido } from "@/lib/vista/VistaUrlProvider";

const BOTON =
  "shrink-0 inline-flex items-center justify-center h-5 w-5 rounded-full border border-border text-fg-muted hover:border-border-strong hover:text-fg";

export default function ChipEnlaceCompartido() {
  const t = useT();
  const { enlace, volverALoMio } = useEnlaceCompartido();
  if (!enlace.activo) return null;

  const error = enlace.error !== null;

  return (
    <div
      className={
        // Encogible a propósito: la cabecera ya va justa con las cinco fichas, y un
        // chip que no cede desborda la fila entera —y con ella el grid— a 1440 px.
        "flex items-center gap-1.5 rounded-full border pl-2.5 pr-1 py-0.5 text-xs min-w-0 " +
        (error
          ? "border-danger/40 bg-danger-soft/40"
          : "border-border-strong bg-surface-2")
      }
      role={error ? "alert" : undefined}
    >
      {enlace.cargando ? (
        <Loader2 className="h-3 w-3 shrink-0 animate-spin text-fg-muted" aria-hidden />
      ) : error ? (
        <TriangleAlert className="h-3 w-3 shrink-0 text-danger" aria-hidden />
      ) : (
        <Link2 className="h-3 w-3 shrink-0 text-fg-muted" aria-hidden />
      )}
      {/* En móvil el chip se queda en su icono (y su botón), salvo con un error: la fila
          de la cabecera es «marca · vista activa · ⌕ ⋯» (§8) y el texto se comía las vistas.
          El lector de pantalla lo sigue leyendo. */}
      <span className={error ? "truncate text-fg" : "truncate text-fg max-sm:sr-only"}>
        {enlace.cargando
          ? t("workbench.enlaceCompartido.abriendo")
          : error
            ? enlace.error
            : t("workbench.enlaceCompartido.compartido")}
      </span>
      {/* Solo icono: con texto, el chip sumaba ~90 px que la cabecera no tiene. */}
      {enlace.conLoSuyo ? (
        <Tooltip content={t("workbench.enlaceCompartido.volverAyuda")}>
          <button
            className={BOTON}
            onClick={() => void volverALoMio()}
            aria-label={t("workbench.enlaceCompartido.volverEtiqueta")}
          >
            <RotateCcw className="h-3 w-3" aria-hidden />
          </button>
        </Tooltip>
      ) : error ? (
        // Un primer visitante no tiene «lo mío» al que volver; el aviso sí se cierra.
        <Tooltip content={t("toast.cerrar")}>
          <button className={BOTON} onClick={() => void volverALoMio()} aria-label={t("toast.cerrar")}>
            <X className="h-3 w-3" aria-hidden />
          </button>
        </Tooltip>
      ) : null}
    </div>
  );
}
