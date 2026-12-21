// El pie de la portada: las otras puertas, el código y el cambio de idioma. El idioma va con
// `<a>` nativos (`EnlaceIdioma`): los dos árboles tienen layouts raíz distintos y la navegación
// tiene que ser dura (`lib/i18n/navegacion.tsx`); `Link` pondría el prefijo del idioma actual.

import { Link } from "@/lib/i18n/navegacion";
import { t, type Locale } from "@/lib/i18n";
import { URL_REPOSITORIO } from "@/lib/portada/cifras";
import { CONTENEDOR } from "./Portada";
import { EnlaceIdioma } from "./EnlaceIdioma";

const ENLACE = "text-sm text-fg-muted underline-offset-2 outline-none hover:text-fg hover:underline focus-visible:foco";

export function PiePortada({ locale }: { locale: Locale }) {
  const idiomas: readonly { locale: Locale; etiqueta: string }[] = [
    { locale: "es", etiqueta: t("portada.pie.es", {}, locale) },
    { locale: "en", etiqueta: t("portada.pie.en", {}, locale) },
  ];
  return (
    <footer className="border-t border-border">
      <div className={`${CONTENEDOR} flex flex-col gap-6 py-8 md:flex-row md:items-start md:justify-between`}>
        <div className="flex flex-col gap-1">
          <p className="text-md font-semibold text-fg">
            {t("seo.sitio", {}, locale)} <span className="font-normal text-fg-muted">· {t("seo.og.lema", {}, locale)}</span>
          </p>
          <p className="text-xs text-fg-subtle">{t("portada.pie.licencia", {}, locale)}</p>
        </div>
        <nav aria-label={t("portada.pie.nav", {}, locale)} className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <Link href="/explorador" prefetch={false} className={ENLACE}>
            {t("portada.pie.explorador", {}, locale)}
          </Link>
          <Link href="/" prefetch={false} className={ENLACE}>
            {t("portada.pie.workbench", {}, locale)}
          </Link>
          <a href={URL_REPOSITORIO} target="_blank" rel="noopener noreferrer" className={ENLACE}>
            {t("portada.pie.github", {}, locale)}
          </a>
          <span className="flex items-center gap-2 text-sm text-fg-subtle">
            <span>{t("portada.pie.idiomas", {}, locale)}:</span>
            {idiomas.map((i) => (
              <EnlaceIdioma
                key={i.locale}
                locale={i.locale}
                actual={locale}
                className={`${ENLACE} aria-[current=page]:font-medium aria-[current=page]:text-fg`}
              >
                {i.etiqueta}
              </EnlaceIdioma>
            ))}
          </span>
        </nav>
      </div>
    </footer>
  );
}
