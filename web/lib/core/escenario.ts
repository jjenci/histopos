// ─────────────────────────────────────────────────────────────────────────────
// El escenario del núcleo (generalización, fase 2, E18): una VERSIÓN de los datos con
// las ediciones del usuario encima de lo observado.
//
// El núcleo solo sabe de lo general: el nombre, el alcance, sobre qué se construye
// (`base`: los datos reales u otro escenario, ELL-14) y las ediciones de indicadores
// por ubicación con lo que el solver de relaciones derivó y lo que el usuario fijó.
// Las operaciones propias de un dominio (con una elección: swing, trasvases, reparto y
// ediciones de votos) viajan en `ops`, bajo la clave del dominio, y las declara el
// dominio ampliando `OperacionesDeDominio` con `declare module` (ELL-15). El núcleo no
// las lee: lo que necesita de ellas (la procedencia de un valor) se lo dice el dominio
// con su `OperacionesEscenario`, que el registro instala en el catálogo.
//
// No importa nada de `lib/dominios/` (docs/nucleo.md § 8).
// ─────────────────────────────────────────────────────────────────────────────

import type { ClaveI18n } from "@/lib/i18n";
import type { IdDominio } from "./medida";
import type { CampoKey, Derivado } from "./relaciones";
import type { Origen } from "./types";

/** Un escenario por su id; `"real"` es la identidad: los datos sin tocar. */
export type VersionId = "real" | string;

/**
 * A qué alcanza un escenario. Lo general (las ediciones de indicadores) no depende de lo que
 * se mire; el alcance acota solo las operaciones de los dominios (ELL-16):
 * - `local`: las de un dominio valen en el contexto en que se hicieron (con una elección, solo
 *   en ella: cambiar de elección las vacía y conserva lo demás, ELL-17).
 * - `global`: valen en todos (con una elección, en todas; los Bloques aplicados son un global).
 */
export type AlcanceEscenario = "local" | "global";

/** Sobre qué se construye un escenario: los datos reales u otro escenario (su padre). */
export type BaseEscenario = { kind: "real" } | { kind: "escenario"; parentId: VersionId };

/**
 * Las operaciones de cada dominio, por su id. Vacía en el núcleo: la amplía cada dominio con
 * `declare module "@/lib/core/escenario"` (el electoral, `electoral: OpsElectorales`).
 */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type -- la amplía cada dominio con declare module
export interface OperacionesDeDominio {}

export interface VersionEscenario {
  id: string;
  label: string;
  ambito: AlcanceEscenario;
  base: BaseEscenario;
  /**
   * Ediciones de indicadores por ubicación: `indicadores[codigo][clave] = valor`, con la clave
   * pelada (todos los periodos) o `cod@periodo` (uno solo; `lib/core/overrides.ts`).
   */
  indicadores: Record<string, Record<string, number>>;
  /** Campos PRINCIPALES (`CampoKey`): el solver no puede moverlos al recalcular. */
  fijados: CampoKey[];
  /**
   * Campos que el solver movió, por ubicación → procedencia «derivada». Guarda el `Derivado`
   * COMPLETO (relación, operandos y constante): sin eso la interfaz solo podría adivinar qué
   * fórmula produjo el número.
   */
  derivados: Record<string, Derivado[]>;
  /** Las operaciones de los dominios, por id; un dominio sin ninguna no tiene clave. */
  ops: Partial<OperacionesDeDominio>;
}

/** Una pieza del resumen de una versión en su fila: una clave y sus parámetros («swing en 2»). */
export interface PiezaResumen {
  clave: ClaveI18n;
  params?: Readonly<Record<string, string | number>>;
}

/**
 * Lo que el núcleo necesita saber de las operaciones de un dominio para contar de dónde viene un
 * valor (`lib/core/origen.ts`, `lib/core/linaje.ts`) y qué cambia una versión (el diff y el
 * resumen del panel Escenarios). Lo aporta el dominio (`Dominio.escenario`) y el registro lo
 * instala en el catálogo (`CatalogoMedidas.operacionesEscenario`).
 */
export interface OperacionesEscenario {
  /** El id del dominio: la clave de sus operaciones en `VersionEscenario.ops`. */
  dominio: IdDominio;
  /**
   * La procedencia que dejan SUS operaciones de la versión (no las de su cadena) en un
   * territorio: `real` si no lo tocan, `transformado` si lo mueven por una operación general
   * (con una elección, un swing o un trasvase) o `edit` si lo editan.
   */
  origenDeTerritorio(v: VersionEscenario, codigo: string): Origen;
  /**
   * ¿Editó el usuario este campo de la ubicación por el canal de sus operaciones? `null` si el
   * campo no se guarda ahí (no es suyo).
   */
  campoEditado?(v: VersionEscenario, codigo: string, campo: CampoKey): boolean | null;
  /** ¿Sus operaciones de la versión no cambian ningún valor? Sin ella, no cambian nada. */
  sinCambios?(v: VersionEscenario): boolean;
  /** Lo que cambian sus operaciones de la versión, en piezas para el resumen de su fila. */
  resumen?(v: VersionEscenario): readonly PiezaResumen[];
  /**
   * El rótulo de la procedencia `transformado` cuando la deja este dominio (con una elección,
   * «Swing»): lo que su operación general le hace a un territorio. Sin él, el genérico del núcleo
   * (`rotuloDeOrigen`, `lib/core/origen.ts`).
   */
  rotuloTransformado?: ClaveI18n;
  /**
   * Sus operaciones tal y como llegan de un escenario guardado (`VersionEscenario.ops[dominio]`,
   * JSON de la BD), saneadas; `null` si no se pueden usar. Sin ella, las suyas no se leen.
   */
  sanearOps?(raw: unknown): unknown;
}

/** Tope de profundidad de la cadena de derivación (además del corte por ciclos). */
export const MAX_DERIVATION_DEPTH = 16;

/** ¿Es el escenario identidad (Real, sin operaciones)? */
export function esReal(id: string): boolean {
  return id === "real";
}

/** El padre de una versión derivada (`null` si se construye sobre los datos reales). */
export function padreDe(v: Pick<VersionEscenario, "base">): string | null {
  return v.base.kind === "escenario" && v.base.parentId !== "real" ? v.base.parentId : null;
}

/** Una versión sin ediciones ni operaciones. */
export function versionNueva(
  id: string,
  label: string,
  ambito: AlcanceEscenario = "local",
  base: BaseEscenario = { kind: "real" },
): VersionEscenario {
  return { id, label, ambito, base, indicadores: {}, fijados: [], derivados: {}, ops: {} };
}

/** ¿Lleva la versión algo general: ediciones de indicadores, derivados o campos fijados? */
export function tieneEdicionesGenerales(v: VersionEscenario): boolean {
  return Object.keys(v.indicadores).length > 0 || Object.keys(v.derivados).length > 0 || v.fijados.length > 0;
}

/**
 * La versión con las operaciones de un dominio puestas (o quitadas, con `undefined`). La misma
 * versión si no cambia nada.
 */
export function conOperaciones<K extends keyof OperacionesDeDominio>(
  v: VersionEscenario,
  dominio: K,
  ops: OperacionesDeDominio[K] | undefined,
): VersionEscenario {
  if (ops === undefined) {
    if (!(dominio in v.ops)) return v;
    const resto = { ...v.ops };
    delete resto[dominio];
    return { ...v, ops: resto };
  }
  return { ...v, ops: { ...v.ops, [dominio]: ops } };
}

// ─── Cambiar el contexto de un dominio (ELL-17) ─────────────────────────────

/**
 * Las versiones tras cambiar el contexto en que valen las operaciones de un dominio (con una
 * elección, la elección: `setTiempo`, `lib/store/tiempoSlice.ts`). El alcance `local` acota solo esas operaciones
 * (ELL-16): cada local pierde las de `dominio` y conserva lo demás —las ediciones de
 * indicadores, los derivados, los fijados y las operaciones de otros dominios—, que no dependen
 * de ese contexto. Una local que se queda sin nada se borra; una global se queda entera. Una
 * versión que derivaba de otra que se borra pasa a colgar del primer antepasado que queda (o de
 * los datos reales). La activa sigue si se queda; si no, vuelve a «Real».
 */
export function trasCambiarContexto(
  versiones: readonly VersionEscenario[],
  activa: VersionId,
  dominio: keyof OperacionesDeDominio,
): { simVersions: VersionEscenario[]; activeVersionId: VersionId } {
  const sinOps = versiones.map((v) => (v.ambito === "global" ? v : conOperaciones(v, dominio, undefined)));
  const quedan = new Set(
    sinOps
      .filter((v) => v.ambito === "global" || tieneEdicionesGenerales(v) || Object.keys(v.ops).length > 0)
      .map((v) => v.id),
  );
  const porId = new Map(versiones.map((v) => [v.id, v] as const));
  /** El primer antepasado que se queda, o `null` (los datos reales). */
  const antepasadoQueQueda = (v: VersionEscenario): string | null => {
    const vistos = new Set<string>([v.id]);
    for (let p = padreDe(v); p !== null && !vistos.has(p); ) {
      if (quedan.has(p)) return p;
      vistos.add(p);
      const padre = porId.get(p);
      p = padre ? padreDe(padre) : null;
    }
    return null;
  };
  const simVersions = sinOps
    .filter((v) => quedan.has(v.id))
    .map((v): VersionEscenario => {
      const padre = padreDe(v);
      if (padre === null || quedan.has(padre)) return v;
      const nuevo = antepasadoQueQueda(v);
      return { ...v, base: nuevo === null ? { kind: "real" } : { kind: "escenario", parentId: nuevo } };
    });
  return { simVersions, activeVersionId: activa !== "real" && quedan.has(activa) ? activa : "real" };
}

// ─── Saneado de lo guardado ──────────────────────────────────────────────────

/** `indicadores` venido de BD o del navegador: solo mapas de números finitos por ubicación. */
function sanearIndicadores(raw: unknown): Record<string, Record<string, number>> {
  if (!raw || typeof raw !== "object") return {};
  const out: Record<string, Record<string, number>> = {};
  for (const [codigo, campos] of Object.entries(raw as Record<string, unknown>)) {
    if (!campos || typeof campos !== "object") continue;
    const limpio: Record<string, number> = {};
    for (const [k, v] of Object.entries(campos as Record<string, unknown>)) {
      if (typeof v === "number" && Number.isFinite(v)) limpio[k] = v;
    }
    if (Object.keys(limpio).length > 0) out[codigo] = limpio;
  }
  return out;
}

/** `derivados` venido de BD: por ubicación, los `Derivado` completos; lo que no lo es se tira. */
function sanearDerivados(raw: unknown): Record<string, Derivado[]> {
  if (!raw || typeof raw !== "object") return {};
  const out: Record<string, Derivado[]> = {};
  for (const [codigo, campos] of Object.entries(raw as Record<string, unknown>)) {
    if (!Array.isArray(campos)) continue;
    const limpio: Derivado[] = [];
    for (const c of campos) {
      if (c && typeof c === "object" && typeof (c as Derivado).campo === "string") {
        const d = c as Derivado;
        limpio.push({
          campo: d.campo,
          valor: typeof d.valor === "number" ? d.valor : NaN,
          relacion: typeof d.relacion === "string" ? d.relacion : "",
          operandos: d.operandos && typeof d.operandos === "object" ? { ...d.operandos } : {},
          k: typeof d.k === "number" ? d.k : NaN,
          ...(typeof d.periodo === "string" ? { periodo: d.periodo } : {}),
        });
      }
    }
    if (limpio.length > 0) out[codigo] = limpio;
  }
  return out;
}

/** Lo general de una versión guardada; lo que falta o no tiene forma, vacío. */
export function sanearEdicionesGenerales(raw: {
  indicadores?: unknown;
  fijados?: unknown;
  derivados?: unknown;
}): Pick<VersionEscenario, "indicadores" | "fijados" | "derivados"> {
  return {
    indicadores: sanearIndicadores(raw.indicadores),
    fijados: Array.isArray(raw.fijados) ? raw.fijados.filter((c): c is string => typeof c === "string") : [],
    derivados: sanearDerivados(raw.derivados),
  };
}

/** La base guardada: la de un escenario padre si la trae bien formada; si no, los datos reales. */
export function sanearBase(raw: unknown): BaseEscenario {
  const b = raw as { kind?: unknown; parentId?: unknown } | null | undefined;
  return b?.kind === "escenario" && typeof b.parentId === "string"
    ? { kind: "escenario", parentId: b.parentId }
    : { kind: "real" };
}

/**
 * Una versión de un escenario guardado (`WorkspacePayload.simulaciones`, la misma forma que en
 * memoria), saneada; `null` si no tiene id y nombre. Conserva el `id`: al aplicar un workspace las
 * versiones se reemplazan en bloque, así el árbol de derivación (`base.parentId`) y los ids activos
 * sobreviven. Las operaciones de cada dominio las sanea su dominio (`operaciones`, las de los
 * encendidos: `CatalogoMedidas.operacionesEscenario`); las de un dominio que no está, o que no las
 * sabe leer, se quedan fuera.
 */
export function sanearVersion(
  raw: unknown,
  operaciones: readonly OperacionesEscenario[],
): VersionEscenario | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Partial<Record<keyof VersionEscenario, unknown>>;
  if (typeof r.id !== "string" || typeof r.label !== "string") return null;
  const crudas = r.ops && typeof r.ops === "object" ? (r.ops as Record<string, unknown>) : {};
  const ops: Record<string, unknown> = {};
  for (const o of operaciones) {
    if (crudas[o.dominio] === undefined) continue;
    const limpias = o.sanearOps?.(crudas[o.dominio]);
    if (limpias !== null && limpias !== undefined) ops[o.dominio] = limpias;
  }
  return {
    id: r.id,
    label: r.label,
    ambito: r.ambito === "global" ? "global" : "local",
    base: sanearBase(r.base),
    ...sanearEdicionesGenerales(r),
    ops: ops as Partial<OperacionesDeDominio>,
  };
}
