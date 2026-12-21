/**
 * Reparte una lista (medidas que ofrece un selector) entre el núcleo y los dominios que las
 * aportan, para pintarlas agrupadas: las del núcleo sueltas y las de cada dominio bajo su nombre
 * (el `MetricPicker` de la Tabla, el selector de dato). Puro y sin React.
 */
import type { ClaveI18n } from "@/lib/i18n";
import { REGISTRO } from "./registro";
import type { IdDominio } from "./tipos";

/** Los elementos de un dominio, con la clave de su nombre (`null` si el registro no lo conoce). */
export interface GrupoDeDominio<T> {
  id: IdDominio;
  claveNombre: ClaveI18n | null;
  elementos: T[];
}

/**
 * `elementos` repartidos por el dominio que da `dominioDe` (`null` = el núcleo), conservando su
 * orden: los grupos salen en el orden en que aparece su primer elemento (el del catálogo, que es
 * el del registro). El nombre de cada grupo es el de su manifiesto.
 */
export function porDominio<T>(
  elementos: readonly T[],
  dominioDe: (x: T) => IdDominio | null,
): { nucleo: T[]; grupos: GrupoDeDominio<T>[] } {
  const nucleo: T[] = [];
  const grupos = new Map<IdDominio, GrupoDeDominio<T>>();
  for (const x of elementos) {
    const id = dominioDe(x);
    if (id === null) {
      nucleo.push(x);
      continue;
    }
    let g = grupos.get(id);
    if (!g) {
      g = { id, claveNombre: REGISTRO.dominios.find((d) => d.id === id)?.claveNombre ?? null, elementos: [] };
      grupos.set(id, g);
    }
    g.elementos.push(x);
  }
  return { nucleo, grupos: [...grupos.values()] };
}
