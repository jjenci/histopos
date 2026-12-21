// Tolerancias de simplificación de las geometrías que sirve la API, por nivel.
//
// La tabla es la que servía por nivel la forma vieja de `/api/geom` (su política por nivel y ámbito,
// `politicaGeom`, se fue con ella en la fase 3, C14a; el camino general decide la suya en
// `./resolucion`). Hoy solo la lee `/api/geom/efectiva`, que une en servidor lo que `/api/geom`
// sirve por separado: para que el contorno unido case con las líneas que el mapa ya tiene
// dibujadas tiene que simplificar con LA MISMA tolerancia que la capa en la que se dibuja.
// Desde la fase 3, C11b, esa la manda el cliente (`tolerancia=`, la de la colección de `/api/geom`
// de la capa, `lib/query/useContornoEfectivo.ts`); sin ella, la del nivel del DATO de la ubicación
// (`tolerancia(nivel_dato)` en `lib/territorios/contornoEfectivo.ts`, C10).

import { profundidadAdm } from "./divisionVieja";

/** Grados (~0,005 ≈ 500 m a la latitud de España). */
export const TOLERANCIA_NIVEL = {
  nacion: 0.02,
  ccaa: 0.01,
  provincia: 0.005,
  // Municipios de UNA provincia (el detalle fino). Por ámbito más amplio `/api/geom`
  // sube la tolerancia (CCAA 0,003; España 0,01) porque son ~8.000 polígonos; eso es
  // decisión de esa ruta, no del nivel, y por eso no está en la tabla.
  municipio: 0.0008,
  // Secciones de UN municipio; el resto de ámbitos de `/api/geom` es más grueso.
  seccion: 0.0002,
  pais: 0.05,
  subregion: 0.05,
} as const;

/**
 * Tolerancia mínima en los niveles del mapa MUNDIAL (país, subregión, ADM1). Por debajo,
 * la consulta simplifica desde la geometría cruda (~9,7 M de vértices el mundo entero):
 * ~30 s y cientos de MB en Postgres y en Node por una sola petición, para un detalle que el
 * mapa no puede pintar a esa escala. Se rechaza con 400 en vez de subirla en silencio, por
 * la misma razón que una fuente desconocida: no se sirve otra cosa que la pedida.
 * Las divisiones por debajo de ADM1 no entran: se piden por padre (decenas de polígonos)
 * y su tolerancia materializada ya es más fina (0,005 en ADM2). Qué niveles son «del mundo»
 * lo dice, en el contorno efectivo, el dato de cada cartografía (fase 3, C10:
 * `lib/territorios/contornoEfectivo.ts`).
 */
export const SIMPLIFY_MIN_MUNDO = 0.01;

/**
 * Tolerancia por defecto de cada nivel de división: la mitad por cada nivel que se baja
 * (0,01 → 0,005 → 0,0025 …), porque cada nivel tiene polígonos más pequeños y se pide
 * de un ámbito más pequeño. Coincide con lo materializado en ADM1 y ADM2.
 */
export const simplifyDivisiones = (profundidad: number) => 0.01 / 2 ** (profundidad - 1);

/** Tolerancia por defecto de un nivel (`null` si el nivel no tiene geometría servible). */
export function tolerancia(nivel: string): number | null {
  const prof = profundidadAdm(nivel);
  if (prof !== null) return simplifyDivisiones(prof);
  return Object.hasOwn(TOLERANCIA_NIVEL, nivel) ? TOLERANCIA_NIVEL[nivel as keyof typeof TOLERANCIA_NIVEL] : null;
}
