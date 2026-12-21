// El nombre con que la lista de un grupo enseña a cada miembro (generalización, fase 7, R39).
//
// La fila de un miembro sale de `selectGroupMembers`: si su ubicación no está entre las filas
// cargadas (un miembro de otro nivel cuyo nivel no se ha pedido), la fila no tiene `item`, o lo trae
// reconstruido con el código por nombre, y la lista enseñaba la clave interna (`id:283101`). Regla:
// ningún `id:N` visible. Se enseña el nombre de la fila si es un nombre de verdad; si no, el que se
// sepa por su clave (`useNombresDeUbicaciones`); y, mientras llega o si no existe, un texto neutro.
//
// Puro: sin React.

import { codigoOficial } from "./ambito";
import { esClaveEntidad } from "./clave";
import type { Miembro } from "@/lib/types";

/** ¿Es `nombre` un código o una clave, y no un nombre? */
function esCodigo(nombre: string, codigoFila: string, m: Miembro | undefined): boolean {
  const n = nombre.trim();
  if (n === "" || n === codigoFila || esClaveEntidad(n)) return true;
  return m !== undefined && (n === m.codigo || n === codigoOficial(m.codigo));
}

/** ¿Le falta un nombre de verdad a la fila? Entonces hay que buscarlo por la clave del miembro. */
export function filaSinNombre(fila: { codigo: string; item: { nombre: string } | null }, m: Miembro | undefined): boolean {
  return !fila.item || esCodigo(fila.item.nombre, fila.codigo, m);
}

/**
 * El nombre visible de la fila de un miembro: el de la fila si lo es, el resuelto por su clave
 * (`resuelto`, `null` si no se sabe) o `sinNombre`. Nunca el código.
 */
export function nombreVisibleDeMiembro(
  fila: { codigo: string; item: { nombre: string } | null },
  m: Miembro | undefined,
  resuelto: string | null,
  sinNombre: string,
): string {
  const propio = fila.item?.nombre;
  if (propio !== undefined && !esCodigo(propio, fila.codigo, m)) return propio;
  return resuelto && !esCodigo(resuelto, fila.codigo, m) ? resuelto : sinNombre;
}
