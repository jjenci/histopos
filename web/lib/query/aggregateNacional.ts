import type { Fila } from "@/lib/core/fila";
import { agregar } from "@/lib/core/ambito";
import { codigoServido } from "@/lib/core/identidadUbicacion";
import { ESQUEMA_PAIS } from "@/lib/agentes/etiquetas";
import { t, type Locale } from "@/lib/i18n";

/**
 * La unidad de la que se compone el agregado: la raíz de la jerarquía (España, por su clave: la nación
 * es el país España, un país más, fase 3, C9a), u otra que diga quien llama. Con su país (`codigoPais`,
 * su ISO-3) y su nivel, la fila lleva el código para mostrar, como la feature de cualquier país.
 */
export interface UnidadDelAgregado {
  codigo: string;
  nombre?: string;
  codigoPais?: string;
  nivel?: string;
}

/**
 * El agregado de un conjunto de filas (típicamente las 52 provincias de una elección) en una única
 * fila: la de la RAÍZ, por su clave. No sabe de ningún dominio: es `agregar()` del núcleo (capa
 * Ámbito), que suma cada medida con su regla (las celdas generales con `agregarValores`; el bloque de
 * un dominio, como el resultado electoral, con `agregarCifras` y lo que el dominio recompone: fase 5,
 * P6a3). Sin opciones de dominio: cada uno pone su defecto, el de una unidad territorial (en lo
 * electoral, los escaños en juego son la suma de los de sus miembros: 350 en España).
 *
 * Devuelve `null` si no hay items o no hay raíz (la jerarquía aún no ha llegado). La fila
 * lleva la clave y el nombre de `raiz` (de la jerarquía); sin nombre, un rótulo genérico. Hasta la
 * fase 3 (C9a) se identificaba con un código propio (el ISO-2 de la escalera), que no era el de
 * España en ninguna otra vista.
 */
export function aggregateNacional<T extends Fila>(
  items: readonly T[],
  raiz: UnidadDelAgregado | null | undefined,
  locale: Locale = "es",
): T | null {
  if (!raiz) return null;
  const fila = agregar(items, {
    id: 0,
    clave: raiz.codigo.trim(),
    nombre: raiz.nombre ?? t("datos.comun.total", undefined, locale),
  });
  // Nombrada por su clave, sin él la cabecera del Inspector la tomaría por una entidad histórica. Su
  // código de país es, por contrato, su ISO-3 (`RaizDesc.codigoPais`): no se deduce de su forma.
  const mostrar = codigoServido(raiz.codigoPais, ESQUEMA_PAIS);
  return fila && mostrar ? { ...fila, codigoMostrar: mostrar } : fila;
}
