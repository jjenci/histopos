"use client";

// El cambio de idioma del pie de la portada: navegación DURA (cada idioma tiene su layout raíz)
// y la misma cookie que el selector del menú de la marca (`AppNav`), porque sin ella `proxy.ts`
// devolvería a `/en` a quien tenga el navegador en inglés (`lib/core/idioma.ts`).

import type { ReactNode } from "react";
import { COOKIE_IDIOMA } from "@/lib/core/idioma";
import { rutaLocal, type Locale } from "@/lib/i18n";

export function EnlaceIdioma({
  locale,
  actual,
  className,
  children,
}: {
  /** El idioma al que lleva. */
  locale: Locale;
  /** El idioma de la página: el enlace al mismo se marca como actual. */
  actual: Locale;
  className?: string;
  children: ReactNode;
}) {
  const href = rutaLocal("/inicio", locale);
  return (
    <a
      href={href}
      hrefLang={locale}
      lang={locale}
      aria-current={locale === actual ? "page" : undefined}
      className={className}
      onClick={(e) => {
        e.preventDefault();
        // Un año: el selector gana a lo que diga el navegador (como en `AppNav`).
        document.cookie = `${COOKIE_IDIOMA}=${locale}; path=/; max-age=31536000; samesite=lax`;
        window.location.assign(href);
      }}
    >
      {children}
    </a>
  );
}
