/**
 * Un `@/lib/db` de mentira para el catálogo electoral (fase 5, P3a): contesta con las filas grabadas de
 * la BD del PC en la 181 (`fixtures/catalogo/filas-*.json`, `catalogoElectoralBd.test.ts` con
 * `GRABAR_CATALOGO=1`) según el texto de la consulta, y apunta cada consulta (texto y parámetros).
 * Las plantillas son perezosas: un fragmento solo «consulta» si se espera.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { eleccionesVolcadas, leerVolcada, type EleccionVolcada } from "./_reparto";

const DIR = path.join(__dirname, "../../../__tests__/fixtures/catalogo");
const leer = (n: string): unknown => JSON.parse(readFileSync(path.join(DIR, n), "utf8"));

export const FILAS_PERIODO = leer("filas-periodo.json") as Record<string, unknown>[];
export const FILAS_VOCABULARIO = leer("filas-vocabulario.json") as Record<string, unknown>[];
export const FILAS_PARTIDO = leer("filas-partido.json") as Record<string, unknown>[];
export const ELECCIONES_HOY = readFileSync(path.join(DIR, "elections-hoy.json"), "utf8");

/**
 * Los valores por defecto de las plantillas (`v_consulta_defecto`) y las reglas de familia de siglas
 * (`familia_sigla`) de la BD del PC en la 183 (`fixtures/familias/`; P10b), como filas.
 */
const FAMILIAS = path.join(DIR, "../familias");
export const FILAS_CONSULTA_DEFECTO = JSON.parse(readFileSync(path.join(FAMILIAS, "consulta-defecto.json"), "utf8")) as Record<string, unknown>[];
export const FILAS_FAMILIA = (
  JSON.parse(readFileSync(path.join(FAMILIAS, "reglas.json"), "utf8")) as { jurisdiccion: string | null; exactas: [string, string][]; prefijos: [string, string][] }[]
).flatMap((g) => [
  ...g.exactas.map(([clave, familia]) => ({ jurisdiccion_id: g.jurisdiccion, tipo: "exacta", clave, familia })),
  ...g.prefijos.map(([clave, familia]) => ({ jurisdiccion_id: g.jurisdiccion, tipo: "prefijo", clave, familia })),
]);

export interface Consulta {
  texto: string;
  params: unknown[];
}

/**
 * Lo publicado de cada elección para el veredicto (P5): los fixtures del reparto de P4
 * (`fixtures/reparto/<eleccion>.json`, volcados de la BD del PC por `volcar-reparto.mjs`).
 */
export const PUBLICADO: Map<string, EleccionVolcada> = new Map(eleccionesVolcadas().map((id) => [id, leerVolcada(id)]));

/** Lo que contestan las consultas (los tests lo cambian) y las que se han hecho. */
export const BD: { periodos: Record<string, unknown>[]; publicado: Map<string, EleccionVolcada>; consultas: Consulta[] } = {
  periodos: FILAS_PERIODO,
  publicado: PUBLICADO,
  consultas: [],
};

/** Las elecciones pedidas en una consulta del veredicto (el parámetro `ANY(...)`). */
const pedidas = (c: Consulta): EleccionVolcada[] =>
  ((c.params[0] as string[]) ?? []).flatMap((id) => {
    const e = BD.publicado.get(id);
    return e ? [e] : [];
  });

/** Las consultas del veredicto (`servidor/veredicto.ts`), contestadas con lo publicado. */
function responderVeredicto(c: Consulta): unknown[] | null {
  if (c.texto.includes("elections.regla_reparto")) {
    return pedidas(c).flatMap((e) =>
      e.regla
        ? [{ eleccion: e.eleccion, metodo: e.regla.metodo, umbral_pct: e.regla.umbralPct, umbral_ambito: e.regla.umbralAmbito, umbral_base: e.regla.umbralBase }]
        : [],
    );
  }
  if (c.texto.includes("elections.v_regla_circunscripcion")) {
    return pedidas(c).flatMap((e) =>
      e.circunscripciones.map((ci) => ({
        eleccion: e.eleccion,
        clave: ci.clave,
        magnitud: ci.magnitud,
        metodo: ci.metodo ?? e.regla?.metodo ?? null,
        validos: ci.validos,
        nulos: ci.nulos,
      })),
    );
  }
  if (c.texto.includes("FROM elections.resultado r")) {
    return pedidas(c).flatMap((e) =>
      e.circunscripciones.flatMap((ci) =>
        Object.entries(ci.votos).map(([candidatura, votos]) => ({
          eleccion: e.eleccion,
          clave: ci.clave,
          candidatura,
          votos,
          escanos: ci.escanos[candidatura] ?? null,
        })),
      ),
    );
  }
  return null;
}

/**
 * Los niveles con resultado de cada jurisdicción (P9b, `leerNivelesJurisdicciones`), sacados de los de
 * sus periodos grabados: uno por nivel, de circunscripción si lo es en alguno, en el orden de aparición.
 */
function nivelesPorJurisdiccion(c: Consulta): unknown[] {
  const out = new Map<string, { jurisdiccion_id: string | null; nivel: string; es_circunscripcion: boolean }>();
  const una = c.params[0] as string | undefined;
  for (const f of BD.periodos) {
    const j = (f.jurisdiccion_id as string | null) ?? null;
    if (una && j !== una) continue;
    for (const n of (f.niveles as { nivel: string; circunscripcion: boolean }[] | undefined) ?? []) {
      const k = `${j}|${n.nivel}`;
      const ya = out.get(k);
      if (ya) ya.es_circunscripcion ||= n.circunscripcion;
      else out.set(k, { jurisdiccion_id: j, nivel: n.nivel, es_circunscripcion: n.circunscripcion });
    }
  }
  return [...out.values()];
}

function responder(c: Consulta): unknown[] {
  BD.consultas.push(c);
  if (c.texto.includes("elections.v_eleccion_periodo")) {
    // Sin la columna cara, las filas llegan sin ella.
    const conNiveles = c.texto.includes("p.niveles");
    return BD.periodos.map((f) => {
      const { niveles, ...resto } = f;
      return conNiveles ? { ...resto, niveles } : resto;
    });
  }
  if (c.texto.includes("elections.v_eleccion_niveles")) return nivelesPorJurisdiccion(c);
  if (c.texto.includes("elections.vocabulario")) return FILAS_VOCABULARIO;
  if (c.texto.includes("elections.v_partido")) return FILAS_PARTIDO;
  if (c.texto.includes("elections.v_consulta_defecto")) return FILAS_CONSULTA_DEFECTO;
  if (c.texto.includes("elections.familia_sigla")) return FILAS_FAMILIA;
  const veredicto = responderVeredicto(c);
  if (veredicto) return veredicto;
  throw new Error(`consulta inesperada: ${c.texto}`);
}

type Frag = Consulta & { then: Promise<unknown>["then"] };
const esFrag = (v: unknown): v is Frag => typeof v === "object" && v !== null && "texto" in v;

function plantilla(strings: TemplateStringsArray, ...vals: unknown[]): Frag {
  let texto = strings[0]!;
  const params: unknown[] = [];
  vals.forEach((v, i) => {
    if (esFrag(v)) {
      texto += v.texto;
      params.push(...v.params);
    } else {
      texto += `$${params.length + 1}`;
      params.push(v);
    }
    texto += strings[i + 1]!;
  });
  const c = { texto, params };
  return { ...c, then: (ok, ko) => Promise.resolve().then(() => responder(c)).then(ok, ko) };
}

/** El módulo `@/lib/db` de mentira. */
export const moduloDb = () => ({ sql: Object.assign(plantilla, { json: (x: unknown) => x }) });
