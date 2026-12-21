"use client";

// Cuando falla el propio layout raíz (lo que `error.tsx` de cada árbol no puede atrapar): Next
// exige que este componente pinte `<html>` y `<body>` enteros. Mismo texto que `ErrorApp`, sin
// fuentes ni providers: cuanto menos dependa, más veces podrá pintarse. El idioma sale de la
// ruta (no hay layout que lo diga); el inglés solo si su diccionario ya estaba cargado.

import "./globals.css";
import { useSyncExternalStore } from "react";
import { textoDeError } from "@/components/ErrorApp";
import { localeDeRuta, rutaLocal, t as traducir, type Locale } from "@/lib/i18n";
import type { TFn } from "@/lib/i18n/navegacion";

const sinCambios = () => () => {};
const localeDeLaRuta = (): Locale => localeDeRuta(window.location.pathname);
const localeEnServidor = (): Locale => "es";

const BOTON = "rounded-md border border-border px-3 py-1.5 text-xs text-fg-muted hover:border-border-strong hover:text-fg";

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const locale = useSyncExternalStore(sinCambios, localeDeLaRuta, localeEnServidor);
  const t: TFn = (clave, params) => traducir(clave, params, locale);
  return (
    <html lang={locale} className="h-full antialiased dark">
      <body className="min-h-full flex flex-col bg-surface-0 text-fg">
        <div role="alert" className="flex h-screen w-screen flex-col items-center justify-center gap-3 p-6 text-center">
          <h1 className="text-base font-semibold text-fg">{t("errorApp.titulo")}</h1>
          <p className="max-w-md text-xs text-fg-muted">{textoDeError(error, t)}</p>
          <div className="flex items-center gap-2">
            <button type="button" className={BOTON} onClick={reset}>
              {t("errorApp.reintentar")}
            </button>
            {/* Navegación dura, como en `ErrorApp`: «empezar de cero» suelta también el estado en memoria. */}
            <button type="button" className={BOTON} onClick={() => window.location.assign(rutaLocal("/", locale))}>
              {t("errorApp.empezarDeCero")}
            </button>
          </div>
        </div>
      </body>
    </html>
  );
}
