// El hero: la promesa en una frase (el claim de la identidad, `docs/marca.md`),
// qué hay debajo, y las dos puertas: el mapa (el Workbench, `/`) y las fichas (`/explorador`).

import { Link } from "@/lib/i18n/navegacion";
import { t, type Locale } from "@/lib/i18n";
import { claseEnlaceBoton } from "@/components/ui/botonClases";
import { CIFRAS } from "@/lib/portada/cifras";
import { CONTENEDOR } from "./Portada";
import { IlustracionHero } from "./IlustracionHero";

export function Hero({ locale }: { locale: Locale }) {
  const desde = t("tiempo.anioAC", { anio: -CIFRAS.lineaDesde }, locale);
  return (
    <section aria-labelledby="portada-hero" className={`${CONTENEDOR} grid gap-10 py-12 md:grid-cols-2 md:items-center md:py-20`}>
      <div className="flex flex-col gap-6">
        <h1 id="portada-hero" className="text-titulo font-semibold tracking-tight text-fg md:text-display">
          {t("portada.hero.titulo", {}, locale)}
        </h1>
        <p className="max-w-prose text-lg text-fg-muted">
          {t("portada.hero.subtitulo", { desde, hasta: CIFRAS.lineaHasta }, locale)}
        </p>
        <div className="flex flex-wrap items-center gap-3">
          {/* Sin precarga: el Workbench es pesado y aquí la mayoría solo mira. */}
          <Link href="/" prefetch={false} className={claseEnlaceBoton("primary")}>
            {t("portada.hero.abrirMapa", {}, locale)}
          </Link>
          <Link href="/explorador" prefetch={false} className={claseEnlaceBoton("default")}>
            {t("portada.hero.explorar", {}, locale)}
          </Link>
          <span className="text-xs text-fg-subtle">{t("portada.hero.nota", {}, locale)}</span>
        </div>
      </div>
      <IlustracionHero locale={locale} />
    </section>
  );
}
