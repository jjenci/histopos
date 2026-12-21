// ─────────────────────────────────────────────────────────────────────────────
// Bounding box del viewport [oeste, sur, este, norte] en grados. Utilidades puras
// compartidas por las rutas API (parseo del querystring) y el cliente (redondeo a
// una rejilla para reutilizar caché entre paneos pequeños + clave estable de caché).
// ─────────────────────────────────────────────────────────────────────────────

export type BBox = [number, number, number, number];

/** Parsea `"o,s,e,n"` a tupla numérica. Devuelve undefined si no son 4 finitos válidos. */
export function parseBbox(s: string | undefined | null): BBox | undefined {
  if (!s) return undefined;
  const parts = s.split(",").map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) return undefined;
  const [o, su, e, n] = parts;
  // Normaliza el orden por si viniera invertido.
  return [Math.min(o, e), Math.min(su, n), Math.max(o, e), Math.max(su, n)];
}

/**
 * El `bbox` de una petición, distinguiendo lo que `parseBbox` mezcla: AUSENTE (no vino el
 * parámetro → `{ ok: true, bbox: undefined }`) e INVÁLIDO (vino y no son cuatro números →
 * `{ ok: false }`). Las rutas tienen que rechazar el segundo con 400: tratarlo como ausente
 * servía el ámbito más amplio, que es justo lo contrario de lo que pide quien recorta.
 * Una cadena vacía (`&bbox=`) vino y no dice nada: inválida también.
 */
export function leerBbox(s: string | undefined | null): { ok: true; bbox: BBox | undefined } | { ok: false } {
  if (s === undefined || s === null) return { ok: true, bbox: undefined };
  const bbox = parseBbox(s);
  return bbox ? { ok: true, bbox } : { ok: false };
}

/**
 * El `bbox` de la forma general de `/api/geom` (fase 3, S3), sin normalizar nada: cuatro números
 * `oeste,sur,este,norte` con oeste < este y sur < norte, longitudes en [-180, 180] y latitudes en
 * [-90, 90]. `parseBbox` da la vuelta a uno invertido (lo que espera la ruta vieja); aquí uno
 * invertido, vacío o que cruza el antimeridiano es un error que lo dice, no otro bbox.
 */
export function leerBboxEstricto(
  s: string | undefined | null,
): { ok: true; bbox: BBox | undefined } | { ok: false; mensaje: string } {
  if (s === undefined || s === null) return { ok: true, bbox: undefined };
  const partes = s.split(",");
  const n = partes.map((x) => (x.trim() === "" ? Number.NaN : Number(x)));
  if (n.length !== 4 || n.some((x) => !Number.isFinite(x))) {
    return { ok: false, mensaje: "bbox debe ser oeste,sur,este,norte (cuatro números)" };
  }
  const [oeste, sur, este, norte] = n;
  if (!(oeste < este) || !(sur < norte)) {
    return { ok: false, mensaje: "bbox invertido o vacío: tiene que ser oeste,sur,este,norte con oeste < este y sur < norte" };
  }
  if (oeste < -180 || este > 180 || sur < -90 || norte > 90) {
    return { ok: false, mensaje: "bbox fuera del mundo: longitudes entre -180 y 180, latitudes entre -90 y 90" };
  }
  return { ok: true, bbox: [oeste, sur, este, norte] };
}

/** Superficie del bbox en grados cuadrados (sin corregir por latitud: es un tope, no un área). */
export function areaBbox(b: BBox): number {
  return (b[2] - b[0]) * (b[3] - b[1]);
}

/**
 * Recorta el bbox a un lado máximo de `maxLado` grados por eje, centrado en el suyo. El
 * mapa inclinado (MapLibre deja inclinar hasta 60°) devuelve un `getBounds()` que llega al
 * horizonte; las secciones de allí no se ven, y pedirlas cargaría media España con el
 * detalle de un barrio.
 */
export function acotarBbox(b: BBox, maxLado: number): BBox {
  const lado = (lo: number, hi: number): [number, number] => {
    if (hi - lo <= maxLado) return [lo, hi];
    const c = (lo + hi) / 2;
    return [c - maxLado / 2, c + maxLado / 2];
  };
  const [o, e] = lado(b[0], b[2]);
  const [s, n] = lado(b[1], b[3]);
  return [o, s, e, n];
}

/**
 * Redondea el bbox HACIA FUERA a una rejilla de paso `grid` grados. Así, paneos
 * pequeños dentro de la misma celda dan el mismo bbox → se reutiliza la caché y no
 * se recompone. Se expande al menos una celda por lado para cubrir un margen.
 */
export function roundBbox(b: BBox, grid: number): BBox {
  const clean = (v: number) => Math.round(v * 1e6) / 1e6; // quita el ruido de coma flotante
  const floor = (v: number) => clean(Math.floor(v / grid) * grid);
  const ceil = (v: number) => clean(Math.ceil(v / grid) * grid);
  return [floor(b[0]), floor(b[1]), ceil(b[2]), ceil(b[3])];
}

/** Clave estable (redondeada a 4 decimales) para usar en claves de caché / querystring. */
export function bboxKey(b: BBox): string {
  return b.map((v) => v.toFixed(4)).join(",");
}

/** Igualdad de dos bbox (o null) — evita re-fijar estado cuando no ha cambiado. */
export function sameBbox(a: BBox | null, b: BBox | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return a.every((v, i) => v === b[i]);
}
