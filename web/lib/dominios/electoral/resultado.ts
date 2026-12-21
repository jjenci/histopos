/**
 * El RESULTADO ELECTORAL como medida (fase 2 de la generalización, decisión 1.1): lo que antes
 * era `metrica: null` («manda el escenario electoral entero») es ahora una medida explícita del
 * dominio, `{ kind: "resultado" }`. No es una coropleta: la pintan las lentes electorales
 * (ganador, ventaja, participación, podio), que declaran que la codifican.
 */
import type { QueryMetric } from "@/lib/core/medida";
import { sanearTier, sanearVuelta, type Tier, type Vuelta } from "@/lib/core/eleccion";
import type { MedidaElectoral } from "./medidas";

/** El `kind` de la medida, y el `d=` de un enlace al resultado electoral. */
export const KIND_RESULTADO = "resultado" satisfies MedidaElectoral["kind"];

/** La medida «resultado electoral»: lo que se mira al elegir una elección. */
export const MEDIDA_RESULTADO: Extract<MedidaElectoral, { kind: typeof KIND_RESULTADO }> = { kind: KIND_RESULTADO };

/** ¿Se está mirando el resultado electoral? */
export function esMedidaResultado(m: QueryMetric | null | undefined): boolean {
  return m?.kind === KIND_RESULTADO;
}

// ─── La medida completa (fase 5, P8a2) ───────────────────────────────────────
//
// El resultado que se mira lleva dentro su JURISDICCIÓN, su VUELTA y su NIVEL DE LISTA (tier), las
// coordenadas que antes vivían sueltas en el estado («la elección de fuera»). En su forma canónica lo
// que vale el defecto de hoy no se escribe: sin jurisdicción, la de la elección que se ve (la de
// `eleccionId`, la caché que sigue mandando hasta P8a3); sin vuelta, la 1.ª; sin tier, el 1. Así
// `{ kind: "resultado" }` —lo que guardó todo lo anterior— es exactamente lo de siempre.
//
// Lo escribe el slice electoral (`resultado` del estado) y lo lee quien antes leía `vuelta` y `tier`;
// esos dos campos siguen en el estado como DERIVADOS de la medida (`parcheResultado`), para los
// lectores que todavía los piden sueltos.

/** La medida del resultado electoral, completa. */
export type MedidaResultado = Extract<MedidaElectoral, { kind: typeof KIND_RESULTADO }>;

/** Las coordenadas de la medida, ya resueltas a su defecto. */
export interface CoordenadasResultado {
  jurisdiccion: string | null;
  vuelta: Vuelta;
  tier: Tier;
}

/** La medida canónica con estas coordenadas (lo que vale el defecto no se escribe). */
export function medidaResultado(c: Partial<CoordenadasResultado> = {}): MedidaResultado {
  const vuelta = sanearVuelta(c.vuelta);
  const tier = sanearTier(c.tier);
  if (!c.jurisdiccion && vuelta === 1 && tier === 1) return MEDIDA_RESULTADO;
  return {
    kind: KIND_RESULTADO,
    ...(c.jurisdiccion ? { jurisdiccion: c.jurisdiccion } : {}),
    ...(vuelta === 2 ? { vuelta } : {}),
    ...(tier === 2 ? { tier } : {}),
  };
}

/** La vuelta de la medida (`null`/ausente = la medida de hoy, 1.ª vuelta). */
export const vueltaDeResultado = (m: MedidaResultado | null | undefined): Vuelta => sanearVuelta(m?.vuelta);
/** El tier de la medida (`null`/ausente = el 1). */
export const tierDeResultado = (m: MedidaResultado | null | undefined): Tier => sanearTier(m?.tier);

/**
 * Una medida del resultado leída de fuera (un payload guardado): canónica, o `null` si no lo es (no es
 * un objeto o no es del `kind`). Lo que no se entiende cae a su defecto, como `sanearVuelta`.
 */
export function sanearMedidaResultado(raw: unknown): MedidaResultado | null {
  if (!raw || typeof raw !== "object" || (raw as { kind?: unknown }).kind !== KIND_RESULTADO) return null;
  const r = raw as Record<string, unknown>;
  return medidaResultado({
    jurisdiccion: typeof r.jurisdiccion === "string" && r.jurisdiccion ? r.jurisdiccion : null,
    vuelta: sanearVuelta(r.vuelta),
    tier: sanearTier(r.tier),
  });
}

/**
 * La medida que traduce lo guardado con la forma de antes (schema 20 y 21, la URL): `vuelta` y `tier`
 * sueltos. Una medida guardada (schema 22) manda; si no la hay, la de los sueltos (ausentes = 1).
 */
export function resultadoDeGuardado(v: { resultado?: unknown; vuelta?: unknown; tier?: unknown }): MedidaResultado {
  return sanearMedidaResultado(v.resultado) ?? medidaResultado({ vuelta: sanearVuelta(v.vuelta), tier: sanearTier(v.tier) });
}

/**
 * El parche del estado que pone la medida del resultado: la medida y sus DERIVADOS `vuelta` y `tier`
 * (los lectores que aún los leen sueltos). Es la única forma de escribirlos: así no se separan.
 */
export function parcheResultado(m: MedidaResultado): { resultado: MedidaResultado; vuelta: Vuelta; tier: Tier } {
  return { resultado: m, vuelta: vueltaDeResultado(m), tier: tierDeResultado(m) };
}

/** La medida de `m` con otra vuelta y/o tier (lo demás, igual). Devuelve `m` si no cambia nada. */
export function conCoordenadas(m: MedidaResultado, c: { vuelta?: Vuelta; tier?: Tier }): MedidaResultado {
  const vuelta = c.vuelta ?? vueltaDeResultado(m);
  const tier = c.tier ?? tierDeResultado(m);
  if (vuelta === vueltaDeResultado(m) && tier === tierDeResultado(m)) return m;
  return medidaResultado({ jurisdiccion: m.jurisdiccion ?? null, vuelta, tier });
}
