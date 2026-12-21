/**
 * EL VEREDICTO DE LA REGLA Y LAS CAPACIDADES DE CADA ELECCIÓN (fase 5, P5; servidor). Decisión 9 del
 * dueño: una elección se simula si su regla, con un método que el motor implementa, reproduce los
 * escaños publicados; por jurisdicción (enmienda E.2): si todas sus elecciones cargadas reproducen.
 *
 * - El VEREDICTO de cada elección es `verificarRegla` (`motor/verificar.ts`) POR CANDIDATURA (la
 *   enmienda D-1: así reproducen las 10 generales; la simulación que se ve sigue por partido, ver
 *   `conservar.ts`) sobre lo publicado: votos por candidatura y circunscripción, válidos y nulos,
 *   magnitud y método de cada circunscripción (`v_regla_circunscripcion`) y escaños publicados, de
 *   las tablas genéricas (vuelta 1, tier 1), como `scripts/electoral/volcar-reparto.mjs`. Sin leer
 *   nada: sin regla, o con un método sin motor (`elections.vocabulario.motor`). Sin votos por
 *   circunscripción, `sin_resultados`.
 * - Las CAPACIDADES de una elección son las de su jurisdicción: simulable si todas sus elecciones con
 *   resultados reproducen (las que no tienen resultados no cuentan); si no, el motivo de la primera
 *   que no. Y lo de hoy que se conserva (`conservar.ts`, `publicadoComoHoy`).
 *
 * Memoria por elección (clave: id, regla y versión del motor), como las demás cachés de catálogo del
 * servidor: una lectura de lo publicado por tanda de elecciones nuevas, y desde ahí nada. Ni un id de
 * jurisdicción, sistema o método: todo llega en la fila del periodo y en el vocabulario.
 */
import { sql } from "@/lib/db";
import { tienePerfilPublicadoDeHoy } from "@/lib/core/eleccion";
import type { Eleccion } from "@/lib/types";
import { CONSERVAR, type Conservar } from "../conservar";
import type { CapacidadesPeriodo, EntradaVocabulario, VeredictoPeriodo } from "../catalogo";
import type { AmbitoBarrera, BaseBarrera, ReglaReparto } from "../motor/reparto";
import { verificarRegla, type CircunscripcionPublicada, type EleccionPublicada } from "../motor/verificar";

/**
 * La versión del motor de reparto: forma parte de la clave de la memoria. Súbela cuando el motor
 * cambie lo que reparte (un veredicto calculado con el motor de antes no vale).
 */
export const VERSION_MOTOR = 1;

/** Cuánto vale un veredicto calculado: lo publicado cambia solo cuando se recarga una elección. */
const VIGENCIA_MS = 60 * 60 * 1000;

/** Lo que el veredicto necesita de una elección (una fila de `v_eleccion_periodo`). */
export type FilaVeredicto = Pick<Eleccion, "id" | "jurisdiccion_id" | "regla" | "sistema">;

const NO_SOPORTADA = (motivo: VeredictoPeriodo["motivo"]): VeredictoPeriodo => ({
  veredicto: "no_soportada",
  motivo,
  comparadas: 0,
  diferencias: 0,
  fijas: 0,
});

const SIN_RESULTADOS: VeredictoPeriodo = { veredicto: "sin_resultados", motivo: null, comparadas: 0, diferencias: 0, fijas: 0 };

/** Los métodos que el motor implementa, según el vocabulario de la BD. */
export function metodosConMotor(vocabulario: Partial<Record<string, readonly EntradaVocabulario[]>>): Set<string> {
  return new Set((vocabulario.metodo ?? []).filter((e) => e.motor === true).map((e) => e.clave));
}

/** El veredicto que se sabe sin leer lo publicado, o `null` si hay que leerlo. */
export function veredictoSinLeer(f: FilaVeredicto, conMotor: ReadonlySet<string>): VeredictoPeriodo | null {
  if (!f.regla) return NO_SOPORTADA("sin_regla");
  if (!conMotor.has(f.regla.metodo)) return NO_SOPORTADA("metodo_no_implementado");
  return null;
}

/** Resume lo que dice `verificarRegla` (sin el detalle de cada diferencia). */
export function resumirVeredicto(e: EleccionPublicada): VeredictoPeriodo {
  if (e.circunscripciones.every((c) => Object.keys(c.votos).length === 0)) return SIN_RESULTADOS;
  const v = verificarRegla(e);
  return { veredicto: v.veredicto, motivo: v.motivo, comparadas: v.comparadas, diferencias: v.diferencias.length, fijas: v.fijas.length };
}

/**
 * Las capacidades de las elecciones de UNA jurisdicción (todas iguales), de sus veredictos: simulable
 * si todas las que tienen resultados reproducen; si no, el motivo de la primera que no. `comoHoy`: un
 * interruptor de `conservar.ts` mantiene lo de hoy aunque reproduzca.
 */
export function capacidadesDeJurisdiccion(veredictos: readonly VeredictoPeriodo[], comoHoy: boolean): CapacidadesPeriodo {
  const cargadas = veredictos.filter((v) => v.veredicto !== "sin_resultados");
  if (cargadas.length === 0) return { simulable: false, motivo: "sin_resultados" };
  const falla = cargadas.find((v) => v.veredicto !== "reproduce");
  if (falla) {
    return { simulable: false, motivo: falla.veredicto === "no_reproduce" ? "no_reproduce" : (falla.motivo ?? "sin_regla") };
  }
  return comoHoy ? { simulable: false, motivo: "como_hoy" } : { simulable: true, motivo: null };
}

/** ¿Conserva un interruptor lo de hoy para esta jurisdicción? */
export function conservaHoy(f: FilaVeredicto, c: Readonly<Conservar> = CONSERVAR): boolean {
  return c.publicadoComoHoy && tienePerfilPublicadoDeHoy(f);
}

// ── Lectura de lo publicado ─────────────────────────────────────────────────────────────────────

interface FilaRegla {
  eleccion: string;
  metodo: string;
  umbral_pct: number | null;
  umbral_ambito: string | null;
  umbral_base: string;
}
interface FilaCircunscripcion {
  eleccion: string;
  clave: string;
  magnitud: number | null;
  metodo: string | null;
  validos: number | null;
  nulos: number | null;
}
interface FilaResultado {
  eleccion: string;
  clave: string;
  candidatura: string;
  votos: number;
  escanos: number | null;
}

/**
 * Lo publicado de varias elecciones a la vez (tres consultas): su regla, sus circunscripciones con la
 * participación y los votos y escaños por candidatura. El ámbito de la barrera se traduce a las
 * palabras del motor en la consulta, como en `volcar-reparto.mjs`.
 */
async function leerPublicado(ids: readonly string[]): Promise<Map<string, EleccionPublicada>> {
  const lista = [...ids];
  const [reglas, circs, res] = await Promise.all([
    sql<FilaRegla[]>`
      SELECT e.id AS eleccion, r.metodo, r.umbral_pct::float8 AS umbral_pct, r.umbral_base,
             CASE r.umbral_ambito WHEN 'circunscripcion' THEN 'cada_circunscripcion'
                                  WHEN 'nacional' THEN 'total' ELSE r.umbral_ambito END AS umbral_ambito
        FROM elections.eleccion e
        JOIN elections.regla_reparto r
          ON r.jurisdiccion_id = e.jurisdiccion_id AND e.fecha >= r.vigente_desde
         AND (r.vigente_hasta IS NULL OR e.fecha < r.vigente_hasta)
       WHERE e.id = ANY(${lista}::text[])`,
    sql<FilaCircunscripcion[]>`
      SELECT v.eleccion_id AS eleccion, v.entidad_id::text AS clave, v.escanos::int AS magnitud, v.metodo,
             p.votos_validos::int AS validos, p.votos_nulos::int AS nulos
        FROM elections.v_regla_circunscripcion v
        LEFT JOIN elections.participacion p
          ON p.eleccion_id = v.eleccion_id AND p.entidad_id = v.entidad_id AND p.tier = v.tier AND p.vuelta = 1
       WHERE v.eleccion_id = ANY(${lista}::text[]) AND v.tier = 1
       ORDER BY v.eleccion_id, v.entidad_id`,
    sql<FilaResultado[]>`
      SELECT r.eleccion_id AS eleccion, r.entidad_id::text AS clave, r.candidatura_id::text AS candidatura,
             r.votos::int AS votos, r.escanos::int AS escanos
        FROM elections.resultado r
       WHERE r.eleccion_id = ANY(${lista}::text[]) AND r.vuelta = 1 AND r.tier = 1`,
  ]);
  const regla = new Map<string, ReglaReparto>(
    reglas.map((r) => [
      r.eleccion,
      {
        metodo: r.metodo,
        umbralPct: r.umbral_pct,
        umbralAmbito: r.umbral_ambito as AmbitoBarrera | null,
        umbralBase: r.umbral_base as BaseBarrera,
      },
    ]),
  );
  const porEleccion = new Map<string, Map<string, CircunscripcionPublicada & { votos: Record<string, number>; escanos: Record<string, number> }>>();
  for (const c of circs) {
    const r = regla.get(c.eleccion);
    const m = porEleccion.get(c.eleccion) ?? new Map();
    m.set(c.clave, {
      clave: c.clave,
      magnitud: c.magnitud,
      // El método propio solo si difiere del de la regla (como en la vista y en los fixtures de P4).
      metodo: r && c.metodo !== r.metodo ? c.metodo : null,
      validos: c.validos ?? 0,
      emitidos: c.validos !== null && c.nulos !== null ? c.validos + c.nulos : null,
      votos: {},
      escanos: {},
    });
    porEleccion.set(c.eleccion, m);
  }
  for (const r of res) {
    const c = porEleccion.get(r.eleccion)?.get(r.clave);
    if (!c) continue;
    c.votos[r.candidatura] = r.votos;
    if (r.escanos) c.escanos[r.candidatura] = r.escanos;
  }
  const out = new Map<string, EleccionPublicada>();
  for (const id of lista) {
    out.set(id, { regla: regla.get(id) ?? null, circunscripciones: [...(porEleccion.get(id)?.values() ?? [])] });
  }
  return out;
}

interface Entrada {
  valor: Promise<VeredictoPeriodo>;
  en: number;
}
const memoria = new Map<string, Entrada>();

const claveMemoria = (f: FilaVeredicto) => `${f.id}|${JSON.stringify(f.regla ?? null)}|${VERSION_MOTOR}`;

/**
 * Los veredictos de unas elecciones, por id: los memorizados y, para las demás, una sola lectura de lo
 * publicado. Un fallo no se guarda (la siguiente petición lo vuelve a intentar).
 */
export async function veredictosDe(
  filas: readonly FilaVeredicto[],
  conMotor: ReadonlySet<string>,
): Promise<Map<string, VeredictoPeriodo>> {
  const ahora = Date.now();
  const valores = new Map<string, Promise<VeredictoPeriodo>>();
  const aLeer: FilaVeredicto[] = [];
  for (const f of filas) {
    const clave = claveMemoria(f);
    const e = memoria.get(clave);
    if (e && ahora - e.en < VIGENCIA_MS) {
      valores.set(f.id, e.valor);
      continue;
    }
    const sabido = veredictoSinLeer(f, conMotor);
    if (sabido) {
      valores.set(f.id, Promise.resolve(sabido));
      continue;
    }
    aLeer.push(f);
  }
  if (aLeer.length > 0) {
    const lectura = leerPublicado(aLeer.map((f) => f.id));
    for (const f of aLeer) {
      const clave = claveMemoria(f);
      const valor = lectura.then((m) => resumirVeredicto(m.get(f.id) ?? { regla: null, circunscripciones: [] }));
      memoria.set(clave, { valor, en: ahora });
      valor.catch(() => {
        if (memoria.get(clave)?.valor === valor) memoria.delete(clave);
      });
      valores.set(f.id, valor);
    }
  }
  const out = new Map<string, VeredictoPeriodo>();
  for (const [id, v] of valores) out.set(id, await v);
  return out;
}

/** Olvida los veredictos memorizados. Solo para tests. */
export function olvidarVeredictos(): void {
  memoria.clear();
}

/**
 * Veredicto y capacidades de cada elección, por id, de las filas de `v_eleccion_periodo` (las de una
 * jurisdicción se miran juntas) y el vocabulario.
 */
export async function veredictosYCapacidades(
  filas: readonly FilaVeredicto[],
  vocabulario: Partial<Record<string, readonly EntradaVocabulario[]>>,
): Promise<Map<string, { veredicto: VeredictoPeriodo; capacidades: CapacidadesPeriodo }>> {
  const veredictos = await veredictosDe(filas, metodosConMotor(vocabulario));
  const porJurisdiccion = new Map<string | null, FilaVeredicto[]>();
  for (const f of filas) porJurisdiccion.set(f.jurisdiccion_id, [...(porJurisdiccion.get(f.jurisdiccion_id) ?? []), f]);
  const out = new Map<string, { veredicto: VeredictoPeriodo; capacidades: CapacidadesPeriodo }>();
  for (const suyas of porJurisdiccion.values()) {
    const capacidades = capacidadesDeJurisdiccion(
      suyas.map((f) => veredictos.get(f.id)!),
      conservaHoy(suyas[0]!),
    );
    for (const f of suyas) out.set(f.id, { veredicto: veredictos.get(f.id)!, capacidades });
  }
  return out;
}
