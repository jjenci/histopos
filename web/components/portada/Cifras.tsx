// «Lo que hay dentro hoy»: las cifras del README, grandes. Son constantes (ver
// `lib/portada/cifras.ts`): la portada no consulta la base de datos.

import { t, type ClaveI18n, type Locale } from "@/lib/i18n";
import { formatearFecha } from "@/lib/i18n/formato";
import { CIFRAS, FECHA_RECUENTO, formatearCifra } from "@/lib/portada/cifras";
import { CONTENEDOR } from "./Portada";

interface Cifra {
  valor: number;
  etiqueta: ClaveI18n;
  params?: Record<string, string | number>;
}

/** Nueve cifras: tres filas de tres en escritorio, dos columnas en móvil. */
const CIFRAS_PORTADA: readonly Cifra[] = [
  { valor: CIFRAS.indicadores, etiqueta: "portada.cifras.indicadores" },
  { valor: CIFRAS.series, etiqueta: "portada.cifras.series" },
  { valor: CIFRAS.observaciones, etiqueta: "portada.cifras.observaciones" },
  { valor: CIFRAS.fuentes, etiqueta: "portada.cifras.fuentes" },
  { valor: CIFRAS.municipios, etiqueta: "portada.cifras.municipios" },
  { valor: CIFRAS.secciones, etiqueta: "portada.cifras.secciones" },
  { valor: CIFRAS.paises, etiqueta: "portada.cifras.paises" },
  { valor: CIFRAS.regionesAdm1, etiqueta: "portada.cifras.regiones" },
  {
    valor: CIFRAS.elecciones,
    etiqueta: "portada.cifras.elecciones",
    params: { desde: CIFRAS.eleccionesDesde, hasta: CIFRAS.eleccionesHasta },
  },
];

export function Cifras({ locale }: { locale: Locale }) {
  const fecha = formatearFecha(new Date(`${FECHA_RECUENTO}T00:00:00Z`), { dateStyle: "long", timeZone: "UTC" }, locale);
  return (
    <section aria-labelledby="portada-cifras" className="border-y border-border bg-surface-1">
      <div className={`${CONTENEDOR} flex flex-col gap-6 py-12 md:py-16`}>
        <h2 id="portada-cifras" className="text-lg font-semibold text-fg">
          {t("portada.cifras.titulo", {}, locale)}
        </h2>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {CIFRAS_PORTADA.map((c) => (
            <li key={c.etiqueta} className="flex min-w-0 flex-col gap-1 rounded-md border border-border bg-surface-0 p-4">
              <span data-dato className="num text-num-xl font-semibold leading-tight text-fg md:text-titulo">
                {formatearCifra(c.valor, locale)}
              </span>
              <span className="text-sm text-fg-muted">{t(c.etiqueta, c.params, locale)}</span>
            </li>
          ))}
        </ul>
        <p className="text-xs text-fg-subtle">{t("portada.cifras.recuento", { fecha }, locale)}</p>
      </div>
    </section>
  );
}
