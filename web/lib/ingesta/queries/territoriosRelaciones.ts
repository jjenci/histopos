// ─────────────────────────────────────────────────────────────────────────────
// Los territorios del autocompletado de las relaciones (`buscarEntidades`, `./relaciones`): los niveles
// bajo la raíz de la jerarquía vieja (hoy comunidades, provincias y municipios de España con el IGN),
// en el índice de la búsqueda de `/api/ubicaciones` (`lib/territorios/indiceBusqueda.ts`), cada
// profundidad con el nivel viejo que da su `tipo` a la relación. Era la mitad del buscador viejo
// (`/api/buscar`, fase 3, S8); el buscador se fue en C12c y esto se queda aquí, con su único lector,
// hasta que las relaciones lean la jerarquía general.
//
// Aquí no se escribe ningún nivel: la raíz y su escalera salen de la BD (`./jerarquiaVieja`): el
// nivel de cada profundidad es el del dato (`nivelesViejos`) y el esquema de su código, el de ese
// nivel en `indicadores.nivel_esquema`.
// ─────────────────────────────────────────────────────────────────────────────

import { sql } from "@/lib/db";
import { leerRaizVieja, nivelesViejos, type RaizVieja } from "@/lib/territorios/jerarquiaVieja";
import {
  VIGENCIA_INDICE_MS,
  guardadoUnRato,
  indiceDe,
  type Guardado,
  type IndiceBusqueda,
} from "@/lib/territorios/indiceBusqueda";
import type { Plegado } from "@/lib/territorios/ubicaciones";

/** Niveles bajo la raíz donde se busca (la sección nunca estuvo). */
const NIVELES_BUSCADOS = 3;

/** Una profundidad de la escalera vieja, con el nivel del dato y el esquema de su código. */
export interface Peldano {
  profundidad: number;
  nivel: string | null;
  esquema_nivel: string | null;
}

/** La raíz y sus peldaños. */
async function leerPeldanos(r: RaizVieja): Promise<Peldano[]> {
  return sql<Peldano[]>`
    WITH ${nivelesViejos(r)}
    SELECT n.profundidad, n.nivel, ne.esquema AS esquema_nivel
      FROM nivel n
      LEFT JOIN indicadores.nivel_esquema ne ON ne.nivel = n.nivel
     WHERE n.profundidad BETWEEN ${r.profundidad}::int AND ${r.profundidad + NIVELES_BUSCADOS}::int
     ORDER BY n.profundidad`;
}

interface Escalera {
  r: RaizVieja;
  peldanos: Peldano[];
}

const escalera = new Map<string, Guardado<Escalera | null>>();

/** La raíz y sus peldaños, guardados lo que el índice: cambian con una carga, no con el uso. */
function leerEscalera(): Promise<Escalera | null> {
  return guardadoUnRato(escalera, "", VIGENCIA_INDICE_MS, 1, async () => {
    const r = await leerRaizVieja();
    return r ? { r, peldanos: await leerPeldanos(r) } : null;
  });
}

/** El árbol bajo la raíz: sus peldaños y su índice. */
export interface ArbolDeLaRaiz {
  peldanos: Peldano[];
  indice: IndiceBusqueda;
}

/**
 * Los niveles bajo la raíz vieja en el índice de la búsqueda, plegado con `plegado`. `null` si la BD
 * no da una raíz.
 */
export async function arbolDeLaRaiz(plegado: Plegado): Promise<ArbolDeLaRaiz | null> {
  const e = await leerEscalera();
  if (!e) return null;
  const { r, peldanos } = e;
  const indice = await indiceDe({
    cartografia: r.cartografia,
    base: r.entidad,
    basePais: r.profundidad === 0,
    desde: r.profundidad + 1,
    hasta: r.profundidad + NIVELES_BUSCADOS,
    esquemas: peldanos.map((p) => ({ profundidad: p.profundidad, esquema: p.esquema_nivel })),
    fecha: null,
    plegado,
    traduccion: null,
    hijos: false,
  });
  return { peldanos, indice };
}
