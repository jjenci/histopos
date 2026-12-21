// ─────────────────────────────────────────────────────────────────────────────
// El bloque de una ficha que sale en el HTML del servidor, sin JavaScript: el nombre como
// único h1, los datos destacados con su fuente, dónde está (las migas, de «Inicio» a la
// ficha), qué contiene (hijos), sus iguales (hermanos), sus relaciones, sus códigos y el
// crédito con su licencia. Todo
// son enlaces `<a>` al urn canónico, con texto descriptivo (el nombre del sitio, nunca
// «abrir» o «aquí»).
//
// Síncrono y sin hooks: recibe lo ya cargado (`cargarFichaSeo`) y lo pinta. Debajo va la
// isla interactiva (`AgenteInteractivo`), que no repite nada de esto.
// ─────────────────────────────────────────────────────────────────────────────

import { Link } from "@/lib/i18n/navegacion";
import { etiquetaTipoAgente } from "@/lib/agentes/etiquetas";
import type { EnlaceSeo, FichaSeo } from "@/lib/agentes/seo";
import { enlaceMapaDeAgente } from "@/lib/core/menuUbicacion";
import { esLocale, rutaLocal } from "@/lib/i18n";
import { formatearValor } from "@/lib/seo/metadatos";
import { LOCALE_DEFECTO, pathFicha, prefijoLocale } from "@/lib/seo/sitio";
import { t } from "@/lib/seo/textos";

function Enlaces({ lista, locale }: { lista: readonly EnlaceSeo[]; locale: string }) {
  return (
    <ul className="grid gap-x-6 gap-y-1 sm:grid-cols-2 lg:grid-cols-3">
      {lista.map((e) => (
        <li key={e.urn}>
          <Link data-dato prefetch={false} href={pathFicha(e.urn, locale)} className="text-accent hover:underline">
            {e.nombre}
          </Link>
          {e.nivel && <span data-dato className="text-fg-muted"> · {e.nivel}</span>}
        </li>
      ))}
    </ul>
  );
}

function Bloque({ id, titulo, children }: { id: string; titulo: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="mt-6">
      <h2 id={id} className="mb-2 text-base font-semibold text-fg">
        {titulo}
      </h2>
      {children}
    </section>
  );
}

export function ResumenFicha({ ficha: d, locale = LOCALE_DEFECTO }: { ficha: FichaSeo; locale?: string }) {
  const f = d.ficha;
  const idioma = esLocale(locale) ? locale : "es";
  // Con su prefijo aquí mismo: este componente recibe el idioma por parámetro, no del contexto.
  const enlaceBase = enlaceMapaDeAgente(f.mapa, f.mapaHist, null);
  const enlaceMapa = enlaceBase && rutaLocal(enlaceBase, idioma);
  const hayTraducidas = d.fuentes.some((c) => c.licenciaOriginal);
  // «Ver todas» lleva a la lista del explorador; esa lista no se indexa (robots.txt).
  const urnPropio = d.urnCanonico ?? f.urn;
  const verTodas = `${prefijoLocale(locale)}/explorador?tipo=entidad&padre=${encodeURIComponent(urnPropio)}`;

  return (
    <article className="mx-auto w-full max-w-4xl px-4 py-5 text-sm text-fg-muted">
      <nav aria-label={t("seo.h.jerarquia", {}, locale)} className="mb-2">
        <ol className="flex flex-wrap items-center gap-x-1">
          <li>
            <Link prefetch={false} href={`${prefijoLocale(locale)}/`} className="text-accent hover:underline">
              {t("seo.breadcrumb.inicio", {}, locale)}
            </Link>
          </li>
          {d.ancestros.map((a) => (
            <li key={a.urn}>
              <span aria-hidden="true">› </span>
              <Link data-dato prefetch={false} href={pathFicha(a.urn, locale)} className="text-accent hover:underline">
                {a.nombre}
              </Link>
            </li>
          ))}
          <li aria-current="page">
            <span aria-hidden="true">› </span>
            <span data-dato>{f.nombre}</span>
          </li>
        </ol>
      </nav>
      <header>
        <h1 data-dato className="text-2xl font-semibold text-fg">
          {f.nombre}
        </h1>
        <p className="mt-1">
          {d.nivel ?? etiquetaTipoAgente(f.tipo.clave, "label_sing", f.tipo.label_sing, idioma)}
          {enlaceMapa && (
            <>
              {" · "}
              <Link href={enlaceMapa} prefetch={false} className="text-accent hover:underline">
                {t("seo.enlace.mapa", { nombre: f.nombre }, locale)}
              </Link>
            </>
          )}
        </p>
      </header>

      <Bloque id="seo-datos" titulo={t("seo.h.datos", {}, locale)}>
        {d.datos.length === 0 ? (
          <p>{t("seo.sin_datos", {}, locale)}</p>
        ) : (
          <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
            {d.datos.map((x) => (
              <div key={`${x.sourceId}:${x.indicador}`}>
                <dt data-dato className="font-medium text-fg">
                  {x.indicador}
                </dt>
                <dd>
                  <span data-dato className="text-lg font-semibold text-fg num">
                    {formatearValor(x.valor, x.unidad, locale)}
                  </span>
                  <span className="block">
                    {t("seo.dato.periodo", { anyo: x.periodo }, locale)} · <span data-dato>{x.fuente}</span>
                  </span>
                </dd>
              </div>
            ))}
          </dl>
        )}
      </Bloque>

      {d.hijos.length > 0 && (
        <Bloque id="seo-hijos" titulo={t("seo.h.hijos", {}, locale)}>
          <Enlaces lista={d.hijos} locale={locale} />
          {d.hijosTotal > d.hijos.length && (
            <p className="mt-2">
              <Link prefetch={false} href={verTodas} className="text-accent hover:underline">
                {t("seo.enlace.todas", { nombre: f.nombre }, locale)}
              </Link>
            </p>
          )}
        </Bloque>
      )}

      {d.hermanos.length > 0 && (
        <Bloque id="seo-hermanos" titulo={t("seo.h.hermanos", {}, locale)}>
          <Enlaces lista={d.hermanos} locale={locale} />
        </Bloque>
      )}

      {d.relaciones.length > 0 && (
        <Bloque id="seo-relaciones" titulo={t("seo.h.relaciones", {}, locale)}>
          <ul className="flex flex-col gap-1">
            {d.relaciones.map((r, i) => (
              <li key={`${r.etiqueta}:${r.nombre}:${i}`} data-dato>
                {r.etiqueta}{" "}
                {r.urn ? (
                  <Link prefetch={false} href={pathFicha(r.urn, locale)} className="text-accent hover:underline">
                    {r.nombre}
                  </Link>
                ) : (
                  <span className="text-fg">{r.nombre}</span>
                )}
              </li>
            ))}
          </ul>
        </Bloque>
      )}

      {f.codigos.length > 0 && (
        <Bloque id="seo-codigos" titulo={t("seo.h.codigos", {}, locale)}>
          <dl className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
            {f.codigos.map((c) => (
              <div key={`${c.esquema}:${c.codigo}`} data-dato className="flex gap-2">
                <dt className="shrink-0 font-mono text-xs">{c.esquema}</dt>
                <dd className="font-mono text-xs text-fg">{c.codigo}</dd>
              </div>
            ))}
          </dl>
        </Bloque>
      )}

      {d.fuentes.length > 0 && (
        <footer className="mt-6 border-t border-border pt-4">
          <h2 className="mb-2 text-base font-semibold text-fg">{t("seo.h.fuentes", {}, locale)}</h2>
          <p>{t("seo.fuentes.intro", {}, locale)}</p>
          <ul className="mt-1 flex flex-col gap-1">
            {d.fuentes.map((c) => (
              <li key={c.sourceId} data-dato>
                <span className="font-medium text-fg">{c.fuente}</span>
                {c.credito && c.credito !== c.fuente && <> · {c.credito}</>}
                {" · "}
                {c.licenciaOriginal ? (
                  <span title={t("seo.licencia.original", { licencia: c.licenciaOriginal }, locale)}>{c.licencia}</span>
                ) : (
                  c.licencia
                )}
                {c.marcas.length > 0 && <> ({c.marcas.join(", ")})</>}
              </li>
            ))}
          </ul>
          {hayTraducidas && <p className="mt-2 text-xs">{t("seo.licencia.prevalece", {}, locale)}</p>}
        </footer>
      )}
    </article>
  );
}
