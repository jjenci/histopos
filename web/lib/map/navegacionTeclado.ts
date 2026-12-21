/**
 * Moverse por el mapa con el teclado, de ubicación en ubicación (diseño §9.3, punto 2):
 * el núcleo PURO del modo «Ubicaciones». Sin MapLibre, sin React y sin DOM: lo que aquí
 * se decide (a qué ubicación lleva cada flecha, en qué orden va Tab, cuándo hay que mover
 * la cámara) se prueba sin WebGL. Lo engancha al mapa `lib/map/modoUbicaciones.ts`.
 *
 * - Flechas: la ubicación vecina más cercana en esa dirección, dentro de un cono de ±45°.
 *   Primero entre las ADYACENTES (el grafo de `adyacencia()`, el mismo del mapa político):
 *   «a la derecha de Soria» es una provincia que toca a Soria, no una que queda más cerca
 *   en línea recta al otro lado de otra. Si ninguna adyacente cae en el cono (una isla, la
 *   costa) o el grafo salió `degradado` (demasiados vértices para calcularlo), la más
 *   cercana de todas en el cono.
 * - Tab / Mayús+Tab: el orden de la Tabla (`ordenTabla`). En los extremos no hay
 *   siguiente: Tab sale del mapa, no da la vuelta (no se atrapa el foco).
 */
import type { GeoFeatureCollection } from "@/lib/types";
import { puntoRotulo, type Adyacencia } from "@/lib/core/coloreadoPolitico";

export type Direccion = "arriba" | "abajo" | "izquierda" | "derecha";

/** Un punto geográfico, `[lng, lat]`, como los da `puntoRotulo` y los pide MapLibre. */
export type Lugar = readonly [number, number];

/** El grafo de vecindad que hace falta aquí (lo da `adyacencia()`). */
export type GrafoVecindad = Pick<Adyacencia, "codigos" | "vecinos" | "degradado">;

const TECLAS: Readonly<Record<string, Direccion>> = {
  ArrowUp: "arriba",
  ArrowDown: "abajo",
  ArrowLeft: "izquierda",
  ArrowRight: "derecha",
};

/** La dirección de una flecha (`KeyboardEvent.key`), o `null` si la tecla no es una flecha. */
export function direccionDeTecla(tecla: string): Direccion | null {
  return TECLAS[tecla] ?? null;
}

/**
 * Un punto por ubicación: el punto de rótulo de su parte de mayor área (el mismo que usa
 * el mapa político para rotular). No el centroide: el de un archipiélago cae en el mar y
 * el de una provincia con forma de C, en la de al lado. Una ubicación partida en varias
 * features (una fusión, un país con territorios de ultramar) cuenta todas sus partes.
 */
export function puntosDeNavegacion(fc: GeoFeatureCollection): Map<string, Lugar> {
  const partes = new Map<string, GeoJSON.Position[][][]>();
  for (const f of fc.features) {
    const codigo = f.properties?.clave;
    const g = f.geometry as GeoJSON.Geometry | null | undefined;
    if (typeof codigo !== "string" || !g) continue;
    const lista = partes.get(codigo) ?? [];
    if (g.type === "Polygon") lista.push(g.coordinates);
    else if (g.type === "MultiPolygon") lista.push(...g.coordinates);
    else continue;
    partes.set(codigo, lista);
  }
  const out = new Map<string, Lugar>();
  for (const [codigo, coordinates] of partes) {
    const p = puntoRotulo({ type: "MultiPolygon", coordinates });
    if (p) out.set(codigo, p);
  }
  return out;
}

/** Los códigos que pinta una colección, en su orden y sin repetir. */
export function codigosDe(fc: GeoFeatureCollection): string[] {
  const vistos = new Set<string>();
  for (const f of fc.features) {
    const codigo = f.properties?.clave;
    if (typeof codigo === "string") vistos.add(codigo);
  }
  return [...vistos];
}

// ── Geometría de las direcciones ─────────────────────────────────────────────────────

/** Web Mercator (x al este, y al norte): las direcciones se miden como se VEN en el mapa.
 *  En grados a secas, «arriba» se estiraría hacia los polos. */
function plano([lng, lat]: Lugar): [number, number] {
  const phi = (Math.max(-85.05, Math.min(85.05, lat)) * Math.PI) / 180;
  return [(lng * Math.PI) / 180, Math.log(Math.tan(Math.PI / 4 + phi / 2))];
}

/**
 * El vector de cada flecha en el plano del mapa (este, norte), con el mapa girado
 * `rumbo` grados (el `bearing` de MapLibre: lo que queda ARRIBA en pantalla). Sin giro,
 * arriba es el norte.
 */
function vector(dir: Direccion, rumbo: number): [number, number] {
  const b = (rumbo * Math.PI) / 180;
  const arriba: [number, number] = [Math.sin(b), Math.cos(b)];
  const derecha: [number, number] = [Math.cos(b), -Math.sin(b)];
  switch (dir) {
    case "arriba": return arriba;
    case "abajo": return [-arriba[0], -arriba[1]];
    case "derecha": return derecha;
    case "izquierda": return [-derecha[0], -derecha[1]];
  }
}

/**
 * Medio ángulo del cono: ±45°, con el borde dentro. La holgura (menos de una centésima de
 * grado) es para las diagonales de una rejilla trazada en grados, que en Mercator quedan
 * un pelo por encima de los 45°.
 */
const COS_CONO = Math.cos(Math.PI / 4) - 1e-4;

interface Candidato {
  codigo: string;
  distancia: number;
  /** Coseno del ángulo con la dirección pedida: 1 = justo en ella. */
  alineacion: number;
}

/** Más cerca; a igual distancia, mejor alineada; y si no, el código menor (determinista). */
function gana(a: Candidato, b: Candidato): boolean {
  const tol = 1e-9 * Math.max(a.distancia, b.distancia);
  if (Math.abs(a.distancia - b.distancia) > tol) return a.distancia < b.distancia;
  if (Math.abs(a.alineacion - b.alineacion) > 1e-9) return a.alineacion > b.alineacion;
  return a.codigo < b.codigo;
}

/**
 * La ubicación a la que lleva una flecha desde `origen`, o `null` si no hay ninguna en
 * esa dirección (o el origen no tiene punto). `grafo` es el de `adyacencia()`: sin él, o
 * `degradado`, solo cuentan los puntos.
 */
export function vecinoEnDireccion(
  origen: string,
  dir: Direccion,
  puntos: ReadonlyMap<string, Lugar>,
  grafo?: GrafoVecindad | null,
  rumbo = 0,
): string | null {
  const desde = puntos.get(origen);
  if (!desde) return null;
  const o = plano(desde);
  const v = vector(dir, rumbo);

  const mejorDe = (codigos: Iterable<string>): string | null => {
    let mejor: Candidato | null = null;
    for (const codigo of codigos) {
      if (codigo === origen) continue;
      const lugar = puntos.get(codigo);
      if (!lugar) continue;
      const p = plano(lugar);
      const dx = p[0] - o[0];
      const dy = p[1] - o[1];
      const distancia = Math.hypot(dx, dy);
      // En el mismo punto no hay dirección que medir.
      if (distancia === 0) continue;
      const alineacion = (dx * v[0] + dy * v[1]) / distancia;
      if (alineacion < COS_CONO) continue;
      const c = { codigo, distancia, alineacion };
      if (!mejor || gana(c, mejor)) mejor = c;
    }
    return mejor?.codigo ?? null;
  };

  if (grafo && !grafo.degradado) {
    const i = grafo.codigos.indexOf(origen);
    if (i >= 0) {
      const adyacente = mejorDe((grafo.vecinos[i] ?? []).map((j) => grafo.codigos[j]));
      if (adyacente) return adyacente;
    }
  }
  return mejorDe(puntos.keys());
}

/** La ubicación más cercana a un punto (la del centro de la vista, al entrar en el modo). */
export function masCercana(lugar: Lugar, puntos: ReadonlyMap<string, Lugar>): string | null {
  const o = plano(lugar);
  let mejor: { codigo: string; d: number } | null = null;
  for (const [codigo, p] of puntos) {
    const q = plano(p);
    const d = Math.hypot(q[0] - o[0], q[1] - o[1]);
    if (!mejor || d < mejor.d || (d === mejor.d && codigo < mejor.codigo)) mejor = { codigo, d };
  }
  return mejor?.codigo ?? null;
}

// ── El orden de Tab ──────────────────────────────────────────────────────────────────

/**
 * El orden de Tab: el MISMO que la Tabla, para que «3 de 52» diga lo mismo en el mapa
 * que en la Tabla.
 *
 * - `tabla`: el orden que publica la Tabla mientras está abierta (con la columna por la
 *   que el usuario la haya ordenado). Manda.
 * - `items`: las ubicaciones del mapa en el orden en que llegan, que es el de la Tabla
 *   sin ordenar (la Tabla no ordena por defecto). Es lo que vale con la Tabla cerrada.
 * - `enMapa`: lo que pinta el mapa, en el orden de la geometría. Solo se puede ir a lo
 *   que está pintado; lo pintado que no tiene fila va al final.
 */
export function ordenTabla(
  items: ReadonlyArray<{ clave: string }>,
  enMapa: readonly string[],
  tabla?: readonly string[] | null,
): string[] {
  const pintados = new Set(enMapa);
  const vistos = new Set<string>();
  const out: string[] = [];
  const poner = (codigo: string) => {
    if (!pintados.has(codigo) || vistos.has(codigo)) return;
    vistos.add(codigo);
    out.push(codigo);
  };
  for (const codigo of tabla ?? []) poner(codigo);
  for (const it of items) poner(it.clave);
  for (const codigo of enMapa) poner(codigo);
  return out;
}

/**
 * La siguiente (`paso` 1) o la anterior (`paso` -1) en el orden. Sin ubicación actual (o
 * si ya no está), la primera o la última. `null` en los extremos: ahí Tab deja salir el
 * foco del mapa en vez de dar la vuelta.
 */
export function siguienteEnOrden(orden: readonly string[], actual: string | null, paso: 1 | -1): string | null {
  if (orden.length === 0) return null;
  const i = actual === null ? -1 : orden.indexOf(actual);
  if (i < 0) return paso > 0 ? orden[0] : orden[orden.length - 1];
  const j = i + paso;
  return j >= 0 && j < orden.length ? orden[j] : null;
}

// ── La cámara ────────────────────────────────────────────────────────────────────────

/**
 * ¿Hay que mover la cámara para que se vea la ubicación enfocada? Su punto, en píxeles del
 * lienzo, fuera del rectángulo `ancho × alto` recortado `margen` por cada lado (el mismo
 * margen con que el mapa encuadra).
 */
export function fueraDeVista(punto: { x: number; y: number }, ancho: number, alto: number, margen = 40): boolean {
  const m = Math.max(0, Math.min(margen, ancho / 2, alto / 2));
  return punto.x < m || punto.y < m || punto.x > ancho - m || punto.y > alto - m;
}
