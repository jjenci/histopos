// ─────────────────────────────────────────────────────────────────────────────
// EL COLOR DE UN PARTIDO: la parte general (fase 5, P10a).
//
// El color con que se pinta cada partido es dato: `elections.v_partido.color` (migración 181) aplica
// la regla de su jurisdicción (`elections.jurisdiccion.color_partido`: `bd` = el color de la BD tal
// cual, gris de relleno incluido; `curado` = el propio si no es un relleno, si no el del catálogo
// curado `elections.color_partido_curado`). Cuando la vista no da ninguno (`NULL`), el partido se
// pinta con la paleta determinista de aquí: el mismo partido sale siempre del mismo color, en
// cualquier año y en cualquier navegador. Lo lee el módulo electoral
// (`lib/dominios/electoral/servidor/colores.ts`); aquí no hay siglas ni jurisdicciones.
// ─────────────────────────────────────────────────────────────────────────────

/**
 * La jurisdicción de las generales españolas. Ya no decide ningún color (la regla es dato de la
 * jurisdicción); sigue aquí porque la importan `core/eleccion.ts` y `core/ultimaEleccion.ts` (las
 * capacidades y los rótulos de la elección, de otro paso de la fase 5).
 */
export const JURISDICCION_ESPANA = "ES-CD";

/**
 * Paleta para lo que no tiene color: colores saturados y distinguibles, ninguno gris (ni el relleno
 * de la ingesta ni el de «sin datos», ni nada que se les parezca de lejos).
 */
export const PALETA_DETERMINISTA: readonly string[] = [
  "#1F77B4", "#D62728", "#2CA02C", "#FF7F0E", "#9467BD", "#8C564B", "#E377C2",
  "#17BECF", "#BCBD22", "#003F5C", "#A05195", "#F95D6A", "#2F4B7C", "#FFA600",
  "#00876C", "#D45087", "#665191", "#7A5195", "#EF5675", "#488F31",
];

/** Hash FNV-1a de 32 bits: estable entre navegadores y entre servidor y cliente. */
function hash(texto: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < texto.length; i++) {
    h ^= texto.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** El color de la paleta determinista para una sigla de una jurisdicción. */
export function colorDeterminista(jurisdiccion: string, sigla: string): string {
  return PALETA_DETERMINISTA[hash(`${jurisdiccion}:${sigla}`) % PALETA_DETERMINISTA.length]!;
}

/**
 * El color con que se pinta un partido de una jurisdicción: el de la BD (`v_partido.color`) o, si
 * no lo hay, el determinista.
 */
export function colorServido(f: { jurisdiccion: string; sigla: string; color: string | null }): string {
  return f.color ?? colorDeterminista(f.jurisdiccion, f.sigla);
}
