/**
 * ¿Está encendido el dominio histórico en este build (`NEXT_PUBLIC_DOMINIOS_APAGADOS`)? Lo
 * preguntan los que piden sus rutas de la API (las de su manifiesto: `/api/hist`) o su medida
 * `gobierno` de `/api/datos`: con el dominio apagado `proxy.ts` las responde con 404, así que la aplicación
 * no las pide (fase 2, E17). Las cartografías históricas se siguen dibujando (su geometría sale de
 * `/api/geom`), sin el eje de años del dominio ni la lente Gobierno.
 *
 * Constante por build; es una función para que un test que recarga los módulos lea la suya.
 */
import { REGISTRO } from "@/lib/dominios/registro";
import { manifiestoHistorico } from "./manifiesto";

export function historicoEncendido(): boolean {
  return REGISTRO.encendido(manifiestoHistorico.id);
}
