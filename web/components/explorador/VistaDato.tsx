"use client";

// ─────────────────────────────────────────────────────────────────────────────
// La vista «Dato» de la faceta `datos` de una entidad (generalización, fase 4, D5): una fila por
// indicador con la cifra que enseña el MAPA para esa entidad (su expresión por defecto, su año, su
// fuente y, si las hay, la sustitución o la reconstrucción que el mapa declara). Una sola petición
// (`/api/agentes/<urn>/datos?vista=dato`), que el servidor resuelve con `servirDatos`, el mismo sitio
// que el mapa. Con un año suelto en los filtros, ese año; si no, lo último de cada indicador (lo que
// abre el mapa). Lo bloqueado por licencia sale marcado y sin cifra. Si la entidad es una unidad en
// varias vistas del mapa (un país en el mundo y en su propio mapa, con sus series nacionales), cada
// fila dice de qué vista es; si un indicador tiene cifra en las dos, salen las dos.
// ─────────────────────────────────────────────────────────────────────────────

import { useQuery } from "@tanstack/react-query";
import { EmptyState } from "@/components/ui/EmptyState";
import { LoadingRow } from "@/components/ui/Spinner";
import { ESQUEMA_PAIS, etiquetaNivelCodigo, mensajeErrorAgentes, nombreDeEnlace } from "@/lib/agentes/etiquetas";
import { nombreDeNivel } from "@/lib/core/nombreNivel";
import { filtrosAParams, type FiltrosAgentes } from "@/lib/agentes/filtros";
import type { FilaDato, VistaDeNivel } from "@/lib/agentes/facetas";
import type { Faceta } from "@/lib/agentes/tipos";
import { urnAPath } from "@/lib/agentes/urn";
import type { Locale } from "@/lib/i18n";
import { etiquetaCatalogo, etiquetaUnidad } from "@/lib/i18n/catalogo";
import { formatearNumero } from "@/lib/i18n/formato";
import { useLocale, useT, type TFn } from "@/lib/i18n/navegacion";

/** Lo que devuelve la ruta con `vista=dato`. */
export interface RespuestaVistaDato {
  nivel: string | null;
  /** Las vistas del mapa en que la entidad es una unidad (la primera, la de su posición). */
  vistas: VistaDeNivel[];
  anio: number | null;
  filas: FilaDato[];
}

/**
 * El nombre legible de una vista: el de su nivel (`nombreDeNivel`: la etiqueta curada, la de las
 * fichas, traducida; el mundo, por su nombre; D14) o, si nadie lo nombra, el de siempre por su código; y el mapa en que lo es («País en el mapa de
 * Mundo»).
 */
export function etiquetaVista(v: VistaDeNivel, t: TFn, locale: Locale): string {
  const nivel = nombreDeNivel(v.nivel, { locale, curada: v.etiqueta }) ?? etiquetaNivelCodigo(v.nivel, locale);
  if (!v.ambito) return nivel;
  const urn = v.ambito.iso3 ? `entidad:${ESQUEMA_PAIS}:${v.ambito.iso3}` : `entidad:id:${v.ambito.id}`;
  return t("explorar.dato.enElMapaDe", { nivel, ambito: nombreDeEnlace(v.ambito.nombre, urn, locale) });
}

/** La URL de la vista «Dato» (la misma ruta de la faceta, con `vista=dato` y los filtros). */
export function urlVistaDato(urn: string, faceta: string, filtros: Partial<FiltrosAgentes>): string {
  const p = filtrosAParams(filtros);
  p.set("vista", "dato");
  return `/api/agentes/${urnAPath(urn)}/${encodeURIComponent(faceta)}?${p.toString()}`;
}

async function pedirVistaDato(url: string): Promise<RespuestaVistaDato> {
  const r = await fetch(url);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.message ?? `HTTP ${r.status}`), { codigo: j.error, status: r.status });
  return j as RespuestaVistaDato;
}

/** La nota de una fila: bloqueada, sustitución, reconstrucción. Vacía si no hay nada que decir. */
export function notaDeFila(f: FilaDato, t: TFn): string {
  if (f.estado === "bloqueada") return t("explorar.dato.bloqueada", { flag: f.bloqueo ?? "" });
  const partes: string[] = [];
  if (f.origen === "reconstruido") partes.push(t("explorar.dato.reconstruido"));
  else if (f.origen === "repartido") partes.push(t("explorar.dato.repartido"));
  else if (f.origen === "aproximado") partes.push(t("explorar.dato.aproximado"));
  if (f.sustitucion) partes.push(t("explorar.dato.sustituye", { de: f.sustitucion.de }));
  return partes.join(" · ");
}

function nombreIndicador(f: FilaDato, locale: Locale): string {
  return locale === "es" ? f.indicador_nombre : etiquetaCatalogo("indicador", f.indicador, "nombre", f.indicador_nombre, locale);
}

export function VistaDato({ urn, faceta, filtros }: { urn: string; faceta: Faceta; filtros: FiltrosAgentes }) {
  const t = useT();
  const locale = useLocale();
  const url = urlVistaDato(urn, faceta.clave, filtros);
  const { data, error, isLoading } = useQuery({ queryKey: ["agentes", "dato", url], queryFn: () => pedirVistaDato(url) });

  if (error) return <EmptyState compact title={t("explorar.tabla.noConsulta")} hint={mensajeErrorAgentes(error, locale)} />;
  if (isLoading || !data) return <LoadingRow />;
  if (data.filas.length === 0 || data.nivel === null) return <EmptyState compact title={t("explorar.dato.vacia")} />;

  const vistas = data.vistas ?? [];
  const etiquetas = new Map(vistas.map((v) => [v.nivel, etiquetaVista(v, t, locale)]));
  // La columna «Vista» y la cabecera de varias vistas, solo si hay FILAS de más de una vista: un país
  // con una vista nacional vacía (casi todos) se lee como una sola vista, la que tiene filas.
  const conFilas = [...new Set(data.filas.map((f) => f.nivel))];
  const varias = conFilas.length > 1;
  const unica = conFilas[0] ?? data.nivel;
  const nivel = etiquetas.get(unica) ?? nombreDeNivel(unica, { locale }) ?? etiquetaNivelCodigo(unica, locale);
  const cabecera = varias
    ? data.anio !== null ? t("explorar.dato.cabeceraVarias", { anio: String(data.anio) }) : t("explorar.dato.cabeceraVariasUltimo")
    : data.anio !== null ? t("explorar.dato.cabecera", { nivel, anio: String(data.anio) }) : t("explorar.dato.cabeceraUltimo", { nivel });
  return (
    <div>
      <p className="px-2 py-1 text-2xs text-fg-subtle">
        {cabecera}
      </p>
      <table className="w-full text-xs border-collapse">
        <thead className="sticky top-0 bg-surface-1">
          <tr className="text-left text-fg-subtle border-b border-border">
            <th className="px-2 py-1 font-medium">{t("explorar.dato.indicador")}</th>
            {varias && <th className="px-2 py-1 font-medium">{t("explorar.dato.vista")}</th>}
            <th className="px-2 py-1 font-medium">{t("explorar.dato.anio")}</th>
            <th className="px-2 py-1 font-medium text-right">{t("explorar.dato.valor")}</th>
            <th className="px-2 py-1 font-medium">{t("explorar.dato.unidad")}</th>
            <th className="px-2 py-1 font-medium">{t("explorar.dato.fuente")}</th>
            <th className="px-2 py-1 font-medium">{t("explorar.dato.nota")}</th>
          </tr>
        </thead>
        <tbody>
          {data.filas.map((f) => (
            <tr key={`${f.indicador} ${f.nivel}`} className="border-b border-border/60" data-indicador={f.indicador} data-nivel={f.nivel} data-estado={f.estado}>
              <td className="px-2 py-1 max-w-xs truncate text-fg">{nombreIndicador(f, locale)}</td>
              {varias && <td className="px-2 py-1 text-fg-muted whitespace-nowrap">{etiquetas.get(f.nivel) ?? nombreDeNivel(f.nivel, { locale }) ?? etiquetaNivelCodigo(f.nivel, locale)}</td>}
              <td className="px-2 py-1 text-fg-muted whitespace-nowrap">{f.periodo ?? (f.anyo !== null ? String(f.anyo) : "—")}</td>
              <td className="px-2 py-1 text-right num text-fg-muted" data-dato>
                {f.valor !== null ? formatearNumero(f.valor, undefined, locale) : "—"}
              </td>
              <td className="px-2 py-1 text-fg-muted">{f.unidad ? etiquetaUnidad(f.unidad, locale) : ""}</td>
              <td className="px-2 py-1 max-w-[14rem] truncate text-fg-muted" title={f.fuente ?? ""}>
                {f.fuente_nombre ?? f.fuente ?? "—"}
              </td>
              <td className="px-2 py-1 text-2xs text-fg-subtle">{notaDeFila(f, t)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
