"use client";

// ─────────────────────────────────────────────────────────────────────────────
// El corazón de la pantalla: una fila por fuente, todas las fuentes a la vez.
//
// Con 22 fuentes cabe entera sin scroll, y esa es la razón de que exista: buscar
// la que va mal no debería requerir navegar. El orden es por salud (primero lo
// que reclama atención) y luego por prioridad del catálogo.
//
// Contrato de color, que se repite aquí porque es donde se rompería:
//   success = al día · danger = algo se rompió · warning = pide una decisión
//   accent  = en vuelo · fg-subtle = cuenta pero no reclama nada
// `filtradas` va SIEMPRE en fg-subtle. Ver `lib/ingesta/estado.ts`.
//
// Las fuentes **descartadas** no se pintan de entrada. No es esconderlas: es que
// la tabla contesta "¿qué falta por traer?", y una fuente que ya se evaluó y no
// da series no falta. Se cuentan bajo la tabla y se despliegan de un clic.
// ─────────────────────────────────────────────────────────────────────────────

import { useState } from "react";
import { Link, useLocale, useT } from "@/lib/i18n/navegacion";
import { Circle, Lock, LockOpen, Play, RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import {
  claseSalud,
  compacto,
  hace,
  motivoNoComprobar,
  motivoSalud,
  saludFuente,
  textoProxima,
  textoRetraso,
} from "@/lib/ingesta/estado";
import type { FuenteEstado, Salud } from "@/lib/ingesta/tipos";
import { TiraRuns } from "./TiraRuns";

const PESO_SALUD: Record<Salud, number> = { error: 0, atencion: 1, ok: 2, inactiva: 3 };

export function MatrizFuentes({
  fuentes,
  generadoEn,
  onLanzar,
  vigilanciaDisponible = false,
  onComprobar,
}: {
  fuentes: FuenteEstado[];
  generadoEn: string;
  /** Ausente en modo solo lectura: la fase 2 mira, la 3 acciona. */
  onLanzar?: (f: FuenteEstado) => void;
  /** La vista `ops.v_calendario` existe (migración 146). Sin ella no hay columnas
   *  «Próxima» y «Retraso» ni botón de comprobar: no se pinta una vigilancia que no hay. */
  vigilanciaDisponible?: boolean;
  /** «Comprobar ahora»: encola un `watch` de esa fuente. Ausente en solo lectura. */
  onComprobar?: (f: FuenteEstado) => void;
}) {
  const t = useT();
  const [verDescartadas, setVerDescartadas] = useState(false);
  const ahora = new Date(generadoEn);

  const descartadas = fuentes.filter((f) => f.ingestion_status === "descartada");
  const visibles = verDescartadas
    ? fuentes
    : fuentes.filter((f) => f.ingestion_status !== "descartada");

  const accionComprobar = vigilanciaDisponible && onComprobar !== undefined;

  const ordenadas = [...visibles].sort((a, b) => {
    const d = PESO_SALUD[saludFuente(a, ahora)] - PESO_SALUD[saludFuente(b, ahora)];
    if (d !== 0) return d;
    return (a.prioridad ?? 9) - (b.prioridad ?? 9) || a.source_id.localeCompare(b.source_id);
  });

  return (
    <div className="rounded-md border border-border bg-surface-1 overflow-x-auto">
      <table className="w-full text-xs border-collapse">
        <thead>
          <tr className="text-left text-fg-subtle border-b border-border">
            <th className="w-6" />
            <th className="px-2 py-1.5 font-medium">{t("ingestaUi.matriz.fuente")}</th>
            <th className="px-2 py-1.5 font-medium">{t("ingestaUi.matriz.adaptador")}</th>
            <th className="px-1 py-1.5 font-medium" title={t("ingestaUi.matriz.licenciaAyuda")}>{t("ingestaUi.matriz.licencia")}</th>
            <th className="px-2 py-1.5 font-medium">{t("ingestaUi.matriz.dias")}</th>
            <th className="px-2 py-1.5 font-medium">{t("ingestaUi.matriz.ultimaCaptura")}</th>
            {vigilanciaDisponible && (
              <>
                <th className="px-2 py-1.5 font-medium" title={t("ingestaUi.matriz.proximaAyuda")}>
                  {t("ingestaUi.matriz.proxima")}
                </th>
                <th className="px-2 py-1.5 font-medium" title={t("ingestaUi.matriz.retrasoAyuda")}>
                  {t("ingestaUi.matriz.retraso")}
                </th>
              </>
            )}
            <th className="px-2 py-1.5 font-medium text-right">{t("ingestaUi.matriz.series")}</th>
            <th className="px-2 py-1.5 font-medium text-right">{t("ingestaUi.matriz.sinMapear")}</th>
            <th className="px-2 py-1.5 font-medium text-right">{t("ingestaUi.matriz.filtradas")}</th>
            <th className="px-2 py-1.5 font-medium text-right">{t("ingestaUi.matriz.obs")}</th>
            {(onLanzar || accionComprobar) && <th className="w-14" />}
          </tr>
        </thead>
        <tbody>
          {ordenadas.map((f) => (
            <Fila
              key={f.source_id}
              f={f}
              ahora={ahora}
              onLanzar={onLanzar}
              vigilanciaDisponible={vigilanciaDisponible}
              onComprobar={onComprobar}
            />
          ))}
        </tbody>
      </table>

      {descartadas.length > 0 && (
        <div className="border-t border-border px-2 py-1.5 text-xs text-fg-subtle">
          <button
            type="button"
            onClick={() => setVerDescartadas((v) => !v)}
            className="hover:text-fg cursor-pointer"
            title={descartadas.map((f) => `${f.source_id}: ${f.descarte_motivo}`).join(" · ")}
          >
            {t(verDescartadas ? "ingestaUi.matriz.ocultarDescartadas" : "ingestaUi.matriz.verDescartadas", {
              count: descartadas.length,
            })}
          </button>
        </div>
      )}
    </div>
  );
}

function Fila({
  f,
  ahora,
  onLanzar,
  vigilanciaDisponible,
  onComprobar,
}: {
  f: FuenteEstado;
  ahora: Date;
  onLanzar?: (f: FuenteEstado) => void;
  vigilanciaDisponible: boolean;
  onComprobar?: (f: FuenteEstado) => void;
}) {
  const t = useT();
  const locale = useLocale();
  const salud = saludFuente(f, ahora);
  const motivo = motivoSalud(f, ahora, locale);
  const enVuelo = f.job_activo !== null;
  const v = f.vigilancia;
  const proxima = textoProxima(v, ahora, locale);
  const motivoNoComprobarAhora = motivoNoComprobar(f, vigilanciaDisponible, locale);
  const comprobando = f.comprobando !== null;

  return (
    <tr className="border-b border-border/60 hover:bg-surface-2/60">
      <td className="pl-2">
        <Circle
          className={`h-2.5 w-2.5 fill-current ${enVuelo ? "text-accent animate-pulse" : claseSalud(salud)}`}
          aria-label={enVuelo ? t("ingestaUi.salud.enEjecucion") : t(`ingestaUi.salud.${salud}`)}
        />
      </td>

      {/* Una sola línea, y no dos, por una razón medida: con nombre y id
          apilados la fila mide ~34 px y las 22 fuentes no caben en 900 px de
          alto. En una línea miden ~24 px y la tabla entra entera, que es el
          objetivo de esta pantalla. */}
      <td className="px-2 py-0.5 min-w-0 max-w-0 w-[28%]">
        <Link
          href={`/ingesta/fuentes/${f.source_id}`}
          className="flex items-baseline gap-1.5 min-w-0 hover:underline"
          title={`${f.source_id} — ${motivo}`}
        >
          <span className="font-medium text-fg truncate">{f.nombre}</span>
          <span className="text-fg-subtle font-mono text-2xs truncate shrink-0 max-w-[45%]">
            {f.source_id}
          </span>
          {f.ingestion_status === "descartada" && (
            <span className="text-2xs text-fg-subtle shrink-0">{t("ingestaUi.matriz.descartada")}</span>
          )}
        </Link>
      </td>

      <td className="px-2 py-0.5">
        {f.tiene_adaptador ? (
          <Badge tono="acento" title={f.soporta_descubrimiento ? t("ingestaUi.matriz.conDescubrimiento") : undefined}>
            {f.soporta_descubrimiento ? t("ingestaUi.matriz.siS0") : t("ingestaUi.valor.si")}
          </Badge>
        ) : (
          <Badge tono="apagado" title={t("ingestaUi.matriz.sinAdaptadorAyuda")}>—</Badge>
        )}
      </td>

      <td className="px-1 py-0.5">
        {f.licencia_ok ? (
          <Lock className="h-3.5 w-3.5 text-success" aria-label={t("ingestaUi.matriz.conLicencia")} />
        ) : (
          <LockOpen
            className={`h-3.5 w-3.5 ${f.ingestion_status === "active" ? "text-danger" : "text-fg-subtle"}`}
            aria-label={t("ingestaUi.matriz.sinLicencia")}
          />
        )}
      </td>

      <td className="px-2 py-0.5">
        <TiraRuns dias={f.dias} hasta={ahora.toISOString()} />
      </td>

      <td
        className={`px-2 py-0.5 whitespace-nowrap ${salud === "atencion" && f.ultima_captura ? "text-warning" : "text-fg-muted"}`}
        title={f.ultima_captura ?? t("ingestaUi.embudo.sinCapturas")}
      >
        {hace(f.ultima_captura, ahora, locale)}
      </td>

      {vigilanciaDisponible && (
        <>
          <td className="px-2 py-0.5 whitespace-nowrap" title={proxima.title ?? v?.proxima_comprobacion ?? undefined}>
            <span className="inline-flex items-center gap-1">
              {v?.estado_vigilancia === "revision" && (
                <Badge tono="aviso" title={v.motivo_revision ?? t("ingestaUi.matriz.pideRevision")}>
                  {t("ingestaUi.matriz.revision")}
                </Badge>
              )}
              {v?.estado_vigilancia === "error" && (
                <Badge tono="error" title={v.ultimo_error ?? t("ingestaUi.motivo.comprobacion")}>
                  {v.errores_consecutivos > 0
                    ? t("ingestaUi.matriz.errorVeces", { n: v.errores_consecutivos })
                    : t("ingestaUi.matriz.error")}
                </Badge>
              )}
              <span
                className={
                  v?.estado_vigilancia === "vencida" ? "text-warning" : "text-fg-muted"
                }
              >
                {proxima.texto}
              </span>
            </span>
          </td>
          <td
            className={`px-2 py-0.5 whitespace-nowrap num ${
              v?.estado_vigilancia === "retrasada" ? "text-warning" : "text-fg-muted"
            }`}
          >
            {textoRetraso(v, locale)}
          </td>
        </>
      )}

      <td className="px-2 py-0.5 text-right num text-fg-muted">
        {f.series_catalogadas > 0 ? (
          <span title={t("ingestaUi.matriz.seriesAyuda", { publicadas: f.series_publicadas, catalogadas: f.series_catalogadas })}>
            {f.series_publicadas}
            <span className="text-fg-subtle"> / {f.series_catalogadas}</span>
          </span>
        ) : (
          <span className="text-fg-subtle">—</span>
        )}
      </td>

      <td className="px-2 py-0.5 text-right num">
        {f.sin_mapear > 0 ? (
          <Badge tono="aviso" title={t("ingestaUi.matriz.sinMapearAyuda")}>
            {f.sin_mapear}
          </Badge>
        ) : (
          <span className="text-fg-subtle">0</span>
        )}
      </td>

      {/* Filtradas: fuera de alcance a propósito. Gris, siempre. */}
      <td
        className="px-2 py-0.5 text-right num text-fg-subtle"
        title={t("ingestaUi.matriz.filtradasAyuda")}
      >
        {f.filtradas || "—"}
      </td>

      <td className="px-2 py-0.5 text-right num text-fg-muted" title={t("ingestaUi.matriz.obsAyuda")}>
        {f.observaciones ? compacto(f.observaciones, locale) : <span className="text-fg-subtle">—</span>}
      </td>

      {(onLanzar || (vigilanciaDisponible && onComprobar)) && (
        <td className="pr-2 py-0.5 text-right whitespace-nowrap">
          {vigilanciaDisponible && onComprobar && (
            <button
              type="button"
              disabled={motivoNoComprobarAhora !== null}
              aria-label={t("ingestaUi.matriz.comprobar", { nombre: f.nombre })}
              title={motivoNoComprobarAhora ?? t("ingestaUi.matriz.comprobarAyuda")}
              onClick={() => onComprobar(f)}
              className="mr-1.5 text-accent hover:text-accent-hover disabled:text-fg-subtle disabled:cursor-not-allowed cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${comprobando ? "animate-spin" : ""}`} />
            </button>
          )}
          {onLanzar && (
            <button
              type="button"
              disabled={!f.tiene_adaptador || f.series_catalogadas === 0 || enVuelo}
              title={
                enVuelo
                  ? t("ingestaUi.matriz.lanzarEnCurso")
                  : !f.tiene_adaptador
                    ? t("ingestaUi.matriz.lanzarSinAdaptador")
                    : f.series_catalogadas === 0
                      ? t("ingestaUi.matriz.lanzarSinSeries")
                      : t("ingestaUi.matriz.lanzar")
              }
              onClick={() => onLanzar(f)}
              className="text-accent hover:text-accent-hover disabled:text-fg-subtle disabled:cursor-not-allowed cursor-pointer"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
            </button>
          )}
        </td>
      )}
    </tr>
  );
}
