/**
 * ¿Está encendido el dominio electoral en este build (`NEXT_PUBLIC_DOMINIOS_APAGADOS`)? Lo
 * preguntan los que piden sus rutas de la API (las de su manifiesto, `rutasApi`): con el dominio
 * apagado `proxy.ts` las responde con 404, así que la aplicación no las pide (fase 2, E17).
 *
 * La lista de dominios encendidos es constante por build; es una función, y no una constante,
 * para que un test que recarga los módulos con otra variable lea la suya.
 */
import { REGISTRO } from "@/lib/dominios/registro";
import { manifiestoElectoral } from "./manifiesto";

export function electoralEncendido(): boolean {
  return REGISTRO.encendido(manifiestoElectoral.id);
}
