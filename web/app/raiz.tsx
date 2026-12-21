import type { Viewport } from "next";
import type { ReactNode } from "react";
import { Geist, Geist_Mono } from "next/font/google";
import Script from "next/script";
import "./globals.css";
import type { Locale } from "@/lib/i18n";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// `viewportFit: "cover"`: sin él, `env(safe-area-inset-*)` vale 0 y la BottomBar no deja
// hueco a la barra de gestos del móvil (§8).
export const VIEWPORT: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover" };

/**
 * Los metadatos del dato (`lib/core/metaDato.ts`) antes del bundle: alias y expresión por
 * defecto se usan síncronos al parsear la URL y al rehidratar un escenario, y el catálogo
 * completo tarda segundos. Next carga los `beforeInteractive` antes de hidratar y, si fallan,
 * hidrata igual. Es una URL fija: la página sigue siendo estática.
 */
const SCRIPT_META = "/api/indicadores?meta=js";

/**
 * El documento: lo comparten los dos layouts raíz, `app/(es)/layout.tsx` y
 * `app/(en)/en/layout.tsx`. Con un layout raíz por idioma, `<html lang>` es estático y cada
 * página sigue pudiendo prerenderizarse (leer el idioma de la petición las haría dinámicas).
 */
export function RaizHtml({ lang, children }: { lang: Locale; children: ReactNode }) {
  return (
    <html
      lang={lang}
      // Dark-first: el cockpit arranca en oscuro. El script de abajo aplica el
      // tema persistido antes del primer paint para evitar parpadeo.
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased dark`}
    >
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html:
              "(function(){try{var ls=localStorage;var t=ls.getItem('datamaps-theme');document.documentElement.classList.toggle('dark',t!=='light');}catch(e){}})();",
          }}
        />
      </head>
      <body className="min-h-full flex flex-col bg-surface-0 text-fg">
        {children}
        <Script id="datamaps-meta" src={SCRIPT_META} strategy="beforeInteractive" />
      </body>
    </html>
  );
}
