// ─────────────────────────────────────────────────────────────────────────────
// Los COLORES del mapa tal como se pintan, para las vistas del comparador que lo piden (`mapa: true` en
// `vistas-comparar.json`; fase 5, P0b): de cada unidad a la vista, el color y la opacidad de su relleno
// ya evaluados por MapLibre (`queryRenderedFeatures` devuelve la pintura de cada feature resuelta con
// sus propiedades y su estado). Es lo que distingue las lentes entre sí (ganador, ganador gradual,
// participación, podio): la instantánea del gancho trae el ganador de cada unidad y la leyenda, pero no
// el color con que se pinta. Se compara el color, no la expresión que lo produce: una lente reescrita que
// pinte igual sale igual.
//
// Se lee del mapa en la página y NO del gancho a propósito, como el Inspector (`inspectorDom.mjs`): corre
// igual en los dos lados aunque el lado A no sepa nada de esto. El mapa no está en `window`: se busca en
// las referencias (`useRef`) del componente que monta el contenedor `[data-mapa]` (la fibra de React del
// contenedor y sus antepasados), el objeto con `queryRenderedFeatures` y `getStyle`. Se agarra a lo que
// se pinta desde antes de la fase 5: el contenedor `[data-mapa="principal"]` (y el `espejo` de una
// comparación lado a lado) y las capas de tipo `fill` con color (no las tramas, `fill-pattern`). Una
// función sin dependencias: Playwright la serializa a la página (`page.evaluate`).
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Lee de `doc` (por defecto, el documento de la página) los colores de cada mapa a la vista:
 * `{ principal?, espejo? }`, cada uno `{ unidades: n, colores: { <clave>: "r,g,b,a@opacidad" } }`, o
 * `{ error }` si no se encuentra el mapa. Una unidad pintada por dos capas lleva sus dos colores (` + `).
 */
export function leerMapaDom(doc = globalThis.document) {
  const esMapa = (x) => x && typeof x === "object" && typeof x.queryRenderedFeatures === "function" && typeof x.getStyle === "function";
  const mapaDe = (el) => {
    const clave = Object.keys(el).find((k) => k.startsWith("__reactFiber$"));
    let fibra = clave ? el[clave] : null;
    for (let i = 0; fibra && i < 20; i++, fibra = fibra.return) {
      // Los hooks de un componente de función: una lista enlazada en `memoizedState`.
      for (let h = fibra.memoizedState, j = 0; h && typeof h === "object" && j < 300; h = h.next, j++) {
        const v = h.memoizedState;
        if (v && typeof v === "object" && "current" in v && esMapa(v.current) && v.current.getContainer?.() === el) return v.current;
      }
    }
    return null;
  };
  // Un color de MapLibre (`Color`, r/g/b/a de 0 a 1, premultiplicados) o una cadena, como texto.
  const color = (c) => {
    if (c == null) return "—";
    if (typeof c === "string") return c;
    if (typeof c === "object" && "r" in c) return [c.r, c.g, c.b].map((x) => Math.round(x * 255)).join(",") + `,${Math.round(c.a * 100) / 100}`;
    return JSON.stringify(c);
  };
  const opacidad = (o) => (typeof o === "number" ? String(Math.round(o * 100) / 100) : o == null ? "1" : JSON.stringify(o));
  const leer = (map) => {
    const estilo = map.getStyle();
    if (!estilo) return { error: "sin estilo" };
    // Solo las capas de los datos de la aplicación (fuentes GeoJSON): las del mapa base (teselas
    // vectoriales de fuera, relieve) no son la pregunta y dependen de la red.
    const capas = (estilo.layers ?? [])
      .filter(
        (l) =>
          l.type === "fill" &&
          estilo.sources?.[l.source]?.type === "geojson" &&
          !(l.paint && "fill-pattern" in l.paint) &&
          (l.layout?.visibility ?? "visible") !== "none",
      )
      .map((l) => l.id);
    const porUnidad = new Map();
    for (const f of capas.length ? map.queryRenderedFeatures(undefined, { layers: capas }) : []) {
      // Un relleno transparente (la capa de los grupos sin grupos) no es un color que se vea.
      if (f.layer?.paint?.["fill-opacity"] === 0) continue;
      const clave = String(f.properties?.clave ?? f.id ?? "?");
      const c = `${color(f.layer?.paint?.["fill-color"])}@${opacidad(f.layer?.paint?.["fill-opacity"])}`;
      if (!porUnidad.has(clave)) porUnidad.set(clave, new Set());
      porUnidad.get(clave).add(c);
    }
    const colores = {};
    for (const k of [...porUnidad.keys()].sort()) colores[k.slice(k.lastIndexOf(":") + 1)] = [...porUnidad.get(k)].sort().join(" + ");
    // Con una fuente aún troceándose (un `setData` al cambiar de lente) lo pintado es lo de antes o
    // nada: se dice, y el comparador no da la vista por quieta (P0b: el podio salía a veces sin las
    // provincias). Quieto, el campo no está.
    return { ...(map.loaded() ? {} : { pintando: true }), unidades: porUnidad.size, colores };
  };
  /** @type {Record<string, { pintando?: boolean, unidades?: number, colores?: Record<string, string>, error?: string }>} */
  const out = {};
  for (const lado of ["principal", "espejo"]) {
    const el = doc.querySelector(`[data-mapa="${lado}"]`);
    if (!el) continue;
    const map = mapaDe(el);
    out[lado] = map ? leer(map) : { error: "sin mapa" };
  }
  return out;
}
