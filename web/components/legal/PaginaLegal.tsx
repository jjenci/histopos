// Una página legal entera, para los dos árboles de idioma (`app/(es)/<ruta>` y su gemela
// `app/(en)/en/<ruta>`): cabecera común, columna de lectura y el pie con los enlaces.
//
// Servidor, y dinámica (cada página declara `dynamic = "force-dynamic"`): los datos del
// titular salen del entorno EN EJECUCIÓN (`lib/core/legal.ts`), que en el build no existe, y
// `/licencias` lee sus tablas de la BD. El texto es contenido en español; en `/en` lleva un
// aviso y `lang="es"`.

import type { ReactNode } from "react";
import { CabeceraApp } from "@/components/shell/CabeceraApp";
import { PieApp } from "@/components/shell/PieApp";
import type { ClavePaginaLegal } from "@/lib/core/identidad";
import { valoresLegalesDeEnv, type ValoresLegales } from "@/lib/core/legal";
import { t, type Locale } from "@/lib/i18n";
import { fuentesServidasMemo, type FuentesServidas } from "@/lib/legal/fuentesServidas";
import { hoyIso } from "@/lib/legal/metadatos";
import { AvisoLegal } from "./AvisoLegal";
import { CondicionesApi } from "./CondicionesApi";
import { LicenciaExports } from "./LicenciaExports";
import { LicenciasYCreditos } from "./LicenciasYCreditos";
import { Privacidad } from "./Privacidad";

export { metadatosLegal } from "@/lib/legal/metadatos";

/** Las tablas de `/licencias`. Si la BD no contesta, `null`: una página legal no puede ser un 500. */
async function fuentesServidas(): Promise<FuentesServidas | null> {
  try {
    return await fuentesServidasMemo();
  } catch (e) {
    console.error("[licencias] no se pudieron leer las fuentes servidas", e);
    return null;
  }
}

async function cuerpo(clave: ClavePaginaLegal, v: ValoresLegales): Promise<ReactNode> {
  switch (clave) {
    case "avisoLegal":
      return <AvisoLegal v={v} />;
    case "privacidad":
      return <Privacidad v={v} />;
    case "condicionesApi":
      return <CondicionesApi v={v} />;
    case "licenciaExports":
      return <LicenciaExports />;
    case "licencias":
      return <LicenciasYCreditos v={v} datos={await fuentesServidas()} generada={hoyIso()} />;
  }
}

export async function PaginaLegal({ clave, locale }: { clave: ClavePaginaLegal; locale: Locale }) {
  const v = valoresLegalesDeEnv(process.env);
  return (
    <div className="flex min-h-dvh flex-col">
      <CabeceraApp titulo={t("legal.seccion", {}, locale)} tituloComoEncabezado={false} />
      <main className="flex-1">
        {locale !== "es" && (
          <p className="mx-auto mt-6 w-full max-w-3xl px-4 text-xs text-fg-muted">{t("legal.soloEspanol", {}, locale)}</p>
        )}
        <div lang="es">{await cuerpo(clave, v)}</div>
      </main>
      <PieApp titular={v.faltan.includes("DATAMAPS_TITULAR") ? null : v.titular} />
    </div>
  );
}
