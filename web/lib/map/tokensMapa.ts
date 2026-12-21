/**
 * Los tokens de color del tema, leídos para MapLibre (docs/diseno-producto.md §4.2).
 *
 * MapLibre no entiende `var(--x)`: sus `paint` piden colores ya resueltos. Este módulo lee
 * las variables de `app/globals.css` con `getComputedStyle(<html>)` —el navegador las da ya
 * sustituidas (`--map-halo: var(--surface-1)` llega como `#ffffff`)— y avisa cuando cambia
 * el tema, que en esta app es la clase `.dark` de `<html>` (ver `lib/store/uiSlice.ts`).
 *
 * - `leerTokensMapa()` lee una vez, para quien pinta fuera de React (el export PNG).
 * - `useTokensMapa()` (en `useTokensMapa.ts`) devuelve los vigentes y re-renderiza al
 *   cambiar de tema. La instantánea es el MISMO objeto mientras los valores no cambien: un
 *   efecto con `[tokens]` solo corre cuando de verdad hay que repintar.
 *
 * Sin hoja de estilos (jsdom, o una variable que aún no existe) cada token cae a su valor
 * por defecto del tema activo: `TOKENS_POR_DEFECTO`, copia de `globals.css` que
 * `lib/__tests__/tokensMapa.test.ts` comprueba contra el CSS.
 */
export type TemaMapa = "claro" | "oscuro";

export interface TokensMapa {
  tema: TemaMapa;
  /** `--map-fondo`: mar / fuera de geometría. */
  fondo: string;
  /** `--map-fuera`: territorio fuera del ámbito (contexto). */
  fuera: string;
  /** `--map-borde`: frontera entre unidades (el grosor es por nivel, `estiloFrontera.ts`). */
  borde: string;
  bordeOpacidad: number;
  /** `--map-borde-inverso`: frontera de polaridad contraria, para los rellenos que no
   *  contrastan con `borde` (ver `lib/map/bordeContraste.ts`). */
  bordeInverso: string;
  bordeInversoOpacidad: number;
  /** `--map-borde-sobre`: halo bajo el contorno de la selección. */
  bordeSobre: string;
  bordeSobreOpacidad: number;
  /** `--map-trama`: puntos, rayas y cuadrícula (las tramas de fuente). */
  trama: string;
  /** `--map-halo`: halo de los rótulos. */
  halo: string;
  /** `--map-etiqueta`: rótulos. */
  etiqueta: string;
  /** `--map-seleccion`: contorno de la ubicación seleccionada. */
  seleccion: string;
  /** `--map-foco`: contorno de la ubicación enfocada con el teclado. */
  foco: string;
  /** `--map-relieve-sombra` / `--map-relieve-luz`: el hillshade del mapa base
   *  (`lib/map/geografiaBase.ts`); el alfa lo pone quien pinta. */
  relieveSombra: string;
  relieveLuz: string;
  /** `--map-vegetacion`, `--map-arena`, `--map-hielo`: coberturas naturales del mapa base. */
  vegetacion: string;
  arena: string;
  hielo: string;
  fg: string;
  fgMuted: string;
  fgSubtle: string;
  border: string;
  surface0: string;
  surface1: string;
  surface2: string;
  surface3: string;
  accent: string;
  focus: string;
  /** Categórica `--cat-1…8` (identidad: grupos, clases nominales, fuentes). */
  cat: readonly string[];
  /** Secuencial `--seq-1…9` (magnitud): «poco» se funde con el fondo. */
  seq: readonly string[];
  /** Divergente `--div-n4…p4` (Δ): nueve pasos, el centro es `div[4]`. */
  div: readonly string[];
}

type ClaveNumero = "bordeOpacidad" | "bordeInversoOpacidad" | "bordeSobreOpacidad";
type ClaveColor = Exclude<keyof TokensMapa, "tema" | ClaveNumero | "cat" | "seq" | "div">;
type ClaveRampa = "cat" | "seq" | "div";

/** De qué variable CSS sale cada token. La usa también el test que la coteja con el CSS. */
export const VARIABLES_MAPA: {
  colores: Record<ClaveColor, string>;
  numeros: Record<ClaveNumero, string>;
  rampas: Record<ClaveRampa, readonly string[]>;
} = {
  colores: {
    fondo: "--map-fondo",
    fuera: "--map-fuera",
    borde: "--map-borde",
    bordeInverso: "--map-borde-inverso",
    bordeSobre: "--map-borde-sobre",
    trama: "--map-trama",
    halo: "--map-halo",
    etiqueta: "--map-etiqueta",
    seleccion: "--map-seleccion",
    foco: "--map-foco",
    relieveSombra: "--map-relieve-sombra",
    relieveLuz: "--map-relieve-luz",
    vegetacion: "--map-vegetacion",
    arena: "--map-arena",
    hielo: "--map-hielo",
    fg: "--fg",
    fgMuted: "--fg-muted",
    fgSubtle: "--fg-subtle",
    border: "--border",
    surface0: "--surface-0",
    surface1: "--surface-1",
    surface2: "--surface-2",
    surface3: "--surface-3",
    accent: "--accent",
    focus: "--focus",
  },
  numeros: {
    bordeOpacidad: "--map-borde-opacidad",
    bordeInversoOpacidad: "--map-borde-inverso-opacidad",
    bordeSobreOpacidad: "--map-borde-sobre-opacidad",
  },
  rampas: {
    cat: Array.from({ length: 8 }, (_, i) => `--cat-${i + 1}`),
    seq: Array.from({ length: 9 }, (_, i) => `--seq-${i + 1}`),
    div: ["--div-n4", "--div-n3", "--div-n2", "--div-n1", "--div-0", "--div-p1", "--div-p2", "--div-p3", "--div-p4"],
  },
};

/**
 * Valores de `app/globals.css` por tema, para cuando no hay hoja de estilos que leer
 * (jsdom, el servidor). No es una segunda fuente de verdad: el test los compara con el CSS.
 */
export const TOKENS_POR_DEFECTO: Record<TemaMapa, TokensMapa> = {
  claro: {
    tema: "claro",
    fondo: "#e9edf1",
    fuera: "#dde2e8",
    borde: "#151c28",
    bordeOpacidad: 0.55,
    bordeInverso: "#e6e9ee",
    bordeInversoOpacidad: 0.7,
    bordeSobre: "#ffffff",
    bordeSobreOpacidad: 0.7,
    trama: "#151c28",
    halo: "#ffffff",
    etiqueta: "#151c28",
    seleccion: "#0369a1",
    foco: "#0369a1",
    relieveSombra: "#3d4a5c",
    relieveLuz: "#ffffff",
    vegetacion: "#cfdcc4",
    arena: "#ece3cc",
    hielo: "#fbfdff",
    fg: "#151c28",
    fgMuted: "#4f5967",
    fgSubtle: "#636c7a",
    border: "#e4e7ec",
    surface0: "#f4f5f7",
    surface1: "#ffffff",
    surface2: "#f8fafc",
    surface3: "#ffffff",
    accent: "#0369a1",
    focus: "#0369a1",
    cat: ["#2a78d6", "#d4561f", "#138a60", "#b07800", "#c9568a", "#008300", "#6250d6", "#d23c3b"],
    seq: ["#c5fbf6", "#94e7e1", "#62d1cb", "#2abbb4", "#00a39c", "#008a84", "#00716c", "#005753", "#053e3c"],
    div: ["#4e3e69", "#835cbe", "#b38df4", "#decdff", "#f0eeeb", "#fcccad", "#ec904b", "#bc6314", "#724b2f"],
  },
  oscuro: {
    tema: "oscuro",
    fondo: "#0a0c10",
    fuera: "#1a1e24",
    borde: "#e6e9ee",
    bordeOpacidad: 0.45,
    bordeInverso: "#151c28",
    bordeInversoOpacidad: 0.65,
    bordeSobre: "#0a0c10",
    bordeSobreOpacidad: 0.6,
    trama: "#e6e9ee",
    halo: "#0a0c10",
    etiqueta: "#e6e9ee",
    seleccion: "#38bdf8",
    foco: "#7dd3fc",
    relieveSombra: "#000000",
    relieveLuz: "#c8d0da",
    vegetacion: "#1d2a22",
    arena: "#2a2720",
    hielo: "#2b313a",
    fg: "#e6e9ee",
    fgMuted: "#a3acb8",
    fgSubtle: "#8a93a0",
    border: "#272c34",
    surface0: "#0a0c10",
    surface1: "#14171c",
    surface2: "#1c2026",
    surface3: "#232830",
    accent: "#38bdf8",
    focus: "#7dd3fc",
    cat: ["#3987e5", "#d95926", "#199e70", "#c98500", "#d55181", "#008300", "#9085e9", "#e66767"],
    seq: ["#053e3c", "#005653", "#006f6a", "#008882", "#00a099", "#23b7b0", "#5dccc6", "#8ee1db", "#bff4f0"],
    div: ["#deceff", "#b591f1", "#8662be", "#53446d", "#393835", "#674428", "#b16410", "#e6954e", "#fed5b4"],
  },
};

/** El tema que manda en `<html>`: la app es oscura salvo que falte la clase `.dark`. */
function temaDe(html: HTMLElement): TemaMapa {
  return html.classList.contains("dark") ? "oscuro" : "claro";
}

/**
 * Los tokens vigentes en `<html>`. Cada variable vacía (sin CSS cargado) cae a su valor
 * por defecto del tema activo, así que el resultado está siempre completo.
 */
export function leerTokensMapa(): TokensMapa {
  if (typeof document === "undefined") return TOKENS_POR_DEFECTO.oscuro;
  const html = document.documentElement;
  const tema = temaDe(html);
  const base = TOKENS_POR_DEFECTO[tema];
  let estilo: CSSStyleDeclaration | null = null;
  try {
    estilo = getComputedStyle(html);
  } catch {
    estilo = null;
  }
  const leer = (variable: string): string => estilo?.getPropertyValue(variable).trim() ?? "";
  const color = (variable: string, porDefecto: string) => leer(variable) || porDefecto;
  const numero = (variable: string, porDefecto: number) => {
    const n = Number.parseFloat(leer(variable));
    return Number.isFinite(n) ? n : porDefecto;
  };

  const out = { ...base, tema } as TokensMapa;
  const escribible = out as unknown as Record<string, unknown>;
  for (const [clave, variable] of Object.entries(VARIABLES_MAPA.colores) as [ClaveColor, string][]) {
    escribible[clave] = color(variable, base[clave]);
  }
  for (const [clave, variable] of Object.entries(VARIABLES_MAPA.numeros) as [ClaveNumero, string][]) {
    escribible[clave] = numero(variable, base[clave]);
  }
  for (const [clave, variables] of Object.entries(VARIABLES_MAPA.rampas) as [ClaveRampa, readonly string[]][]) {
    escribible[clave] = variables.map((v, i) => color(v, base[clave][i]));
  }
  return out;
}

// El hook vive en `useTokensMapa.ts`, marcado `"use client"`: este módulo no importa React y
// así lo pueden usar el núcleo puro y el servidor (`lib/map/rampas.ts` lo lee desde
// `lib/colors.ts`, `lib/core/puntos.ts` y `lib/core/compare.ts`, que alcanzan rutas de la API
// y páginas de servidor, donde importar un hook de React rompe la compilación).
export { useTokensMapa } from "./useTokensMapa";

// ── Color → RGBA, para lo que se pinta píxel a píxel (las tramas) ─────────────

/**
 * Un color CSS de los que dan los tokens (`#rgb`, `#rgba`, `#rrggbb`, `#rrggbbaa`,
 * `rgb()`/`rgba()` con comas o con espacios y `/`) como `[r, g, b, a]`, con `a` en 0…1.
 * `null` si no lo reconoce: quien lo use decide su reserva.
 */
export function rgbaDe(color: string): [number, number, number, number] | null {
  const c = color.trim().toLowerCase();
  const hex = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(c);
  if (hex) {
    const h = hex[1].length <= 4 ? [...hex[1]].map((x) => x + x).join("") : hex[1];
    const canal = (i: number) => Number.parseInt(h.slice(i, i + 2), 16);
    return [canal(0), canal(2), canal(4), h.length === 8 ? canal(6) / 255 : 1];
  }
  const fn = /^rgba?\(([^)]*)\)$/.exec(c);
  if (fn) {
    const partes = fn[1].split(/[\s,/]+/).filter(Boolean);
    if (partes.length < 3) return null;
    const num = (p: string, max: number) => (p.endsWith("%") ? (Number.parseFloat(p) / 100) * max : Number.parseFloat(p));
    const [r, g, b] = partes.slice(0, 3).map((p) => num(p, 255));
    const a = partes[3] !== undefined ? num(partes[3], 1) : 1;
    if (![r, g, b, a].every(Number.isFinite)) return null;
    const limita = (v: number, max: number) => Math.max(0, Math.min(max, v));
    return [Math.round(limita(r, 255)), Math.round(limita(g, 255)), Math.round(limita(b, 255)), limita(a, 1)];
  }
  return null;
}
