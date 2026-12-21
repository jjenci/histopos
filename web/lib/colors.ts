// Utilidades de color para mapas coropléticos. Lo de cada lente (los colores del ganador, la
// participación…) lo da quien aporta la lente (`DescriptorLente.colores`, `lib/core/lens.ts`); aquí,
// solo lo general: la expresión de MapLibre de unos colores por unidad y el «sin dato».

const DEFAULT = "#cccccc";

/**
 * «Sin dato» en el relleno del mapa: SIN relleno (docs/diseno-producto.md §4.2.4). La forma
 * de la unidad la da su borde discontinuo (`ambitos-sin-dato-line` en `ElectionMap`), no un
 * gris que se confundía con el 0 de una rampa divergente. Es el resto de toda `match`.
 */
export const NO_DATA = "rgba(0,0,0,0)";

/**
 * El gris de «sin dato» que sigue existiendo donde algo HAY que pintar: los puntos de
 * asentamientos sin color (`lib/core/puntos.ts`, un disco transparente no se vería). Es también
 * uno de los rellenos que `elections.v_partido` (181) no toma como color propio de un partido.
 */
export const NO_DATA_GRIS = "#e5e7eb";

/**
 * Cierra una `match` con el `resto`: por defecto «sin dato» (`NO_DATA`, sin relleno). Si no
 * ha entrado ningún par, devuelve el color a secas: `["match", entrada, resto]` NO es una
 * expresión válida (MapLibre exige al menos un par) y el mapa la rechazaba EN SILENCIO —la
 * capa de relleno no se creaba y las vistas sin dato electoral (las divisiones del mundo)
 * se quedaban sin hover, sin clic y sin menú, con solo los contornos dibujados.
 *
 * Un relleno transparente sigue respondiendo al ratón: MapLibre consulta la geometría, no
 * el color (como el relleno a opacidad 0 del mapa por puntos).
 */
function cerrarMatch(expr: unknown[], resto: string = NO_DATA): unknown {
  if (expr.length <= 2) return resto;
  expr.push(resto);
  return expr;
}

/**
 * Expresión `match` a partir de pares (clave → color): la de todo lo que pinta el mapa salvo el
 * mapa político (un dato, una consulta, unas clases, el Gobierno, una lente). Si no hay entradas,
 * devuelve el `resto` a secas para no romper la expresión. El `resto` es «sin dato» salvo que
 * quien llama diga otra cosa (la consulta resaltada: «no cumple»).
 */
export function coloresMatchExpression(
  entries: Array<{ clave: string; color: string }>,
  resto: string = NO_DATA,
): unknown {
  const expr: unknown[] = ["match", ["get", "clave"]];
  for (const e of entries) expr.push(e.clave, e.color);
  return cerrarMatch(expr, resto);
}

/** Oscurece `hex` un `t` (0 = igual, 1 = negro). Se usa para "remarcar" un color de
 *  grupo cuando pasa de relleno translúcido a línea de contorno. */
export function oscurecer(hex: string, t: number): string {
  const c = hex.replace("#", "");
  if (c.length !== 6) return hex;
  const k = 1 - Math.max(0, Math.min(1, t));
  const canal = (i: number) => Math.round(parseInt(c.slice(i, i + 2), 16) * k);
  const to = (v: number) => v.toString(16).padStart(2, "0");
  return `#${to(canal(0))}${to(canal(2))}${to(canal(4))}`;
}

export { DEFAULT };
