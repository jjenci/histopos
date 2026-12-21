/**
 * Lo que comparten las piezas del punto único (`lib/query/territorio/`) para pedir a la red: el
 * JSON de una ruta con la versión de los territorios y el trozo de consulta de una cartografía.
 */
import { asOfQS } from "@/lib/core/asOf";
import { errorHttp } from "@/lib/query/errorHttp";
import { pedirConVersionGeo } from "@/lib/query/versionGeo";

/** Una cartografía en una fecha: la fuente de fronteras elegida (`fr=`) y el año (`as=`). */
export interface Cartografia {
  /** `null` = la de defecto. */
  fuente: string | null;
  /** `null` = hoy. */
  asOf: string | null;
}

/** El JSON de `url`; un estado no 2xx es un error con su código (`errorHttp`). */
export async function pedirJSON<T>(url: string): Promise<T> {
  // `gv=`: versión de los territorios y de forma de la API (ver versionGeo.ts) para no servir una
  // respuesta vieja de la caché HTTP. Espera a la primera versión de la carga si está en camino.
  const r = await pedirConVersionGeo(url);
  if (!r.ok) throw errorHttp(r.status, url);
  return r.json();
}

/** `&fuente=…&asOf=…` de una cartografía; vacío con la de defecto y sin año. */
export function qsCartografia(c: Cartografia): string {
  return (c.fuente ? `&fuente=${encodeURIComponent(c.fuente)}` : "") + asOfQS(c.fuente, c.asOf);
}
