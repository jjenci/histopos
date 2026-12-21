"use client";

// ─────────────────────────────────────────────────────────────────────────────
// La tabla de una faceta: página a página por cursor (keyset), con las
// columnas que declara la propia respuesta. Lo único que sabe de cada faceta es
// cómo enlazar: una fila de `hijos`, `relaciones`, `cronologia` o `definicion`
// lleva a otro agente; una de `datos` (sujeto) se despliega en sus valores; una
// de `geometrias` ofrece su GeoJSON. La de `datos` (sujeto) tiene además la vista «Dato» (`VistaDato`:
// la cifra del mapa de cada indicador); por defecto se abre en «Series publicadas», como siempre.
// ─────────────────────────────────────────────────────────────────────────────

import { useInfiniteQuery } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, ExternalLink } from "lucide-react";
import { Link, useLocale, useT, type TFn } from "@/lib/i18n/navegacion";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { LoadingRow } from "@/components/ui/Spinner";
import { getFaceta, urlGeometria } from "@/lib/agentes/cliente";
import {
  etiquetaColumna,
  grupoColumnas,
  licenciaDeFila,
  mensajeErrorAgentes,
  valorDeCelda,
} from "@/lib/agentes/etiquetas";
import type { FiltrosAgentes } from "@/lib/agentes/filtros";
import type { ColumnaFaceta, Faceta } from "@/lib/agentes/tipos";
import { urnAPath } from "@/lib/agentes/urn";
import { textoRangoAnios } from "@/lib/core/historico";
import type { Locale } from "@/lib/i18n";
import { formatearNumero } from "@/lib/i18n/formato";
import { VistaDato } from "./VistaDato";

function formatear(v: unknown, col: ColumnaFaceta, t: TFn, locale: Locale): string {
  if (v === null || v === undefined) return "—";
  if (typeof v === "number") return col.numerica ? formatearNumero(v, undefined, locale) : String(v);
  if (typeof v === "boolean") return v ? t("explorar.tabla.si") : t("explorar.tabla.no");
  if (col.rango && typeof v === "string") return textoRangoAnios(v, locale);
  return String(v);
}

/** Los cuatro flags de licencia, en una celda, con NULL como «no consta»: es la
 *  misma regla tri-estado de la API (NULL cierra). El texto traducido se corta, y el `title` da
 *  el original, que es el que prevalece. */
function Licencia({ fila }: { fila: Record<string, unknown> }) {
  const t = useT();
  const locale = useLocale();
  const f = (k: string, si: string, no: string) =>
    fila[k] === true ? si : fila[k] === false ? no : `${si}?`;
  const original = String(fila.licencia ?? "");
  const licencia = licenciaDeFila(fila, locale);
  return (
    <span
      className="font-mono text-2xs text-fg-subtle"
      title={licencia === original ? original : t("seo.licencia.original", { licencia: original })}
    >
      {f("redistribuible", "R", "r")}
      {f("derivable", "D", "d")}
      {f("comercial", "C", "c")}
      {f("copyleft", "©", "-")}
      {fila.licencia ? ` ${licencia.slice(0, 28)}` : ""}
    </span>
  );
}

export function TablaFaceta({
  urn,
  faceta,
  filtros,
  serie,
  anidada = false,
}: {
  urn: string;
  faceta: Faceta;
  filtros: FiltrosAgentes;
  /** `datos` (sujeto): los valores de esta serie en vez de la lista de series. */
  serie?: string | null;
  anidada?: boolean;
}) {
  const t = useT();
  const locale = useLocale();
  const [abierta, setAbierta] = useState<string | null>(null);
  const [vista, setVista] = useState<"series" | "dato">("series");
  const { data, error, isLoading, fetchNextPage, hasNextPage, isFetchingNextPage } = useInfiniteQuery({
    queryKey: ["agentes", "faceta", urn, faceta.clave, filtros, serie ?? null],
    queryFn: ({ pageParam }) => getFaceta(urn, faceta.clave, filtros, { cursor: pageParam, serie }),
    initialPageParam: null as string | null,
    getNextPageParam: (ultima) => ultima.cursor,
  });

  // La faceta de los datos de una entidad (no la de los valores de una serie): «Dato» o «Series».
  const conVistaDato = faceta.tipo === "datos" && faceta.rol === "sujeto" && !serie && !anidada;
  const pestanas = conVistaDato ? (
    <div className="flex gap-1 px-1 pb-1" role="tablist">
      {(["series", "dato"] as const).map((v) => (
        <Button
          key={v}
          size="sm"
          variant="ghost"
          active={vista === v}
          role="tab"
          aria-selected={vista === v}
          title={t(v === "dato" ? "explorar.dato.pestanaDatoTitulo" : "explorar.dato.pestanaSeriesTitulo")}
          onClick={() => setVista(v)}
        >
          {t(v === "dato" ? "explorar.dato.pestanaDato" : "explorar.dato.pestanaSeries")}
        </Button>
      ))}
    </div>
  ) : null;
  if (conVistaDato && vista === "dato") {
    return (
      <div>
        {pestanas}
        <VistaDato urn={urn} faceta={faceta} filtros={filtros} />
      </div>
    );
  }

  if (error) return <EmptyState compact title={t("explorar.tabla.noConsulta")} hint={mensajeErrorAgentes(error, locale)} />;
  if (isLoading || !data) return <LoadingRow />;

  const columnas = data.pages[0]?.columnas ?? [];
  const filas = data.pages.flatMap((p) => p.filas);
  if (filas.length === 0) {
    return (
      <div>
        {pestanas}
        <EmptyState compact title={t("explorar.tabla.vacia")} />
      </div>
    );
  }

  const esDatosSujeto = faceta.tipo === "datos" && faceta.rol === "sujeto" && !serie;
  const desplegable = esDatosSujeto;
  const grupo = grupoColumnas(faceta, serie);

  return (
    <div className={anidada ? "pl-4 border-l border-border/60" : ""}>
      {pestanas}
      <table className="w-full text-xs border-collapse">
        <thead className="sticky top-0 bg-surface-1">
          <tr className="text-left text-fg-subtle border-b border-border">
            {desplegable && <th className="w-5" />}
            {columnas.map((c) => (
              <th key={c.clave} className={`px-2 py-1 font-medium whitespace-nowrap ${c.numerica ? "text-right" : ""}`}>
                {etiquetaColumna(grupo, c, locale)}
              </th>
            ))}
            <th className="w-16" />
          </tr>
        </thead>
        <tbody>
          {filas.map((fila, i) => {
            // La misma hija puede salir por dos cartografías: la fuente forma parte de la clave.
            const clave = `${String(fila.serie_id ?? fila.id ?? fila.urn ?? i)}${fila.fuente_id ? `·${String(fila.fuente_id)}` : ""}`;
            const abiertaEsta = desplegable && abierta === clave;
            const otroUrn = (fila.otro_urn ?? fila.urn) as string | undefined;
            return (
              <FilaYDetalle key={clave} abierta={abiertaEsta}>
                <tr
                  className={`border-b border-border/60 ${desplegable ? "cursor-pointer hover:bg-surface-2/60" : ""}`}
                  onClick={() => desplegable && setAbierta(abiertaEsta ? null : clave)}
                >
                  {desplegable && (
                    <td className="pl-1 text-fg-subtle">
                      {abiertaEsta ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
                    </td>
                  )}
                  {columnas.map((c) => {
                    const valor = valorDeCelda(grupo, c.clave, fila, locale);
                    return (
                      <td
                        key={c.clave}
                        data-dato
                        className={`px-2 py-1 max-w-xs truncate text-fg-muted ${c.numerica ? "text-right num" : ""}`}
                        title={String(valor ?? "")}
                      >
                        {c.clave === "licencia" ? (
                          <Licencia fila={fila} />
                        ) : (c.clave === "nombre" || c.clave === "otro_nombre") && otroUrn ? (
                          <Link
                            href={`/explorador/${urnAPath(otroUrn)}`}
                            className="text-fg hover:underline"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {formatear(valor, c, t, locale)}
                          </Link>
                        ) : (
                          formatear(valor, c, t, locale)
                        )}
                      </td>
                    );
                  })}
                  <td className="px-1 text-right whitespace-nowrap">
                    {faceta.tipo === "geometrias" && fila.id != null && (
                      <a
                        href={urlGeometria(urn, String(fila.id))}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-0.5 text-2xs text-fg-subtle hover:text-fg"
                        title={t("explorar.tabla.geojsonTitulo")}
                      >
                        {t("explorar.tabla.geojson")} <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                    {faceta.tipo === "hijos" && typeof fila.n_hijos === "number" && fila.n_hijos > 0 && (
                      <Link
                        href={`/explorador?tipo=entidad&padre=${encodeURIComponent(String(fila.urn))}${
                          fila.fuente_id ? `&fuente=${encodeURIComponent(String(fila.fuente_id))}` : ""
                        }`}
                        className="text-2xs text-fg-subtle hover:text-fg"
                        title={t("explorar.tabla.bajarTitulo")}
                      >
                        {t("explorar.tabla.bajar")}
                      </Link>
                    )}
                  </td>
                </tr>
                {abiertaEsta && (
                  <tr>
                    <td colSpan={columnas.length + 2} className="p-0">
                      <TablaFaceta urn={urn} faceta={faceta} filtros={filtros} serie={String(fila.serie_id)} anidada />
                    </td>
                  </tr>
                )}
              </FilaYDetalle>
            );
          })}
        </tbody>
      </table>
      {hasNextPage && (
        <div className="p-1.5">
          <Button size="sm" variant="ghost" disabled={isFetchingNextPage} onClick={() => fetchNextPage()}>
            {isFetchingNextPage ? t("explorar.tabla.cargando") : t("explorar.tabla.cargarMas")}
          </Button>
        </div>
      )}
    </div>
  );
}

/** Dos `<tr>` hermanos sin envoltorio: las tablas no admiten un div entre filas. */
function FilaYDetalle({ children }: { children: React.ReactNode; abierta: boolean }) {
  return <>{children}</>;
}
