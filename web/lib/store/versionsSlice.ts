import type { StateCreator } from "zustand";
import type { AppState, VersionsSlice } from "./types";
import {
  versionNueva,
  type VersionEscenario,
  type VersionId,
} from "@/lib/core/escenario";
import type { CampoKey, Derivado } from "@/lib/core/relaciones";
import { claveOverride } from "@/lib/core/overrides";
import { codigoIndicador, esAlmacenable, resolver } from "@/lib/core/relaciones";
import type { Conflicto, Solucion } from "@/lib/core/relaciones";
import { indicadorAgg } from "@/lib/core/indicadores";
import { repartirEdicion } from "@/lib/core/repartoEdicion";
import { bloqueoEdicionDe } from "@/lib/dominios/edicion";
import { REGISTRO } from "@/lib/dominios/registro";
import { t } from "@/lib/i18n";

// El slice de versiones del NÚCLEO (generalización, fase 2, E18): crear, derivar, duplicar,
// borrar y activar versiones del escenario (`VersionEscenario`, `lib/core/escenario.ts`) y
// editar sus campos con el solver de relaciones. Las operaciones de cada dominio las editan sus
// acciones (el electoral: `lib/dominios/electoral/escenarioSlice.ts`); aquí solo se les pregunta
// qué hereda una derivada y cómo se guarda un campo suyo (`Dominio.escenario`).

export type { VersionEscenario, VersionId };

function uid() { return Math.random().toString(36).slice(2, 10); }

function updateVersion(
  versions: VersionEscenario[],
  id: string,
  patch: (v: VersionEscenario) => VersionEscenario,
): VersionEscenario[] {
  return versions.map((v) => (v.id === id ? patch(v) : v));
}

/**
 * Lo que una solución del solver deja escrito para UNA ubicación: los overrides de
 * indicador (con la clave del periodo), los derivados (anotados con el periodo) y los
 * campos de dominio, que guarda su dominio en sus operaciones (`escribirCampo`). Es la
 * parte común de `setCampo` (una ubicación) y `setCampoAgregado` (los miembros de un
 * agregado).
 */
function escriturasDe(
  campo: CampoKey,
  valor: number,
  solucion: Solucion,
  periodo: string | null | undefined,
): {
  overrides: Record<string, number>;
  movidos: Derivado[];
  deDominio: Array<{ campo: CampoKey; valor: number }>;
} {
  // El campo editado y los que el solver movió. Los que no se almacenan (la
  // participación) se anotan como derivados pero no se escriben: el pipeline los
  // recompone solo desde sus bases.
  const escrituras = [
    { campo, valor },
    ...solucion.derivados.map((d) => ({ campo: d.campo, valor: d.valor })),
  ].filter((e) => esAlmacenable(e.campo));

  // La edición de un indicador se guarda bajo el periodo que se estaba mirando
  // (`pib@2015`); sin periodo conocido, con la clave pelada de siempre, que vale
  // para todos (ver `lib/core/overrides.ts`).
  const overrides: Record<string, number> = {};
  const deDominio: Array<{ campo: CampoKey; valor: number }> = [];
  for (const e of escrituras) {
    const cod = codigoIndicador(e.campo);
    if (cod !== null) overrides[claveOverride(cod, periodo)] = e.valor;
    else deDominio.push(e);
  }
  // Procedencia por campo: lo que movió el solver es «derivada»; el campo que el
  // usuario acaba de escribir deja de serlo. Se guarda el `Derivado` ENTERO —
  // relación, operandos y constante— porque es la única forma de contar después
  // de dónde salió el número: recomponerlo desde el catálogo obligaría a adivinar
  // cuál de las identidades en que participa el campo fue la que lo movió.
  const movidos = solucion.derivados
    .filter((d) => d.campo !== campo)
    .map((d) => (periodo ? { ...d, periodo } : d));
  return { overrides, movidos, deDominio };
}

/**
 * Guarda un campo de dominio en la versión: lo escribe el primer dominio encendido que lo
 * guarda en sus operaciones. Si ninguno lo hace, la versión no cambia.
 */
function escribirCampoDeDominio(
  v: VersionEscenario,
  codigo: string,
  campo: CampoKey,
  valor: number,
  estado: Readonly<AppState>,
): VersionEscenario {
  for (const d of REGISTRO.dominios) {
    const escrita = d.escenario?.escribirCampo?.(v, codigo, campo, valor, estado);
    if (escrita) return escrita;
  }
  return v;
}

/** Aplica sobre una versión los overrides y derivados de una ubicación. */
function aplicarEnVersion(
  v: VersionEscenario,
  codigo: string,
  campo: CampoKey,
  periodo: string | null | undefined,
  overrides: Record<string, number>,
  movidos: Derivado[],
): VersionEscenario {
  const clavesMovidas = new Set(movidos.map((d) => d.campo));
  // Un campo derivado dos veces conserva la resolución MÁS RECIENTE (dentro del
  // mismo periodo: la derivación de 2015 no borra la de 2016).
  const mismoPeriodo = (d: Derivado) => (d.periodo ?? null) === (periodo ?? null);
  const previos = (v.derivados[codigo] ?? []).filter(
    (d) => !mismoPeriodo(d) || (d.campo !== campo && !clavesMovidas.has(d.campo)),
  );
  const derivadosUbic = [...previos, ...movidos];
  return {
    ...v,
    indicadores:
      Object.keys(overrides).length > 0
        ? { ...v.indicadores, [codigo]: { ...(v.indicadores[codigo] ?? {}), ...overrides } }
        : v.indicadores,
    derivados:
      derivadosUbic.length > 0 ? { ...v.derivados, [codigo]: derivadosUbic } : omitir(v.derivados, codigo),
  };
}

/** Lo que una versión derivada hereda de las operaciones de su padre, según cada dominio. */
function opsHeredadas(padre: VersionEscenario | null): VersionEscenario["ops"] {
  if (!padre) return {};
  return Object.assign({}, ...REGISTRO.dominios.map((d) => d.escenario?.heredar?.(padre) ?? {}));
}

export const createVersionsSlice: StateCreator<AppState, [], [], VersionsSlice> = (
  set,
  get,
) => ({
  simVersions: [],
  activeVersionId: "real",
  activeGlobalVersionId: null,

  createVersion: (label) => {
    const n = get().simVersions.length + 1;
    const v = versionNueva(uid(), label ?? t("datos.rotulos.simulacionN", { n }));
    set((s) => ({ simVersions: [...s.simVersions, v] }));
    return v.id;
  },

  createGlobalVersion: (label) => {
    const n = get().simVersions.filter((v) => v.ambito === "global").length + 1;
    const v = versionNueva(uid(), label ?? t("datos.rotulos.globalN", { n }), "global");
    set((s) => ({ simVersions: [...s.simVersions, v], activeGlobalVersionId: v.id }));
    return v.id;
  },

  setActiveGlobalVersion: (id) => set({ activeGlobalVersionId: id }),

  duplicateVersion: (fromId, label) => {
    const from =
      fromId === "real"
        ? null
        : get().simVersions.find((v) => v.id === fromId) ?? null;
    const nueva = versionNueva(
      uid(),
      label ?? t("datos.rotulos.copia", { nombre: from?.label ?? t("datos.rotulos.simulacion") }),
      from?.ambito ?? "local",
      from?.base ?? { kind: "real" },
    );
    const v: VersionEscenario = from
      ? {
          ...nueva,
          indicadores: { ...from.indicadores },
          fijados: [...from.fijados],
          derivados: { ...from.derivados },
          // Las operaciones se reemplazan enteras al editarlas: compartirlas no las ata.
          ops: { ...from.ops },
        }
      : nueva;
    set((s) => ({ simVersions: [...s.simVersions, v] }));
    return v.id;
  },

  deriveVersion: (fromId, label) => {
    const from = fromId === "real" ? null : get().simVersions.find((v) => v.id === fromId) ?? null;
    const baseLabel = from?.label ?? t("datos.rotulos.real");
    const v: VersionEscenario = {
      // Base = el escenario padre; lo propio empieza vacío y se apila encima.
      ...versionNueva(
        uid(),
        label ?? t("datos.rotulos.derivadaDe", { base: baseLabel }),
        from?.ambito ?? "local",
        fromId === "real" ? { kind: "real" } : { kind: "escenario", parentId: fromId },
      ),
      // Hereda los FIJADOS del padre (la elección de qué es principal es del modelo, no del
      // dato) y lo que cada dominio diga de sus operaciones (con una elección, la regla).
      fijados: from?.fijados ?? [],
      ops: opsHeredadas(from),
    };
    set((s) => ({ simVersions: [...s.simVersions, v] }));
    return v.id;
  },

  deleteVersion: (id) =>
    set((s) => ({
      simVersions: s.simVersions.filter((v) => v.id !== id),
      activeVersionId: s.activeVersionId === id ? "real" : s.activeVersionId,
      activeGlobalVersionId: s.activeGlobalVersionId === id ? null : s.activeGlobalVersionId,
      // Una comparación contra la simulación borrada se quita con ella: si no, el
      // segundo mapa pasa a enseñar el dato real bajo el rótulo de la comparación.
      comparacion:
        s.comparacion && "versionId" in s.comparacion.b && s.comparacion.b.versionId === id
          ? null
          : s.comparacion,
    })),

  renameVersion: (id, label) =>
    set((s) => ({
      simVersions: updateVersion(s.simVersions, id, (v) => ({ ...v, label })),
    })),

  setActiveVersion: (id) => set({ activeVersionId: id }),

  // ── Relaciones entre campos ────────────────────────────────────────────────

  setCampo: (codigo, campo, valor, valores, noDerivables, periodo) => {
    // Un campo de dominio que no se edita en esta ubicación (con una elección, las cifras
    // de una CCAA, una fusión o el total, que son la suma de sus circunscripciones) no
    // tiene dónde aplicarse: guardarlo dejaría el punto de «editado» sin mover ninguna
    // cifra. La UI lo bloquea antes con su motivo; aquí se garantiza que no se guarda.
    if (bloqueoEdicionDe(codigo, campo) !== null) return [];
    // Editar es simular: desde «Real» se crea la simulación al vuelo para no bloquear.
    let versionId = get().activeVersionId;
    if (versionId === "real") {
      versionId = get().createVersion();
      set({ activeVersionId: versionId });
    }
    const version = get().simVersions.find((v) => v.id === versionId);
    if (!version) return [];

    const solucion = resolver(valores, { campo, valor }, version.fijados, noDerivables);
    const { overrides, movidos, deDominio } = escriturasDe(campo, valor, solucion, periodo);
    const estado = get();
    set((s) => ({
      simVersions: updateVersion(s.simVersions, versionId, (v) =>
        aplicarEnVersion(
          // Un campo de dominio, por el canal de sus operaciones (con una elección, la
          // participación por `edits.participacion` → `applyEdits`).
          deDominio.reduce((acc, e) => escribirCampoDeDominio(acc, codigo, e.campo, e.valor, estado), v),
          codigo,
          campo,
          periodo,
          overrides,
          movidos,
        ),
      ),
    }));
    return solucion.conflictos;
  },

  setCampoAgregado: ({ campo, valor, valorActual, periodo, miembros }) => {
    const sinCambio = { conflictos: [] as Conflicto[] };
    const cod = codigoIndicador(campo);
    // El núcleo solo sabe repartir un indicador entre los miembros (con su regla de
    // agregación). Un campo de dominio lo reparte su dominio, con su propio editor (con una
    // elección, «Editar», que sabe de circunscripciones): su motivo lo da el dominio
    // (`Dominio.bloqueoEdicion` con `codigo === null`) antes de llegar aquí (ELL-27).
    if (cod === null) return { ...sinCambio, motivo: "dominio" as const };
    if (miembros.some((m) => m.noDerivables?.has(campo))) return { ...sinCambio, motivo: "licencia" };
    // Un miembro que es a su vez un agregado (una CCAA reconstruida desde sus
    // provincias) no tiene override propio: la parte que le tocara no llegaría a
    // ninguna celda y el agregado no daría el valor escrito. Se rechaza entero.
    if (miembros.some((m) => !m.directo && typeof m.valores[campo] === "number")) {
      return { ...sinCambio, motivo: "miembro_reconstruido" };
    }
    const reparto = repartirEdicion({
      miembros: miembros.map((m) => ({ codigo: m.codigo, valor: m.valores[campo] ?? null })),
      regla: indicadorAgg(cod),
      valorNuevo: valor,
      valorActual,
    });
    if (!reparto.ok) return { ...sinCambio, motivo: reparto.motivo };

    let versionId = get().activeVersionId;
    if (versionId === "real") {
      versionId = get().createVersion();
      set({ activeVersionId: versionId });
    }
    const version = get().simVersions.find((v) => v.id === versionId);
    if (!version) return sinCambio;

    // Cada miembro pasa por el solver con SUS valores: sus per-cápita se recalculan con
    // su población, no con la del agregado. Todo se escribe en una sola pasada.
    const conflictos: Conflicto[] = [];
    const porMiembro = new Map(miembros.map((m) => [m.codigo, m] as const));
    const escrituras = reparto.escrituras.map((e) => {
      const m = porMiembro.get(e.codigo)!;
      const solucion = resolver(m.valores, { campo, valor: e.valor }, version.fijados, m.noDerivables);
      conflictos.push(...solucion.conflictos);
      return { codigo: e.codigo, ...escriturasDe(campo, e.valor, solucion, periodo) };
    });
    set((s) => ({
      simVersions: updateVersion(s.simVersions, versionId, (v) =>
        escrituras.reduce(
          (acc, e) => aplicarEnVersion(acc, e.codigo, campo, periodo, e.overrides, e.movidos),
          v,
        ),
      ),
    }));
    return { conflictos };
  },

  toggleFijado: (campo) => {
    // Fijar es una decisión de modelo y solo tiene efecto al editar, así que entra en
    // simulación igual que `setCampo`.
    let versionId = get().activeVersionId;
    if (versionId === "real") {
      versionId = get().createVersion();
      set({ activeVersionId: versionId });
    }
    set((s) => ({
      simVersions: updateVersion(s.simVersions, versionId, (v) => ({
        ...v,
        fijados: v.fijados.includes(campo)
          ? v.fijados.filter((c) => c !== campo)
          : [...v.fijados, campo],
      })),
    }));
  },

  resetCampos: (versionId, codigo) =>
    set((s) => ({
      simVersions: updateVersion(s.simVersions, versionId, (v) => {
        if (codigo === undefined) {
          return { ...v, indicadores: {}, derivados: {}, fijados: [] };
        }
        return {
          ...v,
          indicadores: omitir(v.indicadores, codigo),
          derivados: omitir(v.derivados, codigo),
        };
      }),
    })),
});

/** Copia de `obj` sin la clave `clave` (los overrides se borran, no se ponen a vacío). */
function omitir<T>(obj: Record<string, T>, clave: string): Record<string, T> {
  if (!(clave in obj)) return obj;
  const out = { ...obj };
  delete out[clave];
  return out;
}
