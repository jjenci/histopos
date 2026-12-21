"use client";

// ─────────────────────────────────────────────────────────────────────────────
// Rejilla SUJETOS × PERIODOS: la serie temporal en números, debajo del gráfico. Es la
// segunda superficie de edición por doble clic (la primera es la Tabla): cada celda
// es un (sujeto, periodo) y la edición llega con su periodo, así que editar 2015 no
// toca 2016. Presentacional: recibe los valores ya resueltos y devuelve la edición.
// ─────────────────────────────────────────────────────────────────────────────

import { CeldaEditable, PuntoOrigen } from "@/components/ui/CeldaEditable";
import { etiquetaPeriodoEn } from "@/lib/core/serie";
import { useLocale, useT } from "@/lib/i18n/navegacion";
import type { Origen } from "@/lib/core/types";
import type { Sujeto } from "@/lib/core/sujeto";

export interface FilaTiempo {
  sujeto: Sujeto;
  nombre: string;
  color: string | null;
  /** Un valor por periodo (alineado con `periodos`); null = sin dato. */
  valores: Array<number | null>;
  /** Clave de la fila cuando un sujeto ocupa varias (una por fuente). */
  clave?: string;
  /**
   * La fila no se edita, y por qué. Una fila «según una fuente» cuenta lo que publica
   * esa fuente: lo que se edita es el valor combinado (la fila sin fuente).
   */
  soloLectura?: string;
}

export interface TablaTiempoProps {
  filas: FilaTiempo[];
  periodos: string[];
  /** Columna resaltada (el periodo activo del dato), o −1. */
  periodoActivoIdx: number;
  formato: (v: number) => string;
  /** Nombre del campo, para los `aria-label` («Editar PIB de España en 2015»). */
  campo: string;
  /** Sin él, la rejilla es de solo lectura. */
  onEditar?: (sujeto: Sujeto, periodo: string, valor: number) => void;
  /** Motivo por el que un sujeto no se edita (candado), si lo hay. */
  bloqueoDe?: (sujeto: Sujeto) => string | undefined;
  /** Procedencia del valor de una celda (punto rojo/violeta). */
  origenDe?: (sujeto: Sujeto, periodo: string) => Origen;
  /** Clic en la cabecera de un periodo (lleva la cinta ahí). */
  onPeriodoClick?: (i: number) => void;
}

export default function TablaTiempo({
  filas,
  periodos,
  periodoActivoIdx,
  formato,
  campo,
  onEditar,
  bloqueoDe,
  origenDe,
  onPeriodoClick,
}: TablaTiempoProps) {
  const t = useT();
  const locale = useLocale();
  if (filas.length === 0 || periodos.length === 0) return null;
  return (
    <div className="overflow-auto border border-border rounded">
      <table className="text-xs border-collapse min-w-full">
        <thead className="bg-surface-1">
          <tr className="text-fg-subtle">
            <th className="sticky left-0 z-10 bg-surface-1 px-2 py-1 text-left font-medium border-b border-r border-border">{t("panelesDatos.series.tiempo.sujeto")}</th>
            {periodos.map((p, i) => (
              <th
                key={p}
                scope="col"
                onClick={onPeriodoClick ? () => onPeriodoClick(i) : undefined}
                className={`px-2 py-1 text-right font-medium whitespace-nowrap border-b border-border ${
                  i === periodoActivoIdx ? "text-fg bg-accent/10" : ""
                } ${onPeriodoClick ? "cursor-pointer hover:text-fg" : ""}`}
                title={p}
              >
                {etiquetaPeriodoEn(p, locale)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {filas.map((f) => {
            // Sin `onEditar` toda la rejilla es de solo lectura: eso no se explica celda a celda.
            const bloqueo = f.soloLectura ?? (onEditar ? bloqueoDe?.(f.sujeto) : undefined);
            return (
              <tr key={f.clave ?? `${f.sujeto.tipo}:${"id" in f.sujeto ? f.sujeto.id : "codigo" in f.sujeto ? f.sujeto.codigo : "a"}`} className="border-b border-border/60">
                <th scope="row" className="sticky left-0 z-10 bg-surface-0 px-2 py-1 text-left font-normal whitespace-nowrap border-r border-border">
                  <span className="flex items-center gap-1.5">
                    {f.color && <span className="inline-block w-2 h-2 rounded-full shrink-0" style={{ background: f.color }} />}
                    <span className="text-fg">{f.nombre}</span>
                  </span>
                </th>
                {periodos.map((p, i) => {
                  const v = f.valores[i] ?? null;
                  const origen = f.soloLectura ? "real" : (origenDe?.(f.sujeto, p) ?? "real");
                  const texto = v === null ? "—" : formato(v);
                  return (
                    <td
                      key={p}
                      className={`px-2 py-1 text-right num whitespace-nowrap ${i === periodoActivoIdx ? "bg-accent/5" : ""}`}
                    >
                      <span className="inline-flex items-center gap-1">
                        <PuntoOrigen origen={origen} />
                        {onEditar && !bloqueo ? (
                          <CeldaEditable
                            valor={v}
                            onCommit={(nv) => onEditar(f.sujeto, p, nv)}
                            campo={t("panelesDatos.series.tiempo.campoCelda", { campo, nombre: f.nombre, periodo: p })}
                            disparo="dblclick"
                          >
                            {texto}
                          </CeldaEditable>
                        ) : (
                          <span title={bloqueo ? t("panelesDatos.series.tiempo.noEditable", { motivo: bloqueo }) : undefined}>
                            {texto}
                            {bloqueo && <span aria-hidden className="ml-1 text-2xs text-fg-subtle/60">🔒</span>}
                          </span>
                        )}
                      </span>
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
