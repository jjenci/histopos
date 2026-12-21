"use client";

import { Link, useT } from "@/lib/i18n/navegacion";

/** El 404 de la app, dentro del layout raíz de su idioma (`[...resto]` y `not-found` de cada árbol). */
export default function NoEncontrada() {
  const t = useT();
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
      <h1 className="text-base font-semibold text-fg">{t("errorApp.noEncontrada")}</h1>
      <p className="max-w-md text-xs text-fg-muted">{t("errorApp.noEncontradaDetalle")}</p>
      <Link
        href="/"
        className="rounded-md border border-border px-3 py-1.5 text-xs text-fg-muted hover:border-border-strong hover:text-fg"
      >
        {t("errorApp.irAlInicio")}
      </Link>
    </main>
  );
}
