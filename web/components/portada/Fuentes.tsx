// «Fuentes y licencias»: de dónde salen los datos (P: toda cifra lleva su procedencia). El
// resumen editorial vive en `lib/portada/fuentes.ts`; la verdad por serie la enseña cada ficha.

import { Badge } from "@/components/ui/Badge";
import { t, type ClaveI18n, type Locale } from "@/lib/i18n";
import { FUENTES, type FuentePortada } from "@/lib/portada/fuentes";
import { CONTENEDOR } from "./Portada";

function licenciaDe(f: FuentePortada, locale: Locale): string {
  return f.claveLicencia ? t(f.claveLicencia, {}, locale) : f.licencia;
}

export function Fuentes({ locale }: { locale: Locale }) {
  return (
    <section aria-labelledby="portada-fuentes" className="border-t border-border bg-surface-1">
      <div className={`${CONTENEDOR} flex flex-col gap-6 py-12 md:py-16`}>
        <div className="flex max-w-prose flex-col gap-3">
          <h2 id="portada-fuentes" className="text-lg font-semibold text-fg">
            {t("portada.fuentes.titulo", {}, locale)}
          </h2>
          <p className="text-md text-fg-muted">{t("portada.fuentes.intro", {}, locale)}</p>
        </div>
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {FUENTES.map((f) => (
            <li key={f.id} className="flex flex-col gap-1.5 rounded-md border border-border bg-surface-0 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <a
                  href={f.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-md font-semibold text-fg underline-offset-2 outline-none hover:underline focus-visible:foco"
                >
                  {f.nombre}
                </a>
                <Badge tono="neutro" title={t("portada.fuentes.licencia", { licencia: licenciaDe(f, locale) }, locale)}>
                  {licenciaDe(f, locale)}
                </Badge>
              </div>
              <p className="text-sm text-fg-muted">{t(`portada.fuentes.${f.id}` as ClaveI18n, {}, locale)}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
