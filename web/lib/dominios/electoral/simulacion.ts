/**
 * LA SIMULACIÓN COMO OPERACIÓN DEL ESCENARIO (generalización, fase 5, P7b): lo que un escenario
 * electoral —ediciones de votos, escaños y participación, partidos ocultos, renombrados o fusionados,
 * trasvases, swing, método y barrera, heredados por la cadena de versiones— le hace a lo que se mira,
 * calculado con el motor de la regla como dato (`motor/simular.ts`: `simularConRegla` reparte las
 * circunscripciones, `simularVotos` transforma el voto de lo que no reparte). Sustituye a
 * `resolveScenario` / `resolveScenarioVotos` / `baselineDeEdicion` (`motor/resolveScenario.ts`).
 *
 * El módulo la registra en el resolvedor general de escenarios (`useEscenarioResuelto`) como una
 * operación (`OperacionSimulacion`, que hace `operacionSimulacion` para la versión activa y su cadena):
 * de ahí la leen todos los lectores, cada uno con su método —las filas de las circunscripciones con su
 * reparto (`sobreCircunscripciones`), las de cualquier otro nivel con su voto (`sobreFilas`) y la base
 * del Editor, Reparto y Pactos (`baseDeEdicion`)—, así que todos miran la misma simulación.
 *
 * La base es la del resultado que ya pide el cliente para pintar (las filas de las circunscripciones de
 * `/api/datos`, `baseDeFilas`), no una petición aparte. Mismo orden que hoy en cada versión de la
 * cadena, de la más lejana a la propia: ediciones → trasvases → swing; la regla, la del escenario propio.
 * Por partido o por candidatura lo decide `conservar.ts` (`modoSimulacion`, hoy por partido).
 *
 * Lo que es del territorio (las reasignaciones: la base ajustada y el re-reparto en «Real» de las
 * circunscripciones que cambian, `simulacionAjustada`) es el re-reparto (`rereparto.ts`, fase 5, P7c). Puro.
 */
import { MAX_DERIVATION_DEPTH, padreDe } from "@/lib/core/escenario";
import type { Fila } from "@/lib/core/fila";
import type { Hierarchy } from "@/lib/core/hierarchy";
import { marcaReasignacion, type Afectados } from "@/lib/core/reasignacion";
import type { CircunscripcionBase, Participacion, Partido, VotosPartido } from "@/lib/types";
import { modoSimulacion } from "./conservar";
import { repartidor, type SimVersion } from "./escenario";
import { DEFAULT_METHOD } from "./motor/apportion";
import { effectivePartidos, participacionLeida, type ParticipacionEdit } from "./motor/edits";
import { opsEfectivas } from "./motor/ops";
import { reglaElegida, simularConRegla, simularVotos, type CircunscripcionSimulable, type OpsSimulacion } from "./motor/simular";
import { BARRERA_POR_DEFECTO } from "./reglas";
import { reapportionarAfectadas } from "./rereparto";
import { conBloqueElectoral, resultadoDe, type BloqueElectoral } from "./tipos";

/**
 * Una fila tras resolver el escenario: la misma si no había nada que resolver en ella, o con el
 * bloque electoral que le da su circunscripción.
 */
export type Resuelta<T extends Fila> = T;

/**
 * Umbral con el que se re-reparten en «Real» las circunscripciones que una reasignación cambia: el
 * mismo por defecto que reciben los escenarios nuevos (`BARRERA_POR_DEFECTO`), con D'Hondt
 * (`DEFAULT_METHOD`). Es la regla de hoy y se queda como está (fase 5, P7c): no sale de la regla de la
 * elección, que en «Real» no se aplica.
 */
export const UMBRAL_REAL = BARRERA_POR_DEFECTO;

// ─── La cadena ───────────────────────────────────────────────────────────────

/**
 * La cadena de derivación de `version`: la más lejana primero y la propia al final. Corta al cerrar un
 * ciclo o al superar `MAX_DERIVATION_DEPTH`, como siempre (`resolveScenario`): el padre de cada una se
 * busca entre las ya vistas, sin contar la propia.
 */
export function cadenaDe(version: SimVersion, versionsById: ReadonlyMap<string, SimVersion>): SimVersion[] {
  const cadena = [version];
  let vistas = new Set<string>();
  let actual = version;
  for (;;) {
    if (vistas.size >= MAX_DERIVATION_DEPTH) break;
    const id = padreDe(actual);
    if (id === null || vistas.has(id)) break;
    const padre = versionsById.get(id);
    if (!padre) break;
    vistas = new Set(vistas).add(actual.id);
    cadena.unshift(padre);
    actual = padre;
  }
  return cadena;
}

/** Las operaciones de cada versión de la cadena para el motor; la última lleva la regla elegida en el escenario. */
function opsDeLaCadena(cadena: readonly SimVersion[]): OpsSimulacion[] {
  return cadena.map((v, i) => {
    const o = opsEfectivas(v);
    return {
      edits: o.edits,
      transferencias: o.transferencias,
      deltas: o.deltas,
      // La barrera se mide en cada circunscripción y sobre los válidos, como hoy: el cliente no recibe
      // la base de la barrera de la elección (ELL-42 queda en el motor).
      ...(i === cadena.length - 1 ? { regla: reglaElegida(o.method, o.umbralPct, null) } : {}),
    };
  });
}

/** Los partidos tras las ediciones estructurales de toda la cadena (renombrados, ocultos, altas, fusiones). */
function partidosDeLaCadena(cadena: readonly SimVersion[], partidos: Partido[]): Partido[] {
  return cadena.reduce((ps, v) => effectivePartidos(ps, opsEfectivas(v).edits), partidos);
}

/** La participación editada de una unidad a lo largo de la cadena (la de la propia, encima). */
function participacionDeLaCadena(cadena: readonly SimVersion[], clave: string): ParticipacionEdit {
  let out: ParticipacionEdit = {};
  for (const v of cadena) out = { ...out, ...participacionLeida(opsEfectivas(v).edits.participacion[clave]) };
  return out;
}

const simulables = (circs: readonly CircunscripcionBase[]): CircunscripcionSimulable[] =>
  circs.map((c) => ({
    clave: c.clave,
    magnitud: c.escanos,
    validos: c.votos_validos,
    votos: c.votos_por_partido,
    censo: c.censo,
    votantes: c.votantes,
    blancos: c.blancos,
    nulos: c.nulos,
  }));

/** El color de cada sigla: el de las filas y, encima, el de los partidos de la cadena. */
function coloresDe(filas: readonly BloqueElectoral[], partidos: readonly Partido[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const it of filas) for (const p of it.partidos) out.set(p.sigla, p.color);
  for (const p of partidos) out.set(p.sigla, p.color);
  return out;
}

/** Los bloques electorales de unas filas, en su orden (las que no lo traen, fuera). */
function bloquesDe(filas: readonly Fila[]): BloqueElectoral[] {
  const out: BloqueElectoral[] = [];
  for (const f of filas) {
    const b = resultadoDe(f);
    if (b) out.push(b);
  }
  return out;
}

// ─── La base ─────────────────────────────────────────────────────────────────

/**
 * LA BASE DE LA SIMULACIÓN desde las filas de las circunscripciones (las de `/api/datos` que ya tiene el
 * cliente para pintar): sus votos por partido (en el orden de la fila), magnitud y participación, y los
 * partidos de la elección (sigla y color, por sigla). Las mismas cifras que daba `/api/simulador-baseline`
 * (comprobado en las 10 generales). Una fila sin bloque (una virtual) no es circunscripción: la añade
 * `circunscripcionesVirtuales`. Pura.
 */
export function baseDeFilas(filas: readonly Fila[]): { circunscripciones: CircunscripcionBase[]; partidos: Partido[] } {
  const circunscripciones: CircunscripcionBase[] = [];
  const colores = new Map<string, string>();
  for (const f of filas) {
    const b = resultadoDe(f);
    if (!b) continue;
    const votos: Record<string, number> = {};
    for (const p of b.partidos) {
      votos[p.sigla] = (votos[p.sigla] ?? 0) + p.votos;
      if (!colores.has(p.sigla)) colores.set(p.sigla, p.color);
    }
    const x = b.participacion;
    circunscripciones.push({
      ...(f.entidad_id != null ? { entidad_id: f.entidad_id } : {}),
      clave: f.clave,
      nombre: f.nombre,
      escanos: b.escanos_circunscripcion ?? 0,
      votos_validos: x?.validos ?? 0,
      censo: x?.censo ?? undefined,
      votantes: x?.votantes ?? undefined,
      blancos: x?.blancos ?? undefined,
      nulos: x?.nulos ?? undefined,
      votos_por_partido: votos,
    });
  }
  const partidos = [...colores].map(([sigla, color]) => ({ sigla, color })).sort((a, b) => a.sigla.localeCompare(b.sigla));
  return { circunscripciones, partidos };
}

// ─── Lo que ve cada lector ───────────────────────────────────────────────────

/**
 * Las filas de las circunscripciones bajo el escenario: el voto de toda la cadena y los escaños
 * repartidos con la regla del escenario. Una fila sin circunscripción en la base sale tal cual; una
 * sin bloque (una virtual) sale con el que le da su circunscripción.
 */
function sobreCircunscripciones<T extends Fila>(
  cadena: readonly SimVersion[],
  ops: readonly OpsSimulacion[],
  circs: readonly CircunscripcionBase[],
  filas: T[],
  partidos: Partido[],
): Resuelta<T>[] {
  const r = simularConRegla({ regla: null, circunscripciones: simulables(circs), partidoDe: {} }, ops, modoSimulacion());
  const colorBy = coloresDe(bloquesDe(filas), partidosDeLaCadena(cadena, partidos));
  return filas.map((it): Resuelta<T> => {
    const c = r.circunscripciones[it.clave];
    if (!c) return it; // sin base de simulación → deja el real
    const real = resultadoDe(it)?.participacion ?? null;
    const reparto = r.porCircunscripcion[it.clave] ?? {};
    const validos = c.validos;
    const partidosOut: VotosPartido[] = Object.entries(c.votos)
      .map(([sigla, v]) => ({
        sigla,
        color: colorBy.get(sigla) ?? "#888",
        votos: Math.round(v),
        pct: validos > 0 ? v / validos : 0,
        escanos: reparto[sigla] ?? 0,
      }))
      .filter((p) => p.votos > 0 || p.escanos > 0)
      .sort((a, b) => b.votos - a.votos);
    // Participación efectiva (con lo editado); si la base no la trae, la real de la fila.
    const participacion: Participacion | null =
      c.censo != null || c.votantes != null
        ? {
            censo: c.censo ?? real?.censo ?? 0,
            votantes: c.votantes ?? real?.votantes ?? 0,
            validos,
            blancos: c.blancos ?? real?.blancos ?? 0,
            nulos: c.nulos ?? real?.nulos ?? 0,
            pct: c.censo && c.censo > 0 ? (c.votantes ?? 0) / c.censo : (real?.pct ?? 0),
          }
        : real;
    return conBloqueElectoral(it, { ...resultadoDe(it), partidos: partidosOut, ganador: partidosOut[0] ?? null, participacion, escanos_circunscripcion: c.magnitud ?? 0 });
  });
}

/**
 * Las filas de un nivel que no reparte (municipios, secciones, el desglose, los miembros sueltos): el
 * voto de toda la cadena (ediciones de partido, trasvases y swing) sin escaños. Las ediciones por unidad
 * van por la clave: las hechas sobre una circunscripción no casan con estas filas y las hechas sobre la
 * propia unidad (el Inspector edita su participación) sí. Una fila sin bloque sale tal cual.
 */
function sobreFilas<T extends Fila>(cadena: readonly SimVersion[], ops: readonly OpsSimulacion[], items: T[], partidos: Partido[]): T[] {
  const conVoto = items.filter((it) => resultadoDe(it) !== null);
  const pseudo: CircunscripcionSimulable[] = conVoto.map((f) => {
    const it = resultadoDe(f)!;
    const votos: Record<string, number> = {};
    for (const p of it.partidos) votos[p.sigla] = p.votos;
    const suma = it.partidos.reduce((s, p) => s + p.votos, 0);
    return {
      clave: f.clave,
      magnitud: 0,
      validos: it.participacion?.validos ?? suma,
      votos,
      censo: it.participacion?.censo,
      votantes: it.participacion?.votantes,
      blancos: it.participacion?.blancos,
      nulos: it.participacion?.nulos,
    };
  });
  const voto = simularVotos(pseudo, ops);
  const colorBy = coloresDe(bloquesDe(conVoto), partidosDeLaCadena(cadena, partidos));
  return items.map((f) => {
    const it = resultadoDe(f);
    const c = it ? voto[f.clave] : undefined;
    if (!c || !it) return f;
    const validos = c.validos;
    const partidosOut: VotosPartido[] = Object.entries(c.votos)
      .map(([sigla, v]) => ({ sigla, color: colorBy.get(sigla) ?? "#888", votos: Math.round(v), pct: validos > 0 ? v / validos : 0, escanos: 0 }))
      .filter((p) => p.votos > 0)
      .sort((a, b) => b.votos - a.votos);
    // El voto conserva el total: la participación real vale salvo lo editado en ESTA unidad (censo,
    // votantes, blancos, nulos), y `validos` sale de la cadena. Los blancos, de lo editado y no del motor,
    // que los deriva como válidos − Σvotos (no coincide si la fila no trae todos los partidos).
    let participacion: Participacion | null = null;
    if (it.participacion) {
      const ed = participacionDeLaCadena(cadena, f.clave);
      participacion = { ...it.participacion, ...ed, validos };
      // La participación (%) no se guarda: se recompone si se movió alguna de sus bases.
      if ((ed.censo != null || ed.votantes != null) && participacion.censo > 0) {
        participacion.pct = participacion.votantes / participacion.censo;
      }
    }
    return conBloqueElectoral(f, { ...it, partidos: partidosOut, ganador: partidosOut[0] ?? null, participacion });
  });
}

/**
 * La base de la que parten Editar, Reparto y Pactos: las circunscripciones con las EDICIONES del escenario
 * sobre el voto que deja su cadena de padres (ediciones, trasvases y swing de cada uno), sin el trasvase
 * ni el swing propios (los aplica quien reparte), y los partidos de toda la cadena. El Editor escribe
 * valores absolutos sobre lo que enseña.
 */
function baseDeEdicion(
  cadena: readonly SimVersion[],
  ops: readonly OpsSimulacion[],
  circs: CircunscripcionBase[],
  partidos: Partido[],
): { circunscripciones: CircunscripcionBase[]; partidos: Partido[] } {
  const propias: OpsSimulacion = { edits: ops.at(-1)!.edits };
  const voto = simularVotos(simulables(circs), [...ops.slice(0, -1), propias]);
  return {
    circunscripciones: circs.map((c) => {
      const v = voto[c.clave]!;
      return {
        ...c,
        escanos: v.magnitud ?? c.escanos,
        votos_validos: v.validos,
        votos_por_partido: v.votos,
        censo: v.censo ?? undefined,
        votantes: v.votantes ?? undefined,
        blancos: v.blancos ?? undefined,
        nulos: v.nulos ?? undefined,
      };
    }),
    partidos: partidosDeLaCadena(cadena, partidos),
  };
}

// ─── La operación ────────────────────────────────────────────────────────────

/**
 * La simulación de una versión del escenario (y su cadena), lista para cada lector. La registra el módulo
 * en el resolvedor general (`useEscenarioEfectivo` → `useEscenarioResuelto`); `null` = no hay simulación
 * que resolver (Real, fuera de una elección): los lectores se quedan con el dato real.
 */
export interface OperacionSimulacion {
  /** La versión que se resuelve y el índice de la cadena (para quien aún los pide). */
  readonly version: SimVersion;
  readonly versionsById: ReadonlyMap<string, SimVersion>;
  /** Las filas de un nivel que no reparte, con el voto simulado (`partidos`: los de la elección, para los colores). */
  sobreFilas<T extends Fila>(filas: T[], partidos: Partido[]): T[];
  /** Las filas de las circunscripciones con el voto simulado y el reparto, sobre la base `circs`. */
  sobreCircunscripciones<T extends Fila>(circs: readonly CircunscripcionBase[], filas: T[], partidos: Partido[]): Resuelta<T>[];
  /** La base de Editar, Reparto y Pactos (ver `baseDeEdicion`). */
  baseDeEdicion(circs: CircunscripcionBase[], partidos: Partido[]): { circunscripciones: CircunscripcionBase[]; partidos: Partido[] };
}

/** La operación de `version` (con su cadena en `versionsById`); `null` sin versión. Pura: memorícela quien la pida. */
export function operacionSimulacion(
  version: SimVersion | null,
  versionsById: ReadonlyMap<string, SimVersion>,
): OperacionSimulacion | null {
  if (!version) return null;
  const cadena = cadenaDe(version, versionsById);
  const ops = opsDeLaCadena(cadena);
  return {
    version,
    versionsById,
    sobreFilas: (filas, partidos) => sobreFilas(cadena, ops, filas, partidos),
    sobreCircunscripciones: (circs, filas, partidos) => sobreCircunscripciones(cadena, ops, circs, filas, partidos),
    baseDeEdicion: (circs, partidos) => baseDeEdicion(cadena, ops, circs, partidos),
  };
}

/** `sobreFilas` de la operación, o las filas tal cual sin ella. */
export function filasSimuladas<T extends Fila>(op: OperacionSimulacion | null, filas: T[], partidos: Partido[]): T[] {
  return op ? op.sobreFilas(filas, partidos) : filas;
}

// ─── Con las reasignaciones (el re-reparto de lo que cambia el territorio) ───

/**
 * ¿Hay algo que ajustar en la base por las reasignaciones? Circunscripciones (las unidades de `nivel`)
 * afectadas (como origen, destino o ancestro de un movimiento), circunscripciones virtuales vivas o piezas
 * movidas por debajo de las hijas de las circunscripciones (las secciones de España). Las dos últimas ya
 * tocan circunscripciones en `porNivel` cuando cruzan, pero se piden explícitas: son las que esta capa trata,
 * y no deben depender de un detalle del índice. Sin nivel (la jerarquía aún no ha llegado), nada.
 */
export function baseAfectada(afectados: Afectados, hierarchy: Hierarchy, nivel: string | null): boolean {
  if (nivel === null) return false;
  const hijas = hierarchy.childLevel(nivel);
  return (
    (afectados.porNivel.get(nivel)?.size ?? 0) > 0 ||
    afectados.virtualesVivas.some((v) => v.nivel === nivel) ||
    (hijas !== null && afectados.movimientos.some((m) => hierarchy.esDescendiente(m.r.hijo.nivel, hijas)))
  );
}

/**
 * La simulación sobre la base AJUSTADA por las reasignaciones y, en «Real» (`op === null`), el re-reparto
 * de las circunscripciones `cambiadas` (`reapportionarAfectadas`, con D'Hondt y `UMBRAL_REAL`): solo las
 * que cambiaron de verdad. Con simulación, la operación ya reparte sobre la base ajustada; a las cambiadas
 * solo se les pone la marca `reasignacion`. Una virtual sale si `filas` trae su fila y se resuelve contra
 * su circunscripción inyectada. Sin cambiadas ni simulación, las mismas filas (la misma referencia).
 * `nivel`, el de las circunscripciones (el de sus marcas).
 */
export function simulacionAjustada<T extends Fila>(
  op: OperacionSimulacion | null,
  circs: CircunscripcionBase[],
  filas: T[],
  partidos: Partido[],
  afectados: Afectados,
  cambiadas: ReadonlySet<string>,
  nivel: string,
): Resuelta<T>[] {
  const items = op ? op.sobreCircunscripciones(circs, filas, partidos) : filas;
  if (cambiadas.size === 0) return items;
  if (!op) {
    return reapportionarAfectadas(items, circs, new Set(cambiadas), repartidor(DEFAULT_METHOD, UMBRAL_REAL), nivel, afectados);
  }
  return items.map((it) => {
    if (!cambiadas.has(it.clave)) return it;
    return { ...it, reasignacion: marcaReasignacion(afectados, { nivel, codigo: it.clave }) };
  });
}
