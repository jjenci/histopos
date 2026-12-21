/**
 * Las acciones electorales del escenario (generalización, fase 2, E18, ELL-15): swing, trasvases,
 * regla de reparto, ediciones de votos, escaños, participación y partidos, fusiones y los Bloques
 * aplicados como transformación global (ELL-107). Escriben en `ops.electoral` de una versión del
 * escenario; si aún no las tiene, las crean en la elección que se mira. Lo general (crear,
 * derivar, borrar versiones, editar indicadores) es del slice de versiones del núcleo
 * (`lib/store/versionsSlice.ts`).
 *
 * El store las compone con el resto (`lib/store/index.ts`): el registro no las importa, que el
 * registro no carga el store.
 */
import type { StateCreator } from "zustand";
import { conOperaciones, type VersionEscenario } from "@/lib/core/escenario";
import type { AppState } from "@/lib/store/types";
import type { ApportionMethod } from "./motor/apportion";
import { clasificacionAFusiones } from "./motor/bloqueTransform";
import { emptyEdits } from "./motor/edits";
import { conOpsElectorales } from "./motor/ops";
import type { OpsElectorales } from "./opsEscenario";
import { conParticipacion, type ParticipacionCampo } from "./escenario";
import { eleccionVistaDe } from "./eleccionVista";

export interface AccionesEscenarioElectoral {
  /** Aplica una clasificación como transformación global: vuelca sus grupos como fusiones en el
   *  escenario global activo (creándolo si no existe). */
  aplicarClasificacionGlobal: (clasifId: string) => void;

  setVersionDelta: (versionId: string, sigla: string, pp: number) => void;
  resetVersionDeltas: (versionId: string) => void;

  /** Añade un trasvase `desde`→`hacia` (% de votos del origen). */
  addVersionTransferencia: (versionId: string, desde: string, hacia: string, pct: number) => void;
  /** Ajusta el % de un trasvase por índice. */
  setVersionTransferenciaPct: (versionId: string, index: number, pct: number) => void;
  /** Elimina un trasvase por índice. */
  removeVersionTransferencia: (versionId: string, index: number) => void;
  /** Elimina todos los trasvases del escenario. */
  resetVersionTransferencias: (versionId: string) => void;
  setVersionMethod: (versionId: string, method: ApportionMethod) => void;
  setVersionUmbral: (versionId: string, umbralPct: number) => void;

  setVersionVoto: (versionId: string, codigo: string, sigla: string, votos: number) => void;
  deleteVersionVotoUnidad: (versionId: string, codigo: string, sigla: string) => void;
  setVersionEscanos: (versionId: string, codigo: string, escanos: number) => void;
  /** Override de un campo de participación de una unidad (censo/votantes/válidos/blancos/nulos). */
  setVersionParticipacion: (versionId: string, codigo: string, campo: ParticipacionCampo, valor: number) => void;
  /** Quita los overrides de participación de una unidad. */
  resetVersionParticipacion: (versionId: string, codigo: string) => void;
  addVersionPartido: (versionId: string, sigla: string, color: string) => void;
  editVersionPartidoColor: (versionId: string, sigla: string, color: string) => void;
  /** Renombra una sigla en todo el escenario (remap de claves). */
  renameVersionPartido: (versionId: string, oldSigla: string, newSigla: string) => void;
  /** Fija el nombre largo de una sigla (etiqueta). */
  setVersionPartidoNombre: (versionId: string, sigla: string, nombre: string) => void;
  removeVersionPartido: (versionId: string, sigla: string) => void;
  restoreVersionPartido: (versionId: string, sigla: string) => void;
  fusionarVersion: (versionId: string, sigla: string, color: string, miembros: string[]) => void;
  deshacerFusionVersion: (versionId: string, sigla: string) => void;
  resetVersionUnidad: (versionId: string, codigo: string) => void;
  /** Quita todas las ediciones de la versión: las electorales y las de indicadores (no los fijados). */
  resetVersionEdits: (versionId: string) => void;
}

type Cambio = (o: OpsElectorales) => OpsElectorales;

export const crearAccionesEscenarioElectoral: StateCreator<AppState, [], [], AccionesEscenarioElectoral> = (
  set,
  get,
) => {
  /** Cambia las operaciones electorales de una versión (creándolas en la elección que se mira). */
  const editar = (versionId: string, f: Cambio) =>
    set((s) => ({
      simVersions: s.simVersions.map((v) => (v.id === versionId ? conOpsElectorales(v, eleccionVistaDe(s), f) : v)),
    }));
  /** Igual, pero sin crearlas: deshacer algo en una versión sin operaciones no tiene nada que hacer. */
  const deshacer = (versionId: string, f: Cambio) =>
    set((s) => ({
      simVersions: s.simVersions.map((v) =>
        v.id === versionId && v.ops.electoral ? conOperaciones(v, "electoral", f(v.ops.electoral)) : v,
      ),
    }));

  return {
    aplicarClasificacionGlobal: (clasifId) => {
      const clasif = get().clasificaciones.find((c) => c.id === clasifId);
      if (!clasif) return;
      const fusiones = clasificacionAFusiones(clasif);
      let gid = get().activeGlobalVersionId;
      if (!gid || !get().simVersions.some((v) => v.id === gid)) {
        gid = get().createGlobalVersion(clasif.label);
      }
      const id = gid;
      set((s) => ({
        simVersions: s.simVersions.map(
          (v): VersionEscenario =>
            v.id !== id
              ? v
              : conOpsElectorales({ ...v, label: clasif.label }, eleccionVistaDe(s), (o) => ({
                  ...o,
                  // Reemplaza SOLO las fusiones (la clasificación define los grupos); conserva
                  // trasvases/swing manuales que el usuario haya añadido al escenario global.
                  edits: { ...o.edits, fusiones },
                })),
        ),
        activeGlobalVersionId: id,
      }));
    },

    // ── Swing, trasvases y regla de reparto ──────────────────────────────────

    setVersionDelta: (versionId, sigla, pp) => editar(versionId, (o) => ({ ...o, deltas: { ...o.deltas, [sigla]: pp } })),

    resetVersionDeltas: (versionId) => deshacer(versionId, (o) => ({ ...o, deltas: {} })),

    addVersionTransferencia: (versionId, desde, hacia, pct) =>
      editar(versionId, (o) => ({ ...o, transferencias: [...o.transferencias, { desde, hacia, pct }] })),

    setVersionTransferenciaPct: (versionId, index, pct) =>
      deshacer(versionId, (o) => ({
        ...o,
        transferencias: o.transferencias.map((t, i) => (i === index ? { ...t, pct: Math.max(0, Math.min(100, pct)) } : t)),
      })),

    removeVersionTransferencia: (versionId, index) =>
      deshacer(versionId, (o) => ({ ...o, transferencias: o.transferencias.filter((_, i) => i !== index) })),

    resetVersionTransferencias: (versionId) => deshacer(versionId, (o) => ({ ...o, transferencias: [] })),

    setVersionMethod: (versionId, method) => editar(versionId, (o) => ({ ...o, method })),

    setVersionUmbral: (versionId, umbralPct) => editar(versionId, (o) => ({ ...o, umbralPct })),

    // ── Ediciones ─────────────────────────────────────────────────────────────

    setVersionVoto: (versionId, codigo, sigla, votos) =>
      editar(versionId, (o) => ({
        ...o,
        edits: {
          ...o.edits,
          votos: { ...o.edits.votos, [codigo]: { ...(o.edits.votos[codigo] ?? {}), [sigla]: Math.max(0, votos) } },
        },
      })),

    deleteVersionVotoUnidad: (versionId, codigo, sigla) => get().setVersionVoto(versionId, codigo, sigla, 0),

    setVersionEscanos: (versionId, codigo, escanos) =>
      editar(versionId, (o) => ({
        ...o,
        edits: { ...o.edits, escanos: { ...o.edits.escanos, [codigo]: Math.max(0, Math.round(escanos)) } },
      })),

    setVersionParticipacion: (versionId, codigo, campo, valor) =>
      editar(versionId, (o) => ({ ...o, edits: conParticipacion(o.edits, codigo, campo, valor) })),

    resetVersionParticipacion: (versionId, codigo) =>
      deshacer(versionId, (o) => {
        const participacion = { ...o.edits.participacion };
        delete participacion[codigo];
        return { ...o, edits: { ...o.edits, participacion } };
      }),

    addVersionPartido: (versionId, sigla, color) =>
      editar(versionId, (o) => ({
        ...o,
        edits: {
          ...o.edits,
          // Merge para no perder el nombre largo si ya existía.
          partidos: { ...o.edits.partidos, [sigla]: { ...(o.edits.partidos[sigla] ?? {}), color } },
          removed: o.edits.removed.filter((x) => x !== sigla),
        },
      })),

    editVersionPartidoColor: (versionId, sigla, color) => get().addVersionPartido(versionId, sigla, color),

    setVersionPartidoNombre: (versionId, sigla, nombre) =>
      editar(versionId, (o) => ({
        ...o,
        edits: { ...o.edits, partidos: { ...o.edits.partidos, [sigla]: { ...(o.edits.partidos[sigla] ?? {}), nombre } } },
      })),

    // Renombra una sigla en TODO el escenario: registra el remap y reescribe las claves de los
    // ops existentes (votos, partidos, ocultos, fusiones, swing y trasvases) para que las
    // ediciones previas sigan apuntando al partido correcto.
    renameVersionPartido: (versionId, oldSigla, newSigla) => {
      if (!oldSigla || !newSigla || oldSigla === newSigla) return;
      editar(versionId, (o) => {
        const e = o.edits;
        const votos: Record<string, Record<string, number>> = {};
        for (const [cod, byS] of Object.entries(e.votos)) {
          const m: Record<string, number> = {};
          for (const [sg, val] of Object.entries(byS)) {
            const k = sg === oldSigla ? newSigla : sg;
            m[k] = (m[k] ?? 0) + val;
          }
          votos[cod] = m;
        }
        const partidos: Record<string, { color?: string; nombre?: string }> = {};
        for (const [sg, info] of Object.entries(e.partidos)) {
          const k = sg === oldSigla ? newSigla : sg;
          partidos[k] = { ...partidos[k], ...info };
        }
        const removed = e.removed.map((x) => (x === oldSigla ? newSigla : x));
        const fusiones = e.fusiones.map((f) => ({
          ...f,
          sigla: f.sigla === oldSigla ? newSigla : f.sigla,
          miembros: f.miembros.map((m) => (m === oldSigla ? newSigla : m)),
        }));
        const deltas: OpsElectorales["deltas"] = {};
        for (const [sg, pp] of Object.entries(o.deltas)) deltas[sg === oldSigla ? newSigla : sg] = pp;
        const transferencias = o.transferencias.map((t) => ({
          desde: t.desde === oldSigla ? newSigla : t.desde,
          hacia: t.hacia === oldSigla ? newSigla : t.hacia,
          pct: t.pct,
        }));
        return {
          ...o,
          deltas,
          transferencias,
          edits: { ...e, renames: { ...e.renames, [oldSigla]: newSigla }, votos, partidos, removed, fusiones },
        };
      });
    },

    removeVersionPartido: (versionId, sigla) =>
      editar(versionId, (o) => ({
        ...o,
        edits: { ...o.edits, removed: o.edits.removed.includes(sigla) ? o.edits.removed : [...o.edits.removed, sigla] },
      })),

    restoreVersionPartido: (versionId, sigla) =>
      deshacer(versionId, (o) => ({ ...o, edits: { ...o.edits, removed: o.edits.removed.filter((x) => x !== sigla) } })),

    fusionarVersion: (versionId, sigla, color, miembros) =>
      editar(versionId, (o) => {
        const limpio = o.edits.fusiones
          .filter((f) => f.sigla !== sigla)
          .map((f) => ({ ...f, miembros: f.miembros.filter((m) => !miembros.includes(m)) }))
          .filter((f) => f.miembros.length > 0);
        return { ...o, edits: { ...o.edits, fusiones: [...limpio, { sigla, color, miembros }] } };
      }),

    deshacerFusionVersion: (versionId, sigla) =>
      deshacer(versionId, (o) => ({ ...o, edits: { ...o.edits, fusiones: o.edits.fusiones.filter((f) => f.sigla !== sigla) } })),

    resetVersionUnidad: (versionId, codigo) =>
      deshacer(versionId, (o) => {
        const votos = { ...o.edits.votos };
        const escanos = { ...o.edits.escanos };
        delete votos[codigo];
        delete escanos[codigo];
        return { ...o, edits: { ...o.edits, votos, escanos } };
      }),

    resetVersionEdits: (versionId) =>
      set((s) => ({
        simVersions: s.simVersions.map((v): VersionEscenario => {
          if (v.id !== versionId) return v;
          const sinEdits = v.ops.electoral ? conOperaciones(v, "electoral", { ...v.ops.electoral, edits: emptyEdits() }) : v;
          // Los overrides de indicador son ediciones como las demás; los FIJADOS no (son la
          // elección de modelo del usuario, no un dato editado).
          return { ...sinEdits, indicadores: {}, derivados: {} };
        }),
      })),
  };
};
