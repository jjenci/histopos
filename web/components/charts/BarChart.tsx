"use client";

import { useId, useMemo, useRef, useState } from "react";
import { useLocale, useT } from "@/lib/i18n/navegacion";
import { useElementSize } from "./useElementSize";
import { margenEjeX, margenEjeY, niceScale, stackSeries } from "./scales";
import { resumirSerie } from "./stats";
import { MAX_MARCAS_TECLADO, moverEnRejilla, type Celda } from "./teclado";
import Legend from "./Legend";
import { ALTO_GRAFICO, type ChartSerie } from "./LineChart";

export type BarVariant = "grouped" | "stacked" | "stacked100";

interface Props {
  xLabels: string[];
  series: ChartSerie[];
  format: (v: number) => string;
  yMaxCap?: number;
  highlightX?: number | null;
  onPointClick?: (i: number) => void;
  /** Notifica el índice X bajo el ratón (o null al salir). */
  onHoverIndex?: (i: number | null) => void;
  variant?: BarVariant;
  /** Alto del lienzo en px (default `ALTO_GRAFICO`, ver `LineChart`). */
  alto?: number;
  /** Rótulo del dato: encabeza el resumen de la `figcaption` y nombra las barras. */
  titulo?: string;
}

/** Márgenes fijos; el izquierdo y el inferior siguen a sus rótulos (`margenEjeY/X`). */
const PAD_R = 14, PAD_T = 14;

/** Gráfico de barras SVG responsive (agrupadas / apiladas / 100%), grid y leyenda. */
export default function BarChart({
  xLabels,
  series,
  format,
  yMaxCap,
  highlightX = null,
  onPointClick,
  onHoverIndex,
  variant = "grouped",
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
  // Foco de teclado (§9.2), como en `LineChart`: la barra con la parada de Tab y si el foco
  // está dentro del gráfico.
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
    const cap = normalize ? 1 : yMaxCap;
    const tope = dataMax > 0 || dataMin < 0 ? dataMax : 1;
    const s = niceScale(dataMin, cap != null ? Math.min(tope, cap) : tope, 5);
    const max = cap != null ? cap : s.max;
    const min = Math.min(0, s.min);
    const ticks = s.ticks.filter((t) => t <= max + 1e-9);
    if (ticks[ticks.length - 1] !== max) ticks.push(max);
    return { min, max: max > min ? max : min + 1, ticks };
  }, [stacked, normalize, visible, series, n, yMaxCap]);

  // A 11 px (§4.3) un «47.000.000» no cabe en el margen de siempre: el margen sigue al rótulo.
  const PAD_L = margenEjeY(domain.ticks.map(format));
  const PAD_B = margenEjeX(xLabels);

  const plotW = W - PAD_L - PAD_R;
  const slot = n > 0 ? plotW / n : plotW;
  const xCenter = (i: number) => PAD_L + slot * (i + 0.5);
  const yAt = (v: number) =>
    H - PAD_B - ((v - domain.min) / (domain.max - domain.min)) * (H - PAD_T - PAD_B);
  const y0 = yAt(0);

  const bands = useMemo(
    () => (stacked ? stackSeries(visible.map((si) => series[si].values), { normalize }) : null),
    [stacked, normalize, visible, series],
  );

  const groupW = slot * 0.7;
  const barW = stacked ? groupW : groupW / Math.max(1, visible.length);

  /** Caja de la barra de la serie visible `vi` en la posición `x`. */
  function barra(vi: number, x: number): { x: number; y: number; w: number; h: number } {
    if (stacked && bands) {
      const b = bands[vi][x];
      const top = yAt(b.y1);
      return { x: xCenter(x) - barW / 2, y: top, w: barW, h: Math.max(0, yAt(b.y0) - top) };
    }
    const v = series[visible[vi]].values[x] ?? 0;
    // Una barra negativa cuelga del cero hacia abajo.
    return {
      x: xCenter(x) - groupW / 2 + vi * barW,
      y: v >= 0 ? yAt(v) : y0,
      w: Math.max(0.5, barW - 1),
      h: Math.abs(yAt(v) - y0),
    };
  }

  // ── Teclado: una parada de Tab y flechas dentro (≤ MAX_MARCAS_TECLADO barras) ──
  const hay = (s: number, x: number) => series[visible[s]]?.values[x] != null;
  const nMarcas = useMemo(
    () => visible.reduce((acc, si) => acc + series[si].values.filter((v) => v != null).length, 0),
    [visible, series],
  );
  const conTeclado = nMarcas > 0 && nMarcas <= MAX_MARCAS_TECLADO;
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
    if (sig === parada) return;
    setActivo(sig);
    svgRef.current?.querySelector<SVGElement>(`[data-marca="${sig.s}:${sig.x}"]`)?.focus();
  };
  const caja = enfocado && parada ? barra(parada.s, parada.x) : null;

  const resumen = useMemo(
    () => resumirSerie(xLabels, visible.map((si) => series[si]), format, titulo, locale),
    [xLabels, visible, series, format, titulo, locale],
  );

  return (
    <figure ref={ref} className="relative w-full">
      {width > 0 && (
        <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="select-none">
          {domain.ticks.map((tick, i) => (
            <g key={i}>
              <line x1={PAD_L} y1={yAt(tick)} x2={W - PAD_R} y2={yAt(tick)} className="text-border" stroke="currentColor" strokeWidth={1} />
              <text x={PAD_L - 6} y={yAt(tick)} textAnchor="end" dominantBaseline="middle" className="fill-current text-fg-subtle text-2xs">{format(tick)}</text>
            </g>
          ))}
          <line x1={PAD_L} y1={y0} x2={W - PAD_R} y2={y0} className="text-border-strong" stroke="currentColor" strokeWidth={1} />

          {xLabels.map((lab, i) => (
            <text key={i} x={xCenter(i)} y={H - PAD_B + 12} textAnchor="end" transform={`rotate(-45 ${xCenter(i)} ${H - PAD_B + 12})`} className={`text-2xs fill-current ${i === highlightX ? "text-fg font-bold" : "text-fg-subtle"}`}>{lab}</text>
          ))}

          {/* Barras */}
          {xLabels.map((_, x) => (
            <g
              key={x}
              className={onPointClick ? "cursor-pointer" : ""}
              onMouseEnter={() => { setHoverX(x); onHoverIndex?.(x); }}
              onMouseLeave={() => { setHoverX(null); onHoverIndex?.(null); }}
              onClick={() => onPointClick?.(x)}
            >
              {/* fondo del slot para captar hover */}
              <rect x={PAD_L + slot * x} y={PAD_T} width={slot} height={H - PAD_T - PAD_B} fill="transparent" />
              {visible.map((si, vi) => {
                const b = barra(vi, x);
                const v = series[si].values[x];
                // Las barras con dato son las marcas del teclado: una sola en el orden de Tab.
                const marca = conTeclado && v != null;
                return (
                  <rect
                    key={si}
                    x={b.x} y={b.y} width={b.w} height={b.h}
                    fill={series[si].color}
                    fillOpacity={hoverSerie == null || hoverSerie === si ? 0.85 : 0.35}
                    {...(marca
                      ? {
                          "data-marca": `${vi}:${x}`,
                          className: "outline-none",
                          tabIndex: parada?.s === vi && parada.x === x ? 0 : -1,
                          role: onPointClick ? "button" : "img",
                          "aria-label": t("graficos.punto", { serie: series[si].label, x: xLabels[x], valor: format(v) }),
                          "aria-describedby": idAyuda,
                          onKeyDown: onTecla,
                          onFocus: () => { setActivo({ s: vi, x }); setEnfocado(true); setHoverX(x); onHoverIndex?.(x); },
                          onBlur: () => { setEnfocado(false); setHoverX(null); onHoverIndex?.(null); },
                        }
                      : {})}
                  />
                );
              })}
            </g>
          ))}

          {/* Anillo de foco de la barra enfocada con el teclado */}
          {caja && (
            <rect
              x={caja.x - 2} y={caja.y - 2} width={caja.w + 4} height={caja.h + 4}
              fill="none" style={{ stroke: "var(--focus)" }} strokeWidth={2} pointerEvents="none"
            />
          )}
        </svg>
      )}

      {hoverX != null && visible.length > 0 && (
        <div className="pointer-events-none absolute z-10 rounded-md border border-border bg-surface-1/95 backdrop-blur px-2 py-1.5 shadow text-2xs max-w-[60%]" style={{ left: Math.min(xCenter(hoverX) + 8, W - 130), top: PAD_T }}>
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
        </div>
      )}

      <div className="mt-2">
        <Legend
          items={series.map((s) => ({ label: s.label, color: s.color }))}
          hidden={hidden}
          onToggle={(i) =>
            setHidden((prev) => {
              const next = new Set(prev);
              if (next.has(i)) next.delete(i);
              else if (prev.size < series.length - 1) next.add(i);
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
