// ─────────────────────────────────────────────────────────────────────────────
// Qué rutas públicas de LECTURA de la API pasan por la puerta de licencias y cuáles no.
//
// La puerta es una sola: `lib/datos/licencia.ts` (el único sitio que decide «no se sirve por
// licencia» y construye un 451; lo vigila `lib/__tests__/unSitio451.test.ts`). Aquí va lo
// complementario: `lib/__tests__/licenciasRutas.test.ts` barre `app/api/**/route.ts` y exige
// que toda ruta con GET o bien importe la puerta, o bien esté en una de estas dos listas:
//
//   · `RUTAS_SIN_LICENCIA`: no sirve datos de terceros (catálogos, nombres, lo del operador,
//     la procedencia). Lista cerrada, con su motivo.
//   · `RUTAS_PENDIENTES_DE_PUERTA`: SÍ sirve datos de terceros y hoy no pasa por la puerta.
//     Son huecos declarados, no excepciones: la lista solo puede encoger.
//
// Una ruta nueva que no esté en ninguno de los tres casos rompe el test: no se puede olvidar.
// Las rutas son las del árbol de ficheros, con `[x]` como venga en el nombre. Puro.
// ─────────────────────────────────────────────────────────────────────────────

export const RUTAS_SIN_LICENCIA: ReadonlyMap<string, string> = new Map([
  ["/api/acceso", "la credencial del operador: ni lee ni sirve datos"],
  ["/api/salud", "estado del servidor: como mucho un SELECT 1"],
  ["/api/config", "configuración pública del servidor (beta, contacto, versión): sale del entorno"],
  ["/api/clasificacion-sistema", "la clasificación editorial de partidos (bloques, espectro): es nuestra"],
  ["/api/territorios/version", "versión del grafo de territorios: un número para la caché"],
  ["/api/escenarios", "escenarios guardados (analysis.*): los escribe el operador"],
  ["/api/escenarios/[id]", "un escenario guardado (analysis.*)"],
  ["/api/escenarios/[id]/versiones", "las versiones de un escenario (analysis.*)"],
  ["/api/saved-views", "vistas guardadas (analysis.*)"],
  ["/api/procedencia", "DESCRIBE las fuentes y sus licencias (la atribución): es justo lo que hay que poder leer"],
  ["/api/agentes", "lista de agentes: nombres, tipos y códigos"],
  ["/api/agentes/tipos", "catálogo de tipos de agente"],
  ["/api/agentes/resolver", "traduce un código a su urn"],
  ["/api/agentes/relaciones/tipos", "catálogo de tipos de relación"],
  ["/api/agentes/[urn]", "la ficha: nombres, códigos y relaciones; los valores van por su faceta, que sí pasa por la puerta"],
  ["/api/hist/anios", "el eje de años del mapa histórico: qué años tienen lindes, sin lindes ni datos"],
  ["/api/i18n/catalogo", "las traducciones de las etiquetas del catálogo: textos nuestros"],
  ["/api/ubicaciones", "nombres, códigos y estructura de las ubicaciones: sin geometría ni valores"],
]);

/**
 * Huecos declarados: rutas que sirven datos de terceros sin pasar por la puerta. Cerrarlos es
 * hacer que la ruta decida con `lib/datos/licencia.ts` y borrarla de aquí.
 */
export const RUTAS_PENDIENTES_DE_PUERTA: ReadonlyMap<string, string> = new Map([
  [
    "/api/asentamientos",
    "puntos de asentamientos con sus fuentes (`properties.fuentes`): se sirven sin mirar la licencia de cada fuente",
  ],
  [
    "/api/geom/efectiva",
    "el contorno efectivo de una ubicación: deriva de la geometría de una cartografía sin fecha y no pregunta a `decidirCapa`, como sí hace `/api/geom`",
  ],
]);

/** Prefijos privados: detrás de la credencial del operador, no de la licencia. */
export const PREFIJOS_SIN_LICENCIA = ["/api/admin", "/api/ingesta"] as const;

export function rutaSinLicencia(ruta: string): boolean {
  if (RUTAS_SIN_LICENCIA.has(ruta)) return true;
  return PREFIJOS_SIN_LICENCIA.some((p) => ruta === p || ruta.startsWith(`${p}/`));
}

export function rutaPendienteDePuerta(ruta: string): boolean {
  return RUTAS_PENDIENTES_DE_PUERTA.has(ruta);
}
