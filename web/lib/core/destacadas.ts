/**
 * Las expresiones destacadas de un indicador: los atajos del selector («PIB per cápita»,
 * «Densidad», «RNB PPA»…), que evitan componer cinco desplegables para llegar a lo más pedido.
 *
 * Son dato, no código: viven en `indicadores.expresion_destacada` (migración 163 de la ingesta,
 * editadas en `catalogs/expresiones_destacadas.csv`) y llegan con el bloque `meta` de
 * `/api/indicadores` (`lib/core/metaDato.ts`). Cualquier indicador puede tenerlas; dar de alta
 * un atajo es una fila del catálogo, no un cambio de la app. Sus textos en otro idioma están en
 * `meta.traduccion` (ámbito `expresion_destacada`, campos `rotulo` y `ayuda`, clave = `id`).
 *
 * El `id` es global y estable: el Inspector y las vistas por defecto nombran atajos por él.
 *
 * Sin la tabla (BD anterior a la 163) o antes de que llegue el bloque, no hay atajos: el selector
 * sigue componiendo la expresión eje a eje.
 *
 * Puro, sin React ni BD. Quien pinte con esto debe repintar al llegar el bloque
 * (`useVersionMetaDato`).
 */
import type { Dimensiones } from "./claveIndicador";
import {
  destacadasRegistradas,
  metaDatoActual,
  versionMetaDato,
  type ExpresionDestacada,
} from "./metaDato";
import { etiquetaCatalogo } from "@/lib/i18n/catalogo";
import type { Locale } from "@/lib/i18n";

/** Una expresión destacada con `rotulo` y `ayuda` ya en el idioma pedido. */
export type Destacada = ExpresionDestacada;

type Indice = {
  porIndicador: ReadonlyMap<string, readonly Destacada[]>;
  porId: ReadonlyMap<string, Destacada>;
};

/** Agrupa por indicador, cada grupo por `orden` (y por `id`, para que el orden sea estable). */
function indexar(lista: readonly Destacada[]): Indice {
  const porIndicador = new Map<string, Destacada[]>();
  const porId = new Map<string, Destacada>();
  for (const d of lista) {
    const grupo = porIndicador.get(d.indicador) ?? [];
    grupo.push(d);
    porIndicador.set(d.indicador, grupo);
    porId.set(d.id, d);
  }
  for (const grupo of porIndicador.values()) {
    grupo.sort((a, b) => a.orden - b.orden || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  }
  return { porIndicador, porId };
}

let delRegistro: { version: number; indice: Indice } | null = null;

/** El índice de lo registrado, o `null` si la BD no tiene la tabla (antes de la 163). */
function indiceRegistrado(): Indice | null {
  const lista = destacadasRegistradas();
  if (lista === null) return null;
  const version = versionMetaDato();
  if (delRegistro?.version !== version) delRegistro = { version, indice: indexar(lista) };
  return delRegistro.indice;
}

/** Sin destacadas registradas. */
const SIN_DESTACADAS: Indice = { porIndicador: new Map(), porId: new Map() };

/** Los textos de la BD están en español; en otro idioma, los de `meta.traduccion`. */
function traducir(d: Destacada, locale: Locale): Destacada {
  if (locale === "es") return d;
  return {
    ...d,
    rotulo: etiquetaCatalogo("expresion_destacada", d.id, "rotulo", d.rotulo, locale),
    ayuda: etiquetaCatalogo("expresion_destacada", d.id, "ayuda", d.ayuda, locale),
  };
}

/** Las destacadas registradas (ninguna sin la tabla) y cómo pasarlas a `locale`. */
function fuente(locale: Locale): { indice: Indice; traducir: (d: Destacada) => Destacada } {
  return { indice: indiceRegistrado() ?? SIN_DESTACADAS, traducir: (d) => traducir(d, locale) };
}

/** Las expresiones destacadas de un indicador, por `orden`. Vacío si no tiene. */
export function destacadasDe(indicador: string, locale: Locale = "es"): readonly Destacada[] {
  const { indice, traducir: tr } = fuente(locale);
  return (indice.porIndicador.get(indicador) ?? []).map(tr);
}

/** ¿Las dos expresiones son la misma? Mismos ejes y mismos valores, en cualquier orden. */
function mismaExpresion(a: Dimensiones, b: Dimensiones): boolean {
  const ka = Object.keys(a);
  return ka.length === Object.keys(b).length && ka.every((k) => Object.hasOwn(b, k) && a[k] === b[k]);
}

/** La destacada que describe EXACTAMENTE esta expresión, o `null` (una parcial no casa). */
export function destacadaDe(
  indicador: string,
  dims: Dimensiones | null | undefined,
  locale: Locale = "es",
): Destacada | null {
  if (!dims) return null;
  return destacadasDe(indicador, locale).find((d) => mismaExpresion(d.dimensiones, dims)) ?? null;
}

/** Una destacada por su `id` (global), o `null` si el catálogo no la tiene. */
export function destacadaPorId(id: string, locale: Locale = "es"): Destacada | null {
  const { indice, traducir: tr } = fuente(locale);
  const d = indice.porId.get(id);
  return d ? tr(d) : null;
}

/**
 * Los indicadores que se ofrecen primero (`indicador.orden_destacado`), en su orden. Vacío con
 * una BD anterior a la 163 o antes de que llegue el bloque.
 */
export function indicadoresPorOrdenDestacado(): string[] {
  return Object.entries(metaDatoActual().indicadores)
    .filter(([, m]) => m.ordenDestacado !== undefined)
    .sort(([ca, a], [cb, b]) => (a.ordenDestacado as number) - (b.ordenDestacado as number) || (ca < cb ? -1 : ca > cb ? 1 : 0))
    .map(([codigo]) => codigo);
}
