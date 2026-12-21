// ─────────────────────────────────────────────────────────────────────────────
// Qué pide una petición de `/api/geom` (generalización, fase 3). La ruta sirve una sola forma, la
// general: la geometría de un nivel bajo un ámbito en una cartografía (`ambito`, `cartografia`,
// `nivel` = profundidad declarada, `padre`, `bbox`, `asOf`, `lang`), `lib/territorios/geometria.ts`.
// La forma vieja (un nivel por su nombre, `nivel=provincia`, `nivel=adm2&pais=FRA`,
// `nivel=pais&fuente=…`, con el ámbito por parámetro, par o clave) se fue en C14a, cuando se quedó sin
// consumidor; la compatibilidad con enlaces y peticiones viejas no es un objetivo (decisión 6).
//
// La regla:
//   - un `nivel` por nombre (empieza por minúscula), con o sin `cartografia`: un 400 que lo dice;
//   - con `cartografia`, `ambito` o `nivel`: la general (allí se valida cada parámetro; un `nivel`
//     que no es una profundidad, `1.5` o `Provincia`, es un 400 de validación). Un `nivel` entero sin
//     ámbito ni cartografía son las unidades de esa profundidad en el mundo, en la cartografía de
//     defecto (`/api/geom?nivel=0`, los países: fase 3, C3);
//   - sin ninguno de los tres no hay nada que pedir: un 400.
//
// Puro: sin `lib/db`.
// ─────────────────────────────────────────────────────────────────────────────

/** Un nombre de nivel de la forma vieja (`provincia`, `adm2`). */
const RE_NIVEL_NOMBRE = /^[a-z]/;

/** El 400 de una petición que no es de la forma general. */
export interface ConflictoGeom {
  error: string;
}

/** `true`: la petición va por el camino general; `{ error }`: un 400 con el motivo. */
export function esPeticionGeneral(params: Readonly<Record<string, string | undefined>>): true | ConflictoGeom {
  const { nivel, ambito, cartografia } = params;
  if (nivel !== undefined && RE_NIVEL_NOMBRE.test(nivel)) {
    return {
      error: `el nivel va por su profundidad (0, 1, 2…), no por nombre (${nivel}): /api/geom ya no sirve la forma vieja`,
    };
  }
  if (cartografia !== undefined || ambito !== undefined || nivel !== undefined) return true;
  return { error: "nada que pedir: /api/geom necesita un ámbito (ambito=), una cartografía (cartografia=) o un nivel por su profundidad (nivel=)" };
}
