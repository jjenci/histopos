"use client";

import { Link, useLocale, useT } from "@/lib/i18n/navegacion";
import type { ReactNode } from "react";
import type { TFn } from "@/lib/i18n/navegacion";
import { Badge } from "@/components/ui/Badge";
import { urnAPath } from "@/lib/agentes/urn";
import { parseVigencia, textoVigencia, vigenteEn } from "@/lib/core/territorios";
import { useTerritorios } from "./contexto";

/** Los tipos de `geo.entidad` que se conocen; uno nuevo sale tal cual, que es lo que hay. */
export function etiquetaTipoEntidad(tipo: string, t: TFn): string {
  if (tipo === "territorio" || tipo === "agrupacion" || tipo === "asentamiento") return t(`territorios.tipoEntidad.${tipo}`);
  return tipo;
}

export const inputCls =
  "h-7 rounded-md border border-border bg-surface-2 px-2 text-xs text-fg focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/60";

export function Seccion({ titulo, acciones, children }: { titulo: string; acciones?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-lg border border-border bg-surface-1">
      <header className="flex items-center gap-2 px-3 py-2 border-b border-border">
        <h3 className="text-sm font-semibold text-fg">{titulo}</h3>
        <div className="ml-auto flex items-center gap-2">{acciones}</div>
      </header>
      <div className="p-3 flex flex-col gap-2">{children}</div>
    </section>
  );
}

export function Campo({ etiqueta, children, ayuda }: { etiqueta: string; children: ReactNode; ayuda?: string }) {
  return (
    <label className="flex flex-col gap-0.5 text-xs">
      <span className="text-fg-subtle">{etiqueta}</span>
      {children}
      {ayuda && <span className="text-2xs text-fg-subtle">{ayuda}</span>}
    </label>
  );
}

/** Estados vacíos / de carga del panel central, comunes a las dos pestañas. */
export function useEntidadAbierta(): { contenido: ReactNode | null } {
  const t = useT();
  const { sel, ficha, cargandoFicha, cargandoCatalogo, errorFicha, estadoIr } = useTerritorios();
  if (sel.entidad == null && sel.ir && estadoIr) {
    return {
      contenido: estadoIr.buscando ? (
        <p className="text-sm text-fg-subtle">{t("territorios.abierta.buscando", { nivel: sel.ir.nivel, codigo: sel.ir.codigo })}</p>
      ) : (
        <p className="text-sm text-danger">
          {t("territorios.abierta.noEncontrada", { nivel: sel.ir.nivel, codigo: sel.ir.codigo, error: estadoIr.error })}
        </p>
      ),
    };
  }
  if (sel.entidad == null) {
    return {
      contenido: (
        <div className="text-sm text-fg-subtle max-w-md">
          <p className="mb-2">{t("territorios.abierta.elige")}</p>
          <p>{t("territorios.abierta.eligePista")}</p>
        </div>
      ),
    };
  }
  if (cargandoFicha || cargandoCatalogo) return { contenido: <p className="text-sm text-fg-subtle">{t("territorios.comun.cargando")}</p> };
  if (errorFicha || !ficha) {
    return { contenido: <p className="text-sm text-danger">
          {t("territorios.abierta.falloFicha", { id: sel.entidad, detalle: errorFicha?.message ?? t("territorios.abierta.noExiste") })}
        </p> };
  }
  return { contenido: null };
}

export function CabeceraEntidad({ extra }: { extra?: ReactNode }) {
  const t = useT();
  const locale = useLocale();
  const { ficha, sel } = useTerritorios();
  if (!ficha) return null;
  const e = ficha.entidad;
  const v = parseVigencia(e.vigencia);
  const vivo = vigenteEn(v, sel.fecha);
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-2 flex-wrap">
        <h2 className={`text-lg font-semibold ${vivo ? "text-fg" : "text-fg-subtle line-through"}`}>{e.nombre}</h2>
        <Badge tono="acento">{etiquetaTipoEntidad(e.tipo, t)}</Badge>
        {!vivo && <Badge tono="aviso">{t("territorios.cabecera.noVigente", { fecha: sel.fecha })}</Badge>}
        <span className="text-xs text-fg-subtle">#{e.id}</span>
        <Link href={`/explorador/${urnAPath(`entidad:id:${e.id}`)}`} className="ml-auto text-xs text-fg-subtle hover:text-fg">
          {t("territorios.cabecera.verExplorador")}
        </Link>
      </div>
      <div className="text-xs text-fg-muted flex flex-wrap gap-x-3">
        <span>{t("territorios.cabecera.vigencia", { vigencia: textoVigencia(v, locale) })}</span>
        {e.detalle && <span>{e.detalle}</span>}
        <span title={t("territorios.cabecera.origenAyuda")}>
          {t("territorios.cabecera.origen", { origen: e.origen_modelo ?? t("territorios.cabecera.origenManual") })}
        </span>
      </div>
      {extra}
    </div>
  );
}
