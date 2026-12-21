// ─────────────────────────────────────────────────────────────────────────────
// La caja con la que se encuadra el mapa: la de lo que pinta (fase 3, C11b; antes, el mínimo y el
// máximo de las longitudes en `ElectionMap`).
//
// EL ANTIMERIDIANO. Una geometría que cruza los 180° llega partida en dos trozos, uno a cada lado
// (las Aleutianas de Alaska en 172° E y el resto de EE. UU. en −66…−179°; Chukotka en −169…−180° y el
// resto de Rusia hasta 180°; Fiyi y las Chatham de Nueva Zelanda igual). El mínimo y el máximo de las
// longitudes dan entonces casi −180…180: el mapa se encuadraba en z ≈ 0,78 centrado en el meridiano
// 0 (EE. UU. quedaba centrado en Mali). Aquí se miran también las longitudes «desplazadas» (las
// negativas + 360°): si la caja normal pasa de media vuelta (180°) y la desplazada no, la geometría
// cruza el antimeridiano y la caja es la desplazada, con el este por encima de 180° (MapLibre la
// entiende así: `LngLatBounds` admite un este > 180 y `cameraForBounds` encuadra a través del
// antimeridiano). El mundo entero ocupa la vuelta entera de las dos maneras (o casi: con unos pocos
// vértices cerca de Greenwich la desplazada podría salir 1° más estrecha, y centrarlo en el Pacífico
// sería otro encuadre): la portada se encuadra como siempre. Es la regla del contorno del SEO
// (`lib/seo/contorno.ts`: si ocupa más de 180°, las negativas se desplazan 360°), con la desplazada
// de menos de media vuelta como prueba.
//
// Pura: sin MapLibre ni React.
// ─────────────────────────────────────────────────────────────────────────────

/** Una caja de encuadre: `[[oeste, sur], [este, norte]]`; el este puede pasar de 180 (cruza el antimeridiano). */
export type CajaEncuadre = [[number, number], [number, number]];

/** Lo mínimo para recorrer una colección: sus features y sus coordenadas (GeoJSON). */
interface ColeccionConGeometria {
  features: ReadonlyArray<{ geometry?: GeoJSON.Geometry | null }>;
}

/**
 * La caja de encuadre de una colección (ver la cabecera), o `null` si no tiene coordenadas. Recorre
 * cada vértice una vez.
 */
export function cajaDeEncuadre(fc: ColeccionConGeometria): CajaEncuadre | null {
  let oeste = Infinity, este = -Infinity, sur = Infinity, norte = -Infinity;
  // Las mismas longitudes con las negativas desplazadas +360°.
  let oesteD = Infinity, esteD = -Infinity;
  const considerar = (x: number, y: number) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    if (x < oeste) oeste = x;
    if (x > este) este = x;
    if (y < sur) sur = y;
    if (y > norte) norte = y;
    const xd = x < 0 ? x + 360 : x;
    if (xd < oesteD) oesteD = xd;
    if (xd > esteD) esteD = xd;
  };
  const recorrer = (c: unknown) => {
    if (!Array.isArray(c)) return;
    if (typeof c[0] === "number") {
      considerar(c[0] as number, c[1] as number);
      return;
    }
    for (const x of c) recorrer(x);
  };
  const deGeometria = (g: GeoJSON.Geometry) => {
    if (g.type === "GeometryCollection") for (const h of g.geometries) deGeometria(h);
    else recorrer(g.coordinates);
  };
  for (const f of fc.features) if (f.geometry) deGeometria(f.geometry);
  if (!Number.isFinite(oeste)) return null;
  if (cruzaElAntimeridiano(este - oeste, esteD - oesteD)) return [[oesteD, sur], [esteD, norte]];
  return [[oeste, sur], [este, norte]];
}

/**
 * ¿Se encuadra por la caja desplazada? Si la normal ocupa más de media vuelta y la desplazada no. Pura.
 */
export function cruzaElAntimeridiano(anchoNormal: number, anchoDesplazado: number): boolean {
  return anchoNormal > 180 && anchoDesplazado <= 180;
}
