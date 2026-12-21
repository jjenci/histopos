/**
 * El diferencial de escenarios de la simulación como operación (generalización, fase 5, P7b): los datos,
 * la batería de escenarios y la huella de lo que ven los lectores, compartidos por el test
 * (`simulacionOperacion.test.ts`) y por la grabación de lo de antes (con el camino viejo:
 * `resolveScenario`, `resolveScenarioVotos`, `baselineDeEdicion` y `resolverEscenarioAjustado` sobre la
 * baseline de `/api/simulador-baseline`).
 *
 * Datos: las provincias de las 10 generales tal como las pide hoy el cliente a `/api/datos`
 * (`urlDelResultado`, grabadas de producción el 2026-12-07) con el nombre de cada una
 * (`fixtures/simulacion/base/<eleccion>.json.gz`), rehechas en filas con el adaptador de siempre
 * (`filasDeCeldas`). Sin red ni BD.
 *
 * Lo que se compara de cada caso, por lector (una huella por lector):
 *  - `provincias`: las filas de las circunscripciones bajo el escenario (el mapa, la tabla, el
 *    Inspector, el hemiciclo y lo que se compone de ellas: comunidades, país, grupos);
 *  - `debajo`: las mismas filas tratadas como unidades sin reparto (lo que hace con los municipios,
 *    las secciones, el desglose, los miembros sueltos y el encuadre);
 *  - `editor`: la base de la que parten Editar, Reparto y Pactos (circunscripciones con las ediciones
 *    del escenario sobre lo que deja su cadena, y sus partidos), vista como la enseñan (los partidos
 *    por votos);
 *  - `paneles`: lo que Reparto y Pactos calculan de esa base (`simular`: escaños y votos totales, real
 *    y con el swing y los trasvases del escenario).
 */
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { createHash } from "node:crypto";
import path from "node:path";
import type { RespuestaDatos } from "@/lib/core/datos";
import type { UbicacionFila, Fila } from "@/lib/core/fila";
import { claveDeEntidad } from "@/lib/core/clave";
import type { VersionEscenario } from "@/lib/core/escenario";
import type { CircunscripcionBase, Partido } from "@/lib/types";
import { filasDeCeldas } from "../celdas";
import { emptyEdits, type Edits } from "../motor/edits";
import { simular } from "../motor/swing";
import type { Deltas, Transferencia } from "../motor/swing";
import type { ApportionMethod } from "../motor/apportion";
import { opsEfectivas } from "../motor/ops";
import { comoFilaPlana, esResultado, type ResultadoAmbito } from "../tipos";
import { versionDePrueba } from "./_version";
import { plana } from "@/lib/__tests__/_bloque";

export const DIR_BASE = path.join(__dirname, "fixtures", "simulacion", "base");

export const ELECCIONES = [
  "generales-1996-03-03",
  "generales-2000-03-12",
  "generales-2004-03-14",
  "generales-2008-03-09",
  "generales-2011-11-20",
  "generales-2015-12-20",
  "generales-2016-06-26",
  "generales-2019-04-28",
  "generales-2019-11-10",
  "generales-2023-07-23",
] as const;

interface Grabada {
  datos: RespuestaDatos;
  identidad: { entidad: number; nombre: string }[];
}

/** Las filas de las provincias de una elección, como las tiene hoy el cliente (`/api/datos` + `filasDeCeldas`). */
export function filasDeLaEleccion(eleccion: string): ResultadoAmbito[] {
  const g = JSON.parse(gunzipSync(readFileSync(path.join(DIR_BASE, `${eleccion}.json.gz`))).toString("utf8")) as Grabada;
  const ident: UbicacionFila[] = g.identidad.map((u) => ({ id: u.entidad, entidad_id: u.entidad, clave: claveDeEntidad(u.entidad), nombre: u.nombre }));
  return filasDeCeldas(g.datos, ident) as unknown as ResultadoAmbito[];
}

/** Una capa de la cadena de un caso: las operaciones electorales de una versión (sin ellas, `null`). */
export interface Capa {
  deltas?: Deltas;
  transferencias?: Transferencia[];
  edits?: Partial<Edits>;
  method?: ApportionMethod;
  umbralPct?: number;
  /** La versión no tiene operaciones electorales (solo edita indicadores): se resuelve con las vacías. */
  sinOps?: true;
}

export interface Caso {
  nombre: string;
  /** Del escenario más lejano al propio. Vacía = «Real». */
  cadena: Capa[];
  /** Con la reasignación Burgos → La Rioja (un trozo de Burgos pasa a La Rioja). */
  reasignacion?: true;
}

const edits = (e: Partial<Edits> = {}): Edits => ({ ...emptyEdits(), ...e });

/** La cadena de versiones de un caso (la última es la activa), y el índice por id. */
export function versionesDe(caso: Caso): { activa: VersionEscenario | null; porId: Map<string, VersionEscenario> } {
  const vs = caso.cadena.map((c, i) => {
    const v = versionDePrueba({
      id: `v${i}`,
      base: i === 0 ? { kind: "real" } : { kind: "escenario", parentId: `v${i - 1}` },
      deltas: c.deltas,
      transferencias: c.transferencias,
      edits: edits(c.edits),
      method: c.method,
      umbralPct: c.umbralPct,
    });
    return c.sinOps ? { ...v, ops: {} } : v;
  });
  return { activa: vs.at(-1) ?? null, porId: new Map(vs.map((v) => [v.id, v])) };
}

/** Las claves de Burgos y La Rioja (por su nombre en los datos grabados). */
export function burgosYLaRioja(filas: readonly Fila[]): { burgos: string; rioja: string } {
  const de = (n: string) => filas.find((f) => f.nombre === n)!.clave;
  return { burgos: de("Burgos"), rioja: de("La Rioja") };
}

/**
 * La base con la reasignación Burgos → La Rioja ya aplicada: un 3 % de cada cifra de Burgos (votos de
 * cada partido, válidos, censo, votantes, blancos y nulos) pasa a La Rioja, como haría
 * `ajustarCircunscripciones` con un trozo de Burgos (la función es la misma antes y después: aquí se
 * prueba lo que se hace con la base ajustada). Las dos, `cambiadas`.
 */
export function conReasignacion(base: CircunscripcionBase[], filas: readonly Fila[]): { base: CircunscripcionBase[]; cambiadas: Set<string> } {
  const { burgos, rioja } = burgosYLaRioja(filas);
  const b = base.find((c) => c.clave === burgos)!;
  const trozo = (x: number | undefined) => (x == null ? x : Math.round(x * 0.03));
  const mover = (c: CircunscripcionBase, signo: 1 | -1): CircunscripcionBase => {
    const votos: Record<string, number> = { ...c.votos_por_partido };
    for (const [p, v] of Object.entries(b.votos_por_partido)) votos[p] = (votos[p] ?? 0) + signo * Math.round(v * 0.03);
    const mas = (x: number | undefined, y: number | undefined) => (x == null ? x : x + signo * (trozo(y) ?? 0));
    return {
      ...c,
      votos_por_partido: votos,
      votos_validos: c.votos_validos + signo * Math.round(b.votos_validos * 0.03),
      censo: mas(c.censo, b.censo),
      votantes: mas(c.votantes, b.votantes),
      blancos: mas(c.blancos, b.blancos),
      nulos: mas(c.nulos, b.nulos),
    };
  };
  return {
    base: base.map((c) => (c.clave === burgos ? mover(c, -1) : c.clave === rioja ? mover(c, 1) : c)),
    cambiadas: new Set([burgos, rioja]),
  };
}

/** Los partidos de la elección por votos y las circunscripciones por magnitud (de los datos, sin literales). */
function protagonistas(filas: readonly ResultadoAmbito[]) {
  const total: Record<string, number> = {};
  for (const f of filas) for (const p of plana(f).partidos) total[p.sigla] = (total[p.sigla] ?? 0) + p.votos;
  const partidos = Object.keys(total).sort((a, b) => total[b] - total[a] || (a < b ? -1 : 1));
  const circs = [...filas].sort(
    (a, b) => (plana(b).escanos_circunscripcion ?? 0) - (plana(a).escanos_circunscripcion ?? 0) || (plana(b).participacion?.validos ?? 0) - (plana(a).participacion?.validos ?? 0),
  );
  return {
    grande: partidos[0]!,
    segundo: partidos[1]!,
    tercero: partidos[2]!,
    pequeno: partidos[5]!,
    circGrande: circs[0]!,
    circMediana: circs[Math.floor(circs.length / 2)]!,
    circPequena: circs[circs.length - 1]!,
  };
}

const votoDe = (f: ResultadoAmbito, sigla: string) => plana(f).partidos.find((p) => p.sigla === sigla)?.votos ?? 0;

/** La batería de una elección: los escenarios del encargo, y cada uno también con la reasignación. */
export function bateria(filas: readonly ResultadoAmbito[]): Caso[] {
  const { grande, segundo, tercero, pequeno, circGrande, circMediana, circPequena } = protagonistas(filas);
  const primeroPequena = Math.max(...plana(circPequena).partidos.map((p) => p.votos));
  const votosGrande = { [circGrande.clave]: { [grande]: Math.round(votoDe(circGrande, grande) * 1.15), [segundo]: Math.round(votoDe(circGrande, segundo) * 0.9) } };
  const votosGrandeOtra = { [circGrande.clave]: { [grande]: Math.round(votoDe(circGrande, grande) * 0.8) } };
  const votosPequena = { [circPequena.clave]: { [segundo]: primeroPequena + 1000, [pequeno]: 5000 } };
  const pm = plana(circMediana).participacion!;
  const participacion = { [circMediana.clave]: { votantes: pm.votantes + 20000, nulos: pm.nulos + 3000, blancos: pm.blancos + 5000 } };
  const censo = { [circPequena.clave]: { censo: (plana(circPequena).participacion?.censo ?? 0) + 10000 } };
  const fusion = { sigla: `${segundo}+${tercero}`, color: "#123456", miembros: [segundo, tercero] };
  const basicos: Caso[] = [
    { nombre: "sin cambios", cadena: [{}] },
    { nombre: "votos en una provincia", cadena: [{ edits: { votos: votosGrande } }] },
    { nombre: "participación", cadena: [{ edits: { participacion } }] },
    { nombre: "censo", cadena: [{ edits: { participacion: censo } }] },
    { nombre: "trasvase", cadena: [{ transferencias: [{ desde: segundo, hacia: tercero, pct: 25 }] }] },
    { nombre: "swing nacional", cadena: [{ deltas: { [grande]: 2, [pequeno]: -1 } }] },
    { nombre: "Sainte-Laguë y 5 %", cadena: [{ method: "sainte_lague", umbralPct: 0.05 }] },
    { nombre: "escaños editados y partido oculto", cadena: [{ edits: { escanos: { [circGrande.clave]: (plana(circGrande).escanos_circunscripcion ?? 0) + 2 }, removed: [pequeno] } }] },
    { nombre: "fusión", cadena: [{ edits: { fusiones: [fusion], partidos: { NUEVO: { color: "#abcdef" } }, votos: { [circMediana.clave]: { NUEVO: 7000 } } } }] },
    {
      nombre: "cadena de tres que hereda y pisa",
      cadena: [
        { transferencias: [{ desde: tercero, hacia: segundo, pct: 30 }], edits: { votos: { ...votosPequena, ...votosGrande }, participacion } },
        { deltas: { [segundo]: 4, [grande]: -1 }, edits: { votos: votosGrandeOtra }, method: "hare", umbralPct: 0 },
        { deltas: { [tercero]: 1 }, edits: { votos: { [circPequena.clave]: { [segundo]: 1 } }, participacion: censo }, method: "sainte_lague", umbralPct: 0.04 },
      ],
    },
    { nombre: "hija sin operaciones de una con swing", cadena: [{ deltas: { [grande]: 3 } }, { sinOps: true }] },
  ];
  const real: Caso = { nombre: "real", cadena: [] };
  return [
    real,
    ...basicos,
    { ...real, nombre: "real con reasignación", reasignacion: true },
    ...basicos.map((c) => ({ ...c, nombre: `${c.nombre} con reasignación`, reasignacion: true as const })),
  ];
}

// ─── La huella ────────────────────────────────────────────────────────────────

/** JSON con las claves de cada objeto ordenadas (el orden de las listas se conserva: es lo que se ve). */
export function canonico(x: unknown): string {
  return JSON.stringify(x, (_k, v) =>
    v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) : v,
  );
}

export const sha = (s: string) => createHash("sha256").update(s).digest("hex").slice(0, 16);

const esPar = (x: unknown): x is [string, number] => Array.isArray(x) && x.length === 2 && typeof x[0] === "string" && typeof x[1] === "number";
const esPartido = (x: unknown): x is { sigla: string; votos: number } =>
  !!x && typeof x === "object" && typeof (x as { sigla?: unknown }).sigla === "string" && typeof (x as { votos?: unknown }).votos === "number";
const porTexto = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Lo mismo sin lo que no se distingue a la vista: los números a 10 cifras significativas (el ruido de
 * sumar en otro orden, 1e-11 en unos blancos de 6.575) y, entre partidos con EXACTAMENTE el mismo valor,
 * el orden (desempatados por sigla). Lo que quede distinto aquí es una cifra o un ganador.
 */
export function sinEmpates(x: unknown): unknown {
  if (typeof x === "number") return Number.isInteger(x) ? x : Number(x.toPrecision(10));
  if (Array.isArray(x)) {
    const ys = x.map(sinEmpates);
    if (ys.length > 1 && ys.every(esPar)) return [...ys].sort((a, b) => b[1] - a[1] || porTexto(a[0], b[0]));
    if (ys.length > 1 && ys.every(esPartido)) return [...ys].sort((a, b) => b.votos - a.votos || porTexto(a.sigla, b.sigla));
    return ys;
  }
  if (x && typeof x === "object") return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, sinEmpates(v)]));
  return x;
}

/** Una circunscripción como la ven Editar, Reparto y Pactos: sus cifras y sus partidos por votos. */
function circVista(c: CircunscripcionBase) {
  return {
    clave: c.clave,
    nombre: c.nombre,
    escanos: c.escanos,
    validos: c.votos_validos,
    censo: c.censo ?? null,
    votantes: c.votantes ?? null,
    blancos: c.blancos ?? null,
    nulos: c.nulos ?? null,
    // El Editor las enseña ordenadas por votos (orden estable).
    votos: Object.entries(c.votos_por_partido).sort((a, b) => b[1] - a[1]),
  };
}

/** Lo que Reparto y Pactos calculan de la base (real y con las operaciones del escenario). */
function paneles(circs: CircunscripcionBase[], version: VersionEscenario | null) {
  const o = opsEfectivas(version);
  const real = simular(circs, {}, { method: o.method, umbralPct: o.umbralPct });
  const sim = simular(circs, o.deltas, { method: o.method, umbralPct: o.umbralPct, transferencias: o.transferencias });
  const orden = (r: Record<string, number>) => Object.entries(r).sort((a, b) => b[1] - a[1]);
  return { real: [orden(real.totales), orden(real.votosNacional)], sim: [orden(sim.totales), orden(sim.votosNacional)] };
}

export interface Lectores {
  provincias: readonly Fila[];
  debajo: readonly Fila[];
  editor: { circunscripciones: CircunscripcionBase[]; partidos: Partido[] };
  version: VersionEscenario | null;
}

/** La huella de un caso: la forma legible de cada lector (para ver las diferencias) y su sha. */
export function huella(l: Lectores) {
  // Las filas con el bloque en plano: la huella de antes se grabó así (fase 5, P6d).
  const filas = (fs: readonly Fila[]) => fs.map((f) => (esResultado(f) ? comoFilaPlana(f) : { clave: f.clave, sinBloque: true }));
  const vista = {
    provincias: filas(l.provincias),
    debajo: filas(l.debajo),
    editor: { circunscripciones: l.editor.circunscripciones.map(circVista), partidos: l.editor.partidos },
    paneles: paneles(l.editor.circunscripciones, l.version),
  };
  const shas = Object.fromEntries(Object.entries(vista).map(([k, v]) => [k, sha(canonico(v))])) as Record<keyof typeof vista, string>;
  const visibles = Object.fromEntries(Object.entries(vista).map(([k, v]) => [k, sha(canonico(sinEmpates(JSON.parse(JSON.stringify(v)))))])) as Record<keyof typeof vista, string>;
  return { vista, shas, visibles };
}
