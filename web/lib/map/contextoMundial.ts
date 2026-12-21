import type { QueryClient } from "@tanstack/react-query";
import { cartografiaDe } from "@/lib/core/cartografia";
import type { Locale } from "@/lib/i18n";
import { consultaGeomPaises } from "@/lib/query/territorio/nivelServido";
import type { Cartografia } from "@/lib/query/territorio/red";
import type { GeoFeatureCollection } from "@/lib/types";

/**
 * La capa de contexto —las fronteras de todos los países— que cada `ElectionMap` pinta
 * debajo de sus ámbitos. Se descarga UNA vez por página y cartografía: con la comparación
 * activa hay dos instancias del mapa, y sin esta caché la segunda volvía a pedir lo que la
 * primera ya tenía.
 *
 * Va por la caché de React Query y con la MISMA consulta que el nivel de los países de
 * `useTerritoryData` (`consultaGeomPaises`, el camino general: fase 3, C3) en la cartografía y
 * el año de la vista (NIV-86: antes, siempre la de defecto de hoy), así que con el mapa mundial
 * en pantalla es la misma descarga. Una sola entrada, compartida y deduplicada también en
 * vuelo, que React Query libera cuando nadie la usa (MapLibre ya tiene la suya).
 *
 * Sin `client` (un `ElectionMap` montado fuera de `QueryClientProvider`, p. ej. en tests)
 * se cae a una promesa de módulo con la misma descarga. Un fallo devuelve `null` y se
 * olvida, para que la siguiente instancia pueda reintentar.
 */
const pendientes = new Map<string, Promise<GeoFeatureCollection | null>>();

/** La cartografía de defecto de hoy: la del contexto cuando quien llama no dice otra. */
const DEFECTO: Cartografia = { fuente: null, asOf: null };

export function cargarContextoMundial(
  client?: QueryClient | null,
  cartografia: Cartografia = DEFECTO,
  locale: Locale = "es",
): Promise<GeoFeatureCollection | null> {
  const consulta = consultaGeomPaises(cartografia, locale);
  // `fetchQuery` con `staleTime: Infinity` sirve lo cacheado si ya está, se suma a la
  // descarga en curso si la hay y, si falla, no deja dato: la próxima llamada reintenta.
  if (client) return client.fetchQuery(consulta).catch(() => null);
  const clave = JSON.stringify(consulta.queryKey);
  let pendiente = pendientes.get(clave);
  if (!pendiente) {
    pendiente = consulta
      .queryFn()
      .catch(() => null)
      .then((fc) => {
        if (!fc) pendientes.delete(clave);
        return fc;
      });
    pendientes.set(clave, pendiente);
  }
  return pendiente;
}

/**
 * De qué cartografía son los países del fondo (NIV-86; ronda 1 de C3). `undefined` = aún no se sabe
 * (la vista del enlace no se ha aplicado o la jerarquía no ha llegado): el fondo espera, para no
 * pedir el mundo de defecto y luego el de la cartografía. `null` = los de defecto de hoy: en la
 * escalera de España y en un mapa con fecha, que no cubre el mundo entero y tiene que dejar ver los
 * países de hoy en gris donde no dibuja nada (como siempre). Si no, los de la cartografía de la
 * vista. Una jerarquía que ha fallado no deja el fondo esperando: el de defecto. Pura.
 */
export function cartografiaDelContexto(o: {
  vistaPendiente: boolean;
  /** La jerarquía ha llegado (tiene niveles). */
  jerarquiaLista: boolean;
  jerarquiaFallida: boolean;
  /** El nivel de la vista nombra sus unidades por su entidad (los países, los niveles servidos). */
  nivelPorEntidad: boolean;
  fuente: string | null;
  asOf: string | null;
}): Cartografia | null | undefined {
  if (o.vistaPendiente || (!o.jerarquiaLista && !o.jerarquiaFallida)) return undefined;
  return o.nivelPorEntidad && cartografiaDe(o.fuente)?.conFecha !== true ? { fuente: o.fuente, asOf: o.asOf } : null;
}

/** Solo para tests: olvida las descargas en curso. */
export function _reiniciarContextoMundial() {
  pendientes.clear();
}
