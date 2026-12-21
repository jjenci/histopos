// «Cómo funciona»: la sección para quien quiere saber qué hay debajo. El modelo en una
// fórmula (`docs/modelo-datos.md`), sus cuatro ejes y el código abierto.

import { Clock3, Database, Layers, MapPin, type LucideIcon } from "lucide-react";
import { t, type ClaveI18n, type Locale } from "@/lib/i18n";
import { URL_REPOSITORIO } from "@/lib/portada/cifras";
import { CONTENEDOR } from "./Portada";

interface Bloque {
  clave: "ubicacion" | "tiempo" | "dato" | "escenarios";
  icono: LucideIcon;
}

const BLOQUES: readonly Bloque[] = [
  { clave: "ubicacion", icono: MapPin },
  { clave: "tiempo", icono: Clock3 },
  { clave: "dato", icono: Database },
  { clave: "escenarios", icono: Layers },
];

export function ComoFunciona({ locale }: { locale: Locale }) {
  return (
    <section aria-labelledby="portada-como" className={`${CONTENEDOR} flex flex-col gap-8 py-12 md:py-20`}>
      <div className="flex max-w-prose flex-col gap-3">
        <h2 id="portada-como" className="text-lg font-semibold text-fg">
          {t("portada.como.titulo", {}, locale)}
        </h2>
        <p className="text-md text-fg-muted">{t("portada.como.intro", {}, locale)}</p>
      </div>
      <p className="overflow-x-auto rounded-md border border-border bg-surface-1 px-4 py-3 font-mono text-sm text-fg">
        <code>{t("portada.como.formula", {}, locale)}</code>
      </p>
      <ul className="grid gap-4 sm:grid-cols-2">
        {BLOQUES.map(({ clave, icono: Icono }) => (
          <li key={clave} className="flex gap-3 rounded-md border border-border bg-surface-1 p-4">
            <Icono className="mt-0.5 h-5 w-5 shrink-0 text-accent" aria-hidden strokeWidth={1.75} />
            <div className="flex min-w-0 flex-col gap-1">
              <h3 className="text-md font-semibold text-fg">{t(`portada.como.${clave}.titulo` as ClaveI18n, {}, locale)}</h3>
              <p className="text-sm text-fg-muted">{t(`portada.como.${clave}.texto` as ClaveI18n, {}, locale)}</p>
            </div>
          </li>
        ))}
      </ul>
      <div className="flex flex-col gap-2 rounded-md border border-accent/30 bg-accent-soft/40 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-col gap-1">
          <h3 className="text-md font-semibold text-fg">{t("portada.como.abierto.titulo", {}, locale)}</h3>
          <p className="text-sm text-fg-muted">{t("portada.como.abierto.texto", {}, locale)}</p>
        </div>
        <a
          href={URL_REPOSITORIO}
          target="_blank"
          rel="noopener noreferrer"
          className="shrink-0 text-sm font-medium text-accent underline-offset-2 outline-none hover:underline focus-visible:foco"
        >
          {t("portada.como.abierto.enlace", {}, locale)}
        </a>
      </div>
    </section>
  );
}
