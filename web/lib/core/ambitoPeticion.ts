// ─────────────────────────────────────────────────────────────────────────────
// El ámbito de una petición: un par (nivel, código), no un rol fijo.
//
// Hasta ahora «dónde estoy» viajaba por el cable con un parámetro DISTINTO por nivel
// (`&provincia=08`, `&ccaa=09`, `&municipio=08019`) y por la caché con un código a
// secas al que había que ponerle un prefijo inventado para que no colisionara con
// otro nivel (un prefijo por nivel frente a `09`). Las dos cosas son el mismo problema: el código
// no lleva su nivel, así que cada consumidor tenía que recordar de qué nivel era.
//
// Aquí el nivel viaja CON el código. Los nombres por nivel siguen funcionando —los
// enlaces antiguos y las llamadas que ya existen no cambian—; lo que se añade es la
// forma genérica, que es la que sirve para un nivel que hoy no existe.
// ─────────────────────────────────────────────────────────────────────────────

import { esClaveEntidad, leerClave } from "./clave";

/** Una ubicación con su nivel: la forma en que se nombra un ámbito. */
export interface AmbitoRef {
  nivel: string;
  codigo: string;
}

/**
 * Clave del «sin ámbito»: la petición trae todo lo que hay. Neutra (sin `:`, ninguna clave de
 * ubicación la lleva): hasta la fase 3 (C9a) era el código de España en la escalera, que también era
 * el del agregado nacional, el del sujeto «ámbito» y el de las ediciones del distrito único (NIV-16).
 */
export const AMBITO_TODO = "*";

/**
 * Clave de caché del ámbito. `provincia:08` y `ccaa:08` son ámbitos distintos y ahora
 * lo dicen ellos solos, sin prefijos por nivel repartidos por los llamantes.
 *
 * Va SIEMPRE junto al nivel de lo que se pide (`["results", nivel, eleccion, clave]`):
 * lo que la clave identifica es el ámbito, no el contenido.
 */
export function ambitoKey(a: AmbitoRef | null | undefined): string {
  return a ? `${a.nivel}:${a.codigo}` : AMBITO_TODO;
}

/**
 * Parámetros de cable del ámbito, listos para concatenar a una URL ya empezada. Una unidad que se
 * nombra por su clave (`id:N`: las comunidades desde la fase 3, C5a; los países) va por la clave
 * (`ambito=`): el servidor la traduce a su par (`geo.ubicacion_de`, S6) y la respuesta es la misma
 * que por el par. Las demás, por el par, como siempre.
 */
export function ambitoQS(a: AmbitoRef | null | undefined): string {
  if (!a) return "";
  if (esClaveEntidad(a.codigo)) return `&ambito=${encodeURIComponent(a.codigo)}`;
  // Un paso de enlace que aún es la clave de una ubicación (`a=id:N`, sin resolver: `id` + `N`) va
  // por ella; como par sería un 400 (`ambitoNivel=id`) mientras se resuelve (fase 3, C7).
  const token = `${a.nivel}:${a.codigo}`;
  if (esClaveEntidad(token)) return `&ambito=${encodeURIComponent(token)}`;
  return `&ambitoNivel=${encodeURIComponent(a.nivel)}&ambitoCodigo=${encodeURIComponent(a.codigo)}`;
}

/** Un ámbito que no se puede traducir: el estado HTTP, el código de error y por qué. */
export interface AmbitoRechazado {
  ok: false;
  estado: 400 | 404 | 503;
  error: string;
  mensaje: string;
}

/**
 * Lo que el servidor sabe de una clave de ámbito (`ambito=<clave>`, `lib/core/clave`): el par
 * (nivel, código) que la nombra entre los niveles por los que la ruta acota; `null` si la clave
 * es la RAÍZ de lo que la ruta sirve (el país de la elección en `/api/results`), que es lo mismo
 * que no traer ámbito; o por qué no lo hay (no resuelve: 404; no es de ninguno de esos niveles:
 * 400; la BD sin las migraciones: 503). Lo pone la ruta (`resolverAmbitoViejo`,
 * `lib/territorios/ambitoViejo.ts`): este módulo lo usa también el cliente y no toca la BD.
 */
export type ResolverAmbito = (
  clave: string,
  acotables: readonly string[],
) => Promise<{ ok: true; ambito: AmbitoRef | null } | AmbitoRechazado>;

/** Los parámetros de la petición con el ámbito ya en su parámetro por nivel, o por qué no. */
export type AmbitoNormalizado = { ok: true; params: Record<string, string> } | AmbitoRechazado;

const rechazo = (mensaje: string): AmbitoRechazado => ({ ok: false, estado: 400, error: "bad_request", mensaje });

/**
 * Traduce el ámbito genérico al parámetro por nivel que la consulta ya entiende, para que
 * el dispatch SQL y las validaciones de formato de cada ruta sigan siendo exactamente
 * los mismos (una provincia sigue teniendo que ser dos dígitos). El ámbito llega de dos
 * formas, nunca las dos a la vez:
 *   - el par `ambitoNivel`/`ambitoCodigo`, que solo cambia de nombre (sin BD);
 *   - una clave, `ambito=<clave>` (`id:N`, `<esquema>:<codigo>`, `nivel:codigo`), que traduce
 *     al par el servidor con `resolver` (`geo.ubicacion_de`, fase 3, S6). La misma petición
 *     por la clave o por el par da la misma respuesta.
 *
 * Un ámbito que nombra un nivel por el que esta ruta no sabe acotar, o medio par, es un 400.
 * Caer calladamente a «todo» serviría España entera cuando alguien ha pedido una provincia,
 * y nadie se enteraría hasta ver la factura.
 *
 * El nombre por nivel explícito MANDA sobre el genérico: una llamada antigua que
 * mande los dos no cambia de significado por haber añadido el par o la clave.
 */
export async function normalizarAmbito(
  params: Record<string, string>,
  acotables: readonly string[],
  resolver?: ResolverAmbito,
): Promise<AmbitoNormalizado> {
  const { ambito, ambitoNivel, ambitoCodigo, ...resto } = params;
  const conPar = ambitoNivel !== undefined || ambitoCodigo !== undefined;
  if (ambito !== undefined) {
    if (conPar) return rechazo("el ámbito va por clave (ambito) o por par (ambitoNivel/ambitoCodigo), no por los dos");
    const clave = leerClave(ambito);
    if (!clave) return rechazo("ambito no es una clave (id:N, esquema:codigo o nivel:codigo)");
    if (!resolver) return rechazo("esta ruta no acota por clave");
    const r = await resolver(clave.clave, acotables);
    if (!r.ok) return r;
    // La raíz es «sin ámbito»: lo de siempre, sin acotar.
    if (r.ambito === null) return { ok: true, params: resto };
    // El resolvedor elige entre los acotables; si no, el parámetro no lo leería nadie: «todo».
    if (!acotables.includes(r.ambito.nivel)) return rechazo("ámbito de un nivel no acotable");
    return { ok: true, params: { ...resto, [r.ambito.nivel]: resto[r.ambito.nivel] ?? r.ambito.codigo } };
  }
  if (!conPar) return { ok: true, params: resto };
  if (!ambitoNivel || !ambitoCodigo || !acotables.includes(ambitoNivel)) {
    return rechazo("ámbito incompleto o de un nivel no acotable");
  }
  return { ok: true, params: { ...resto, [ambitoNivel]: resto[ambitoNivel] ?? ambitoCodigo } };
}

/**
 * Las escaleras por las que una ruta vieja acota (`/api/results`; la forma vieja de `/api/geom`, hasta C14a):
 * cada una, sus niveles con su profundidad declarada (fase 3, § 0.2). Las lee el servidor de la BD
 * (`escalerasDelDato`, `lib/territorios/ambitoViejo.ts`: los niveles del dato de la raíz en su
 * cartografía y los del mundo), así que aquí no hay ningún nivel escrito (NIV-14). Un nivel está en
 * una sola; dos niveles de escaleras distintas no se comparan (un ámbito de la otra rama no acota,
 * pero tampoco se juzga aquí: lo rechaza o lo ignora la ruta, como siempre).
 */
export type EscalerasAmbito = readonly ReadonlyMap<string, number>[];

/**
 * El ámbito que la petición trae y que no puede acotarla: uno de su escalera del mismo nivel que lo
 * pedido, o inferior («los municipios del municipio 28079»), el más alto si hay varios. `null` si
 * todo encaja, o si el nivel pedido no está en ninguna escalera.
 *
 * Es un 400 por lo mismo que `normalizarAmbito`: la consulta lo ignoraría y serviría
 * el país entero a quien pidió un trozo.
 */
export function ambitoNoAplicable(
  nivel: string,
  params: Readonly<Record<string, unknown>>,
  escaleras: EscalerasAmbito,
): string | null {
  const escalera = escaleras.find((e) => e.has(nivel));
  if (!escalera) return null;
  const pedido = escalera.get(nivel)!;
  let peor: { nivel: string; profundidad: number } | null = null;
  for (const [n, p] of escalera) {
    if (p < pedido || !Object.hasOwn(params, n) || params[n] === undefined) continue;
    if (!peor || p < peor.profundidad) peor = { nivel: n, profundidad: p };
  }
  return peor?.nivel ?? null;
}
