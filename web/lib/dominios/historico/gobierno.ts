// ─────────────────────────────────────────────────────────────────────────────
// QUIÉN GOBIERNA un país en una fecha (tarea 15), a partir de `hist.tenure`.
//
// Los mandatos vienen de Wikidata (P35 jefe de Estado, P6 jefe de Gobierno) y son
// RUIDOSOS de formas que se midieron contra la API el 2026-10-26 sobre los 198 países
// del mapa, y que esta función tiene que absorber sin inventar nada:
//
//  · varios mandatos abiertos a la vez para el mismo rol (Australia: Peter Cosgrove,
//    2014, y Carlos III, 2022, ambos sin fecha de fin) — gobierna el que empezó el último;
//  · mandatos abiertos SIN fecha de inicio (Albania, Indonesia, Paraguay…): son datos
//    reales pero no se pueden ordenar, así que solo cuentan si el rol no tiene ninguno
//    fechado, y se marcan como `sinFecha` para que la ficha lo diga;
//  · la persona sin nombre resuelto: el nombre llega como un QID de Wikidata (`Q1058`);
//  · países sin ningún mandato cargado (Japón, Afganistán…): la lista sale vacía y la
//    ficha lo dice, en vez de rellenar con el último que hubiera.
//
// Pura: la fecha de referencia entra como parámetro.
// ─────────────────────────────────────────────────────────────────────────────

import type { PartidoMandato } from "@/lib/queries";
import { fechaDeAsOf } from "@/lib/core/asOf";
import { t, type ClaveI18n, type Locale } from "@/lib/i18n";

/** El vocabulario de roles de `hist.tenure`. */
const ROLES: Record<string, ClaveI18n> = {
  head_of_state: "nucleo.gobierno.jefeEstado",
  head_of_government: "nucleo.gobierno.jefeGobierno",
};

export const etiquetaRol = (rol: string, locale: Locale = "es"): string => {
  const clave = ROLES[rol];
  return clave ? t(clave, undefined, locale) : rol;
};

/**
 * El `asOf` con el que se pide la ficha de un país y la fecha de referencia de sus
 * mandatos: el año del mapa si lo hay y, si no, hoy. Hoy es `YYYY-MM-DD`, que la API
 * entiende igual que un año, y trae además las alianzas vigentes hoy.
 */
export function referenciaGobierno(
  asOf: string | null,
  hoy: Date = new Date(),
): { asOf: string; fecha: string } {
  const pedida = asOf ?? hoy.toISOString().slice(0, 10);
  return { asOf: pedida, fecha: fechaDeAsOf(pedida) ?? hoy.toISOString().slice(0, 10) };
}

/** El ISO-3 de un código del mapa de países, o `null` (una división, una entidad histórica…). */
export function iso3DeCodigo(codigo: string | null | undefined): string | null {
  return codigo && /^[A-Z]{3}$/.test(codigo) ? codigo : null;
}

/** Orden en que se enseñan los roles; los que no estén aquí van después, por nombre. */
export const ROLES_GOBIERNO = ["head_of_state", "head_of_government"] as const;

/** Tope de mandatos sin fecha que se enseñan por rol (hay países con dos a la vez). */
const MAX_SIN_FECHA = 2;

export interface MandatoVigente {
  rol: string;
  persona: string;
  /** `YYYY-MM-DD` (o `… BC`); `null` = la fuente no da la fecha de inicio. */
  desde: string | null;
  hasta: string | null;
  /** Precisión de las fechas (`day`, `year`…): decide cómo se escribe el inicio. */
  precision: string | null;
  /** El mandato no tiene fecha de inicio: vigente por no tener fin, no por haberse medido. */
  sinFecha: boolean;
  /** La fuente solo dio un QID de Wikidata y no el nombre de la persona. */
  qid: string | null;
  /** Su partido durante el mandato (tarea 08), si la fuente lo dice. */
  partido: PartidoMandato | null;
}

/** Un QID de Wikidata: `Q` y dígitos. */
export const esQid = (s: string): boolean => /^Q\d+$/.test(s);

/**
 * Una fecha de la ficha (`YYYY-MM-DD` o `YYYY-MM-DD BC`) como número de días, para
 * poder compararlas incluso antes de Cristo. `null` si no se entiende.
 */
export function diaDeFecha(f: string | null | undefined): number | null {
  if (!f) return null;
  const m = /^(\d{1,4})-(\d{2})-(\d{2})( BC)?$/.exec(f.trim());
  if (!m) return null;
  const anio = Number(m[1]);
  // Numeración astronómica: 1 a. C. es el año 0.
  const astro = m[4] ? 1 - anio : anio;
  const d = new Date(0);
  d.setUTCFullYear(astro, Number(m[2]) - 1, Number(m[3]));
  const t = d.getTime();
  return Number.isNaN(t) ? null : Math.floor(t / 86_400_000);
}

/**
 * Los mandatos vigentes en `fecha`, un grupo por rol: el fechado que empezó el último, o
 * (si el rol no tiene ninguno fechado) los que no tienen fecha de inicio. Vacío si
 * `fecha` no se entiende o nadie gobernaba.
 */
export function mandatosVigentes(
  mandatos: readonly ({ persona: string; rol: string; desde: string | null; hasta: string | null } & {
    precision?: string | null;
    partido?: PartidoMandato | null;
  })[],
  fecha: string,
): MandatoVigente[] {
  const ref = diaDeFecha(fecha);
  if (ref === null) return [];

  const porRol = new Map<string, { fechados: (MandatoVigente & { ini: number })[]; sinFecha: MandatoVigente[] }>();
  for (const m of mandatos) {
    const ini = diaDeFecha(m.desde);
    const fin = diaDeFecha(m.hasta);
    // Una fecha que existe pero no se entiende no se trata como «sin fecha»: se descarta.
    if ((m.desde && ini === null) || (m.hasta && fin === null)) continue;
    if (ini !== null && ini > ref) continue;
    if (fin !== null && fin < ref) continue;
    const v: MandatoVigente = {
      rol: m.rol,
      persona: m.persona,
      desde: m.desde,
      hasta: m.hasta,
      precision: m.precision ?? null,
      sinFecha: ini === null,
      qid: esQid(m.persona) ? m.persona : null,
      partido: m.partido ?? null,
    };
    const g = porRol.get(m.rol) ?? { fechados: [], sinFecha: [] };
    if (ini === null) g.sinFecha.push(v);
    else g.fechados.push({ ...v, ini });
    porRol.set(m.rol, g);
  }

  const orden = (rol: string) => {
    const i = (ROLES_GOBIERNO as readonly string[]).indexOf(rol);
    return i >= 0 ? i : ROLES_GOBIERNO.length;
  };
  const out: MandatoVigente[] = [];
  for (const [, g] of [...porRol.entries()].sort(
    ([a], [b]) => orden(a) - orden(b) || a.localeCompare(b),
  )) {
    if (g.fechados.length > 0) {
      const ultimo = Math.max(...g.fechados.map((x) => x.ini));
      // Desempate por nombre: el resultado no depende del orden en que llegue la API.
      for (const { ini: _ini, ...v } of g.fechados
        .filter((x) => x.ini === ultimo)
        .sort((a, b) => a.persona.localeCompare(b.persona))) {
        void _ini;
        out.push(v);
      }
    } else {
      out.push(...g.sinFecha.sort((a, b) => a.persona.localeCompare(b.persona)).slice(0, MAX_SIN_FECHA));
    }
  }
  return out;
}
