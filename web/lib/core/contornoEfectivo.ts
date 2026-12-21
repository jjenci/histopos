// ─────────────────────────────────────────────────────────────────────────────
// Contrato (puro, sin BD) de `GET /api/geom/efectiva` por ENTIDAD y CARTOGRAFÍA (generalización,
// fase 3, S10): el contorno de una ubicación con piezas que pierde (`sin`) o gana (`con`) en el
// escenario, todas por su clave (`lib/core/clave.ts`). Lo lee la ruta y lo calcula
// `lib/territorios/contornoEfectivo.ts`.
//
//   GET /api/geom/efectiva?ubicacion=<clave|VIR:id>[&cartografia=<id>][&nivel=<profundidad>]
//        [&sin=<clave,…>][&con=<clave,…>][&simplify=<tolerancia>]
//
// Desde C10 es la única forma: la de antes (`nivel=<nombre>&codigo=…`, `sin=provincia:09`), con su
// escalera escrita en el código (`core/geomEfectiva.ts`: qué nivel puede ser padre, qué niveles
// cuelgan de cuál y cómo es el código de cada uno), se fue con el cliente que la pedía. Lo que una
// pieza puede ser lo dice la BD: estar en la cartografía y por debajo de la ubicación.
//
// Puro: sin React, sin `lib/db`. Lo importa también el cliente (el tope y la marca de virtual).
// ─────────────────────────────────────────────────────────────────────────────

import { leerClave } from "./clave";

/** Tope de piezas (`sin` + `con`) por petición. Por encima, 400 y el cliente cae al respaldo.
 *  300 y no más: con los `:` y `,` literales cada pieza ocupa ~15 bytes de URL, así que la
 *  petición se queda en ~5 KB, bajo los límites de cabecera de Node y de un proxy (431/414). */
export const MAX_PIEZAS = 300;

// Umbrales con los que la consulta descarta las astillas que dejan dos cartografías (o dos niveles
// de una, que no son teselas exactas) al restarse: ver la cabecera de
// `lib/territorios/contornoEfectivo.ts`.
/** Un resto menor que esta fracción del área del padre, y pegado al corte, es una astilla. */
export const FRACCION_ASTILLA = 0.0005;
/** Tope absoluto del anterior (m²): la mayor discrepancia medida entre CyL y Burgos fue de 22,7 km². */
export const TOPE_ASTILLA_M2 = 30_000_000;
/** Un resto de más de esta fracción del padre nunca se considera astilla (ni se calcula su erosión). */
export const FRACCION_MAX_ASTILLA = 0.05;

/** Una unidad sintética del escenario (unidad virtual): no tiene geometría propia. */
export const RE_VIRTUAL = /^VIR:[A-Za-z0-9]+$/;

export const esCodigoVirtual = (codigo: string): boolean => RE_VIRTUAL.test(codigo);

export type LecturaClaves = { ok: true; claves: string[] } | { ok: false; message: string };

/**
 * Lee `clave,clave,…` (`sin`/`con` de la forma general): cada una con la forma de una clave
 * (`id:N`, `esquema:codigo`, `nivel:codigo`) y ninguna virtual (una virtual no tiene geometría que
 * sumar ni restar: sus piezas son las suyas). Sin duplicados, en el orden en que llegan.
 */
export function leerClaves(texto: string | undefined, parametro: "sin" | "con"): LecturaClaves {
  if (texto === undefined || texto === "") return { ok: true, claves: [] };
  const vistas = new Set<string>();
  const claves: string[] = [];
  for (const crudo of texto.split(",")) {
    if (esCodigoVirtual(crudo)) {
      return { ok: false, message: `${parametro}: «${crudo}» es una unidad virtual; sus piezas van por su clave` };
    }
    const c = leerClave(crudo);
    if (!c) return { ok: false, message: `${parametro}: «${crudo}» no es una clave (id:N, esquema:codigo o nivel:codigo)` };
    if (vistas.has(c.clave)) continue;
    vistas.add(c.clave);
    claves.push(c.clave);
  }
  return { ok: true, claves };
}
