/**
 * Las filas de un nivel que el mapa nombra por su CLAVE (`id:N`, su entidad canónica), tal como las
 * sirve el dato con `entidad=1` (fase 3, S6): cada una lleva su `entidad_id` y su código de siempre
 * (`clave`: el INE `09` de una provincia). Desde C6a las provincias se nombran por su clave en
 * el mapa, en las aristas de la jerarquía y en el escenario, y lo que llega por su código (los
 * resultados de una elección por provincias, la baseline del simulador) se re-clava aquí, en la
 * frontera con la red, una sola vez: lo de dentro (el escenario, el reparto, la Tabla) ya no ve el
 * código de siempre más que para enseñarlo (`codigoMostrar`).
 *
 * Sin nombres de nivel: quien llama dice el esquema del código de las filas (el que sirve
 * `/api/ubicaciones` para su nivel del dato, `NivelUbicaciones.esquema`; fase 3, C12a: ya no se deduce
 * de la forma del código por el nivel) y el servidor, de qué entidad es cada una.
 */
import type { QueryClient } from "@tanstack/react-query";
import type { AmbitoRef } from "@/lib/core/ambitoPeticion";
import { claveDeEntidad } from "@/lib/core/clave";
import { codigoServido } from "@/lib/core/identidadUbicacion";
import { localeDelDocumento } from "@/lib/i18n";
import type { RespuestaUbicaciones } from "@/lib/territorios/ubicaciones";
import { consultaUbicaciones, tokenDeAmbito } from "./nivelServido";

/** Lo que lleva una fila (o una circunscripción de la baseline) para re-clavarla. */
export interface ConEntidad {
  clave: string;
  entidad_id?: number;
  codigoMostrar?: { esquema: string; codigo: string };
}

/**
 * Cada fila con su clave (`id:N` de su `entidad_id`) en `clave` y su código de siempre en
 * `codigoMostrar` (con el esquema servido `esquema`; sin él, o si no es un esquema que se sabe
 * nombrar, sin él). Una fila sin entidad (la BD no la sabe) se queda como está: no casará con
 * nada, que es mejor que casar con otra. La MISMA lista si no cambia ninguna. Pura.
 */
export function porSuClave<T extends ConEntidad>(filas: readonly T[], esquema: string | null = null): T[] {
  let cambiado = false;
  const out = filas.map((f) => {
    if (f.entidad_id == null) return f;
    const clave = claveDeEntidad(f.entidad_id);
    if (clave === f.clave) return f;
    cambiado = true;
    const mostrar = f.codigoMostrar ?? codigoServido(f.clave, esquema);
    return { ...f, clave: clave, ...(mostrar ? { codigoMostrar: mostrar } : {}) };
  });
  return cambiado ? out : (filas as T[]);
}

/**
 * El esquema del código de las unidades del nivel del dato `nivelDato`: el que sirve `/api/ubicaciones`
 * para ese nivel (`NivelUbicaciones.esquema`; el nivel del dato tiene un solo esquema,
 * `indicadores.nivel_esquema`). De cualquier respuesta ya en caché que tenga el nivel (la de la raíz, la
 * del ámbito: las piden la jerarquía y el cargador) que lo diga y, si ninguna lo dice, de la de `ref`. `null` si no
 * lo dice o la consulta falla: entonces las filas se quedan sin código que enseñar, nunca con uno
 * deducido de su forma.
 */
export async function esquemaDelNivelDato(client: QueryClient, ref: AmbitoRef | null, nivelDato: string): Promise<string | null> {
  for (const q of client.getQueryCache().findAll({ queryKey: ["ubicaciones"] })) {
    // Solo una que lo diga: una respuesta sin el campo (grabada antes, o sembrada sin él) no es «no tiene».
    const n = (q.state.data as RespuestaUbicaciones | undefined)?.niveles?.find((x) => x.nivelDato === nivelDato && x.esquema);
    if (n?.esquema) return n.esquema;
  }
  if (!ref) return null;
  try {
    const u = await client.fetchQuery<RespuestaUbicaciones>(consultaUbicaciones(tokenDeAmbito(ref), null, localeDelDocumento()));
    return u.niveles.find((n) => n.nivelDato === nivelDato)?.esquema ?? null;
  } catch {
    return null;
  }
}
