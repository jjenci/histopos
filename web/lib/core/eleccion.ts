// ─────────────────────────────────────────────────────────────────────────────
// ELECCIONES DE CUALQUIER PAÍS EN EL MAPA (tarea 12).
//
// La API sirve resultados y fronteras por circunscripción de Alemania, Portugal,
// Italia, Francia y Chequia (117-119). Este módulo dice, sin tocar la red, qué cambia
// en la vista al elegir una elección (`vistaParaEleccion`):
//
//  · el nivel de la vista, el que declara su catálogo (fase 5, P9b: `NivelesDeEleccion`, que compone
//    el módulo electoral con su catálogo y la jerarquía): el de sus circunscripciones, en el árbol (el
//    Congreso, por provincias) o en la cartografía del módulo dentro de su país (las de fuera);
//  · vuelta y tier se ajustan a lo que la elección trae.
//
// La regla de pertenencia es una sola, `jurisdiccion_id ?? 'ES-CD'`: una elección sin
// jurisdicción es una general española anterior a la 117.
//
// LO QUE SE PUEDE HACER CON UNA ELECCIÓN Y CÓMO SE ROTULA (fase 5, P5) ya no está aquí: lo dicen el
// catálogo de la BD (181: orden y rótulo de las cámaras, tiers, sistemas, métodos, ámbitos de
// barrera) y el veredicto de su regla (decisión 9), y lo leen `lib/dominios/electoral/{capacidades,
// rotulos}.ts`. Aquí queda lo de HOY que la BD no dice (`perfilPublicadoDeHoy`): cómo se enseñan el
// Senado, las europeas y las municipales sin simular —su motivo, sus Pactos, el pleno por
// ayuntamiento— y las dos notas de su regla («por municipio», «circunscripción única»).
// ─────────────────────────────────────────────────────────────────────────────

import type { Eleccion, ReglaEleccion } from "@/lib/types";
import type { DrillStep, Nivel } from "@/lib/store/types";
import { JURISDICCION_ESPANA } from "./coloresPartido";
import { t, type Locale } from "@/lib/i18n";

export { JURISDICCION_ESPANA };

/** Las jurisdicciones con un perfil escrito a mano (`perfilPublicadoDeHoy`): europeas y municipales. */
const JURISDICCION_EUROPEAS = "ES-EP";
export const JURISDICCION_MUNICIPALES = "ES-MU";

/**
 * El nombre del nivel que aporta la cartografía del módulo electoral (sus circunscripciones). Solo lo
 * leen esa cartografía (`CARTOGRAFIA_ELECTORAL.nivel`, `lib/dominios/electoral/cartografia.ts`), por la
 * que lo leen todos los demás, y la nota de la barrera de las municipales (`notasReglaDeHoy`). Se queda
 * aquí y no en la cartografía porque allí entraría un fichero nuevo en el trinquete.
 */
export const NIVEL_CIRCUNSCRIPCION = "circunscripcion" satisfies Nivel;

export type Vuelta = 1 | 2;
export type Tier = 1 | 2;

type ConJurisdiccion = Pick<Eleccion, "jurisdiccion_id"> | null | undefined;

/** La jurisdicción de una elección; `ES-CD` para las filas españolas sin ella. */
export function jurisdiccionDe(e: ConJurisdiccion): string {
  return e?.jurisdiccion_id ?? JURISDICCION_ESPANA;
}

/** ¿Es una elección de fuera de España? `false` mientras no se conoce. */
export function esEleccionExtranjera(e: ConJurisdiccion): boolean {
  return !!e && jurisdiccionDe(e) !== JURISDICCION_ESPANA;
}

/** Las elecciones de una jurisdicción, en el orden en que llegan. */
export function eleccionesDeJurisdiccion<E extends Pick<Eleccion, "jurisdiccion_id">>(
  todas: readonly E[],
  jurisdiccion: string,
): E[] {
  return todas.filter((e) => jurisdiccionDe(e) === jurisdiccion);
}

/** Las vueltas que tiene una elección (Francia, dos). */
export function vueltasDe(e: Pick<Eleccion, "vueltas"> | null | undefined): Vuelta[] {
  return e && e.vueltas >= 2 ? [1, 2] : [1];
}

/** Los tiers con circunscripciones cargadas (Alemania e Italia, dos). */
export function tiersDe(e: Pick<Eleccion, "tiers"> | null | undefined): Tier[] {
  const lista = (e?.tiers ?? []).filter((x): x is Tier => x === 1 || x === 2);
  return lista.length > 0 ? [...new Set(lista)].sort() : [1];
}

/** Una vuelta leída de un payload o de una URL: lo que no sea 2 es 1. */
export function sanearVuelta(x: unknown): Vuelta {
  return x === 2 || x === "2" ? 2 : 1;
}

/** Un tier leído de un payload o de una URL: lo que no sea 2 es 1. */
export function sanearTier(x: unknown): Tier {
  return x === 2 || x === "2" ? 2 : 1;
}

export function etiquetaVuelta(v: Vuelta, locale: Locale = "es"): string {
  return t(v === 1 ? "nucleo.eleccion.vuelta1" : "nucleo.eleccion.vuelta2", undefined, locale);
}

/** El nombre de un país por su ISO-2, en el idioma pedido; el código si el navegador no sabe. */
export function nombrePais(iso2: string | null | undefined, locale: Locale = "es"): string {
  if (!iso2) return "—";
  try {
    return new Intl.DisplayNames([locale], { type: "region" }).of(iso2.toUpperCase()) ?? iso2;
  } catch {
    return iso2;
  }
}

/** El país de una elección (ISO-2), el de su jurisdicción en la BD (`null` si no lo trae). */
export function paisDeEleccion(e: Pick<Eleccion, "pais">): string | null {
  return e.pais ?? null;
}

/** Lo que de la vista depende de la elección. */
export interface VistaEleccion {
  nivel: Nivel;
  drillPath: DrillStep[];
  vuelta: Vuelta;
  tier: Tier;
}

/** El ámbito de la vista de una elección de fuera: su país, por el código del mapa (su clave, C3). */
export function ambitoDeEleccion(e: Pick<Eleccion, "pais_iso3" | "pais_clave"> | null | undefined): DrillStep[] {
  const codigo = e?.pais_clave ?? e?.pais_iso3;
  return codigo ? [{ nivel: "pais", codigo }] : [];
}

const mismoCamino = (a: DrillStep[], b: DrillStep[]) =>
  a.length === b.length && a.every((d, i) => d.nivel === b[i]!.nivel && d.codigo === b[i]!.codigo);

/**
 * Los niveles de una elección para la vista, como los declara su catálogo (fase 5, P9b; los compone el
 * módulo electoral: `nivelesDeEleccion`, `lib/dominios/electoral/catalogo.ts`).
 */
export interface NivelesDeEleccion {
  /** El nivel al que se va cuando el que se mira no es suyo: el de sus circunscripciones. */
  defecto: Nivel;
  /** ¿Se mira solo en `defecto` dentro de su país? (sus circunscripciones no son un nivel del árbol) */
  enSuPais: boolean;
  /** ¿No es suyo este nivel? (no pinta nada con ella: un enlace o un escenario que lo traiga se corrige) */
  ajeno(nivel: Nivel): boolean;
}

/**
 * Lo que hay que corregir de una vista para que cuadre con su elección, o `null` si ya
 * cuadra (o la elección aún no se conoce). Pura: la usan la acción de elegir elección y
 * el efecto de una sola vez que arregla los enlaces y escenarios que llegan con una
 * elección y un nivel que no es suyo (posibles antes de la tarea 12). Los niveles, los de su
 * catálogo (`niveles`; sin ellos, solo se ajustan vuelta y tier).
 *
 *  · Una que se mira en su país (`enSuPais`), si se ELIGE (`forzar`), se mira siempre en su nivel
 *    dentro de su país, venga de donde venga.
 *  · Sin forzar (un enlace, un escenario), y siempre con una que se mira en el árbol: solo se corrige
 *    un nivel que no es suyo (`ajeno`), o el suyo en otro país. Mirar el mundo o las divisiones de un
 *    país con una elección de fuera activa sigue siendo legítimo.
 */
export function vistaParaEleccion(
  v: VistaEleccion,
  e: Eleccion | null | undefined,
  niveles: NivelesDeEleccion | null,
  opts: { forzar?: boolean } = {},
): Partial<VistaEleccion> | null {
  if (!e) return null;
  const patch: Partial<VistaEleccion> = {};
  if (niveles) {
    const ambito = niveles.enSuPais ? ambitoDeEleccion(e) : [];
    const enElSuyo = v.nivel === niveles.defecto && mismoCamino(v.drillPath, ambito);
    const corregir = niveles.enSuPais
      ? !enElSuyo && (!!opts.forzar || niveles.ajeno(v.nivel) || v.nivel === niveles.defecto)
      : niveles.ajeno(v.nivel);
    if (corregir) {
      patch.nivel = niveles.defecto;
      patch.drillPath = ambito;
    }
  }
  const vueltas = vueltasDe(e);
  const tiers = tiersDe(e);
  if (!vueltas.includes(v.vuelta)) patch.vuelta = vueltas[0]!;
  if (!tiers.includes(v.tier)) patch.tier = tiers[0]!;
  return Object.keys(patch).length > 0 ? patch : null;
}

/** Cómo enseña Reparto los escaños de una elección. */
export type ModoReparto =
  /** Regla que reproduce lo publicado: el simulador reparte (el Congreso). */
  | "simulado"
  /** Los escaños publicados de toda la cámara, en un hemiciclo. */
  | "publicado"
  /** Cada circunscripción es su propia cámara (un pleno por ayuntamiento). */
  | "por_circunscripcion";

/**
 * Qué paneles electorales tienen sentido con esta elección. Lo calcula `capacidadesEleccion`
 * (`lib/dominios/electoral/capacidades.ts`) con el veredicto de su regla, que sirve el catálogo.
 */
export interface CapacidadesEleccion {
  /** Su regla reproduce lo publicado (decisión 9): simulación, Editar y reglas de reparto encendidos. */
  simulable: boolean;
  /** Por qué no (se ENSEÑA en cada panel apagado); `null` si es simulable. */
  motivo: string | null;
  reparto: ModoReparto;
  /** Hay una cámara con mayoría que calcular (en municipales, la de cada pleno). */
  pactos: boolean;
  /** Por qué no hay Pactos; `null` si los hay. */
  motivoPactos: string | null;
  /**
   * ¿Se pueden sumar los votos entre circunscripciones? No con voto limitado: cada
   * elector vota a varios candidatos y la suma contaría a la misma persona varias veces.
   */
  votosAditivos: boolean;
  /** La regla de reparto declarada (156), si la hay. */
  regla: ReglaEleccion | null;
}

/** Lo que una elección que no se simula enseña en vez de la simulación. */
export type PerfilPublicado = Omit<CapacidadesEleccion, "simulable" | "regla" | "motivo"> & { motivo: string };

/** El método de voto limitado (el del Senado): sin D'Hondt, ni motor, ni votos que se sumen. */
const VOTO_LIMITADO = "voto_limitado";

/** El método de reparto: el de la regla y, sin ella, lo que diga el sistema. */
export function metodoDe(e: Pick<Eleccion, "regla" | "sistema"> | null | undefined): string | null {
  return e?.regla?.metodo ?? (e?.sistema === VOTO_LIMITADO ? VOTO_LIMITADO : null);
}

/** ¿Vota cada elector a varios candidatos y salen los más votados? */
export function esVotoLimitado(e: Pick<Eleccion, "regla" | "sistema"> | null | undefined): boolean {
  return metodoDe(e) === VOTO_LIMITADO;
}

/**
 * ¿Se pueden sumar sus votos entre circunscripciones? No con voto limitado: la suma contaría a la
 * misma persona varias veces (la ruta de resultados marca sus filas).
 */
export function votosAditivos(e: Pick<Eleccion, "regla" | "sistema"> | null | undefined): boolean {
  return !esVotoLimitado(e);
}

type ConPerfil = Pick<Eleccion, "jurisdiccion_id" | "regla" | "sistema" | "escanos_totales">;

/**
 * LO DE HOY que la BD no dice: cómo se enseñan, sin simular, las elecciones con un perfil escrito a
 * mano. `null` = sin perfil (la que no se simula se enseña con sus escaños publicados y el motivo de
 * su veredicto).
 *
 *  · Voto limitado (el Senado): sin D'Hondt; sin Pactos, porque faltan los senadores que designan
 *    los parlamentos autonómicos; y sus votos no se suman.
 *  · Europeas: la delegación española, en un hemiciclo; sin Pactos (no es una cámara).
 *  · Municipales: un pleno por ayuntamiento, con su mayoría.
 *
 * Un interruptor (`conservar.ts`, `publicadoComoHoy`) hace que una jurisdicción con perfil no se
 * simule aunque su regla reproduzca lo publicado, como hoy.
 */
export function perfilPublicadoDeHoy(e: ConPerfil | null | undefined, locale: Locale = "es"): PerfilPublicado | null {
  if (!e) return null;
  const j = jurisdiccionDe(e);
  if (esVotoLimitado(e)) {
    const electos = e.escanos_totales ?? null;
    return {
      reparto: "publicado",
      motivo: t("nucleo.eleccion.motivo.votoLimitado", undefined, locale),
      pactos: false,
      motivoPactos: electos
        ? t("nucleo.eleccion.pactos.senadoElectos", { electos }, locale)
        : t("nucleo.eleccion.pactos.senado", undefined, locale),
      votosAditivos: false,
    };
  }
  if (j === JURISDICCION_EUROPEAS) {
    return {
      reparto: "publicado",
      motivo: t("nucleo.eleccion.motivo.europeas", undefined, locale),
      pactos: false,
      motivoPactos: t("nucleo.eleccion.pactos.europeas", undefined, locale),
      votosAditivos: true,
    };
  }
  if (j === JURISDICCION_MUNICIPALES) {
    return {
      reparto: "por_circunscripcion",
      motivo: t("nucleo.eleccion.motivo.municipales", undefined, locale),
      pactos: true,
      motivoPactos: null,
      votosAditivos: true,
    };
  }
  return null;
}

/** ¿Tiene la elección (su jurisdicción, su método) un perfil escrito a mano? */
export function tienePerfilPublicadoDeHoy(e: Omit<ConPerfil, "escanos_totales"> | null | undefined): boolean {
  return perfilPublicadoDeHoy(e ? { ...e, escanos_totales: null } : null) !== null;
}

/** Las notas de la regla que la BD no dice (`resumenRegla`). */
export interface NotasReglaDeHoy {
  /** La barrera por circunscripción se dice «por municipio» (las municipales). */
  barreraPorMunicipio: boolean;
  /** Toda la elección es una circunscripción (las europeas). */
  circunscripcionUnica: boolean;
  /** Los escaños de cada circunscripción salen de su población (los concejales de las municipales). */
  concejalesPorPoblacion: boolean;
}

export function notasReglaDeHoy(e: Pick<Eleccion, "jurisdiccion_id" | "regla">): NotasReglaDeHoy {
  const j = jurisdiccionDe(e);
  return {
    barreraPorMunicipio: j === JURISDICCION_MUNICIPALES && e.regla?.umbral_ambito === NIVEL_CIRCUNSCRIPCION,
    circunscripcionUnica: j === JURISDICCION_EUROPEAS,
    concejalesPorPoblacion: e.regla?.magnitud_origen === "poblacion",
  };
}

/** Una B del eje tiempo para una elección de fuera: su rótulo y su coordenada. */
export interface OpcionCompararEleccion {
  nombre: string;
  b: { eleccionId: string; vuelta?: Vuelta; tier?: Tier };
}

/**
 * Las B del eje tiempo con una elección de FUERA activa: las demás elecciones de su
 * jurisdicción (en el mismo tier), y de la propia elección la otra vuelta y el otro
 * tier. Es lo que deja comparar la 1.ª con la 2.ª vuelta francesas, o la Erststimme con
 * la Zweitstimme, con el eje de comparación de siempre. `null` con una elección
 * española: el desplegable de siempre. El rótulo de cada tier lo da quien llama (`rotuloTier`: los
 * de la jurisdicción están en el catálogo del dominio electoral).
 */
export function opcionesCompararEleccion(
  elecciones: readonly Eleccion[],
  activa: Eleccion | null | undefined,
  vuelta: Vuelta,
  tier: Tier,
  rotuloTier: (e: Eleccion, tier: Tier, locale: Locale) => string,
  locale: Locale = "es",
): OpcionCompararEleccion[] | null {
  if (!activa || !esEleccionExtranjera(activa)) return null;
  const out: OpcionCompararEleccion[] = [];
  const conMarcas = (e: Eleccion, v: Vuelta, ti: Tier): OpcionCompararEleccion["b"] => ({
    eleccionId: e.id,
    ...(v === 2 ? { vuelta: 2 as const } : {}),
    ...(ti === 2 ? { tier: 2 as const } : {}),
  });
  for (const e of elecciones) {
    const tiers = tiersDe(e);
    const ti = tiers.includes(tier) ? tier : tiers[0]!;
    for (const v of vueltasDe(e)) {
      const misma = e.id === activa.id;
      if (misma && v === vuelta && ti === tier) continue;
      const partes = [e.denominacion, vueltasDe(e).length > 1 ? etiquetaVuelta(v, locale) : null];
      out.push({ nombre: partes.filter(Boolean).join(" · "), b: conMarcas(e, v, ti) });
    }
    if (e.id === activa.id) {
      for (const otro of tiers) {
        if (otro === tier) continue;
        out.push({ nombre: `${e.denominacion} · ${rotuloTier(e, otro, locale)}`, b: conMarcas(e, vuelta, otro) });
      }
    }
  }
  return out;
}
