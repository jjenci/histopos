// ─────────────────────────────────────────────────────────────────────────────
// Del contorno GeoJSON de una entidad a un `path` SVG para la imagen OpenGraph, y del
// nombre de la entidad a un texto que la fuente de `next/og` sabe pintar.
//
// Puro: sin BD, sin React ni `next/og`. La consulta del contorno y la decisión de licencia
// están en `lib/agentes/seoOg.ts`; aquí solo geometría.
//
// Proyección equirrectangular corregida con el coseno de la latitud media: no es la de
// ningún mapa del workbench, pero a la escala de una miniatura de país, provincia o
// municipio se lee igual y no necesita ninguna librería.
// ─────────────────────────────────────────────────────────────────────────────

export type Posicion = readonly number[];
export type Anillo = readonly Posicion[];

/** Lo único del GeoJSON que se dibuja: polígonos y multipolígonos (un punto no tiene contorno). */
export interface GeometriaContorno {
  type: string;
  coordinates?: unknown;
}

export interface CajaSvg {
  ancho: number;
  alto: number;
  /** Aire entre el dibujo y el borde de la caja. */
  margen: number;
}

export interface ContornoSvg {
  /** Atributo `d` del `<path>`; se pinta con `fill-rule: evenodd` para que los huecos lo sean. */
  d: string;
  ancho: number;
  alto: number;
  /** Vértices dibujados (tras quitar los repetidos que deja el redondeo). */
  puntos: number;
}

/** Un polígono cuyo área es menor que esta fracción del mayor no decide el encuadre. */
export const FRACCION_ENCUADRE = 0.02;

/**
 * Un hueco menor que esta fracción de su polígono no se dibuja: son las rendijas que deja una
 * cartografía hecha de líneas de límite (España sale con decenas) y, con trazo, parecen cortes.
 * Los huecos de verdad (Lesoto dentro de Sudáfrica) son mucho mayores.
 */
export const FRACCION_HUECO = 0.002;

type Poligono = Anillo[];

function esNumero(n: unknown): n is number {
  return typeof n === "number" && Number.isFinite(n);
}

function esPosicion(p: unknown): p is Posicion {
  return Array.isArray(p) && p.length >= 2 && esNumero(p[0]) && esNumero(p[1]);
}

function esAnillo(a: unknown): a is Anillo {
  return Array.isArray(a) && a.length >= 3 && a.every(esPosicion);
}

/** Los polígonos de la geometría, cada uno como lista de anillos (el primero es el exterior). */
function poligonosDe(g: GeometriaContorno | null | undefined): Poligono[] {
  if (!g || typeof g !== "object") return [];
  const c = g.coordinates;
  if (g.type === "Polygon" && Array.isArray(c)) {
    const anillos = c.filter(esAnillo);
    return anillos.length > 0 ? [anillos] : [];
  }
  if (g.type === "MultiPolygon" && Array.isArray(c)) {
    return c.flatMap((p) => {
      if (!Array.isArray(p)) return [];
      const anillos = p.filter(esAnillo);
      return anillos.length > 0 ? [anillos] : [];
    });
  }
  return [];
}

interface Caja {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

function cajaDe(anillos: readonly Anillo[], mapX: (x: number) => number): Caja {
  const c: Caja = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity };
  for (const a of anillos) {
    for (const p of a) {
      const x = mapX(p[0]);
      if (x < c.minX) c.minX = x;
      if (x > c.maxX) c.maxX = x;
      if (p[1] < c.minY) c.minY = p[1];
      if (p[1] > c.maxY) c.maxY = p[1];
    }
  }
  return c;
}

/** Área de un anillo (fórmula del cordón) en grados al cuadrado. Sirve para comparar. */
function areaAnillo(a: Anillo, mapX: (x: number) => number): number {
  let s = 0;
  for (let i = 0, j = a.length - 1; i < a.length; j = i++) {
    s += mapX(a[j][0]) * a[i][1] - mapX(a[i][0]) * a[j][1];
  }
  return Math.abs(s) / 2;
}

/**
 * El contorno proyectado a una caja `ancho × alto`, o `null` si no hay nada que dibujar
 * (geometría vacía, un punto, coordenadas rotas).
 *
 * - El encuadre se calcula solo con los polígonos de área ≥ 2 % del mayor: Canarias y las
 *   Baleares no estiran el mapa de España. Los pequeños se dibujan si caen dentro del
 *   encuadre, y los que quedan fuera se omiten.
 * - Antimeridiano: si la geometría ocupa más de 180° de longitud, las longitudes negativas
 *   se desplazan 360° (Fiyi, Rusia, Alaska).
 */
export function contornoASvgPath(g: GeometriaContorno | null | undefined, caja: CajaSvg): ContornoSvg | null {
  const poligonos = poligonosDe(g);
  if (poligonos.length === 0) return null;
  const { ancho, alto, margen } = caja;
  const util = { w: ancho - 2 * margen, h: alto - 2 * margen };
  if (util.w <= 0 || util.h <= 0) return null;

  const todos = poligonos.flat();
  const bruta = cajaDe(todos, (x) => x);
  const cruzaAntimeridiano = bruta.maxX - bruta.minX > 180;
  const mapX = cruzaAntimeridiano ? (x: number) => (x < 0 ? x + 360 : x) : (x: number) => x;

  const latMedia = (bruta.minY + bruta.maxY) / 2;
  const k = Math.max(0.05, Math.cos((latMedia * Math.PI) / 180));
  const areas = poligonos.map((p) => areaAnillo(p[0], mapX));
  const mayor = Math.max(...areas);
  if (!(mayor > 0)) return null;

  const principales = poligonos.filter((_, i) => areas[i] >= mayor * FRACCION_ENCUADRE);
  const marco = cajaDe(principales.flat(), mapX);
  const wGrados = (marco.maxX - marco.minX) * k;
  const hGrados = marco.maxY - marco.minY;
  if (!(wGrados > 0) || !(hGrados > 0)) return null;
  const escala = Math.min(util.w / wGrados, util.h / hGrados);
  const dx = margen + (util.w - wGrados * escala) / 2;
  const dy = margen + (util.h - hGrados * escala) / 2;

  const px = (lon: number) => (mapX(lon) - marco.minX) * k * escala + dx;
  const py = (lat: number) => (marco.maxY - lat) * escala + dy;
  const r1 = (n: number) => Math.round(n * 10) / 10;

  const trozos: string[] = [];
  let puntos = 0;
  poligonos.forEach((p, ip) => {
    if (!principales.includes(p)) {
      const cj = cajaDe(p, mapX);
      const cx = (cj.minX + cj.maxX) / 2;
      const cy = (cj.minY + cj.maxY) / 2;
      if (cx < marco.minX || cx > marco.maxX || cy < marco.minY || cy > marco.maxY) return;
    }
    p.forEach((anillo, j) => {
      if (j > 0 && areaAnillo(anillo, mapX) < areas[ip] * FRACCION_HUECO) return;
      const pts: [number, number][] = [];
      for (const q of anillo) {
        const x = r1(px(q[0]));
        const y = r1(py(q[1]));
        const ult = pts[pts.length - 1];
        if (!ult || ult[0] !== x || ult[1] !== y) pts.push([x, y]);
      }
      if (pts.length > 1 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1]) pts.pop();
      if (pts.length < 3) return;
      puntos += pts.length;
      trozos.push(`M${pts.map(([x, y]) => `${x} ${y}`).join("L")}Z`);
    });
  });
  if (trozos.length === 0) return null;
  return { d: trozos.join(""), ancho, alto, puntos };
}

// ── Texto ───────────────────────────────────────────────────────────────────

// Los bloques que cubre Geist (la fuente que trae `next/og`): latín básico, latín-1, latín
// extendido A, cirílico, y la puntuación y el euro más usuales. Sin griego, árabe ni CJK.
const FUERA_DE_FUENTE = /[^ -~ -ſЀ-ӿ‐-‧‰-›€]/gu;

/**
 * El texto sin los caracteres que la fuente no pinta (saldrían como cuadrados). Si no queda
 * al menos la mitad de lo que había, o queda vacío, devuelve `alternativa` (el código de la
 * entidad): un nombre griego no se enseña a medias.
 */
export function textoRenderizable(texto: string, alternativa = ""): string {
  const original = texto.normalize("NFC").replace(/[\p{Cc}\p{Cf}]/gu, " ").replace(/\s+/g, " ").trim();
  if (!original) return alternativa;
  const limpio = original
    .replace(FUERA_DE_FUENTE, "")
    .replace(/\(\s*\)|\[\s*\]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  const letras = (s: string) => (s.match(/[\p{L}\p{N}]/gu) ?? []).length;
  if (letras(limpio) === 0 || letras(limpio) < letras(original) / 2) return alternativa;
  return limpio;
}
