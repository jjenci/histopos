"use client";

import type { ReactNode } from "react";
import { registrarCatalogo, type CatalogoI18n } from "./catalogo";
import "./en/registro";
import { LocaleProvider } from "./navegacion";

// El catálogo se pide al cargar el módulo, antes que cualquier consulta de datos: lo normal es que
// llegue antes que los nombres que traduce. Si llega después, `useLocale` repinta; si no llega,
// los textos del catálogo salen en español y nada más se rompe.
if (typeof window !== "undefined") {
  fetch("/api/i18n/catalogo?lang=en")
    .then((r) => (r.ok ? (r.json() as Promise<CatalogoI18n>) : null))
    .then((c) => {
      if (c) registrarCatalogo("en", c);
    })
    .catch(() => {});
}

/**
 * El proveedor de idioma del árbol `/en`. Registra `en` al cargarse su módulo: como envuelve a
 * toda la página, nada de debajo se pinta antes de que el diccionario esté disponible.
 */
export function IdiomaIngles({ children }: { children: ReactNode }) {
  return <LocaleProvider locale="en">{children}</LocaleProvider>;
}
