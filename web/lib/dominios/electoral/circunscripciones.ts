/**
 * Los resultados de las circunscripciones de una elección en una vuelta y un tier (tarea 12): las
 * celdas del nivel que aporta la cartografía electoral (`cartografia.ts`), sin las que contienen a otras
 * del mismo tier (los Länder del tier 2 alemán): son la frontera superior de la vista, no unidades suyas
 * (fase 3, C13, ELL-61). Cada fila casa con su unidad de la geometría por el mismo código (el de la
 * elección).
 *
 * Desde la fase 5 (P9) se piden a `/api/datos` (`porCeldas`): una petición con los votos y los escaños
 * por partido y la magnitud, en el nivel de las circunscripciones (`CARTOGRAFIA_ELECTORAL.nivel`) bajo
 * el país de la elección, con la vuelta y el tier como ejes de las medidas. Las unidades, su código y su
 * nombre los da la propia respuesta (`identidadesDeLaRespuesta`): son las de la elección en ese tier, no
 * las de ninguna cartografía. La identidad de cada fila por dentro es su entidad (con ella casan las
 * celdas); fuera, la de siempre (`id` la entidad, `clave` el código de la elección). Las filas, con
 * `filasDeCeldas` (el desempate en cabeza, `ordenDeEmpate`).
 *
 * LO DE HOY que se conserva: la PARTICIPACIÓN. `/api/results?nivel=circunscripcion` no la sirve (la
 * tabla genérica no existía al escribirla) y el porcentaje de cada partido es sobre los votos a
 * candidaturas; `/api/datos` la tiene (`elections.participacion`, 178). Pedirla cambiaría lo que se ve
 * de una elección de fuera (la participación en el Inspector y los porcentajes, sobre los válidos):
 * no se pide (`sinParticipacion`). Quitarlo es una decisión del dueño (enseñar la participación por
 * circunscripción).
 *
 * La ruta vieja (`/api/results`) se borró en P11: si no se sabe preguntar (sin la lista de elecciones,
 * sin el país de la elección o sin su cartografía), la consulta falla; si `/api/datos` no sirve la
 * elección por su licencia (451: una fuente sin clasificar), no hay circunscripciones (la ruta vieja,
 * que no miraba licencias, las servía: ninguna así cargada en el PC).
 *
 * La misma clave de caché que `useEscanosPublicados` y `useCrossEleccionData` (las tres piden con esta
 * consulta): la vuelta y el tier que se miran se piden una vez.
 */
import type { QueryClient } from "@tanstack/react-query";
import type { RespuestaDatos } from "@/lib/core/datos";
import { votosAditivos } from "@/lib/core/eleccion";
import { errorHttp } from "@/lib/query/errorHttp";
import { loQueHaceFalta } from "./baseProvincial";
import { CARTOGRAFIA_ELECTORAL } from "./cartografia";
import { filasDeCeldas, identidadesDeLaRespuesta, urlDelResultado } from "./celdas";
import type { ResultadoAmbito, ResultadosResponse } from "./tipos";

/** El nivel de las circunscripciones: el de la cartografía del módulo. */
const NIVEL = CARTOGRAFIA_ELECTORAL.nivel;

/**
 * La consulta de las circunscripciones de `eleccionId` en (`vuelta`, `tier`), con su clave de caché de
 * siempre. Por `/api/datos` (sin lo necesario para preguntar, un error).
 */
export function consultaResultadosCircunscripciones(
  eleccionId: string,
  vuelta: number,
  tier: number,
) {
  return {
    queryKey: ["results", NIVEL, eleccionId, vuelta, tier] as const,
    queryFn: async (ctx?: { client?: QueryClient }): Promise<ResultadosResponse> => {
      const client = ctx?.client;
      const r = client ? await porCeldas(eleccionId, vuelta, tier, client) : null;
      if (!r) throw new Error(`sin lo necesario para pedir las circunscripciones de ${eleccionId}`);
      return r;
    },
    staleTime: Infinity,
  };
}

/**
 * Por `/api/datos`. `null` = no se sabe preguntar: sin la elección en la lista, sin su país o sin la
 * cartografía de su país (las mismas consultas que ya pide la app: ni una petición más).
 */
async function porCeldas(eleccionId: string, vuelta: number, tier: number, client: QueryClient): Promise<ResultadosResponse | null> {
  const hace = await loQueHaceFalta(client, eleccionId);
  if (!hace) return null;
  const { eleccion, raiz, ub } = hace;
  const url = urlDelResultado({
    ...(eleccion.jurisdiccion_id ? { jurisdiccion: eleccion.jurisdiccion_id } : {}),
    vuelta,
    tier,
    fecha: eleccion.fecha,
    nivel: NIVEL,
    ambito: raiz,
    cartografia: ub.cartografia.id,
    sinParticipacion: true,
  });
  const resp = await fetch(url);
  // Una fuente cuya licencia no está clasificada (o no deja redistribuir): `/api/datos` no la sirve
  // (451: lo decide `lib/datos/licencia.ts`), y es un error como cualquier otro.
  if (!resp.ok) throw errorHttp(resp.status, url);
  const r = (await resp.json()) as RespuestaDatos;
  // La marca del voto limitado, con la misma regla que la ruta vieja (`votosAditivos` de la elección,
  // no la de sus capacidades: una simulable la pondría distinta).
  return { eleccion, nivel: NIVEL as ResultadosResponse["nivel"], vuelta, tier, items: filasDeCircunscripciones(r, !votosAditivos(eleccion)) };
}

/**
 * Las filas de las circunscripciones de una respuesta de `/api/datos`, con la forma de las de
 * `/api/results?nivel=circunscripcion`: cada unidad de la respuesta (con cifras o sin ellas) por su
 * código, y su entidad solo como `id` (la de siempre: no viaja `entidad_id`, que la ruta vieja tampoco
 * servía sin `entidad=1`). Pura.
 */
export function filasDeCircunscripciones(r: RespuestaDatos, votosNoAditivos: boolean): ResultadoAmbito[] {
  const filas = filasDeCeldas(r, identidadesDeLaRespuesta(r, NIVEL), { votosNoAditivos });
  return filas.map(({ entidad_id: _e, ...f }) => {
    void _e;
    return f as ResultadoAmbito;
  });
}
