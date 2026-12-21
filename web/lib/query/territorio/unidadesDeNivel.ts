"use client";

/**
 * LAS UNIDADES DE UN NIVEL BAJO UNA UBICACIÓN, sin dibujarlas (generalización, fase 3, C12a, NIV-27):
 * `/api/ubicaciones?ambito=<padre>&nivel=<profundidad>[&cartografia=][&lang=]` (sin `ambito`, las del
 * mundo), con su clave, su nombre en el idioma de la página y su padre. Unos KB, sin geometría.
 *
 * Es la ÚNICA manera de listar las unidades de un nivel para elegir una: la ficha «Ámbito» (cada
 * peldaño), la comparación con otra ubicación y los destinos de una reasignación. Antes cada nivel se
 * listaba a su manera (subregiones y países de `useUnidadesMundo`, comunidades de `useUnidadesDeLaRaiz`,
 * provincias de las filas de la base, el resto «solo dibujándolo»), y los municipios, las secciones y
 * las divisiones no se podían elegir sin pintarlos antes.
 *
 * Un nivel se pide por su profundidad DECLARADA (`profundidadDelNivel` de `lib/core/inferiores.ts`, la
 * misma con que el Inspector pide las hijas de una ubicación): la clave de un nivel servido ya lo es; la
 * de uno con nombre la dice su `NivelDesc.profundidad`.
 */
import { codigoOficial, esVirtual } from "@/lib/core/ambito";
import type { Locale } from "@/lib/i18n";
import { reintentarSiTransitorio } from "@/lib/query/errorHttp";
import type { Miembro } from "@/lib/types";
import type { RespuestaUbicaciones } from "@/lib/territorios/ubicaciones";
import { tokenDeAmbito, urlUbicaciones } from "./nivelServido";
import { pedirJSON } from "./red";

/** ¿Se pueden pedir al servidor las unidades bajo `padre`? No si es una unidad del escenario. Pura. */
export function padrePedible(padre: Miembro | null): boolean {
  return padre === null || !esVirtual(codigoOficial(padre.codigo).trim());
}

/**
 * La consulta de las unidades de la profundidad `profundidad` bajo `padre` (`null` = el mundo) en la
 * cartografía `fuente` (`null` = la del ámbito), con su nombre en `locale`. Clave de caché propia y
 * estable: la comparten la ficha «Ámbito», la comparación y la reasignación.
 */
export function consultaUnidadesDeNivel(padre: Miembro | null, profundidad: number, fuente: string | null, locale: Locale) {
  const token = padre ? tokenDeAmbito(padre) : null;
  return {
    queryKey: ["ubicaciones", "unidades", token, profundidad, fuente, locale] as const,
    queryFn: () => pedirJSON<RespuestaUbicaciones>(urlUbicaciones(token, fuente, locale, profundidad)),
    staleTime: 60 * 60 * 1000,
    // Una lista que pasa del tope del servidor (413) no se reintenta: no va a caber. Un 5xx (la BD
    // ocupada: 503 con Retry-After) o la red sí: si no, la ficha y la reasignación se quedaban sin
    // opciones, como si el nivel no tuviera unidades (fase 7, R10).
    retry: reintentarSiTransitorio,
  };
}
