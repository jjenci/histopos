/**
 * Contorno compartido de un grupo de ubicaciones.
 *
 * Un grupo se pinta hoy como relleno translúcido sobre cada una de sus unidades; el
 * estilo "frontera" lo dibuja en cambio como UNA línea: el perímetro del grupo, sin
 * las divisiones interiores entre unidades vecinas.
 *
 * Método: los polígonos de unidades adyacentes comparten sus vértices (la geometría
 * sale de PostGIS con `ST_SimplifyPreserveTopology`, que respeta los bordes comunes),
 * así que un segmento interior aparece DOS veces —una por cada lado— y uno del
 * perímetro solo una. Se cuentan los segmentos y se conservan los de multiplicidad
 * impar; luego se cosen en caminos para que la línea tenga uniones limpias.
 *
 * Es una función pura sobre la geometría YA cargada en el mapa: el contorno coincide
 * exactamente con lo que se está pintando, sea cual sea el nivel (CCAA, provincias,
 * municipios o niveles mixtos de la frontera de detalle).
 */

import type { GeoFeatureCollection } from "@/lib/types";

export type Punto = [number, number];

/** Redondeo al comparar vértices: las coordenadas llegan con 9 decimales, 7 (~1 cm)
 *  absorbe el ruido de formato sin fundir vértices distintos. */
const PRECISION = 7;

function clave(p: Punto): string {
  return `${p[0].toFixed(PRECISION)},${p[1].toFixed(PRECISION)}`;
}

/** Todos los anillos (exteriores e interiores) de una geometría poligonal. */
function anillos(geometry: GeoJSON.Geometry): Punto[][] {
  if (geometry.type === "Polygon") return geometry.coordinates as Punto[][];
  if (geometry.type === "MultiPolygon") {
    return (geometry.coordinates as Punto[][][]).flatMap((poly) => poly);
  }
  return [];
}

type Segmento = { a: Punto; b: Punto };

/**
 * Perímetro de un conjunto de features poligonales: los segmentos que NO son
 * frontera interior, cosidos en caminos (cada camino, una lista de puntos).
 */
export function contornoDeFeatures(
  features: GeoFeatureCollection["features"],
): Punto[][] {
  // 1. Contar segmentos (normalizados: el mismo borde recorrido en sentidos
  //    opuestos por dos vecinos es el MISMO segmento).
  const cuenta = new Map<string, { n: number; seg: Segmento }>();
  for (const f of features) {
    for (const ring of anillos(f.geometry)) {
      for (let i = 0; i < ring.length - 1; i++) {
        const a = ring[i];
        const b = ring[i + 1];
        const ka = clave(a);
        const kb = clave(b);
        if (ka === kb) continue; // segmento degenerado
        const k = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
        const prev = cuenta.get(k);
        if (prev) prev.n += 1;
        else cuenta.set(k, { n: 1, seg: { a, b } });
      }
    }
  }

  // 2. Quedarse con los bordes exteriores (multiplicidad impar). Un segmento
  //    compartido por un número par de unidades es interior al grupo.
  const bordes: Segmento[] = [];
  for (const { n, seg } of cuenta.values()) if (n % 2 === 1) bordes.push(seg);
  if (bordes.length === 0) return [];

  // 3. Coser: índice punto→segmentos que lo tocan, y recorrido siguiendo extremos.
  const porPunto = new Map<string, number[]>();
  bordes.forEach((s, i) => {
    for (const p of [s.a, s.b]) {
      const k = clave(p);
      const lista = porPunto.get(k);
      if (lista) lista.push(i);
      else porPunto.set(k, [i]);
    }
  });

  const usado = new Array<boolean>(bordes.length).fill(false);

  /** Siguiente segmento sin usar que toca `p`; devuelve su otro extremo. */
  function avanzar(p: Punto): Punto | null {
    for (const i of porPunto.get(clave(p)) ?? []) {
      if (usado[i]) continue;
      const s = bordes[i];
      usado[i] = true;
      return clave(s.a) === clave(p) ? s.b : s.a;
    }
    return null;
  }

  const caminos: Punto[][] = [];
  for (let i = 0; i < bordes.length; i++) {
    if (usado[i]) continue;
    usado[i] = true;
    const { a, b } = bordes[i];
    const camino: Punto[] = [a, b];

    // Hacia delante hasta cerrar el anillo o agotar la cadena.
    let fin = b;
    for (;;) {
      if (clave(fin) === clave(a)) break; // cerrado
      const siguiente = avanzar(fin);
      if (!siguiente) break;
      camino.push(siguiente);
      fin = siguiente;
    }

    // Cadena abierta (geometrías con topología imperfecta): extender por el otro lado.
    if (clave(camino[camino.length - 1]) !== clave(camino[0])) {
      let inicio = a;
      for (;;) {
        const anterior = avanzar(inicio);
        if (!anterior) break;
        camino.unshift(anterior);
        inicio = anterior;
      }
    }

    if (camino.length > 1) caminos.push(camino);
  }

  return caminos;
}

/**
 * Contorno de cada grupo como FeatureCollection de MultiLineString, lista para una
 * fuente GeoJSON de MapLibre. Cada feature lleva el color (ya remarcado) del grupo,
 * de modo que una sola capa `line` pinta todos los grupos (`["get", "color"]`).
 */
export function contornosDeGrupos(
  geom: GeoFeatureCollection | null | undefined,
  grupos: Array<{ id: string; color: string; codigos: string[] }>,
): GeoJSON.FeatureCollection {
  const features: GeoJSON.Feature[] = [];
  if (geom) {
    for (const g of grupos) {
      if (g.codigos.length === 0) continue;
      const codigos = new Set(g.codigos);
      const miembros = geom.features.filter((f) => codigos.has(f.properties.clave));
      if (miembros.length === 0) continue;
      const caminos = contornoDeFeatures(miembros);
      if (caminos.length === 0) continue;
      features.push({
        type: "Feature",
        id: g.id,
        properties: { grupoId: g.id, color: g.color },
        geometry: { type: "MultiLineString", coordinates: caminos },
      });
    }
  }
  return { type: "FeatureCollection", features };
}

// ─────────────────────────────────────────────────────────────────────────────
// Polígono disuelto (fusión de ubicaciones). El contorno de arriba da LÍNEAS; para
// que la ubicación fusionada se pueda RELLENAR con el color de su dato hace falta un
// polígono. Se construye sobre los mismos anillos: se cierran, se clasifican por
// contención (un anillo dentro de un número IMPAR de anillos es un hueco: un enclave
// real, o el agujero que deja fusionar varias ubicaciones alrededor de otra que no es
// miembro) y cada hueco se cuelga del anillo exterior que lo encierra directamente.
// ─────────────────────────────────────────────────────────────────────────────

/** ¿Está `p` dentro del anillo `ring`? Ray casting; el anillo se supone cerrado. */
function dentroDe(p: Punto, ring: Punto[]): boolean {
  let dentro = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) {
      dentro = !dentro;
    }
  }
  return dentro;
}

/** Área con signo (positiva = antihorario). Solo se usa para orientar los anillos. */
function areaConSigno(ring: Punto[]): number {
  let a = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    a += (ring[j][0] - ring[i][0]) * (ring[j][1] + ring[i][1]);
  }
  return a / 2;
}

/** Orienta el anillo: `antihorario` para exteriores, horario para huecos (RFC 7946). */
function orientar(ring: Punto[], antihorario: boolean): Punto[] {
  const esAntihorario = areaConSigno(ring) < 0;
  return esAntihorario === antihorario ? ring : [...ring].reverse();
}

/**
 * Polígono disuelto de un conjunto de features poligonales: su perímetro exterior con
 * los huecos como anillos interiores, sin ninguna de las divisiones entre miembros.
 *
 * Devuelve `null` si algún camino del contorno **no cierra** (topología imperfecta de
 * la geometría simplificada). El llamante debe caer entonces a algo honesto —el
 * `MultiPolygon` con los polígonos de los miembros concatenados— en vez de pintar una
 * pieza rota: se ve igual de rellena, solo que con las costuras interiores dibujadas.
 */
export function poligonoDeFeatures(
  features: GeoFeatureCollection["features"],
): GeoJSON.MultiPolygon | null {
  const caminos = contornoDeFeatures(features);
  if (caminos.length === 0) return null;

  // 1. Cerrar. Un camino abierto significa que la paridad de segmentos no describe
  //    anillos completos: no hay polígono fiable que construir.
  const anillosCerrados: Punto[][] = [];
  for (const c of caminos) {
    if (c.length < 4) return null;
    const cerrado = clave(c[0]) === clave(c[c.length - 1]) ? c : null;
    if (!cerrado) return null;
    anillosCerrados.push(cerrado);
  }

  // 2. Profundidad de anidamiento de cada anillo (cuántos lo contienen). Los anillos
  //    del contorno son disjuntos, así que basta probar un vértice.
  const profundidad = anillosCerrados.map((r, i) =>
    anillosCerrados.reduce(
      (n, otro, j) => (j !== i && dentroDe(r[0], otro) ? n + 1 : n),
      0,
    ),
  );

  // 3. Par = exterior, impar = hueco. Cada hueco cuelga del exterior que lo encierra
  //    directamente (el que lo contiene con una profundidad menos).
  const huecosDe = new Map<number, Punto[][]>();
  anillosCerrados.forEach((r, i) => {
    if (profundidad[i] % 2 === 0) return;
    let padre = -1;
    for (let j = 0; j < anillosCerrados.length; j++) {
      if (j === i || profundidad[j] !== profundidad[i] - 1) continue;
      if (dentroDe(r[0], anillosCerrados[j])) { padre = j; break; }
    }
    if (padre < 0) return; // sin exterior que lo encierre: se descarta el anillo
    const lista = huecosDe.get(padre);
    if (lista) lista.push(r);
    else huecosDe.set(padre, [r]);
  });

  const coordinates: Punto[][][] = [];
  anillosCerrados.forEach((r, i) => {
    if (profundidad[i] % 2 !== 0) return;
    coordinates.push([
      orientar(r, true),
      ...(huecosDe.get(i) ?? []).map((h) => orientar(h, false)),
    ]);
  });

  return coordinates.length > 0 ? { type: "MultiPolygon", coordinates } : null;
}

/** Todos los polígonos de un conjunto de features, concatenados SIN disolver. */
export function multiPoligonoDeFeatures(
  features: GeoFeatureCollection["features"],
): GeoJSON.MultiPolygon {
  const coordinates: Punto[][][] = [];
  for (const f of features) {
    const g = f.geometry;
    if (g.type === "Polygon") coordinates.push(g.coordinates as Punto[][]);
    else if (g.type === "MultiPolygon") coordinates.push(...(g.coordinates as Punto[][][]));
  }
  return { type: "MultiPolygon", coordinates };
}
