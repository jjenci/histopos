/**
 * Coloreado «político» de un mapa: cada unidad con un color plano distinto del de sus
 * vecinas, como en un atlas. El color NO representa ningún dato; solo separa.
 *
 * Es una función pura sobre la geometría YA cargada en el mapa, igual que
 * `contorno.ts`: vale para cualquier nivel y cualquier fuente de fronteras (también la
 * histórica), y ve las fusiones y los niveles mixtos, que solo existen en cliente.
 *
 * Decisiones que no son obvias:
 *
 * 1. Vecindad por REJILLA, no por vértices compartidos. Los países llegan simplificados
 *    cada uno por su cuenta, así que dos vecinos no conservan siempre los mismos
 *    vértices en su linde común (con vértices exactos, España y Andorra no se tocan).
 *    Se densifican los contornos y son vecinas dos unidades que pisan la misma celda.
 * 2. Vecindad por CONTENCIÓN. La cartografía histórica trae polígonos anidados (una
 *    concesión dentro de China) que no se tocan por el borde: sin esta arista podrían
 *    salir del mismo color que su contenedor y desaparecer.
 * 3. Un PAÍS lleva su color de ATLAS (Francia azul, España amarilla…, `coloresPais.ts`):
 *    toda unidad cuyo código se reconoce como un país de hoy (`codigoPais`, que lo lee del
 *    `codigo` de la feature: el país se nombra por su clave, `id:N`, fase 3, C3), en el mapa
 *    mundial con cualquier fuente de fronteras y en el histórico cuando la entidad es ese
 *    país. Si dos vecinos quedan demasiado parecidos, el de MENOR área cambia de claridad
 *    (`separarDeVecinos`). Lo demás (provincias, divisiones, entidades históricas sin país
 *    de hoy) se colorea por GRAFO: color PREFERIDO por hash de su SEMILLA (el código para
 *    mostrar si es un alfa-3, si no la clave: `semillaDe`), y el voraz solo se aparta de él
 *    si choca con un vecino ya pintado, así que una unidad conserva su color al cambiar de
 *    año o de fuente casi siempre, y un país no cambia de color por nombrarse con su clave.
 *    Se recorre por área descendente: los grandes fijan y los pequeños ceden, que es además
 *    el orden con el que 10 colores bastan sin choques. Sin ningún país en el mapa, el
 *    coloreado es exactamente el de siempre (`colorearGrafo`).
 * 4. Color de la METRÓPOLI. Si una feature trae `principal` (el mapa histórico lo pone en
 *    las colonias, protectorados y demás dependencias) o es un territorio dependiente de
 *    hoy (Groenlandia, Puerto Rico…, `territorioDe`) y su soberano está en el mapa, la
 *    dependencia se colorea CON el soberano (así no choca con un vecino ajeno) y se pinta
 *    con un color de su FAMILIA (`colorDependencia`): el mismo tono, algo apagado y
 *    desplazado hacia el fondo, a ≥ `UMBRAL_VECINOS` de la metrópoli. Sin línea propia: si
 *    lindan, las separa la frontera normal y la diferencia de color.
 * 5. TEMA. En oscuro, la paleta y los colores de atlas son su variante oscura
 *    (`paletaPolitica.ts`), y la separación entre vecinos se hace sobre ellos: cada tema
 *    tiene su propio resultado (`opts.tema`); la vecindad, que es lo caro, se calcula una vez.
 */

import type { GeoFeatureCollection } from "@/lib/types";
import type { TemaMapa } from "@/lib/map/tokensMapa";
import { codigoOficial } from "@/lib/core/ambito";
import { esClaveEntidad } from "@/lib/core/clave";
import { codigoPais, territorioDe } from "@/lib/core/coloresPais";
import {
  PALETA_POLITICA,
  UMBRAL_VECINOS,
  colorDependencia,
  colorAtlasEnTema,
  deltaEOk,
  paletaPolitica,
  separarDeVecinos,
} from "@/lib/core/paletaPolitica";

export { PALETA_POLITICA };

type Punto = [number, number];
type Poligono = Punto[][]; // anillo exterior + agujeros

/** Por encima de esto no se calcula la vecindad (es síncrono, en el hilo principal):
 *  el color sale solo del hash y dos vecinas pueden coincidir. */
const MAX_VERTICES = 600_000;

/** La celda de la rejilla es el lado mediano de las unidades entre este divisor: en el
 *  mundo da ~0,1°, y en municipios se encoge con ellos en vez de hacerlos vecinos a todos. */
const DIVISOR_CELDA = 50;

/** FNV-1a de 32 bits: estable entre sesiones y navegadores, sin dependencias. */
export function hashCodigo(codigo: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < codigo.length; i++) {
    h ^= codigo.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

function poligonos(g: GeoJSON.Geometry | null | undefined): Poligono[] {
  if (!g) return [];
  if (g.type === "Polygon") return [g.coordinates as Poligono];
  if (g.type === "MultiPolygon") return g.coordinates as Poligono[];
  return [];
}

/** Área con signo de un anillo (fórmula del cordón), en las unidades de las coordenadas. */
function areaAnillo(r: Punto[]): number {
  let s = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    s += r[j][0] * r[i][1] - r[i][0] * r[j][1];
  }
  return s / 2;
}

function areaPoligono(p: Poligono): number {
  if (p.length === 0) return 0;
  let a = Math.abs(areaAnillo(p[0]));
  for (let i = 1; i < p.length; i++) a -= Math.abs(areaAnillo(p[i]));
  return Math.max(a, 0);
}

function dentroDeAnillo(x: number, y: number, r: Punto[]): boolean {
  let dentro = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i];
    const [xj, yj] = r[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) dentro = !dentro;
  }
  return dentro;
}

function dentroDePoligono(x: number, y: number, p: Poligono): boolean {
  if (p.length === 0 || !dentroDeAnillo(x, y, p[0])) return false;
  for (let i = 1; i < p.length; i++) if (dentroDeAnillo(x, y, p[i])) return false;
  return true;
}

/** Punto medio del tramo interior más ancho de la horizontal `y` sobre el polígono. */
function medioDelTramoMasAncho(p: Poligono, y: number): Punto | null {
  const xs: number[] = [];
  for (const r of p) {
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [xi, yi] = r[i];
      const [xj, yj] = r[j];
      if (yi > y !== yj > y) xs.push(((xj - xi) * (y - yi)) / (yj - yi) + xi);
    }
  }
  xs.sort((a, b) => a - b);
  let mejor: Punto | null = null;
  let ancho = 0;
  for (let i = 0; i + 1 < xs.length; i += 2) {
    if (xs[i + 1] - xs[i] > ancho) {
      ancho = xs[i + 1] - xs[i];
      mejor = [(xs[i] + xs[i + 1]) / 2, y];
    }
  }
  return mejor;
}

function puntoRotuloDePoligono(p: Poligono): Punto | null {
  const r = p[0];
  if (!r || r.length === 0) return null;
  // Centroide del anillo exterior, ponderado por área.
  let a = 0, cx = 0, cy = 0;
  let minY = Infinity, maxY = -Infinity;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const k = r[j][0] * r[i][1] - r[i][0] * r[j][1];
    a += k;
    cx += (r[j][0] + r[i][0]) * k;
    cy += (r[j][1] + r[i][1]) * k;
    if (r[i][1] < minY) minY = r[i][1];
    if (r[i][1] > maxY) maxY = r[i][1];
  }
  if (a !== 0) {
    const c: Punto = [cx / (3 * a), cy / (3 * a)];
    if (dentroDePoligono(c[0], c[1], p)) return c;
    // Forma cóncava o con agujero: el centroide cae fuera. Se queda en su latitud.
    const t = medioDelTramoMasAncho(p, c[1]);
    if (t) return t;
  }
  return medioDelTramoMasAncho(p, (minY + maxY) / 2) ?? r[0];
}

/**
 * Dónde rotular una geometría: UN punto, dentro de su parte de mayor área. Un `symbol`
 * sobre los polígonos pondría un rótulo por parte y por tesela (un archipiélago, decenas).
 */
export function puntoRotulo(g: GeoJSON.Geometry | null | undefined): Punto | null {
  let mayor: Poligono | null = null;
  let area = -1;
  for (const p of poligonos(g)) {
    const a = areaPoligono(p);
    if (a > area) {
      area = a;
      mayor = p;
    }
  }
  return mayor ? puntoRotuloDePoligono(mayor) : null;
}

interface Nodo {
  /** La clave del mapa (`clave`): la del `match` de MapLibre. */
  codigo: string;
  /** Con qué se ordena y de qué sale el color preferido (`semillaDe`). */
  semilla: string;
  nombre: string;
  /** Código de la unidad de la que dependía (`properties.principal`), si lo trae. */
  principal: string | null;
  /** El país de hoy al que corresponde (alfa-3 con color de atlas), si se reconoce. */
  atlas: string | null;
  /** Si es un territorio dependiente de hoy (Groenlandia…), su soberano (alfa-3). */
  soberano: string | null;
  partes: Poligono[];
  area: number;
  bbox: [number, number, number, number];
  vertices: number;
}

/**
 * La grafía con la que el mapa nombraba, antes de la fase 3, a una unidad que hoy se nombra por su
 * clave (`id:N`), por el esquema de su código para mostrar (`esquema`): delante de su `codigo`. Es su
 * semilla, para que el mapa político no cambie de colores al nombrarla por su clave (decisión del
 * usuario: el mapa político no cambia). Cada paso que pasa un nivel a su clave añade aquí su grafía de
 * antes; un esquema que no está, su clave (no la tenía). Los países (su ISO-3) y las entidades
 * históricas (su urn) tienen su regla en `semillaDe` (C3).
 *  · las comunidades, hasta C5a: `CA:` y su INE (`CA:07`), también agrupadas entre provincias;
 *  · las provincias, hasta C6a: su INE a secas (`09`);
 *  · los municipios, hasta C7: su INE a secas, de cinco cifras (`09059`);
 *  · las secciones, hasta C8: su código INE a secas, de diez cifras (`0905901001`);
 *  · las subregiones, hasta C4: su código de agregado y su M49 (`AGG:subregion:039`), también
 *    agrupadas entre países;
 *  · las divisiones del mundo, hasta C2b: `ADM:` y su fila de `world.admin_area` (`ADM:503`).
 * Medido contra los builds de antes de cada paso (prod-41199d4, prod-974bc08, prod-0146abc,
 * prod-a879f59, prod-46bd341), por feature y en los dos temas: 0 cambios en las 19 comunidades, las
 * 52 provincias, los municipios, las regiones y los departamentos de Francia y 22 de las 23
 * subregiones (la Antártida no tiene M49 en la BD). En las secciones, 0 cambios en las de un municipio
 * (Burgos, Madrid), en las de la provincia de Burgos y en las de un bbox de Madrid; en las de las
 * provincias grandes, no: 303 de 4.479 en Madrid, 234 de 3.638 en Barcelona, 88 de 1.820 en Valencia y
 * 77 de 1.362 en Sevilla. No es la semilla (este módulo sobre la geometría de prod-46bd341 da sus mismos
 * colores, y el de prod sobre la nueva, los nuevos): desde C8 las secciones de una provincia llegan por
 * el camino general, que en las grandes elige una tolerancia más fina (0,0002 en vez del 0,0006 de la
 * ruta vieja, plan B.3; en Burgos, la misma), y con ella cambia qué secciones se tocan, que es lo que
 * separa los colores. Medido contra prod-46bd341 en los dos temas.
 */
const GRAFIA_ANTERIOR: Readonly<Record<string, string>> = {
  ine_ccaa: "CA:",
  ine_provincia: "",
  ine_municipio: "",
  ine_seccion: "",
  un_m49: "AGG:subregion:",
  world_admin_area: "ADM:",
};

/**
 * La semilla del color de una unidad: su código para mostrar si es un alfa-3 (`codigo`, `iso_a3`,
 * `codigo_iso`: el ISO-3 de un país, que no cambia por nombrarlo con su clave); la grafía de antes de
 * una unidad nombrada por su clave (`GRAFIA_ANTERIOR`, por su esquema; también agrupada, con su
 * prefijo de agregado) y, si no, su código.
 * Con ella se ordenan los nodos y se elige el color preferido: el mapa político se colorea igual que
 * cuando cada unidad se nombraba por su código de antes.
 */
export function semillaDe(props: Readonly<Record<string, unknown>>, codigo: string): string {
  for (const c of [props.codigo, props.iso_a3, props.codigo_iso]) {
    if (typeof c === "string" && /^[A-Z]{3}$/.test(c.trim())) return c.trim();
  }
  const { esquema, codigo: mostrar } = props;
  if (
    typeof esquema === "string" &&
    typeof mostrar === "string" &&
    mostrar !== "" &&
    Object.hasOwn(GRAFIA_ANTERIOR, esquema) &&
    esClaveEntidad(codigoOficial(codigo))
  ) {
    return `${GRAFIA_ANTERIOR[esquema]}${mostrar}`;
  }
  // Una entidad del mapa histórico sin ISO-3 se nombraba por el urn de su entidad (`entidad:id:N`)
  // hasta C3: su color de grafo sale de esa grafía y no cambia por nombrarla con su clave.
  if (props.profundidad === undefined && esClaveEntidad(codigo)) return `entidad:${codigo}`;
  return codigo;
}

const porSemilla = (a: { semilla: string; codigo: string }, b: { semilla: string; codigo: string }) =>
  a.semilla < b.semilla ? -1 : a.semilla > b.semilla ? 1 : a.codigo < b.codigo ? -1 : a.codigo > b.codigo ? 1 : 0;

/** Una entrada por código (el `match` de MapLibre es por código, no por feature). */
function nodosDe(fc: GeoFeatureCollection): Nodo[] {
  const porCodigo = new Map<string, Nodo>();
  for (const f of fc.features) {
    const codigo = f.properties?.clave;
    if (typeof codigo !== "string") continue;
    const partes = poligonos(f.geometry);
    if (partes.length === 0) continue;
    let n = porCodigo.get(codigo);
    if (!n) {
      n = {
        codigo,
        semilla: semillaDe(f.properties, codigo),
        nombre: typeof f.properties.nombre === "string" ? f.properties.nombre : codigo,
        principal: null,
        atlas: null,
        soberano: null,
        partes: [],
        area: 0,
        bbox: [Infinity, Infinity, -Infinity, -Infinity],
        vertices: 0,
      };
      porCodigo.set(codigo, n);
    }
    const principal = f.properties.principal;
    if (!n.principal && typeof principal === "string" && principal !== codigo) n.principal = principal;
    n.atlas ??= codigoPais(f.properties);
    n.soberano ??= territorioDe(f.properties);
    for (const p of partes) {
      n.partes.push(p);
      n.area += areaPoligono(p);
      for (const r of p) {
        n.vertices += r.length;
        for (const [x, y] of r) {
          if (x < n.bbox[0]) n.bbox[0] = x;
          if (y < n.bbox[1]) n.bbox[1] = y;
          if (x > n.bbox[2]) n.bbox[2] = x;
          if (y > n.bbox[3]) n.bbox[3] = y;
        }
      }
    }
  }
  // Orden por semilla: el resultado no depende del orden en que lleguen las features.
  return [...porCodigo.values()].sort(porSemilla);
}

function celdaPorDefecto(nodos: Nodo[]): number {
  const lados = nodos
    .map((n) => Math.max(n.bbox[2] - n.bbox[0], n.bbox[3] - n.bbox[1]))
    .filter((l) => l > 0)
    .sort((a, b) => a - b);
  if (lados.length === 0) return 0.1;
  return lados[Math.floor(lados.length / 2)] / DIVISOR_CELDA;
}

function puntoRotuloDeNodo(n: Nodo): Punto | null {
  let mayor: Poligono | null = null;
  let area = -1;
  for (const p of n.partes) {
    const a = areaPoligono(p);
    if (a > area) {
      area = a;
      mayor = p;
    }
  }
  return mayor ? puntoRotuloDePoligono(mayor) : null;
}

export interface Adyacencia {
  /** Códigos, ordenados; los índices de `vecinos` y `areas` se refieren a esta lista. */
  codigos: string[];
  vecinos: number[][];
  areas: number[];
  /** No se calculó la vecindad (demasiados vértices): `vecinos` va vacío. */
  degradado: boolean;
}

export interface OpcionesColoreado {
  /** Lado de la celda de la rejilla, en las unidades de las coordenadas. */
  celda?: number;
  /** Tope de vértices para calcular la vecindad. */
  maxVertices?: number;
  /** Colorear por soberano (por defecto, sí): una dependencia cuyo principal está en el
   *  mapa toma su color. Solo actúa si las features traen `principal`. */
  porSoberano?: boolean;
  /** Tema de la paleta (por defecto, claro). En oscuro, las variantes oscuras. */
  tema?: TemaMapa;
}

function adyacenciaDeNodos(nodos: Nodo[], opts: OpcionesColoreado, rotulos: Array<Punto | null>): Adyacencia {
  const codigos = nodos.map((n) => n.codigo);
  const areas = nodos.map((n) => n.area);
  const total = nodos.reduce((s, n) => s + n.vertices, 0);
  if (total > (opts.maxVertices ?? MAX_VERTICES)) {
    return { codigos, vecinos: nodos.map(() => []), areas, degradado: true };
  }

  const celda = opts.celda && opts.celda > 0 ? opts.celda : celdaPorDefecto(nodos);
  const paso = celda / 2;
  const sets: Array<Set<number>> = nodos.map(() => new Set<number>());
  const une = (a: number, b: number) => {
    if (a === b) return;
    sets[a].add(b);
    sets[b].add(a);
  };

  // 1. Rejilla: quién pisa cada celda. La clave cabe en un entero seguro hasta celdas
  //    de ~1e-5° sobre el mundo entero.
  const DESP = 2 ** 25;
  const BASE = 2 ** 26;
  const celdas = new Map<number, number[]>();
  nodos.forEach((n, i) => {
    let ultima = NaN;
    const marca = (x: number, y: number) => {
      const k = (Math.floor(x / celda) + DESP) * BASE + (Math.floor(y / celda) + DESP);
      if (k === ultima) return;
      ultima = k;
      const ocupantes = celdas.get(k);
      if (!ocupantes) celdas.set(k, [i]);
      else if (!ocupantes.includes(i)) {
        for (const j of ocupantes) une(i, j);
        ocupantes.push(i);
      }
    };
    for (const p of n.partes) {
      for (const r of p) {
        for (let v = 0; v + 1 < r.length; v++) {
          const [x0, y0] = r[v];
          const [x1, y1] = r[v + 1];
          // Densifica a media celda: un tramo recto largo no debe saltarse celdas.
          const pasos = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) / paso));
          for (let s = 0; s <= pasos; s++) {
            marca(x0 + ((x1 - x0) * s) / pasos, y0 + ((y1 - y0) * s) / pasos);
          }
        }
      }
    }
  });

  // 2. Contención: el punto de rótulo de una unidad cae dentro de otra mayor.
  nodos.forEach((n, i) => {
    const p = rotulos[i];
    if (!p) return;
    nodos.forEach((m, j) => {
      if (i === j || m.area <= n.area) return;
      if (p[0] < m.bbox[0] || p[0] > m.bbox[2] || p[1] < m.bbox[1] || p[1] > m.bbox[3]) return;
      if (m.partes.some((parte) => dentroDePoligono(p[0], p[1], parte))) une(i, j);
    });
  });

  return {
    codigos,
    vecinos: sets.map((s) => [...s].sort((a, b) => a - b)),
    areas,
    degradado: false,
  };
}

/** Grafo de vecindad de las unidades de una colección (rejilla + contención). */
export function adyacencia(fc: GeoFeatureCollection, opts: OpcionesColoreado = {}): Adyacencia {
  const nodos = nodosDe(fc);
  return adyacenciaDeNodos(nodos, opts, nodos.map(puntoRotuloDeNodo));
}

/**
 * Coloreado voraz con `k` colores en el orden dado. Cada nodo prueba primero su color
 * preferido (hash del código) y avanza al siguiente libre; si sus vecinos agotan los
 * `k`, toma el menos repetido entre ellos y lo cuenta como conflicto.
 */
export function colorearGrafo(
  /** Las semillas de los nodos: el color preferido sale de su hash. */
  codigos: string[],
  vecinos: number[][],
  orden: number[],
  k: number,
): { color: number[]; conflictos: number } {
  const color = new Array<number>(codigos.length).fill(-1);
  let conflictos = 0;
  for (const i of orden) {
    const usos = new Array<number>(k).fill(0);
    for (const j of vecinos[i]) if (color[j] >= 0) usos[color[j]]++;
    const preferido = hashCodigo(codigos[i]) % k;
    let elegido = -1;
    for (let d = 0; d < k; d++) {
      const c = (preferido + d) % k;
      if (usos[c] === 0) {
        elegido = c;
        break;
      }
    }
    if (elegido < 0) {
      conflictos++;
      elegido = preferido;
      for (let d = 0; d < k; d++) {
        const c = (preferido + d) % k;
        if (usos[c] < usos[elegido]) elegido = c;
      }
    }
    color[i] = elegido;
  }
  return { color, conflictos };
}

export interface ColoreadoPolitico {
  /** Pares código → color, listos para `coloresMatchExpression`. */
  colores: Array<{ clave: string; color: string }>;
  /** Un punto por unidad con `clave`, `nombre` y `orden` (0 = la mayor). */
  rotulos: GeoJSON.FeatureCollection<GeoJSON.Point>;
  /** Código → puesto por área descendente: las pequeñas se pintan encima de las grandes. */
  ordenPintado: Array<[string, number]>;
  /** Unidades que no pudieron separarse de alguna vecina (0 salvo grafos muy densos). */
  conflictos: number;
  /** Códigos que dependen de un soberano del mapa: llevan un color de su familia. */
  dependencias: string[];
  /** Cuántas unidades llevan color de atlas (las de un país de hoy y sus dependencias). */
  conAtlas: number;
  /** Color solo por hash, sin garantía entre vecinas (ver `MAX_VERTICES`). */
  degradado: boolean;
}

/** Lo que el coloreado necesita de cada unidad, sin geometría. */
export interface UnidadPolitica {
  codigo: string;
  /** De qué sale el color preferido (`semillaDe`); sin ella, el código. */
  semilla?: string;
  /** País de hoy (alfa-3 con color de atlas, `codigoPais`) o `null`. */
  atlas: string | null;
  /** Si es un territorio dependiente de hoy, su soberano (alfa-3, `territorioDe`). */
  soberano?: string | null;
  /** Código de la unidad de la que dependía (`properties.principal`). */
  principal?: string | null;
  area: number;
}

/** La unidad de una feature: lo que `nodosDe` saca de sus propiedades, con su área. */
export function unidadPolitica(props: Readonly<Record<string, unknown>>, area: number): UnidadPolitica {
  const codigo = typeof props.clave === "string" ? props.clave : "";
  const principal = typeof props.principal === "string" && props.principal !== codigo ? props.principal : null;
  return { codigo, semilla: semillaDe(props, codigo), atlas: codigoPais(props), soberano: territorioDe(props), principal, area };
}

/**
 * La cabeza de cada unidad: el índice de su soberano si está en el mapa, si no ella misma.
 * El soberano es su `principal` o, en un territorio de hoy, su `soberano`; se busca por
 * código (en el histórico, `principal` es la clave de la feature que dibuja a la metrópoli, como
 * la de cualquier feature) y, si no, por su país de hoy (alfa-3: el `soberano` de un territorio de
 * hoy, `DNK` para Groenlandia, o el ISO-3 de un `principal` que el mapa dibuja con una entidad sin
 * ISO-3 que ES ese país por su QID). La base ya sube la cadena hasta el soberano último (`hist.principal_en`), pero
 * se vuelve a subir aquí por si un principal dibujado trae a su vez el suyo. Un ciclo (que
 * la fuente pudiera traer) no hereda nada: cada unidad del ciclo se queda con su color.
 */
function cabezas(u: readonly UnidadPolitica[], porSoberano: boolean): number[] {
  const porCodigo = new Map(u.map((n, i) => [n.codigo, i]));
  const porAtlas = new Map<string, number>();
  u.forEach((n, i) => {
    if (!n.atlas) return;
    const j = porAtlas.get(n.atlas);
    if (j === undefined || u[j].area < n.area) porAtlas.set(n.atlas, i);
  });
  const soberanoDe = (i: number): number | undefined => {
    const p = u[i].principal ?? u[i].soberano ?? null;
    return p === null ? undefined : (porCodigo.get(p) ?? porAtlas.get(p));
  };
  return u.map((_, i) => {
    if (!porSoberano) return i;
    let c = i;
    const visto = new Set([i]);
    for (;;) {
      const j = soberanoDe(c);
      if (j === undefined || j === c) return c;
      if (visto.has(j)) return i;
      visto.add(j);
      c = j;
    }
  });
}

/** El color de partida de una cabeza: el de atlas de su país o, en un territorio cuyo
 *  soberano no está en el mapa, el de la familia del de su soberano. `null` = por grafo. */
function colorDePartida(n: UnidadPolitica, tema: TemaMapa): string | null {
  if (n.atlas) return colorAtlasEnTema(n.atlas, tema) ?? null;
  if (n.soberano) {
    const s = colorAtlasEnTema(n.soberano, tema);
    return s ? colorDependencia(s, [], tema) : null;
  }
  return null;
}

/** Por grafo, cuando en el mapa también hay países: el primer color de la paleta, desde el
 *  preferido, a ≥ `UMBRAL_VECINOS` de los vecinos ya pintados (de la paleta o de atlas). */
function elegirDePaleta(
  paleta: readonly string[],
  preferido: number,
  vecinos: readonly string[],
): { color: string; ok: boolean } {
  const k = paleta.length;
  let mejor = paleta[preferido];
  let distMejor = -1;
  for (let d = 0; d < k; d++) {
    const c = paleta[(preferido + d) % k];
    let dist = Infinity;
    for (const v of vecinos) dist = Math.min(dist, deltaEOk(c, v));
    if (dist >= UMBRAL_VECINOS) return { color: c, ok: true };
    if (dist > distMejor) {
      mejor = c;
      distMejor = dist;
    }
  }
  return { color: mejor, ok: false };
}

/**
 * El color de cada unidad de un grafo (`vecinos[i]`: índices de las vecinas de `u[i]`), en
 * el tema pedido. Ver la cabecera: atlas para los países, grafo para lo demás, la familia de
 * la metrópoli para las dependencias, y el menor cede cuando dos vecinos se parecen.
 */
export function colorearUnidades(
  u: readonly UnidadPolitica[],
  vecinos: readonly (readonly number[])[],
  opts: Pick<OpcionesColoreado, "tema" | "porSoberano"> = {},
): { color: string[]; cabeza: number[]; conflictos: number; conAtlas: number } {
  const tema = opts.tema ?? "claro";
  const paleta = paletaPolitica(tema);
  const k = paleta.length;
  // Área descendente, desempate por posición (quien llama la da ordenada por código).
  const orden = u.map((_, i) => i).sort((a, b) => u[b].area - u[a].area || a - b);

  // Por soberano: cada imperio se colorea como UN nodo (la metrópoli y sus dependencias,
  // con la vecindad de todas), y luego cada pieza toma el color de su cabeza. Así una
  // colonia no sale del color de un vecino que no es su metrópoli.
  const cabeza = cabezas(u, opts.porSoberano ?? true);
  const vecinosGrupo: Array<Set<number>> = u.map(() => new Set<number>());
  const areaGrupo = new Array<number>(u.length).fill(0);
  u.forEach((n, i) => {
    areaGrupo[cabeza[i]] += n.area;
    for (const j of vecinos[i]) {
      if (cabeza[i] !== cabeza[j]) {
        vecinosGrupo[cabeza[i]].add(cabeza[j]);
        vecinosGrupo[cabeza[j]].add(cabeza[i]);
      }
    }
  });
  const grafoGrupo = vecinosGrupo.map((s) => [...s].sort((a, b) => a - b));
  const ordenGrupo = orden
    .filter((i) => cabeza[i] === i)
    .sort((a, b) => areaGrupo[b] - areaGrupo[a] || a - b);

  const partida = u.map((n, i) => (cabeza[i] === i ? colorDePartida(n, tema) : null));
  const color = new Array<string>(u.length).fill("");
  let conflictos = 0;
  if (partida.every((c) => c === null)) {
    // Ningún país: el coloreado por grafo de siempre, por índice de la paleta.
    const g = colorearGrafo(
      u.map((n) => n.semilla ?? n.codigo),
      grafoGrupo,
      ordenGrupo,
      k,
    );
    for (const i of ordenGrupo) color[i] = paleta[g.color[i]];
    conflictos = g.conflictos;
  } else {
    const pintadosDe = (vs: readonly number[]) => vs.filter((j) => color[j] !== "").map((j) => color[j]);
    for (const i of ordenGrupo) {
      const c = partida[i];
      let r: { color: string; ok: boolean };
      if (c) {
        // Un país solo se aparta de sus vecinos DIRECTOS: lo que toquen sus dependencias
        // (Gibraltar junto a Marruecos) lo resuelve cada una con su variante.
        r = separarDeVecinos(c, pintadosDe(vecinos[i]), tema);
      } else {
        // Por grafo, también lejos del color de partida de los países vecinos que aún no se
        // han pintado (son menores): así no tienen que cambiar ellos. Si no se puede, como
        // siempre, solo con los ya pintados.
        const pintados = pintadosDe(grafoGrupo[i]);
        const futuros = grafoGrupo[i].flatMap((j) => (color[j] === "" && partida[j] ? [partida[j] as string] : []));
        const preferido = hashCodigo(u[i].semilla ?? u[i].codigo) % k;
        r = elegirDePaleta(paleta, preferido, [...pintados, ...futuros]);
        if (!r.ok) r = elegirDePaleta(paleta, preferido, pintados);
      }
      color[i] = r.color;
      if (!r.ok) conflictos++;
    }
  }

  // Las dependencias, de mayor a menor: la familia del color de su metrópoli, lejos de las
  // vecinas ya pintadas (también de otra dependencia de la misma metrópoli que la toque).
  for (const i of orden) {
    if (cabeza[i] === i) continue;
    const pintados = vecinos[i].filter((j) => color[j] !== "").map((j) => color[j]);
    color[i] = colorDependencia(color[cabeza[i]], pintados, tema);
  }
  const conAtlas = u.reduce((s, _, i) => s + (partida[cabeza[i]] !== null ? 1 : 0), 0);
  return { color, cabeza, conflictos, conAtlas };
}

interface GrafoPolitico {
  nodos: Nodo[];
  puntos: Array<Punto | null>;
  ady: Adyacencia;
}

/** La vecindad, que es lo caro, una vez por colección (vale para los dos temas). */
const memoGrafo = new WeakMap<GeoFeatureCollection, GrafoPolitico>();
const memo = new WeakMap<GeoFeatureCollection, Map<TemaMapa, ColoreadoPolitico>>();

/**
 * Coloreado político completo de una colección. Sin más opciones que el tema se recuerda
 * por identidad de la colección (y tema): el mapa principal, el espejo de una comparación y
 * la leyenda comparten un único cálculo, y cambiar de tema no recalcula la vecindad.
 */
export function coloreadoPolitico(
  fc: GeoFeatureCollection,
  opts?: OpcionesColoreado,
): ColoreadoPolitico {
  const tema = opts?.tema ?? "claro";
  const recordable =
    !opts || (opts.celda === undefined && opts.maxVertices === undefined && opts.porSoberano === undefined);
  if (recordable) {
    const previo = memo.get(fc)?.get(tema);
    if (previo) return previo;
  }
  let grafo = recordable ? memoGrafo.get(fc) : undefined;
  if (!grafo) {
    const nodos = nodosDe(fc);
    const puntos = nodos.map(puntoRotuloDeNodo);
    grafo = { nodos, puntos, ady: adyacenciaDeNodos(nodos, opts ?? {}, puntos) };
    if (recordable) memoGrafo.set(fc, grafo);
  }
  const { nodos, puntos, ady } = grafo;
  const unidades: UnidadPolitica[] = nodos.map((n, i) => ({
    codigo: n.codigo,
    semilla: n.semilla,
    atlas: n.atlas,
    soberano: n.soberano,
    principal: n.principal,
    area: ady.areas[i],
  }));
  const r = colorearUnidades(unidades, ady.vecinos, { tema, porSoberano: opts?.porSoberano });

  // Área descendente, desempate por semilla (los nodos ya vienen ordenados por ella).
  const orden = nodos.map((_, i) => i).sort((a, b) => ady.areas[b] - ady.areas[a] || a - b);
  const puesto = new Array<number>(nodos.length);
  orden.forEach((i, rango) => (puesto[i] = rango));

  const resultado: ColoreadoPolitico = {
    colores: nodos.map((n, i) => ({ clave: n.codigo, color: r.color[i] })),
    rotulos: {
      type: "FeatureCollection",
      features: nodos.flatMap((n, i) => {
        const p = puntos[i];
        if (!p) return [];
        return [
          {
            type: "Feature" as const,
            geometry: { type: "Point" as const, coordinates: p },
            properties: { clave: n.codigo, nombre: n.nombre, orden: puesto[i] },
          },
        ];
      }),
    },
    ordenPintado: nodos.map((n, i) => [n.codigo, puesto[i]]),
    conflictos: r.conflictos,
    dependencias: nodos.filter((_, i) => r.cabeza[i] !== i).map((n) => n.codigo),
    conAtlas: r.conAtlas,
    degradado: ady.degradado,
  };
  if (recordable) {
    let porTema = memo.get(fc);
    if (!porTema) {
      porTema = new Map();
      memo.set(fc, porTema);
    }
    porTema.set(tema, resultado);
  }
  return resultado;
}
