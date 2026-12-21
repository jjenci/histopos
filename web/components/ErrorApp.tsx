"use client";

// Última red de seguridad de la app: lo que ningún boundary de panel atrapó.
// Antes no existía y un fallo en el arranque dejaba la pantalla en blanco, sin
// forma de saber si estaba cargando, caída o mal enlazada.

import { RotateCcw, TriangleAlert } from "lucide-react";
import { rutaLocal } from "@/lib/i18n";
import { useLocale, useT } from "@/lib/i18n/navegacion";

export default function ErrorApp({ error, reset }: { error: Error; reset: () => void }) {
  const t = useT();
  const locale = useLocale();
  return (
    <div
      role="alert"
      className="flex h-screen w-screen flex-col items-center justify-center gap-3 bg-surface-0 p-6 text-center"
    >
      <TriangleAlert className="h-8 w-8 text-danger" aria-hidden />
      <h1 className="text-base font-semibold text-fg">{t("errorApp.titulo")}</h1>
      <p className="max-w-md text-xs text-fg-muted">{error.message}</p>
      <div className="flex items-center gap-2">
        <button
          className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-xs text-fg-muted hover:border-border-strong hover:text-fg"
          onClick={reset}
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden />
          {t("errorApp.reintentar")}
        </button>
        {/* Navegación DURA a propósito, no `<Link>`: «empezar de cero» tiene que
            soltar también el estado en memoria y los parámetros de un enlace que
            quizá sean la causa del fallo. Un enrutado en cliente los conservaría. */}
        <button
          className="rounded-md border border-border px-3 py-1.5 text-xs text-fg-muted hover:border-border-strong hover:text-fg"
          onClick={() => window.location.assign(rutaLocal("/", locale))}
        >
          {t("errorApp.empezarDeCero")}
        </button>
      </div>
    </div>
  );
}
