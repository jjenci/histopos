/**
 * El dibujo: un tema (`TemaTopo`) → el SVG del topo, como cadena.
 *
 * Es una cadena y no JSX a propósito: la misma función pinta el componente React
 * (`components/marca/Topo.tsx`), el favicon (`app/icon.svg`), la tarjeta OpenGraph y la
 * galería, y la ejecuta Node sin bundler (`scripts/marca/exportar-topo.mts`).
 *
 * Geometría fija en una caja de 160×116 (`viewBox 0 -12 160 116`): los 12 de arriba son
 * el sitio del gorro, para que la proporción no cambie con él. El montículo apoya en
 * y = 100; los estratos son bandas onduladas recortadas por él; el hallazgo yace en el
 * estrato profundo, abajo a la derecha; el topo asoma por detrás del montículo con las
 * garras encima, mirando arriba a la derecha, como en la ilustración de referencia.
 */
import { colorTopo, type ClaveColor } from "./paleta";
import { ESTRATOS, GORROS, HALLAZGOS, type Pieza, type Trazo } from "./catalogo";
import type { TemaTopo } from "./elegir";

export type Detalle = "completo" | "compacto" | "silueta";

export interface OpcionesSvg {
  /** `completo` (320 px y más), `compacto` (la cabecera, ~22 px) o `silueta` (favicon). */
  detalle?: Detalle;
  /** Prefijo de los `id` internos (clipPath); varios topos en una página no deben compartirlo. */
  idPrefijo?: string;
  /** Texto accesible. Sin él, el SVG es decorativo (`aria-hidden`). */
  titulo?: string;
  /** Alto en px; el ancho sale de la proporción. Sin él, el SVG escala con su caja. */
  alto?: number;
  /** Atributo `class` del `<svg>`. */
  clase?: string;
}

export const VIEWBOX = { x: 0, y: -12, ancho: 160, alto: 116 } as const;
export const PROPORCION = VIEWBOX.ancho / VIEWBOX.alto;

const MONTICULO =
  "M6,100 C6,94 8,90 12,86 C34,58 56,42 80,42 C104,42 126,58 148,86 C152,90 154,94 154,100 Z";

/** El cuerpo: asoma por detrás del montículo, con el hocico arriba a la derecha. */
const CUERPO =
  "M44,52 C44,24 56,6 76,6 C92,6 104,12 112,20 C115,23 113,27 109,29 C100,34 93,40 89,52 Z";

/** Una banda que empieza en una línea ondulada en `y` y baja hasta el fondo. */
function banda(y: number, amplitud: number, fase: 1 | -1): string {
  const a = amplitud * fase;
  return (
    `M-2,${y} C20,${y - a} 40,${y + a} 60,${y} C80,${y - a} 100,${y + a} 120,${y} ` +
    `C140,${y - a} 150,${y + a} 162,${y} L162,110 L-2,110 Z`
  );
}

/** Dónde empieza cada banda (salvo la primera, que es el montículo entero). */
const LIMITES: Record<number, readonly number[]> = {
  2: [66],
  3: [58, 72],
  4: [54, 64, 74],
};

/** Guijarros del modo completo: (cx, cy, r). El color lo decide la banda en la que caen. */
const GUIJARROS: ReadonlyArray<readonly [number, number, number]> = [
  [30, 52, 2.2], [60, 50, 1.6], [110, 50, 2], [132, 60, 1.8],
  [22, 66, 2], [70, 66, 1.5], [140, 70, 2],
  [18, 86, 2.4], [40, 92, 1.8], [62, 84, 2], [150, 88, 2], [76, 96, 1.6],
];

function escapar(texto: string): string {
  return texto.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function idSeguro(prefijo: string): string {
  return prefijo.replace(/[^A-Za-z0-9_-]/g, "_") || "topo";
}

function num(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(2);
}

function atributosTrazo(t: Trazo, monocromo: ClaveColor | null): string {
  const relleno = t.relleno ? colorTopo(monocromo ?? t.relleno) : "none";
  const partes = [`fill="${relleno}"`];
  if (t.trazo) {
    partes.push(
      `stroke="${colorTopo(monocromo ?? t.trazo)}"`,
      `stroke-width="${num(t.grosor ?? 1.5)}"`,
      `stroke-linecap="round"`,
      `stroke-linejoin="round"`,
    );
  }
  return partes.join(" ");
}

function pintarPieza(pieza: Pieza, transform: string, monocromo: ClaveColor | null): string {
  const trazos = pieza.trazos.map((t) => `<path d="${t.d}" ${atributosTrazo(t, monocromo)}/>`).join("");
  return `<g transform="${transform}">${trazos}</g>`;
}

export function piezaHallazgo(id: string): Pieza | null {
  return HALLAZGOS.find((p) => p.id === id) ?? null;
}

export function piezaGorro(id: string | null): Pieza | null {
  return id ? (GORROS.find((p) => p.id === id) ?? null) : null;
}

/** Las bandas que se pintan: en compacto, tres como mucho (la primera, la segunda y la última). */
function coloresEstratos(tema: TemaTopo, detalle: Detalle): readonly ClaveColor[] {
  const todos = ESTRATOS[tema.estratos];
  if (detalle === "compacto" && todos.length > 3) return [todos[0], todos[1], todos[todos.length - 1]];
  return todos;
}

export function svgTopo(tema: TemaTopo, opciones: OpcionesSvg = {}): string {
  const detalle = opciones.detalle ?? "completo";
  const silueta = detalle === "silueta";
  const id = idSeguro(opciones.idPrefijo ?? "topo");
  const idClip = `${id}-monticulo`;
  const hallazgo = piezaHallazgo(tema.hallazgo);
  const gorro = piezaGorro(tema.gorro);

  const estratos = coloresEstratos(tema, detalle);
  const limites = LIMITES[estratos.length] ?? LIMITES[3];

  // ── Montículo y estratos (recortados por la silueta del montículo) ──────────
  const capas: string[] = [];
  capas.push(`<path d="${MONTICULO}" fill="${colorTopo(silueta ? "cuero" : estratos[0])}"/>`);
  if (!silueta) {
    estratos.slice(1).forEach((color, i) => {
      capas.push(`<path d="${banda(limites[i], 4, i % 2 === 0 ? 1 : -1)}" fill="${colorTopo(color)}"/>`);
    });
    if (detalle === "completo") {
      for (const [cx, cy, r] of GUIJARROS) {
        // La banda en la que cae (por su y, sin mirar la onda) y el color de la siguiente;
        // en la última, teja, que es lo que la referencia enseña sobre la tierra oscura.
        let banda = 0;
        while (banda < limites.length && cy >= limites[banda]) banda++;
        const color = banda + 1 < estratos.length ? estratos[banda + 1] : "teja";
        capas.push(`<circle cx="${cx}" cy="${cy}" r="${r}" fill="${colorTopo(color)}"/>`);
      }
    }
  }
  if (hallazgo) {
    const giro = hallazgo.giro ?? 0;
    capas.push(pintarPieza(hallazgo, `translate(90,58) rotate(${giro} 20 20)`, silueta ? "hueso" : null));
  }

  // ── El topo ──────────────────────────────────────────────────────────────────
  const topo = colorTopo("topo");
  const hocico = colorTopo(silueta ? "hueso" : "hocico");
  const cuerpo = [`<path d="${CUERPO}" fill="${topo}"/>`];
  if (!silueta) {
    cuerpo.push(
      `<circle cx="97" cy="15" r="2.2" fill="${hocico}"/>`,
      // Los bigotes en cuero, no en el marrón del cuerpo: sobre el fondo oscuro de la
      // interfaz se perdían; el tono medio se ve en los dos temas.
      `<path d="M115,17 L124,10 M116,21 L127,20 M115,25 L123,31" stroke="${colorTopo("cuero")}" stroke-width="1.8" stroke-linecap="round" fill="none"/>`,
    );
  }
  cuerpo.push(`<circle cx="111" cy="21" r="4.5" fill="${hocico}"/>`);
  if (gorro) {
    cuerpo.push(pintarPieza(gorro, "translate(66,-12) rotate(-8 18 24)", silueta ? "hueso" : null));
  }

  const garras = [50, 82]
    .map((x) => {
      const unas = [4.5, 8, 11.5].map((dx) => `M${x + dx},47 V52.5`).join(" ");
      return (
        `<rect x="${x}" y="42" width="16" height="11" rx="5.5" fill="${hocico}"/>` +
        (silueta ? "" : `<path d="${unas}" stroke="${topo}" stroke-width="1.4" stroke-linecap="round" fill="none"/>`)
      );
    })
    .join("");

  // ── Ensamblaje ───────────────────────────────────────────────────────────────
  const titulo = opciones.titulo?.trim();
  const idTitulo = `${id}-titulo`;
  const accesibilidad = titulo
    ? `role="img" aria-labelledby="${idTitulo}"`
    : `aria-hidden="true" focusable="false"`;
  const tamano = opciones.alto
    ? ` width="${num(opciones.alto * PROPORCION)}" height="${num(opciones.alto)}"`
    : "";
  const clase = opciones.clase ? ` class="${escapar(opciones.clase)}"` : "";

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${VIEWBOX.x} ${VIEWBOX.y} ${VIEWBOX.ancho} ${VIEWBOX.alto}"` +
    `${tamano}${clase} ${accesibilidad} data-epoca="${tema.epoca}" data-region="${tema.region}"` +
    ` data-hallazgo="${tema.hallazgo}" data-gorro="${tema.gorro ?? ""}" data-estratos="${tema.estratos}" data-detalle="${detalle}">` +
    (titulo ? `<title id="${idTitulo}">${escapar(titulo)}</title>` : "") +
    `<defs><clipPath id="${idClip}"><path d="${MONTICULO}"/></clipPath></defs>` +
    cuerpo.join("") +
    `<g clip-path="url(#${idClip})">${capas.join("")}</g>` +
    garras +
    `</svg>`
  );
}

/** Solo lo de dentro del `<svg>`: lo que el componente React mete en su propio elemento. */
export function interiorSvgTopo(tema: TemaTopo, opciones: OpcionesSvg = {}): string {
  const completo = svgTopo(tema, opciones);
  return completo.slice(completo.indexOf(">") + 1, -"</svg>".length);
}
