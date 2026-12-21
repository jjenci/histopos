/**
 * CÓMO SE ROTULA UNA ELECCIÓN (fase 5, P5): la cámara, su puesto en el selector, sus tiers, su sistema,
 * su método de reparto y su barrera salen del catálogo de la BD (181, `/api/catalogo`, registrado en
 * `catalogo.ts`), no de listas escritas en el código. El inglés es el de `meta.traduccion`
 * (`etiquetaCatalogo`): ámbitos `jurisdiccion`, `jurisdiccion_tier` y `vocabulario`.
 *
 * Sin catálogo (aún no ha llegado o la ruta falló), lo que traiga la fila de la elección: la cámara de
 * la BD (`camara`), las jurisdicciones por su rótulo, los tiers genéricos, la clave del sistema o del
 * método. `useElecciones` no da la lista de elecciones hasta tener el catálogo, así que lo que se pinta
 * con ella no pasa por ahí.
 *
 * Lo que la BD no dice sigue en `lib/core/eleccion.ts` (`notasReglaDeHoy`: «por municipio» y
 * «circunscripción única»; la línea del voto limitado).
 */
import {
  esVotoLimitado,
  jurisdiccionDe,
  metodoDe,
  nombrePais,
  notasReglaDeHoy,
  paisDeEleccion,
  type Tier,
} from "@/lib/core/eleccion";
import { t, type Locale } from "@/lib/i18n";
import { etiquetaCatalogo } from "@/lib/i18n/catalogo";
import { compararTexto, conPorcentaje, formatearNumero } from "@/lib/i18n/formato";
import type { Eleccion } from "@/lib/types";
import { catalogoElectoral, entradaVocabulario, type TipoVocabulario } from "./catalogo";

/** El rótulo de una entrada del vocabulario en el idioma pedido; `undefined` si el catálogo no la trae. */
function rotuloVocabulario(tipo: TipoVocabulario, clave: string, locale: Locale): string | undefined {
  const v = entradaVocabulario(tipo, clave);
  return v ? etiquetaCatalogo("vocabulario", `${tipo}/${clave}`, "rotulo", v.rotulo, locale) : undefined;
}

/** La cámara de una elección: el rótulo de su jurisdicción en el catálogo; sin él, el de la fila. */
export function etiquetaCamara(
  e: Pick<Eleccion, "camara" | "jurisdiccion_id"> | null | undefined,
  locale: Locale = "es",
): string {
  const j = jurisdiccionDe(e);
  const rotulo = catalogoElectoral()?.jurisdicciones.get(j)?.rotulo ?? e?.camara ?? j;
  return etiquetaCatalogo("jurisdiccion", j, "rotulo_camara", rotulo, locale);
}

/**
 * Cómo se llama cada tier: el rótulo de su jurisdicción en el catálogo o, si no declara ninguno, el de
 * la primera jurisdicción de su mismo sistema que lo declara (Bundestag para un sistema mixto
 * proporcional, Camera para uno mixto); sin ninguno, los genéricos («Distritos», «Listas»).
 */
export function etiquetaTier(
  e: Pick<Eleccion, "jurisdiccion_id" | "sistema"> | null | undefined,
  tier: Tier,
  locale: Locale = "es",
): string {
  const cat = catalogoElectoral();
  const j = jurisdiccionDe(e);
  const propios = cat?.jurisdicciones.get(j)?.tiers ?? [];
  const prestados = propios.length > 0 ? { jurisdiccion: j, tiers: propios } : e?.sistema ? cat?.tiersPorSistema.get(e.sistema) : undefined;
  const suyo = prestados?.tiers.find((x) => x.tier === tier);
  if (suyo && prestados) {
    return etiquetaCatalogo("jurisdiccion_tier", `${prestados.jurisdiccion}/${tier}`, "rotulo", suyo.rotulo, locale);
  }
  return t(tier === 1 ? "nucleo.eleccion.tier.distritos" : "nucleo.eleccion.tier.listas", undefined, locale);
}

/** El sistema electoral dicho con palabras, para los motivos: el del vocabulario; sin él, su clave. */
export function etiquetaSistema(sistema: string | null | undefined, locale: Locale = "es"): string {
  if (!sistema) return t("nucleo.eleccion.sistema.desconocido", undefined, locale);
  return rotuloVocabulario("sistema", sistema, locale) ?? sistema;
}

/** El método de reparto dicho con palabras: el del vocabulario; sin él, su clave. */
export function etiquetaMetodoRegla(metodo: string, locale: Locale = "es"): string {
  return rotuloVocabulario("metodo", metodo, locale) ?? metodo;
}

/** «Alemania · Bundestag»: el rótulo de una jurisdicción en el selector. */
export function etiquetaJurisdiccion(
  e: Pick<Eleccion, "camara" | "jurisdiccion_id"> & Parameters<typeof paisDeEleccion>[0],
  locale: Locale = "es",
): string {
  return `${nombrePais(paisDeEleccion(e), locale)} · ${etiquetaCamara(e, locale)}`;
}

/** Una jurisdicción del selector: su id, su rótulo y sus elecciones (más reciente primero). */
export interface OpcionJurisdiccion {
  id: string;
  etiqueta: string;
  /** La cámara sola («Senado», «Bundestag»): el rótulo dentro del grupo de su país. */
  camara: string;
  /** Su puesto en el selector (`orden` del catálogo); `null` = detrás. */
  orden: number | null;
  elecciones: Eleccion[];
}

/** `null` (sin puesto) va detrás de cualquier puesto. */
const porPuesto = (a: number | null, b: number | null): number =>
  a === b ? 0 : a === null ? 1 : b === null ? -1 : a - b;

/**
 * Las jurisdicciones con elecciones cargadas: primero las que tienen puesto en el catálogo (`orden`:
 * Congreso, Senado, europeas, municipales) y el resto por rótulo en el idioma de la página.
 */
export function jurisdiccionesDe(todas: readonly Eleccion[], locale: Locale = "es"): OpcionJurisdiccion[] {
  const cat = catalogoElectoral();
  const por = new Map<string, OpcionJurisdiccion>();
  for (const e of todas) {
    const id = jurisdiccionDe(e);
    const o = por.get(id) ?? {
      id,
      etiqueta: etiquetaJurisdiccion(e, locale),
      camara: etiquetaCamara(e, locale),
      orden: cat?.jurisdicciones.get(id)?.orden ?? null,
      elecciones: [],
    };
    o.elecciones.push(e);
    por.set(id, o);
  }
  return [...por.values()].sort((a, b) => porPuesto(a.orden, b.orden) || compararTexto(a.etiqueta, b.etiqueta, locale));
}

/** Un país del selector (el ámbito) con sus jurisdicciones (el tipo de elección). */
export interface GrupoPais {
  /** La clave del grupo: el ISO-2 del país, o el id de la jurisdicción si la fila no trae país. */
  id: string;
  etiqueta: string;
  jurisdicciones: OpcionJurisdiccion[];
}

/**
 * Las jurisdicciones agrupadas por país: primero el país de las jurisdicciones con puesto en el
 * catálogo (por el menor de sus puestos: España, con Congreso, Senado, europeas y municipales en ese
 * orden), luego los demás por nombre. Es la primera lista de la ficha «Dato» (un `<optgroup>` por país).
 */
export function gruposPorPais(todas: readonly Eleccion[], locale: Locale = "es"): GrupoPais[] {
  const por = new Map<string, GrupoPais & { orden: number | null }>();
  for (const j of jurisdiccionesDe(todas, locale)) {
    const iso = paisDeEleccion(j.elecciones[0]!);
    const id = iso ?? j.id;
    const g = por.get(id) ?? { id, etiqueta: iso ? nombrePais(iso, locale) : j.id, jurisdicciones: [], orden: j.orden };
    g.jurisdicciones.push(j);
    if (porPuesto(j.orden, g.orden) < 0) g.orden = j.orden;
    por.set(id, g);
  }
  return [...por.values()]
    .sort((a, b) => porPuesto(a.orden, b.orden) || compararTexto(a.etiqueta, b.etiqueta, locale))
    .map(({ id, etiqueta, jurisdicciones }) => ({ id, etiqueta, jurisdicciones }));
}

/** Una fracción como porcentaje sin ceros de sobra: 0.03 → «3 %», 0.025 → «2,5 %». */
function textoPct(x: number, locale: Locale): string {
  return conPorcentaje(formatearNumero(Math.round(x * 1000) / 10, undefined, locale), locale);
}

/** La barrera dicha con palabras: la del ámbito en el vocabulario (con su `{pct}`); sin él, genérica. */
function textoBarrera(e: Eleccion, pct: string, locale: Locale): string {
  if (notasReglaDeHoy(e).barreraPorMunicipio) return t("nucleo.eleccion.regla.barreraMunicipio", { pct }, locale);
  const ambito = e.regla?.umbral_ambito;
  const plantilla = ambito ? rotuloVocabulario("umbral_ambito", ambito, locale) : undefined;
  return plantilla ? plantilla.replace("{pct}", pct) : t("nucleo.eleccion.regla.barrera", { pct }, locale);
}

/**
 * La regla de una elección en una línea, para debajo del selector: «D'Hondt · barrera
 * 3 % por circunscripción · 350», «Voto limitado · 208 senadores electos», «D'Hondt sin
 * barrera · circunscripción única · 54», «D'Hondt · barrera 5 % por municipio ·
 * concejales por población». `null` si la elección no declara regla.
 */
export function resumenRegla(e: Eleccion | null | undefined, locale: Locale = "es"): string | null {
  const metodo = metodoDe(e);
  if (!e || !metodo) return null;
  const r = e.regla ?? null;
  const n = e.escanos_totales ?? null;
  if (esVotoLimitado(e)) {
    return n ? t("nucleo.eleccion.regla.votoLimitadoSenadores", { n }, locale) : etiquetaMetodoRegla(metodo, locale);
  }
  const partes: string[] = [];
  const umbral = r?.umbral_pct ?? 0;
  if (umbral > 0) {
    partes.push(etiquetaMetodoRegla(metodo, locale), textoBarrera(e, textoPct(umbral, locale), locale));
  } else {
    const nombre = etiquetaMetodoRegla(metodo, locale);
    partes.push(r ? t("nucleo.eleccion.regla.sinBarrera", { metodo: nombre }, locale) : nombre);
  }
  if (notasReglaDeHoy(e).circunscripcionUnica) partes.push(t("nucleo.eleccion.regla.circunscripcionUnica", undefined, locale));
  if (notasReglaDeHoy(e).concejalesPorPoblacion) partes.push(t("nucleo.eleccion.regla.concejalesPorPoblacion", undefined, locale));
  else if (n) partes.push(String(n));
  return partes.join(" · ");
}
