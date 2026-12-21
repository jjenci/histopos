// ─────────────────────────────────────────────────────────────────────────────
// La ilustración del hero: el mapa es el estrato de hoy; debajo, las capas del tiempo; el
// topo asoma entre ambos y la cinta recorre los años. Un solo SVG decorativo (`aria-hidden`:
// el titular ya dice lo que esta imagen enseña), sin fondo propio.
//
// - Todo el color sale de los tokens (`var(--seq-N)`, `var(--accent)`…): la pieza cambia con
//   el tema sola. Solo el topo y los estratos llevan la paleta de tierras de la marca, que es
//   fija por diseño (`docs/marca.md`).
// - Nada aleatorio ni dependiente de la fecha: las celdas y sus tonos son literales. El HTML
//   es el mismo en servidor y en cliente, y la página se prerenderiza.
// - El movimiento (cursor de la cinta, pulso de tres celdas) es CSS en `globals.css`, y con
//   `prefers-reduced-motion` se queda quieto a mitad de recorrido.
// ─────────────────────────────────────────────────────────────────────────────

import type { CSSProperties } from "react";
import Topo from "@/components/marca/Topo";
import { t, type Locale } from "@/lib/i18n";
import { colorTopo } from "@/lib/marca/topo/paleta";
import { TEMA_DEFECTO } from "@/lib/marca/topo/elegir";
import { CIFRAS } from "@/lib/portada/cifras";

/** Hexágonos de vértice arriba: `ANCHO` es la distancia entre centros de una fila. */
const RADIO = 21;
const ANCHO = Math.sqrt(3) * RADIO;
const ALTO_FILA = 1.5 * RADIO;
const ORIGEN = { x: 58, y: 58 };

/** `[columna, paso de la rampa 1-9]` por fila: la silueta de un territorio que no es ninguno. */
const FILAS: readonly (readonly (readonly [number, number])[])[] = [
  [[3, 4], [4, 5], [5, 3], [6, 4]],
  [[2, 3], [3, 6], [4, 7], [5, 5], [6, 4], [7, 2]],
  [[1, 2], [2, 4], [3, 7], [4, 8], [5, 6], [6, 5], [7, 3], [8, 2]],
  [[1, 3], [2, 5], [3, 6], [4, 9], [5, 7], [6, 4], [7, 3], [8, 1]],
  [[2, 2], [3, 4], [4, 6], [5, 5], [6, 3], [7, 2]],
  [[3, 3], [4, 5], [5, 4], [7, 2]],
  [[4, 2], [5, 3]],
];

/** La celda «seleccionada» (contorno de acento y rótulo) y las que latén. */
const SELECCIONADA = { fila: 3, columna: 4 } as const;
const LATEN: readonly { fila: number; columna: number; retardo: string }[] = [
  { fila: 1, columna: 4, retardo: "0s" },
  { fila: 3, columna: 6, retardo: "1.2s" },
  { fila: 4, columna: 3, retardo: "2.3s" },
];

function centro(fila: number, columna: number): { x: number; y: number } {
  return {
    x: ORIGEN.x + columna * ANCHO + (fila % 2 === 1 ? ANCHO / 2 : 0),
    y: ORIGEN.y + fila * ALTO_FILA,
  };
}

function hexagono(cx: number, cy: number, r: number): string {
  const puntos: string[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 180) * (60 * i - 90);
    puntos.push(`${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`);
  }
  return puntos.join(" ");
}

/** La cinta: de 3000 a. C. a 2031, con marcas a tramos iguales (es un adorno, no una escala). */
const CINTA = { x1: 60, x2: 580, y: 404 } as const;
const RECORRIDO = CINTA.x2 - CINTA.x1;

export function IlustracionHero({ locale }: { locale: Locale }) {
  const marcas = [t("tiempo.anioAC", { anio: -CIFRAS.lineaDesde }, locale), "0", "1000", "1950", String(CIFRAS.lineaHasta)];
  const sel = centro(SELECCIONADA.fila, SELECCIONADA.columna);
  const estiloCursor = { "--portada-recorrido": `${RECORRIDO}px` } as CSSProperties;

  return (
    <svg
      viewBox="0 0 640 440"
      aria-hidden="true"
      focusable="false"
      className="mx-auto h-auto w-full max-w-xl"
      data-testid="ilustracion-portada"
    >
      {/* Estratos: las capas del tiempo, en las tierras de la marca y tenues. */}
      <g>
        <path d="M0,270 C110,256 220,286 320,270 S530,254 640,272 L640,380 L0,380 Z" fill={colorTopo("arena")} opacity={0.45} />
        <path d="M0,308 C130,296 230,324 340,308 S520,292 640,310 L640,380 L0,380 Z" fill={colorTopo("cuero")} opacity={0.4} />
        <path d="M0,344 C100,334 240,358 350,344 S540,330 640,346 L640,380 L0,380 Z" fill={colorTopo("teja")} opacity={0.35} />
      </g>

      {/* La coropleta: un territorio por celdas, con la rampa secuencial del tema. */}
      <g stroke="var(--surface-0)" strokeWidth={1.5} strokeLinejoin="round">
        {FILAS.flatMap((fila, i) =>
          fila.map(([columna, paso]) => {
            const { x, y } = centro(i, columna);
            const late = LATEN.find((c) => c.fila === i && c.columna === columna);
            return (
              <polygon
                key={`${i}-${columna}`}
                points={hexagono(x, y, RADIO)}
                fill={`var(--seq-${paso})`}
                className={late ? "portada-pulso" : undefined}
                style={late ? { animationDelay: late.retardo } : undefined}
              />
            );
          }),
        )}
      </g>
      {/* La celda seleccionada y su cifra (de adorno). */}
      <polygon points={hexagono(sel.x, sel.y, RADIO)} fill="none" stroke="var(--accent)" strokeWidth={2.5} strokeLinejoin="round" />
      <line x1={sel.x + 9} y1={sel.y - 14} x2={sel.x + 22} y2={sel.y - 30} stroke="var(--accent)" strokeWidth={1.5} />
      <rect x={sel.x + 16} y={sel.y - 50} width={62} height={20} rx={4} fill="var(--surface-1)" stroke="var(--border-strong)" />
      <text
        x={sel.x + 47}
        y={sel.y - 36}
        textAnchor="middle"
        className="num font-mono text-2xs font-medium"
        fill="var(--fg)"
        data-dato
      >
        31.418
      </text>

      {/* El topo, sobre el primer estrato. */}
      <g transform="translate(398 118)">
        <Topo tema={TEMA_DEFECTO} tamano={150} detalle="completo" />
      </g>

      {/* La cinta temporal. */}
      <line x1={CINTA.x1} y1={CINTA.y} x2={CINTA.x2} y2={CINTA.y} stroke="var(--border-strong)" strokeWidth={2} strokeLinecap="round" />
      {marcas.map((marca, i) => {
        const x = CINTA.x1 + (RECORRIDO / (marcas.length - 1)) * i;
        return (
          <g key={marca}>
            <line x1={x} y1={CINTA.y - 5} x2={x} y2={CINTA.y + 5} stroke="var(--border-strong)" strokeWidth={2} />
            <text
              x={x}
              y={CINTA.y + 22}
              textAnchor={i === 0 ? "start" : i === marcas.length - 1 ? "end" : "middle"}
              className="num text-2xs"
              fill="var(--fg-muted)"
              data-dato
            >
              {marca}
            </text>
          </g>
        );
      })}
      <g className="portada-cursor" style={estiloCursor}>
        <line
          x1={CINTA.x1}
          y1={CINTA.y - 8}
          x2={CINTA.x1}
          y2={262}
          stroke="var(--accent)"
          strokeWidth={1.5}
          strokeDasharray="3 4"
          opacity={0.6}
        />
        <circle cx={CINTA.x1} cy={CINTA.y} r={6} fill="var(--accent)" stroke="var(--surface-0)" strokeWidth={2} />
      </g>
    </svg>
  );
}
