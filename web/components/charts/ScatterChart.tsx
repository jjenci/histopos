"use client";

import { useId, useMemo, useRef, useState } from "react";
import { useLocale, useT } from "@/lib/i18n/navegacion";
import { useElementSize } from "./useElementSize";
import { margenEjeY, niceScale } from "./scales";
import { linregress, resumirDispersion } from "./stats";
import { MAX_MARCAS_TECLADO, moverEnNube } from "./teclado";

export interface ScatterPoint {
  codigo: string;
  nombre: string;
  x: number;
  y: number;
  color: string;
  /**
   * Cómo se lee la marca del punto junto a su nombre, ya en el idioma de la página («· ganó PP»):
   * la pone quien sabe de qué es la fila (la Dispersión, con la marca que le da su dominio).
   */
  marca?: string;
}

interface Props {
  points: ScatterPoint[];
  xLabel: string;
  yLabel: string;
  formatX: (v: number) => string;
  formatY: (v: number) => string;
  /** Dibuja la recta de regresión de mínimos cuadrados. */
  regression?: boolean;
  onHover?: (codigo: string | null) => void;
  onSelect?: (codigo: string) => void;
  /** Alto del lienzo en px (default `ALTO_SCATTER`). */
  alto?: number;
}

/** Alto por defecto; más que el de series porque una nube pide cuadrar el aspecto. */
export const ALTO_SCATTER = 300;
/** Márgenes fijos; el izquierdo sigue a los rótulos Y (`margenEjeY`). */
const PAD_R = 14, PAD_T = 14, PAD_B = 40;
/** Banda del título Y girado (centrado en x = 12, a 11 px) más su aire con los rótulos. */
const RESERVA_TITULO_Y = 18;

/**
 * Nube de puntos SVG responsive con grid, ticks "nice" y recta de regresión. Es una `figure`
 * con su resumen (n, correlación) en la `figcaption`; con ≤ 200 puntos, uno de ellos está en
 * el orden de Tab y las flechas recorren los demás (`moverEnNube`).
 */
export default function ScatterChart({
  points, xLabel, yLabel, formatX, formatY, regression = true, onHover, onSelect,
  alto = ALTO_SCATTER,
}: Props) {
  const t = useT();
  const locale = useLocale();
  const H = alto;
  const [ref, { width }] = useElementSize<HTMLElement>();
  const svgRef = useRef<SVGSVGElement>(null);
  const idAyuda = useId();
  const [hover, setHover] = useState<number | null>(null);
  // Foco de teclado: el punto con la parada de Tab (por código, que sobrevive a un cambio de
  // métrica) y si el foco está dentro.
  const [activo, setActivo] = useState<string | null>(null);
  const [enfocado, setEnfocado] = useState(false);
  const W = Math.max(width, 240);

  const scales = useMemo(() => {
    if (points.length === 0) return null;
    let xMin = Infinity, xMax = -Infinity, yMin = Infinity, yMax = -Infinity;
    for (const p of points) {
      xMin = Math.min(xMin, p.x); xMax = Math.max(xMax, p.x);
      yMin = Math.min(yMin, p.y); yMax = Math.max(yMax, p.y);
    }
    const sx = niceScale(xMin, xMax, 5);
    const sy = niceScale(yMin, yMax, 5);
    // A 11 px (§4.3) los rótulos Y piden más sitio que a 8: el margen sigue al más largo.
    const padL = margenEjeY(sy.ticks.map(formatY), { reserva: RESERVA_TITULO_Y });
    const px = (v: number) => padL + ((v - sx.min) / (sx.max - sx.min || 1)) * (W - padL - PAD_R);
    const py = (v: number) => H - PAD_B - ((v - sy.min) / (sy.max - sy.min || 1)) * (H - PAD_T - PAD_B);
    return { sx, sy, px, py, padL };
    // `H` ya no es constante de módulo: entra en la escala vertical (`py`).
  }, [points, W, H, formatY]);

  const recta = useMemo(() => (regression ? linregress(points) : null), [regression, points]);
  const resumen = useMemo(() => resumirDispersion(points, xLabel, yLabel, locale), [points, xLabel, yLabel, locale]);

  // ── Teclado ──
  const conTeclado = points.length > 0 && points.length <= MAX_MARCAS_TECLADO;
  const xs = useMemo(() => points.map((p) => p.x), [points]);
  const ys = useMemo(() => points.map((p) => p.y), [points]);
  // La parada: el último enfocado si sigue en la nube; si no, el de menor X.
  let parada = -1;
  if (conTeclado) {
    parada = activo != null ? points.findIndex((p) => p.codigo === activo) : -1;
    if (parada < 0) parada = moverEnNube(xs, ys, 0, "Home") ?? 0;
  }
  const onTecla = (e: React.KeyboardEvent) => {
    if (parada < 0) return;
    if (e.key === "Enter" || e.key === " ") {
      if (!onSelect) return;
      e.preventDefault();
      onSelect(points[parada].codigo);
      return;
    }
    const sig = moverEnNube(xs, ys, parada, e.key);
    if (sig == null) return;
    e.preventDefault();
    if (sig === parada) return;
    setActivo(points[sig].codigo);
    svgRef.current?.querySelector<SVGElement>(`[data-marca="${sig}"]`)?.focus();
  };

  if (width > 0 && (!scales || points.length === 0)) {
    return (
      <figure ref={ref} className="grid place-items-center text-fg-subtle text-xs text-center px-4 py-10">
        <figcaption>{t("graficos.sinPares")}</figcaption>
      </figure>
    );
  }

  return (
    <figure ref={ref} className="relative w-full">
      {width > 0 && scales && (
        <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="select-none">
          {/* Grid + ticks */}
          {scales.sy.ticks.map((tick, i) => (
            <g key={`y${i}`}>
              <line x1={scales.padL} y1={scales.py(tick)} x2={W - PAD_R} y2={scales.py(tick)} className="text-border" stroke="currentColor" strokeWidth={1} />
              <text x={scales.padL - 6} y={scales.py(tick)} textAnchor="end" dominantBaseline="middle" className="fill-current text-fg-subtle text-2xs">{formatY(tick)}</text>
            </g>
          ))}
          {scales.sx.ticks.map((tick, i) => (
            <g key={`x${i}`}>
              <line x1={scales.px(tick)} y1={PAD_T} x2={scales.px(tick)} y2={H - PAD_B} className="text-border" stroke="currentColor" strokeWidth={1} />
              <text x={scales.px(tick)} y={H - PAD_B + 12} textAnchor="middle" className="fill-current text-fg-subtle text-2xs">{formatX(tick)}</text>
            </g>
          ))}

          {/* Etiquetas de eje */}
          <text x={(scales.padL + W - PAD_R) / 2} y={H - 4} textAnchor="middle" className="fill-current text-fg-muted text-2xs font-medium">{xLabel}</text>
          <text x={12} y={(PAD_T + H - PAD_B) / 2} textAnchor="middle" className="fill-current text-fg-muted text-2xs font-medium" transform={`rotate(-90 12 ${(PAD_T + H - PAD_B) / 2})`}>{yLabel}</text>

          {/* Recta de regresión (clip al dominio) */}
          {recta && (
            <line
              x1={scales.px(scales.sx.min)} y1={scales.py(recta.m * scales.sx.min + recta.b)}
              x2={scales.px(scales.sx.max)} y2={scales.py(recta.m * scales.sx.max + recta.b)}
              className="text-accent" stroke="currentColor" strokeWidth={1.5} strokeDasharray="4 3" opacity={0.7}
            />
          )}

          {/* Puntos (8 px con anillo `surface-1` de 1,5 px, §5.2); con ≤ 200, enfocables */}
          <g role={conTeclado ? "group" : undefined} aria-label={conTeclado ? t("graficos.puntos") : undefined}>
            {points.map((p, i) => (
              <circle
                key={p.codigo}
                data-marca={conTeclado ? i : undefined}
                cx={scales.px(p.x)} cy={scales.py(p.y)}
                r={hover === i ? 5 : 4}
                fill={p.color}
                style={hover === i ? undefined : { stroke: "var(--surface-1)" }}
                stroke={hover === i ? "currentColor" : undefined}
                className={hover === i ? "text-fg outline-none" : "outline-none"}
                strokeWidth={1.5}
                fillOpacity={hover === null || hover === i ? 0.85 : 0.35}
                cursor="pointer"
                onMouseEnter={() => { setHover(i); onHover?.(p.codigo); }}
                onMouseLeave={() => { setHover(null); onHover?.(null); }}
                onClick={() => onSelect?.(p.codigo)}
                {...(conTeclado
                  ? {
                      tabIndex: i === parada ? 0 : -1,
                      role: onSelect ? "button" : "img",
                      "aria-label": t("graficos.puntoDispersion", {
                        nombre: p.nombre, ejeX: xLabel, x: formatX(p.x), ejeY: yLabel, y: formatY(p.y),
                      }),
                      "aria-describedby": idAyuda,
                      onKeyDown: onTecla,
                      onFocus: () => { setActivo(p.codigo); setEnfocado(true); setHover(i); onHover?.(p.codigo); },
                      onBlur: () => { setEnfocado(false); setHover(null); onHover?.(null); },
                    }
                  : {})}
              />
            ))}
          </g>

          {/* Anillo de foco del punto enfocado con el teclado */}
          {enfocado && parada >= 0 && points[parada] && (
            <circle
              cx={scales.px(points[parada].x)} cy={scales.py(points[parada].y)} r={8}
              fill="none" style={{ stroke: "var(--focus)" }} strokeWidth={2} pointerEvents="none"
            />
          )}
        </svg>
      )}

      {hover != null && points[hover] && (
        <div className="pointer-events-none absolute z-10 left-2 top-2 rounded-md border border-border bg-surface-1/95 backdrop-blur px-2 py-1.5 shadow text-2xs">
          <div className="font-semibold text-fg flex items-center gap-1">
            <span className="inline-block w-2 h-2 rounded-full" style={{ background: points[hover].color }} />
            {points[hover].nombre}
            {points[hover].marca && <span className="text-fg-subtle font-normal">{points[hover].marca}</span>}
          </div>
          <div className="text-fg-muted mt-0.5">
            {xLabel}: <span className="text-fg num">{formatX(points[hover].x)}</span>
            {"  ·  "}
            {yLabel}: <span className="text-fg num">{formatY(points[hover].y)}</span>
          </div>
        </div>
      )}
      <figcaption className="sr-only">{resumen}</figcaption>
      <span id={idAyuda} hidden>
        {t("graficos.tecladoDispersion")}
        {onSelect ? ` ${t("graficos.tecladoIntro")}` : ""}
      </span>
    </figure>
  );
}
