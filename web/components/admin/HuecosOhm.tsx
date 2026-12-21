"use client";

// Backlog de huecos de OpenHistoricalMap: lo calcula `hist.huecos_ohm()` (154) bajo
// demanda —es lento— y aquí solo se lee, se filtra por tipo y se salta al mapa o al
// procedimiento. Orden y puntuación, de SQL.

import { useRef, useState } from "react";
import { Link, useLocale, useT } from "@/lib/i18n/navegacion";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import {
  TIPOS_HUECO,
  ayudasTipoHueco,
  enlaceMapaHueco,
  etiquetaTipoHueco,
  type Hueco,
  type RespuestaHuecos,
  type TipoHueco,
} from "@/lib/dominios/historico/huecosOhm";
import { URL_PROCEDIMIENTO_EDITORIAL } from "@/lib/core/territorios";
import { mensajeDeError } from "@/lib/adminErroresCliente";
import type { Locale } from "@/lib/i18n";
import { formatearFechaHora, formatearNumero } from "@/lib/i18n/formato";

const URL_API = "/api/admin/hist/huecos";
const nf = (n: number | null, locale: Locale, d = 0) =>
  n == null ? "—" : formatearNumero(n, { maximumFractionDigits: d }, locale);

async function pedir(tipo: TipoHueco | "", refrescar: boolean): Promise<RespuestaHuecos> {
  const qs = new URLSearchParams({ limite: "200" });
  if (tipo) qs.set("tipo", tipo);
  if (refrescar) qs.set("refrescar", "1");
  const r = await fetch(`${URL_API}?${qs}`);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(mensajeDeError(j, r.status));
  return j as RespuestaHuecos;
}

export function HuecosOhm() {
  const t = useT();
  const locale = useLocale();
  const [pedido, setPedido] = useState(false);
  // Para la siguiente lectura solamente: un ref y no un estado, que llegaría tarde al refetch.
  const refrescar = useRef(false);
  const [tipo, setTipo] = useState<TipoHueco | "">("");
  const { data, error, isFetching, refetch } = useQuery({
    queryKey: ["admin", "hist", "huecos", tipo],
    queryFn: () => {
      const r = refrescar.current;
      refrescar.current = false;
      return pedir(tipo, r);
    },
    enabled: pedido,
    staleTime: Infinity,
    retry: false,
  });
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-fg-muted max-w-3xl">
        {t("admin.huecos.intro")}{" "}
        <a href={URL_PROCEDIMIENTO_EDITORIAL} target="_blank" rel="noreferrer" className="text-accent hover:underline">
          {t("admin.huecos.comoSeCorrige")}
        </a>
        .
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="primary"
          size="sm"
          disabled={isFetching}
          onClick={() => {
            if (!pedido) setPedido(true);
            else void refetch();
          }}
        >
          {isFetching ? t("admin.huecos.calculando") : data ? t("admin.huecos.volverALeer") : t("admin.huecos.calcular")}
        </Button>
        {data?.disponible && (
          <Button
            size="sm"
            disabled={isFetching}
            title={t("admin.huecos.recalcularAyuda")}
            onClick={() => {
              refrescar.current = true;
              void refetch();
            }}
          >
            {t("admin.huecos.recalcular")}
          </Button>
        )}
      </div>

      {error && (
        <div role="alert" className="text-sm text-danger bg-danger/10 rounded px-3 py-2">
          {error instanceof Error ? error.message : t("admin.huecos.errorGenerico")}
        </div>
      )}
      {data && !data.disponible && (
        <div role="note" className="text-sm text-warning bg-warning/10 rounded px-3 py-2">
          {mensajeDeError({ error: "unavailable", message: data.motivo }, 200, locale)}
        </div>
      )}
      {data?.disponible && <Tabla datos={data} tipo={tipo} setTipo={setTipo} />}
    </div>
  );
}

function Tabla({
  datos,
  tipo,
  setTipo,
}: {
  datos: Extract<RespuestaHuecos, { disponible: true }>;
  tipo: TipoHueco | "";
  setTipo: (t: TipoHueco | "") => void;
}) {
  const t = useT();
  const locale = useLocale();
  return (
    <>
      <div className="flex flex-wrap items-center gap-1" role="group" aria-label={t("admin.huecos.filtrarTipo")}>
        <FiltroTipo activo={tipo === ""} onClick={() => setTipo("")}>
          {t("admin.huecos.todos", { n: nf(datos.total, locale) })}
        </FiltroTipo>
        {TIPOS_HUECO.map((x) => (
          <FiltroTipo key={x} activo={tipo === x} onClick={() => setTipo(x)} title={ayudasTipoHueco(locale)[x]}>
            {etiquetaTipoHueco(x, locale)} ({nf(datos.totales[x] ?? 0, locale)})
          </FiltroTipo>
        ))}
      </div>
      <p className="text-xs text-fg-subtle">
        {t(datos.cache ? "admin.huecos.calculadoCache" : "admin.huecos.calculado", {
          fecha: formatearFechaHora(new Date(datos.calculadoEn), undefined, locale),
          n: datos.huecos.length,
        })}
      </p>
      {datos.huecos.length === 0 ? (
        <p className="text-sm text-fg-subtle">{t("admin.huecos.vacio")}</p>
      ) : (
        <div className="overflow-auto">
          <table className="w-full text-xs" data-testid="tabla-huecos-ohm">
            <thead>
              <tr className="text-left text-fg-subtle">
                <th className="font-medium py-1 text-right pr-2">{t("admin.huecos.puntos")}</th>
                <th className="font-medium">{t("admin.huecos.tipo")}</th>
                <th className="font-medium">{t("admin.huecos.entidad")}</th>
                <th className="font-medium">{t("admin.huecos.sinLinde")}</th>
                <th className="font-medium text-right">{t("admin.huecos.anios")}</th>
                <th className="font-medium text-right">{t("admin.huecos.km2")}</th>
                <th className="font-medium text-right">{t("admin.huecos.zoom")}</th>
                <th className="font-medium">{t("admin.huecos.motivo")}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {datos.huecos.map((h, i) => (
                <Fila key={`${h.tipo}-${h.polity_id ?? ""}-${h.relation_id ?? ""}-${i}`} h={h} />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

function FiltroTipo({ activo, onClick, title, children }: { activo: boolean; onClick: () => void; title?: string; children: React.ReactNode }) {
  return (
    <button
      type="button"
      title={title}
      aria-pressed={activo}
      onClick={onClick}
      className={`text-xs rounded px-2 py-1 ${activo ? "bg-accent text-accent-fg" : "text-fg-subtle hover:bg-surface-2"}`}
    >
      {children}
    </button>
  );
}

function Fila({ h }: { h: Hueco }) {
  const t = useT();
  const locale = useLocale();
  const mapa = enlaceMapaHueco(h.vigencia);
  return (
    <tr className="border-t border-border/60 align-top">
      <td className="py-1 text-right num pr-2">{nf(h.puntos, locale, 2)}</td>
      <td>
        {etiquetaTipoHueco(h.tipo, locale)}
        {h.accion === "identidad" && <Badge className="ml-1">{t("admin.huecos.alias")}</Badge>}
      </td>
      <td>
        {h.nombre ?? "—"}
        {(h.ref || h.relation_id != null) && (
          <div className="font-mono text-2xs text-fg-subtle">{h.ref ?? t("admin.huecos.relacion", { id: String(h.relation_id) })}</div>
        )}
      </td>
      <td className="font-mono text-2xs whitespace-nowrap">{h.vigencia ?? "—"}</td>
      <td className="text-right num">{nf(h.anios, locale)}</td>
      <td className="text-right num" title={h.km2_fuente ?? undefined}>{nf(h.km2, locale)}</td>
      <td className="text-right num">{h.zoom_min ?? "—"}</td>
      <td className="max-w-xs text-fg-muted">
        {h.motivo ?? "—"}
        {h.fixme && <div className="text-fg-subtle">{t("admin.huecos.fixme", { texto: h.fixme })}</div>}
      </td>
      <td className="whitespace-nowrap pl-2 text-right">
        {mapa && h.accion === "linde" && (
          <Link href={mapa} target="_blank" className="text-accent hover:underline mr-2">
            {t("admin.huecos.verMapa")}
          </Link>
        )}
        <a href={URL_PROCEDIMIENTO_EDITORIAL} target="_blank" rel="noreferrer" className="text-fg-subtle hover:text-fg">
          {h.accion === "identidad" ? t("admin.huecos.catalogoAlias") : t("admin.huecos.comoCorregirlo")}
        </a>
      </td>
    </tr>
  );
}
