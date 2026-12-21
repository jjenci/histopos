/**
 * El escenario mirando una elección (generalización, fase 2, E18): lo que el dominio electoral
 * aporta a la versión del escenario del núcleo (`VersionEscenario`, `lib/core/escenario.ts`) y lo
 * que expone de su motor (`motor/`) al resto de la app.
 *
 * - `escenarioElectoral` (`Dominio.escenario`): la procedencia que dejan sus operaciones, qué
 *   hereda una versión derivada, cómo se guarda un campo suyo editado (la participación) y cómo
 *   se leen sus operaciones de un escenario guardado (`sanearOpsElectorales`).
 * - `cambiosElectorales`: qué cambian sus operaciones (el diff y el resumen del panel Escenarios).
 * - El reparto que el núcleo recibe inyectado (`repartidor`): fuera del dominio no se importa el
 *   motor (`eslint.config.mjs`, `dominios/motor-electoral`). La simulación de un escenario sobre lo
 *   que se mira es una operación del escenario (`simulacion.ts`, fase 5, P7b).
 *
 * Sin React ni store en ejecución: lo importa el registro (`index.ts`).
 */
import type { PiezaResumen, VersionEscenario } from "@/lib/core/escenario";
import type { Repartidor } from "./rereparto";
import type { CampoKey } from "@/lib/core/relaciones";
import type { Origen } from "@/lib/core/types";
import type { EscenarioDominio } from "@/lib/dominios/tipos";
import { manifiestoElectoral } from "./manifiesto";
import { eleccionVistaDe } from "./eleccionVista";
import { APPORTION_METHODS, apportion, DEFAULT_METHOD, type ApportionMethod } from "./motor/apportion";
import { conCampoDeParticipacion, emptyEdits, hasEdits, participacionLeida, type Edits } from "./motor/edits";
import {
  conOpsElectorales,
  hayEditGlobal,
  haySwing,
  hayTrasvase,
  opsDe,
  opsVacias,
  participacionEditada,
  territorioTieneEdit,
} from "./motor/ops";
import type { Transferencia } from "./motor/swing";
import type { OpsElectorales } from "./opsEscenario";
import { BARRERA_POR_DEFECTO } from "./reglas";

export type { OpsElectorales, SimVersion } from "./opsEscenario";
export { opsDe, opsEfectivas, opsVacias, conOpsElectorales } from "./motor/ops";
export { DEFAULT_METHOD, type ApportionMethod };

// ─── Campos que se guardan en sus operaciones ────────────────────────────────

/** Los campos de participación de una unidad que se editan (`edits.participacion`). */
export const CAMPOS_PARTICIPACION = ["censo", "votantes", "validos", "blancos", "nulos"] as const;
export type ParticipacionCampo = (typeof CAMPOS_PARTICIPACION)[number];

const esCampoParticipacion = (campo: CampoKey): campo is ParticipacionCampo =>
  (CAMPOS_PARTICIPACION as readonly string[]).includes(campo);

/**
 * Las ediciones con un campo de participación de una unidad puesto (entero, no negativo), guardado por
 * la clave de su medida (ELL-26: `conCampoDeParticipacion`).
 */
export function conParticipacion(edits: Edits, codigo: string, campo: ParticipacionCampo, valor: number): Edits {
  return {
    ...edits,
    participacion: {
      ...edits.participacion,
      [codigo]: conCampoDeParticipacion(edits.participacion[codigo], campo, Math.max(0, Math.round(valor))),
    },
  };
}

// ─── Lo que aporta al escenario del núcleo ───────────────────────────────────

/** La procedencia que dejan las operaciones electorales de la versión en un territorio. */
function origenDeTerritorio(v: VersionEscenario, codigo: string): Origen {
  const o = opsDe(v);
  if (!o) return "real";
  if (territorioTieneEdit(o.edits, codigo) || hayEditGlobal(o.edits) || participacionEditada(o.edits, codigo)) {
    return "edit";
  }
  return haySwing(o.deltas) || hayTrasvase(o.transferencias) ? "transformado" : "real";
}

export const escenarioElectoral: EscenarioDominio = {
  dominio: manifiestoElectoral.id,
  origenDeTerritorio,
  campoEditado(v, codigo, campo) {
    if (!esCampoParticipacion(campo)) return null;
    return participacionLeida(opsDe(v)?.edits.participacion[codigo])[campo] !== undefined;
  },
  // Una derivada parte de la regla de reparto de su padre; el swing, los trasvases y las
  // ediciones propios empiezan vacíos y se apilan encima de los del padre.
  heredar(padre) {
    const o = opsDe(padre);
    return o ? { electoral: { ...opsVacias(o.eleccionId), method: o.method, umbralPct: o.umbralPct } } : {};
  },
  // La participación se guarda por su canal de siempre (`edits.participacion`, que aplica
  // `applyEdits`); el resto de sus campos no se guarda (lo recompone el pipeline).
  escribirCampo(v, codigo, campo, valor, estado) {
    if (!esCampoParticipacion(campo)) return null;
    return conOpsElectorales(v, eleccionVistaDe(estado), (o) => ({ ...o, edits: conParticipacion(o.edits, codigo, campo, valor) }));
  },
  sinCambios: (v) => cambiosElectorales(v).vacio,
  resumen,
  // Lo que un swing o un trasvase le hace a un territorio, con su nombre de siempre.
  rotuloTransformado: "dominios.electoral.rotuloTransformado",
  sanearOps: sanearOpsElectorales,
};

// ─── Sus operaciones en un escenario guardado ────────────────────────────────

/** Una lista de trasvases posiblemente parcial o corrupta. */
function sanearTransferencias(raw: unknown): Transferencia[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (t): t is Transferencia =>
        !!t &&
        typeof t === "object" &&
        typeof (t as Transferencia).desde === "string" &&
        typeof (t as Transferencia).hacia === "string" &&
        typeof (t as Transferencia).pct === "number",
    )
    .map((t) => ({ desde: t.desde, hacia: t.hacia, pct: t.pct }));
}

/** Unos `edits` posiblemente parciales o corruptos. */
function sanearEdits(raw: unknown): Edits {
  const e = emptyEdits();
  if (!raw || typeof raw !== "object") return e;
  const r = raw as Partial<Edits>;
  if (r.votos && typeof r.votos === "object") e.votos = r.votos;
  if (r.escanos && typeof r.escanos === "object") e.escanos = r.escanos;
  if (r.participacion && typeof r.participacion === "object") e.participacion = r.participacion;
  if (r.partidos && typeof r.partidos === "object") e.partidos = r.partidos;
  if (r.renames && typeof r.renames === "object") e.renames = r.renames;
  if (Array.isArray(r.removed)) e.removed = r.removed;
  if (Array.isArray(r.fusiones)) e.fusiones = r.fusiones;
  return e;
}

const esMetodo = (m: unknown): m is ApportionMethod => typeof m === "string" && Object.hasOwn(APPORTION_METHODS, m);

/**
 * Las operaciones electorales de una versión guardada (`ops.electoral`), saneadas; `null` sin la
 * elección en que se hicieron, que es lo que las ata a una (ELL-17). Lo que falta o no tiene forma
 * cae a lo de una simulación nueva.
 */
export function sanearOpsElectorales(raw: unknown): OpsElectorales | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Partial<Record<keyof OpsElectorales, unknown>>;
  if (typeof r.eleccionId !== "string" || r.eleccionId === "") return null;
  return {
    eleccionId: r.eleccionId,
    deltas: r.deltas && typeof r.deltas === "object" ? (r.deltas as OpsElectorales["deltas"]) : {},
    transferencias: sanearTransferencias(r.transferencias),
    method: esMetodo(r.method) ? r.method : DEFAULT_METHOD,
    umbralPct: typeof r.umbralPct === "number" && Number.isFinite(r.umbralPct) ? r.umbralPct : BARRERA_POR_DEFECTO,
    edits: sanearEdits(r.edits),
  };
}

// ─── Qué cambian sus operaciones ─────────────────────────────────────────────

/** Lo que cambian las operaciones electorales propias de una versión frente a su base. */
export interface CambiosElectorales {
  /** Transferencias de voto activas (puntos porcentuales por sigla), por magnitud. */
  swing: Array<{ sigla: string; pp: number }>;
  /** Trasvases de voto partido→partido (% de los votos del origen). */
  trasvases: Array<{ desde: string; hacia: string; pct: number }>;
  /** Unidades con votos editados a mano. */
  votosUnidades: string[];
  /** Unidades con escaños asignables editados. */
  escanosUnidades: string[];
  /** Siglas nuevas (no estaban en el baseline). */
  anadidos: string[];
  /** Siglas existentes solo recoloreadas. */
  recoloreados: string[];
  /** Siglas ocultas en todo el territorio. */
  ocultos: string[];
  /** Fusiones de partidos. */
  fusiones: Array<{ sigla: string; miembros: string[] }>;
  /** Ninguna cambia un valor. */
  vacio: boolean;
}

/**
 * Describe lo que cambian las operaciones electorales propias de una versión frente a su base
 * (lo general, las ediciones de indicadores, lo describe el núcleo: `datosEditadosDe`).
 * `baselineSiglas` (opcional) separa partidos **añadidos** de **recoloreados**; sin él, todo
 * `edits.partidos` se reporta como añadido.
 */
export function cambiosElectorales(version: VersionEscenario, baselineSiglas?: ReadonlySet<string>): CambiosElectorales {
  const { deltas, transferencias, edits } = opsDe(version) ?? opsVacias("");

  const swing = Object.entries(deltas)
    .filter(([, pp]) => pp !== 0)
    .map(([sigla, pp]) => ({ sigla, pp }))
    .sort((a, b) => Math.abs(b.pp) - Math.abs(a.pp));

  const trasvases = (transferencias ?? [])
    .filter((t) => t.pct !== 0 && t.desde !== t.hacia)
    .map((t) => ({ desde: t.desde, hacia: t.hacia, pct: t.pct }));

  const votosUnidades = Object.keys(edits.votos).filter(
    (codigo) => Object.keys(edits.votos[codigo] ?? {}).length > 0,
  );
  const escanosUnidades = Object.keys(edits.escanos);

  const anadidos: string[] = [];
  const recoloreados: string[] = [];
  for (const sigla of Object.keys(edits.partidos)) {
    if (edits.removed.includes(sigla)) continue; // añadida y luego oculta → no cuenta
    if (baselineSiglas && baselineSiglas.has(sigla)) recoloreados.push(sigla);
    else anadidos.push(sigla);
  }

  const fusiones = edits.fusiones.map((f) => ({ sigla: f.sigla, miembros: f.miembros }));

  const vacio =
    swing.length === 0 &&
    trasvases.length === 0 &&
    votosUnidades.length === 0 &&
    escanosUnidades.length === 0 &&
    anadidos.length === 0 &&
    edits.removed.length === 0 &&
    fusiones.length === 0;

  return { swing, trasvases, votosUnidades, escanosUnidades, anadidos, recoloreados, ocultos: [...edits.removed], fusiones, vacio };
}

/** Lo que cambian sus operaciones, en piezas para el resumen de la fila de la versión. */
function resumen(v: VersionEscenario): PiezaResumen[] {
  const o = opsDe(v);
  if (!o) return [];
  const piezas: PiezaResumen[] = [];
  const swing = Object.values(o.deltas).filter((pp) => pp !== 0).length;
  if (swing > 0) piezas.push({ clave: "paneles.escenarios.resumen.swing", params: { n: swing } });
  const trasvases = (o.transferencias ?? []).filter((tr) => tr.pct !== 0 && tr.desde !== tr.hacia).length;
  if (trasvases > 0) piezas.push({ clave: "paneles.escenarios.resumen.trasvase", params: { n: trasvases } });
  if (hasEdits(o.edits)) piezas.push({ clave: "paneles.escenarios.resumen.edits" });
  return piezas;
}

// ─── El reparto de una circunscripción con una regla ─────────────────────────

/**
 * El reparto de los escaños de una circunscripción con una regla, para el re-reparto de las que cambia
 * una reasignación (`reapportionarAfectadas`, `rereparto.ts`). La regla la pone quien lo pide.
 */
export function repartidor(method: ApportionMethod, umbralPct: number): Repartidor {
  return (votos, escanos, validos) => apportion(votos, escanos, validos, method, umbralPct);
}
