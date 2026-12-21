/**
 * Un `sel=` del mapa histórico escrito con una grafía vieja, traducido al canónico.
 *
 * Hasta que el mapa nombró cada entidad por su `geo.entidad`, las que no tienen ISO-3
 * salían con el texto de la nota de OHM: `sel=Q12345` o `sel=ohm:4567`. Esos enlaces
 * están compartidos y no se pueden enumerar, así que se leen y se traducen: se pide su entidad
 * a `/api/agentes/resolver` con el código viejo (sin nivel: un código del mapa histórico) y se
 * adopta su clave (`id:N`). La URL se reescribe sola en cuanto cambia la selección.
 *
 * Devuelve `null` cuando no hay nada que hacer: un código que ya es canónico (sin
 * petición), uno que no es de ninguna entidad (404) o un fallo de red. En los tres
 * casos la selección se queda como estaba; un enlace viejo que no se puede traducir
 * sigue abriendo el mapa, solo que sin resaltar nada. Con el dominio histórico apagado, tampoco
 * hay nada que hacer: el código es suyo y no se pide (fase 2, E17).
 */

import { esCodigoHistLegado } from "@/lib/dominios/historico/codigoHist";
import { parsearUrn } from "@/lib/agentes/urn";
import { fechaDeAsOf } from "@/lib/core/asOf";
import { claveDeEntidad } from "@/lib/core/clave";
import { historicoEncendido } from "@/lib/dominios/historico/encendido";
import { urlResolverHist } from "@/lib/dominios/historico/fichaEntidad";

export async function canonizarSelHist(
  codigo: string,
  asOf: string | null | undefined,
  fetchFn: typeof fetch = fetch,
): Promise<string | null> {
  if (!esCodigoHistLegado(codigo) || !historicoEncendido()) return null;
  // Una fecha que no se sabe leer no se manda.
  try {
    const r = await fetchFn(urlResolverHist(codigo, asOf && fechaDeAsOf(asOf) ? asOf : null));
    if (!r.ok) return null;
    const { urn } = (await r.json()) as { urn?: unknown };
    const u = typeof urn === "string" ? parsearUrn(urn) : null;
    return u && u.esquema === "id" && /^\d{1,15}$/.test(u.codigo) ? claveDeEntidad(Number(u.codigo)) : null;
  } catch {
    return null;
  }
}
