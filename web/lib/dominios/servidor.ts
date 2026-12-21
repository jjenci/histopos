/**
 * Lo que los dominios aportan al SERVIDOR (fase 3, C13): los lectores de las cartografías que aportan
 * (`Dominio.cartografia`, `lib/core/cartografiaDominio.ts`). `/api/geom` por el camino general delega
 * en el lector del dominio de una cartografía `<dominio>:<parámetro>` sin saber de qué es; con el
 * dominio apagado no hay lector y la cartografía no existe (400, como una desconocida).
 *
 * Y (fase 5, P1) los PROVEEDORES DE DATOS: de dónde sale el dato de las medidas de un dominio que no
 * viven en `indicadores.observacion` (`ProveedorDatos`, `lib/datos/proveedores.ts`). `/api/datos` los
 * pasa a `servirDatos`, que elige proveedor por medida; con el dominio apagado, sus medidas contestan
 * como un indicador que no existe (404), sin llegar a su código.
 *
 * Solo lo importan las rutas: arrastra SQL.
 */
import { partirCartografiaDeDominio } from "@/lib/core/cartografiaDominio";
import type { BBox } from "@/lib/core/bbox";
import type { Locale } from "@/lib/i18n";
import type { ResultadoGeom } from "@/lib/territorios/geometria";
import type { FuenteDataset } from "@/lib/types";
import type { ProveedorDatos, ProveedorRegistrado } from "@/lib/datos/proveedores";
import { dominiosApagados } from "./encendidos";
import { leerCartografiaCircunscripciones, procedenciaCircunscripciones } from "./electoral/servidor/cartografia";
import { proveedorElectoral } from "./electoral/servidor/proveedor";
import { manifiestoElectoral } from "./electoral/manifiesto";
import { proveedorGobierno } from "./historico/servidor/proveedor";
import { manifiestoHistorico } from "./historico/manifiesto";
import type { IdDominio } from "./tipos";

/** Lo que pide `/api/geom` a la cartografía de un dominio: los parámetros del camino general, ya leídos. */
export interface PeticionCartografia {
  /** El id entero (`<dominio>:<parámetro>`). */
  cartografia: string;
  /** Tokens ya validados con `leerClave` (`null` = sin ámbito / sin padre). */
  ambito: string | null;
  padre: string | null;
  /** Fecha para Postgres; `null` = sin fecha. */
  fecha: string | null;
  /** El nivel en la cartografía (`null` = el de sus unidades). */
  nivel: number | null;
  bbox: BBox | null;
  locale: Locale;
}

/** El lector de la cartografía de un dominio: la colección de la forma general o el fallo. */
export type LectorCartografia = (p: PeticionCartografia) => Promise<ResultadoGeom>;

/** Los lectores de todos los dominios, por id. */
export const LECTORES_CARTOGRAFIA: Readonly<Partial<Record<IdDominio, LectorCartografia>>> = {
  [manifiestoElectoral.id]: leerCartografiaCircunscripciones,
};

/**
 * El lector de una cartografía de dominio, si es de uno encendido con lector; `null` si el id es del
 * catálogo de la BD (no es de ningún dominio); `undefined` si es de un dominio sin lector o apagado.
 */
export function lectorDeCartografia(
  id: string | null | undefined,
  apagados: ReadonlySet<IdDominio> = dominiosApagados(),
): LectorCartografia | null | undefined {
  const d = partirCartografiaDeDominio(id);
  if (!d) return null;
  if (apagados.has(d.dominio)) return undefined;
  return LECTORES_CARTOGRAFIA[d.dominio] ?? undefined;
}

/**
 * EL GANCHO DE FUENTE de la cartografía de un dominio (fase 5, P9b, API-93): de dónde salen las
 * geometrías que sirve su lector. `/api/procedencia?kind=geom&nivel=<nivel>` lo pide por el nivel con que
 * la vista nombra la cartografía (`CartografiaDominio.nivel`), con los parámetros de la petición (los
 * del dominio: la elección), sin saber de qué dominio es; con el dominio apagado, no hay gancho.
 */
export interface FuenteDeCartografia {
  /** El nivel de la vista de la cartografía (el de `Dominio.cartografia`). */
  nivel: string;
  /** La fuente de lo que sirve, o por qué no se puede decir (un parámetro que falta: 400). */
  fuente(
    parametros: Readonly<Record<string, string | undefined>>,
  ): Promise<{ ok: true; fuente: FuenteDataset | null } | { ok: false; mensaje: string }>;
}

/** Los ganchos de fuente de las cartografías de los dominios, por id. */
export const FUENTES_CARTOGRAFIA: Readonly<Partial<Record<IdDominio, FuenteDeCartografia>>> = {
  [manifiestoElectoral.id]: procedenciaCircunscripciones,
};

/** El gancho de fuente de la cartografía de un dominio encendido cuyo nivel es `nivel`, o `null`. */
export function fuenteDeCartografiaDeNivel(
  nivel: string,
  apagados: ReadonlySet<IdDominio> = dominiosApagados(),
  registro: Readonly<Partial<Record<IdDominio, FuenteDeCartografia>>> = FUENTES_CARTOGRAFIA,
): FuenteDeCartografia | null {
  for (const [dominio, gancho] of Object.entries(registro)) {
    if (gancho && gancho.nivel === nivel && !apagados.has(dominio)) return gancho;
  }
  return null;
}

/**
 * Los proveedores de datos de los dominios, por id: el electoral (fase 5, P2: votos, escaños, censo,
 * participación… desde las tablas de elecciones) y el histórico (fase 6, H6: quién gobierna, una medida
 * categórica). El orden es el del registro (`MANIFIESTOS`): si dos reclamaran un indicador, gana el primero.
 */
export const PROVEEDORES_DATOS: Readonly<Partial<Record<IdDominio, ProveedorDatos>>> = {
  [manifiestoElectoral.id]: proveedorElectoral,
  [manifiestoHistorico.id]: proveedorGobierno,
};

/** Los proveedores de datos registrados, cada uno con si su dominio está apagado en este build. */
export function proveedoresDeDatos(
  apagados: ReadonlySet<IdDominio> = dominiosApagados(),
  registro: Readonly<Partial<Record<IdDominio, ProveedorDatos>>> = PROVEEDORES_DATOS,
): ProveedorRegistrado[] {
  return Object.entries(registro).flatMap(([dominio, proveedor]) =>
    proveedor ? [{ dominio, proveedor, apagado: apagados.has(dominio) }] : []);
}

/**
 * El dominio dueño de una medida (el de su proveedor), aunque esté apagado, o `null` si es del núcleo
 * (`observacion`). Lo pregunta la administración: el peso de una media ponderada del núcleo tiene que
 * ser del núcleo, porque su reconstrucción lo lee de `indicadores.observacion` (fase 5, P2).
 */
export async function dominioDeMedida(
  codigo: string,
  registro: Readonly<Partial<Record<IdDominio, ProveedorDatos>>> = PROVEEDORES_DATOS,
): Promise<IdDominio | null> {
  for (const { dominio, proveedor } of proveedoresDeDatos(new Set(), registro)) {
    await proveedor.preparar?.();
    if (proveedor.sirve(codigo)) return dominio;
  }
  return null;
}

// ── El catálogo (fase 5, P3a) ──────────────────────────────────────────────────────────────────
// Lo que cada dominio declara de sí mismo en `/api/catalogo` (`AporteCatalogo`,
// `lib/catalogo/servirCatalogo.ts`): el electoral, sus elecciones como periodos por jurisdicción, su
// vocabulario y sus partidos. La ruta se lo pasa a `servirCatalogo`; con el dominio apagado, su bloque
// no sale y su lectura no se llama. (Sus imports van aquí, y no arriba, para que el bloque sea suyo.)
import type { AporteCatalogo, AporteRegistrado } from "@/lib/catalogo/servirCatalogo";
import { catalogoElectoral } from "./electoral/servidor/catalogo";

/** Los aportes al catálogo de los dominios, por id, en el orden del registro (`MANIFIESTOS`). */
export const CATALOGO_DOMINIOS: Readonly<Partial<Record<IdDominio, AporteCatalogo>>> = {
  [manifiestoElectoral.id]: catalogoElectoral,
};

/** Los aportes registrados, cada uno con si su dominio está apagado en este build. */
export function aportesDeCatalogo(
  apagados: ReadonlySet<IdDominio> = dominiosApagados(),
  registro: Readonly<Partial<Record<IdDominio, AporteCatalogo>>> = CATALOGO_DOMINIOS,
): AporteRegistrado[] {
  return Object.entries(registro).flatMap(([dominio, aporte]) =>
    aporte ? [{ dominio, aporte, apagado: apagados.has(dominio) }] : []);
}

// ── Las facetas de la ficha de agentes (fase 6, H8) ────────────────────────────────────────────
// Lo que cada dominio aporta a la ficha ÚNICA de una entidad (`/api/agentes/<urn>`): proveedores de
// faceta por tipo (`ProveedorFaceta`, `lib/agentes/facetas.ts`). El histórico sirve la cabecera de
// la ficha, la cronología y las relaciones (las del núcleo más las políticas), también en una fecha.
// `lib/agentes/facetas.ts` llama a `registrarFacetasDeDominios` la primera vez que pide un
// proveedor; con el dominio apagado no se registran y la faceta es la del núcleo (o vacía).
import { registrarProveedorFaceta, type ProveedorFaceta } from "@/lib/agentes/facetas";
import { facetasHistoricas } from "./historico/servidor/facetas";

/** Los proveedores de faceta de los dominios, por id y por tipo de faceta. */
export const FACETAS_DOMINIOS: Readonly<Partial<Record<IdDominio, Readonly<Record<string, ProveedorFaceta>>>>> = {
  [manifiestoHistorico.id]: facetasHistoricas,
};

/** Registra los proveedores de faceta de los dominios encendidos. */
export function registrarFacetasDeDominios(
  apagados: ReadonlySet<IdDominio> = dominiosApagados(),
  registro: Readonly<Partial<Record<IdDominio, Readonly<Record<string, ProveedorFaceta>>>>> = FACETAS_DOMINIOS,
): void {
  for (const [dominio, facetas] of Object.entries(registro)) {
    if (!facetas || apagados.has(dominio)) continue;
    for (const [tipo, proveedor] of Object.entries(facetas)) registrarProveedorFaceta(tipo, proveedor);
  }
}
