"use client";

// ─────────────────────────────────────────────────────────────────────────────
// Un agente desplegado: su ficha (nombre, códigos, niveles según cartografía) y
// una sección por faceta con su conteo. Cada faceta se pide SOLO al abrirla y
// pagina con su propio cursor: desplegar España no trae sus 87.000 mesas.
//
// Cada sección es un ancla (`#poblacion`, §6.9) y, en la página propia del agente, desde
// `lg` hay un índice lateral fijo con las facetas (§8, regla 5: columna única hasta 1024).
// ─────────────────────────────────────────────────────────────────────────────

import { useQuery } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, ExternalLink } from "lucide-react";
import { Link, useLocale, useT } from "@/lib/i18n/navegacion";
import { useMemo, useState } from "react";
import { cn } from "@/components/ui/cn";
import { formatearNumero } from "@/lib/i18n/formato";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { LoadingRow } from "@/components/ui/Spinner";
import { getFicha } from "@/lib/agentes/cliente";
import SeccionFuentesEntidad from "@/lib/dominios/historico/ui/SeccionFuentesEntidad";
import { asOfDeAnio } from "@/lib/core/asOf";
import { esClaveEntidad } from "@/lib/core/clave";
import {
  etiquetaClaseAgente,
  etiquetaFaceta,
  etiquetaNivel,
  etiquetaNivelCodigo,
  etiquetaRolFaceta,
  etiquetaTipoAgente,
  mensajeErrorAgentes,
  nombreDeFicha,
} from "@/lib/agentes/etiquetas";
import type { FiltrosAgentes } from "@/lib/agentes/filtros";
import type { Faceta, FichaAgente as Ficha } from "@/lib/agentes/tipos";
import { urnAPath } from "@/lib/agentes/urn";
import { textoAnio, textoRangoAnios } from "@/lib/core/historico";
import { enlaceMapaDeAgente } from "@/lib/core/menuUbicacion";
import { TablaFaceta } from "./TablaFaceta";

const CAMPOS_OCULTOS = new Set(["geom", "geom_simple", "geom_simplificada"]);

export function FichaAgente({
  urn,
  filtros,
  abiertaPorDefecto = "ficha",
  enlaceCompleto = true,
  ocultarTitulo = false,
  indice = false,
}: {
  urn: string;
  filtros: FiltrosAgentes;
  /** Faceta que arranca abierta; `null` = ninguna. */
  abiertaPorDefecto?: string | null;
  enlaceCompleto?: boolean;
  /** La página ya tiene el nombre como h1 (ficha en servidor): no se repite. */
  ocultarTitulo?: boolean;
  /** El índice lateral de facetas desde `lg` (solo en la página propia del agente). */
  indice?: boolean;
}) {
  const t = useT();
  const locale = useLocale();
  // La búsqueda (`q`) es del listado: dentro de una ficha filtraría las hijas de España
  // por «españa». Los otros tres ejes (tiempo, datos, relaciones) sí bajan a las facetas.
  const filtrosFaceta = useMemo(() => ({ ...filtros, q: null }), [filtros]);
  const { data, error, isLoading } = useQuery({
    queryKey: ["agentes", "ficha", urn, filtrosFaceta],
    queryFn: () => getFicha(urn, filtrosFaceta),
  });
  // Llegar con `#poblacion` en la URL abre esa faceta: un ancla a una sección cerrada no
  // enseñaría nada. Se lee al nacer el estado (solo en cliente): las secciones no existen
  // hasta que llegan los datos, así que el servidor no pinta nada distinto.
  const [abiertas, setAbiertas] = useState<Set<string>>(() => {
    const ancla = typeof window === "undefined" ? "" : window.location.hash.slice(1);
    return new Set([...(abiertaPorDefecto ? [abiertaPorDefecto] : []), ...(ancla ? [ancla] : [])]);
  });

  const abrir = (clave: string) =>
    setAbiertas((s) => (s.has(clave) ? s : new Set(s).add(clave)));

  if (error) return <EmptyState compact title={t("explorador.ficha.noCargada")} hint={mensajeErrorAgentes(error, locale)} />;
  if (isLoading || !data) return <LoadingRow />;

  const alternar = (clave: string) =>
    setAbiertas((s) => {
      const n = new Set(s);
      if (n.has(clave)) n.delete(clave);
      else n.add(clave);
      return n;
    });

  const asOfFuentes =
    filtros.desde !== null && filtros.desde === filtros.hasta ? asOfDeAnio(filtros.desde) : (data.mapa?.asOf ?? null);

  const secciones = (
    <div className="flex min-w-0 flex-col gap-1">
      {data.tipo.facetas.map((fac) => (
        <Seccion
          key={fac.clave}
          tipo={data.tipo.clave}
          faceta={fac}
          conteo={data.conteos[fac.clave] ?? 0}
          abierta={abiertas.has(fac.clave)}
          onAlternar={() => alternar(fac.clave)}
        >
          {fac.tipo === "ficha" ? (
            <CamposFicha ficha={data} />
          ) : (
            <TablaFaceta urn={data.urn} faceta={fac} filtros={filtrosFaceta} />
          )}
        </Seccion>
      ))}
    </div>
  );

  return (
    <div className="flex flex-col gap-2 p-3 text-xs">
      <Cabecera ficha={data} enlaceCompleto={enlaceCompleto} filtros={filtros} ocultarTitulo={ocultarTitulo} />
      {/* Qué dice cada fuente, en el año filtrado o en el que el mapa la dibuja: es una
          pregunta con fecha, y un intervalo no es una fecha. */}
      {data.entidadId != null &&
        (asOfFuentes ? (
          <SeccionFuentesEntidad entidadId={data.entidadId} asOf={asOfFuentes} />
        ) : (
          data.mapaHist && <p className="text-2xs text-fg-subtle">{t("fronterasHist.entidad.pidaAnio")}</p>
        ))}
      {indice ? (
        <div className="lg:grid lg:grid-cols-[14rem_minmax(0,1fr)] lg:gap-4">
          {/* El índice: oculto hasta `lg` (columna única), fijo al desplazar desde ahí. El
              scroll es el del `<main>` de la página, así que `sticky` se pega a él. Pulsar
              una faceta la abre y el ancla lleva hasta ella. */}
          <nav
            aria-label={t("explorador.ficha.indice")}
            className="hidden lg:block lg:sticky lg:top-2 self-start"
          >
            <ul className="flex flex-col gap-0.5">
              {data.tipo.facetas.map((fac) => (
                <li key={fac.clave}>
                  <a
                    href={`#${fac.clave}`}
                    onClick={() => abrir(fac.clave)}
                    className={cn(
                      "flex items-center gap-2 rounded-md px-2 py-1 text-fg-muted hover:bg-surface-2 hover:text-fg",
                      abiertas.has(fac.clave) && "text-fg",
                    )}
                  >
                    <span className="min-w-0 flex-1 truncate">{etiquetaFaceta(data.tipo.clave, fac.clave, "label", fac.label, locale)}</span>
                    <span className="num text-2xs text-fg-subtle">{formatearNumero(data.conteos[fac.clave] ?? 0, undefined, locale)}</span>
                  </a>
                </li>
              ))}
            </ul>
          </nav>
          {secciones}
        </div>
      ) : (
        secciones
      )}
    </div>
  );
}

function Cabecera({
  ficha,
  enlaceCompleto,
  filtros,
  ocultarTitulo,
}: {
  ficha: Ficha;
  enlaceCompleto: boolean;
  filtros: FiltrosAgentes;
  ocultarTitulo: boolean;
}) {
  const t = useT();
  const locale = useLocale();
  const primario = ficha.codigos.find((c) => c.primario) ?? ficha.codigos[0];
  // Solo un año suelto viaja al mapa: un intervalo no es un año que el mapa pueda pintar.
  const anio = filtros.desde !== null && filtros.desde === filtros.hasta ? filtros.desde : null;
  const enlaceMapa = enlaceMapaDeAgente(ficha.mapa, ficha.mapaHist, anio);
  const enAnio = anio !== null && ficha.mapaHist !== null;
  // El enlace la selecciona por su clave (`id:N`: una comunidad, una provincia, un municipio o una
  // sección, fase 3, C5a–C8); el rótulo enseña su código, nunca la clave.
  const codigoMapa = ficha.mapa && esClaveEntidad(ficha.mapa.codigo) ? (primario?.codigo ?? "") : (ficha.mapa?.codigo ?? "");
  return (
    <header className="flex flex-wrap items-baseline gap-2">
      {!ocultarTitulo && (
        <h2 data-dato className="text-sm font-semibold text-fg">
          {nombreDeFicha(ficha, locale)}
        </h2>
      )}
      <Badge tono="apagado">{etiquetaTipoAgente(ficha.tipo.clave, "label_sing", ficha.tipo.label_sing, locale)}</Badge>
      {typeof ficha.campos.tipo === "string" && <Badge tono="neutro">{etiquetaClaseAgente(ficha.campos.tipo, locale)}</Badge>}
      {primario && (
        <span data-dato className="font-mono text-2xs text-fg-subtle" title={primario.esquema}>
          {primario.esquema}:{primario.codigo}
        </span>
      )}
      {ficha.niveles.map((n) => (
        <span key={n.fuente_id} data-dato className="text-2xs text-fg-muted" title={t("explorador.ficha.segun", { fuente: n.fuente_id })}>
          {etiquetaNivel(n.label, n.profundidad, locale)}
          <span className="text-fg-subtle"> · {n.fuente_id}</span>
        </span>
      ))}
      {typeof ficha.campos.vigencia === "string" && ficha.campos.vigencia !== "(,)" && (
        <span className="text-2xs text-fg-subtle" title={ficha.campos.vigencia}>
          {t("explorador.ficha.vigencia", { rango: textoRangoAnios(ficha.campos.vigencia, locale) })}
        </span>
      )}
      <span className="ml-auto inline-flex items-center gap-3">
        {enlaceMapa && (
          <Link
            href={enlaceMapa}
            className="inline-flex items-center gap-1 text-2xs text-fg-subtle hover:text-fg"
            title={
              enAnio
                ? t("explorador.ficha.verEnMapaHistorico", { anio: textoAnio(anio as number, locale), fuente: ficha.mapaHist?.fuente ?? "" })
                : t("explorador.ficha.verEnMapaTitulo", {
                    nivel: etiquetaNivelCodigo(ficha.mapa?.nivel ?? "", locale),
                    codigo: codigoMapa,
                  })
            }
          >
            {t("explorador.ficha.verEnMapa")}
          </Link>
        )}
        {enlaceCompleto && (
          <Link
            href={`/explorador/${urnAPath(ficha.urn)}`}
            className="inline-flex items-center gap-1 text-2xs text-fg-subtle hover:text-fg"
            title={t("explorador.ficha.abrirTitulo")}
          >
            {t("explorador.ficha.abrir")} <ExternalLink className="h-3 w-3" aria-hidden />
          </Link>
        )}
      </span>
    </header>
  );
}

function Seccion({
  tipo,
  faceta,
  conteo,
  abierta,
  onAlternar,
  children,
}: {
  /** La clave del tipo de agente: junto con la de la faceta, la de sus textos en el catálogo. */
  tipo: string;
  faceta: Faceta;
  conteo: number;
  abierta: boolean;
  onAlternar: () => void;
  children: React.ReactNode;
}) {
  const t = useT();
  const locale = useLocale();
  return (
    // El `id` es el ancla de la faceta (`#poblacion`); `scroll-mt` deja aire bajo la cabecera.
    <section id={faceta.clave} className="border border-border rounded scroll-mt-14">
      <button
        type="button"
        onClick={onAlternar}
        aria-expanded={abierta}
        className="w-full flex items-center gap-2 px-2 py-1.5 text-left hover:bg-surface-2/60 max-md:min-h-11"
        title={etiquetaFaceta(tipo, faceta.clave, "descripcion", faceta.descripcion, locale)}
      >
        {abierta ? <ChevronDown className="h-3 w-3 text-fg-subtle" aria-hidden /> : <ChevronRight className="h-3 w-3 text-fg-subtle" aria-hidden />}
        <span className="font-medium text-fg">{etiquetaFaceta(tipo, faceta.clave, "label", faceta.label, locale)}</span>
        {faceta.rol && (
          <span className="text-2xs text-fg-subtle">{t("explorador.ficha.comoRol", { rol: etiquetaRolFaceta(faceta.rol, locale) })}</span>
        )}
        <span className="ml-auto num text-fg-subtle">{formatearNumero(conteo, undefined, locale)}</span>
      </button>
      {abierta && <div className="border-t border-border max-h-[28rem] overflow-auto">{children}</div>}
    </section>
  );
}

function CamposFicha({ ficha }: { ficha: Ficha }) {
  const t = useT();
  const locale = useLocale();
  return (
    <div className="p-2 grid gap-3 md:grid-cols-2">
      {/* Los campos son la fila de la BD tal cual: su nombre es el de la columna y su valor, el dato. */}
      <dl data-dato className="flex flex-col gap-0.5">
        {Object.entries(ficha.campos)
          .filter(([k]) => !CAMPOS_OCULTOS.has(k))
          .map(([k, v]) => (
            <div key={k} className="flex gap-2">
              <dt className="text-fg-subtle shrink-0 w-32 truncate" title={k}>
                {k}
              </dt>
              <dd className="text-fg-muted break-all">
                {v === null || v === undefined ? "—" : typeof v === "object" ? JSON.stringify(v) : String(v)}
              </dd>
            </div>
          ))}
      </dl>
      {ficha.codigos.length > 0 && (
        <div>
          <h3 className="text-2xs uppercase tracking-wide text-fg-subtle mb-1">{t("explorador.ficha.codigos")}</h3>
          <ul data-dato className="flex flex-col gap-0.5">
            {ficha.codigos.map((c) => (
              <li key={`${c.esquema}:${c.codigo}`} className="flex gap-2 font-mono text-2xs">
                <span className="text-fg-subtle w-36 truncate" title={c.esquema}>
                  {c.esquema}
                </span>
                <Link href={`/explorador/${urnAPath(`${ficha.tipo.clave}:${c.esquema}:${c.codigo}`)}`} className="text-fg-muted hover:text-fg hover:underline">
                  {c.codigo}
                </Link>
                {c.vigencia !== "(,)" && (
                  <span className="text-fg-subtle" title={c.vigencia}>
                    {textoRangoAnios(c.vigencia, locale)}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
