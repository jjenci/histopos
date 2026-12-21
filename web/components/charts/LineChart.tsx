"use client";

import { useId, useMemo, useRef, useState } from "react";
import { useLocale, useT } from "@/lib/i18n/navegacion";
import { useElementSize } from "./useElementSize";
import { margenEjeX, margenEjeY, niceScale, stackSeries } from "./scales";
import { resumirSerie } from "./stats";
import { MAX_MARCAS_TECLADO, moverEnRejilla, type Celda } from "./teclado";
import Legend from "./Legend";

export interface ChartSerie {
  label: string;
  color: string;
  /** Un valor por punto del eje X; null = sin dato (rompe la línea). */
  values: Array<number | null>;
  /**
   * Trazo discontinuo (`stroke-dasharray`, p. ej. "6 3"). Sirve para una segunda
   * dimensión que el color no puede llevar: con «una línea por fuente», el color es el
   * sujeto y el trazo la fuente. Ausente = continuo.
   */
  dash?: string;
}

export type LineVariant = "line" | "area" | "stacked" | "stacked100";

interface Props {
  /** Etiquetas del eje X (una por punto). */
  xLabels: string[];
  series: ChartSerie[];
  /** Formatea un valor para ticks y tooltip. */
  format: (v: number) => string;
  /** Tope superior del eje Y (p. ej. 1 para porcentajes). */
  yMaxCap?: number;
  /** Mínimo del eje Y cuando todos los valores son pequeños (p. ej. 0.1 para %). */
  yMinSpan?: number;
  /** Índice X a resaltar (p. ej. la elección activa). */
  highlightX?: number | null;
  onPointClick?: (i: number) => void;
  /** Notifica el índice X bajo el ratón (o null al salir). */
  onHoverIndex?: (i: number | null) => void;
  /** Tipo de gráfico (default "line"). */
  variant?: LineVariant;
  /** Alto del lienzo en px (default `ALTO_GRAFICO`). */
  alto?: number;
  /** Rótulo del dato: encabeza el resumen de la `figcaption` y nombra los puntos. */
  titulo?: string;
}

/**
 * Alto por defecto. Es un número y no un `%` porque el SVG se dibuja sobre un
 * `viewBox`: sin un alto concreto no hay escala vertical. En el panel de datos
 * quien lo pinta le pasa un `alto` que sigue al del panel (`useAltoGrafico`), con
 * este como suelo; fuera del panel vale este.
 */
export const ALTO_GRAFICO = 260;
/** Márgenes fijos; el izquierdo y el inferior siguen a sus rótulos (`margenEjeY/X`). */
const PAD_R = 14, PAD_T = 14;

/** Gráfico de líneas/área/apiladas SVG responsive, con grid, crosshair y leyenda. */
export default function LineChart({
  xLabels,
  series,
  format,
  yMaxCap,
  yMinSpan,
  highlightX = null,
  onPointClick,
  onHoverIndex,
  variant = "line",
  alto = ALTO_GRAFICO,
  titulo,
}: Props) {
  const t = useT();
  const locale = useLocale();
  const H = alto;
  const [ref, { width }] = useElementSize<HTMLElement>();
  const svgRef = useRef<SVGSVGElement>(null);
  const idAyuda = useId();
  const [hidden, setHidden] = useState<Set<number>>(new Set());
  const [hoverX, setHoverX] = useState<number | null>(null);
  const [hoverSerie, setHoverSerie] = useState<number | null>(null);
  // Foco de teclado (§9.2): la marca que lleva la parada de Tab (`s` = serie VISIBLE) y si
  // el foco está ahora dentro del gráfico (entonces se pinta el anillo).
  const [activo, setActivo] = useState<Celda | null>(null);
  const [enfocado, setEnfocado] = useState(false);

  const W = Math.max(width, 240);
  const n = xLabels.length;
  const stacked = variant === "stacked" || variant === "stacked100";
  const normalize = variant === "stacked100";

  const visible = useMemo(
    () => series.map((_, i) => i).filter((i) => !hidden.has(i)),
    [series, hidden],
  );

  // Dominio Y (según variante y series visibles).
  const domain = useMemo(() => {
    let dataMax = 0;
    let dataMin = 0;
    // Con valores negativos (saldo fiscal, inflación, variaciones) el eje baja hasta
    // ellos: fijado en 0, la línea se salía del lienzo y las barras quedaban sin altura.
    // Apilado no: una pila de partes negativas no tiene lectura, y ahí se recortan.
    if (stacked) {
      for (let x = 0; x < n; x++) {
        let t = 0;
        for (const si of visible) t += Math.max(0, series[si].values[x] ?? 0);
        if (t > dataMax) dataMax = t;
      }
      if (normalize) dataMax = 1;
    } else {
      for (const si of visible) {
        for (const v of series[si].values) {
          if (v == null) continue;
          if (v > dataMax) dataMax = v;
          if (v < dataMin) dataMin = v;
        }
      }
    }
    dataMax = dataMax > 0 || dataMin < 0 ? dataMax : (yMinSpan ?? 1);
    if (yMinSpan != null) dataMax = Math.max(dataMax, yMinSpan);
    const cap = normalize ? 1 : yMaxCap;
    const s = niceScale(dataMin, cap != null ? Math.min(dataMax, cap) : dataMax, 5);
    const max = cap != null ? cap : s.max;
    const min = Math.min(0, s.min);
    const ticks = s.ticks.filter((t) => t <= max + 1e-9);
    if (ticks[ticks.length - 1] !== max) ticks.push(max);
    return { min, max: max > min ? max : min + 1, ticks };
  }, [stacked, normalize, visible, series, n, yMaxCap, yMinSpan]);

  // A 11 px (§4.3) un «47.000.000» no cabe en el margen de siempre: el margen sigue al rótulo.
  const PAD_L = margenEjeY(domain.ticks.map(format));
  const PAD_B = margenEjeX(xLabels);

  const xAt = (i: number) => PAD_L + (n <= 1 ? 0.5 : i / (n - 1)) * (W - PAD_L - PAD_R);
  const yAt = (v: number) =>
    H - PAD_B - ((v - domain.min) / (domain.max - domain.min)) * (H - PAD_T - PAD_B);

  const bands = useMemo(
    () => (stacked ? stackSeries(visible.map((si) => series[si].values), { normalize }) : null),
    [stacked, normalize, visible, series],
  );

  // ── Teclado: una parada de Tab y flechas dentro (≤ MAX_MARCAS_TECLADO marcas) ──
  const hay = (s: number, x: number) => series[visible[s]]?.values[x] != null;
  const nMarcas = useMemo(
    () => visible.reduce((acc, si) => acc + series[si].values.filter((v) => v != null).length, 0),
    [visible, series],
  );
  const conTeclado = nMarcas > 0 && nMarcas <= MAX_MARCAS_TECLADO;
  // La parada: la última marca enfocada si sigue existiendo; si no, en la primera serie con
  // dato, la posición resaltada (la elección o el periodo activos) o, sin ella, la última.
  let parada: Celda | null = null;
  if (conTeclado) {
    if (activo && activo.s < visible.length && hay(activo.s, activo.x)) parada = activo;
    else {
      for (let s = 0; s < visible.length && !parada; s++) {
        if (highlightX != null && hay(s, highlightX)) parada = { s, x: highlightX };
        else for (let x = n - 1; x >= 0; x--) if (hay(s, x)) { parada = { s, x }; break; }
      }
    }
  }
  /** Alto de la marca (s, x): el valor, o el tope de su banda en las apiladas. */
  const yMarca = (s: number, x: number): number =>
    stacked && bands ? yAt(bands[s][x].y1) : yAt(series[visible[s]].values[x] ?? 0);

  const enfocar = (c: Celda) => {
    setActivo(c);
    svgRef.current?.querySelector<SVGElement>(`[data-marca="${c.s}:${c.x}"]`)?.focus();
  };
  const onTecla = (e: React.KeyboardEvent) => {
    if (!parada) return;
    if (e.key === "Enter" || e.key === " ") {
      if (!onPointClick) return;
      e.preventDefault();
      onPointClick(parada.x);
      return;
    }
    const sig = moverEnRejilla(hay, visible.length, n, parada, e.key);
    if (!sig) return;
    e.preventDefault();
    if (sig !== parada) enfocar(sig);
  };

  const resumen = useMemo(
    () => resumirSerie(xLabels, visible.map((si) => series[si]), format, titulo, locale),
    [xLabels, visible, series, format, titulo, locale],
  );

  function linePath(values: Array<number | null>): string {
    let d = "";
    let pen = false;
    values.forEach((v, i) => {
      if (v == null) { pen = false; return; }
      d += `${pen ? "L" : "M"}${xAt(i).toFixed(1)} ${yAt(v).toFixed(1)} `;
      pen = true;
    });
    return d.trim();
  }
  function areaPath(values: Array<number | null>): string {
    const pts = values.map((v, i) => (v == null ? null : { i, v })).filter((p): p is { i: number; v: number } => !!p);
    if (pts.length === 0) return "";
    let d = `M${xAt(pts[0].i).toFixed(1)} ${yAt(0).toFixed(1)} `;
    for (const p of pts) d += `L${xAt(p.i).toFixed(1)} ${yAt(p.v).toFixed(1)} `;
    d += `L${xAt(pts[pts.length - 1].i).toFixed(1)} ${yAt(0).toFixed(1)} Z`;
    return d;
  }
  function bandPath(band: { y0: number; y1: number }[]): string {
    let top = "";
    for (let i = 0; i < band.length; i++) top += `${i === 0 ? "M" : "L"}${xAt(i).toFixed(1)} ${yAt(band[i].y1).toFixed(1)} `;
    let bot = "";
    for (let i = band.length - 1; i >= 0; i--) bot += `L${xAt(i).toFixed(1)} ${yAt(band[i].y0).toFixed(1)} `;
    return `${top}${bot}Z`;
  }

  const onMove = (e: React.MouseEvent<SVGRectElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const mx = ((e.clientX - rect.left) / rect.width) * W;
    const i = n <= 1 ? 0 : Math.round(((mx - PAD_L) / (W - PAD_L - PAD_R)) * (n - 1));
    const clamped = Math.max(0, Math.min(n - 1, i));
    setHoverX(clamped);
    onHoverIndex?.(clamped);
  };

  return (
    <figure ref={ref} className="relative w-full">
      {width > 0 && (
        <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="select-none">
          {/* Grid + ticks Y */}
          {domain.ticks.map((tick, i) => (
            <g key={i}>
              <line
                x1={PAD_L} y1={yAt(tick)} x2={W - PAD_R} y2={yAt(tick)}
                className="text-border" stroke="currentColor" strokeWidth={1}
              />
              <text
                x={PAD_L - 6} y={yAt(tick)} textAnchor="end" dominantBaseline="middle"
                className="fill-current text-fg-subtle text-2xs"
              >
                {format(tick)}
              </text>
            </g>
          ))}

          {/* Eje X */}
          <line x1={PAD_L} y1={H - PAD_B} x2={W - PAD_R} y2={H - PAD_B} className="text-border-strong" stroke="currentColor" strokeWidth={1} />

          {/* Etiquetas X (rotadas) */}
          {xLabels.map((lab, i) => (
            <text
              key={i}
              x={xAt(i)} y={H - PAD_B + 12}
              textAnchor="end"
              transform={`rotate(-45 ${xAt(i)} ${H - PAD_B + 12})`}
              className={`text-2xs fill-current ${i === highlightX ? "text-fg font-bold" : "text-fg-subtle"}`}
            >
              {lab}
            </text>
          ))}

          {/* Crosshair */}
          {hoverX != null && (
            <line x1={xAt(hoverX)} y1={PAD_T} x2={xAt(hoverX)} y2={H - PAD_B} className="text-accent" stroke="currentColor" strokeWidth={1} strokeDasharray="3 3" opacity={0.6} />
          )}

          {/* Áreas / bandas apiladas */}
          {stacked && bands
            ? bands.map((band, vi) => {
                const si = visible[vi];
                return <path key={`b-${si}`} d={bandPath(band)} fill={series[si].color} fillOpacity={hoverSerie == null || hoverSerie === si ? 0.75 : 0.3} stroke="none" />;
              })
            : variant === "area"
              ? visible.map((si) => <path key={`a-${si}`} d={areaPath(series[si].values)} fill={series[si].color} fillOpacity={hoverSerie == null || hoverSerie === si ? 0.18 : 0.06} stroke="none" />)
              : null}

          {/* Líneas (no en apiladas) */}
          {!stacked &&
            visible.map((si) => (
              <path
                key={`l-${si}`}
                d={linePath(series[si].values)}
                fill="none"
                stroke={series[si].color}
                strokeWidth={hoverSerie === si ? 3 : 2}
                strokeDasharray={series[si].dash}
                strokeLinejoin="round"
                strokeLinecap="round"
                opacity={hoverSerie == null || hoverSerie === si ? 1 : 0.35}
              />
            ))}

          {/* Puntos del X bajo el cursor (no apiladas) */}
          {!stacked && hoverX != null &&
            visible.map((si) => {
              const v = series[si].values[hoverX];
              return v == null ? null : (
                <circle key={`p-${si}`} cx={xAt(hoverX)} cy={yAt(v)} r={4} fill={series[si].color} style={{ stroke: "var(--surface-1)" }} strokeWidth={1.5} />
              );
            })}

          {/* Anillo de foco de la marca enfocada con el teclado */}
          {enfocado && parada && (
            <circle
              cx={xAt(parada.x)} cy={yMarca(parada.s, parada.x)} r={7}
              fill="none" style={{ stroke: "var(--focus)" }} strokeWidth={2} pointerEvents="none"
            />
          )}

          {/* Marcas enfocables (debajo de la capa del ratón, que no las tapa al teclado) */}
          {conTeclado && (
            <g role="group" aria-label={titulo ?? t("graficos.puntos")}>
              {visible.map((si, s) =>
                series[si].values.map((v, x) =>
                  v == null ? null : (
                    <circle
                      key={`k-${si}-${x}`}
                      data-marca={`${s}:${x}`}
                      cx={xAt(x)} cy={yMarca(s, x)} r={4}
                      fill="transparent"
                      className="outline-none"
                      tabIndex={parada?.s === s && parada.x === x ? 0 : -1}
                      role={onPointClick ? "button" : "img"}
                      aria-label={t("graficos.punto", { serie: series[si].label, x: xLabels[x], valor: format(v) })}
                      aria-describedby={idAyuda}
                      onKeyDown={onTecla}
                      onFocus={() => { setActivo({ s, x }); setEnfocado(true); setHoverX(x); onHoverIndex?.(x); }}
                      onBlur={() => { setEnfocado(false); setHoverX(null); onHoverIndex?.(null); }}
                    />
                  ),
                ),
              )}
            </g>
          )}

          {/* Capa de captura del ratón */}
          <rect
            x={PAD_L} y={PAD_T} width={Math.max(0, W - PAD_L - PAD_R)} height={H - PAD_T - PAD_B}
            fill="transparent"
            className={onPointClick ? "cursor-pointer" : ""}
            onMouseMove={onMove}
            onMouseLeave={() => { setHoverX(null); onHoverIndex?.(null); }}
            onClick={() => hoverX != null && onPointClick?.(hoverX)}
          />
        </svg>
      )}

      {/* Tooltip multi-serie */}
      {hoverX != null && visible.length > 0 && (
        <div
          className="pointer-events-none absolute z-10 rounded-md border border-border bg-surface-1/95 backdrop-blur px-2 py-1.5 shadow text-2xs max-w-[60%]"
          style={{
            left: Math.min(xAt(hoverX) + 8, W - 130),
            top: PAD_T,
          }}
        >
          <div className="font-semibold text-fg mb-0.5">{xLabels[hoverX]}</div>
          <ul className="space-y-0.5">
            {visible.map((si) => {
              const v = series[si].values[hoverX];
              return (
                <li key={si} className="flex items-center gap-1.5">
                  <span className="inline-block w-2 h-2 rounded-full shrink-0" style={{ background: series[si].color }} />
                  <span className="text-fg-muted truncate flex-1">{series[si].label}</span>
                  <span className="num text-fg">{v == null ? "—" : format(v)}</span>
                </li>
              );
            })}
          </ul>
          {onPointClick && <div className="text-fg-subtle mt-0.5">{t("graficos.clicIr")}</div>}
        </div>
      )}

      <div className="mt-2">
        <Legend
          items={series.map((s) => ({ label: s.label, color: s.color, ...(s.dash ? { dash: s.dash } : {}) }))}
          hidden={hidden}
          onToggle={(i) =>
            setHidden((prev) => {
              const next = new Set(prev);
              if (next.has(i)) next.delete(i);
              else if (prev.size < series.length - 1) next.add(i); // no ocultar todas
              return next;
            })
          }
          onHover={setHoverSerie}
        />
      </div>
      <figcaption className="sr-only">{resumen}</figcaption>
      <span id={idAyuda} hidden>
        {t("graficos.teclado")}
        {onPointClick ? ` ${t("graficos.tecladoIntro")}` : ""}
      </span>
    </figure>
  );
}
