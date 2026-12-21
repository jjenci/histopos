/**
 * Los escenarios guardados con simulaciones (generalización, fase 2, E19, schema 20; desde la fase 3
 * se escribe la 21, de la misma forma, y la 20 se lee como 21): cada versión
 * se guarda en la forma del núcleo, como en memoria (`VersionEscenario`: lo general en la versión y
 * lo electoral en `ops.electoral`), y se lee con `sanearVersion` (`lib/core/escenario.ts`), que deja
 * a cada dominio sanear lo suyo (el electoral: `sanearOpsElectorales`). Sustituye a la forma plana
 * de antes (`SimVersionPersistida`) y a la forma legada de la migración 033, que ya no se leen: lo
 * guardado con otro schema se rechaza (`lib/__tests__/workspace.test.ts`).
 */
import { describe, expect, it } from "vitest";
import { createViewSlice } from "@/lib/store/viewSlice";
import { createTiempoSlice } from "@/lib/store/tiempoSlice";
import { createSelectionSlice } from "@/lib/store/selectionSlice";
import { createFusionSlice } from "@/lib/store/fusionSlice";
import { createReasignacionSlice } from "@/lib/store/reasignacionSlice";
import { createQuerySlice } from "@/lib/store/querySlice";
import { createClassificationSlice } from "@/lib/store/classificationSlice";
import { createClasesDatoSlice } from "@/lib/store/clasesDatoSlice";
import { createVersionsSlice } from "@/lib/store/versionsSlice";
import { createWorkspaceSlice, SCHEMA_WORKSPACE } from "@/lib/store/workspaceSlice";
import { createInspectorSlice } from "@/lib/store/inspectorSlice";
import type { AppState, WorkspacePayload } from "@/lib/store/types";
import { sanearVersion } from "@/lib/core/escenario";
import { catalogo } from "@/lib/core/medida";
import { crearAccionesEscenarioElectoral } from "../escenarioSlice";
import { escenarioElectoral, opsDe, sanearOpsElectorales } from "../escenario";
import { DEFAULT_METHOD } from "../motor/apportion";
import { emptyEdits } from "../motor/edits";
import { BARRERA_POR_DEFECTO } from "../reglas";

function makeStore() {
  let state = {} as AppState;
  const set = (partial: unknown) => {
    const next =
      typeof partial === "function" ? (partial as (s: AppState) => Partial<AppState>)(state) : partial;
    state = { ...state, ...(next as Partial<AppState>) };
  };
  const get = () => state;
  state = {
    ...createViewSlice(set as never, get as never, {} as never),
    ...createTiempoSlice(set as never, get as never, {} as never),
    ...createSelectionSlice(set as never, get as never, {} as never),
    ...createFusionSlice(set as never, get as never, {} as never),
    ...createReasignacionSlice(set as never, get as never, {} as never),
    ...createQuerySlice(set as never, get as never, {} as never),
    ...createClassificationSlice(set as never, get as never, {} as never),
    ...createClasesDatoSlice(set as never, get as never, {} as never),
    ...createVersionsSlice(set as never, get as never, {} as never),
    ...crearAccionesEscenarioElectoral(set as never, get as never, {} as never),
    ...createWorkspaceSlice(set as never, get as never, {} as never),
    ...createInspectorSlice(set as never, get as never, {} as never),
  } as AppState;
  return { get, set: (p: Partial<AppState>) => set(p) };
}

/** Un escenario guardado desde la fase 2 (schema 20, versiones en la forma del núcleo): se lee como 21. */
const GUARDADO = {
  schema: 20,
  vista: { eleccionId: "generales-2023-07-23", nivel: "provincia" },
  simulaciones: [
    {
      id: "sim-a",
      label: "Hipótesis A",
      ambito: "local",
      base: { kind: "real" },
      indicadores: { "28": { "pib@2023": 300 } },
      fijados: ["indicador:poblacion"],
      derivados: { "28": [{ campo: "indicador:pib_pc", valor: 1, relacion: "pib_pc", operandos: {}, k: 1, periodo: "2023" }] },
      ops: {
        electoral: {
          eleccionId: "generales-2023-07-23",
          deltas: { PP: 2, PSOE: -1 },
          transferencias: [{ desde: "VOX", hacia: "PP", pct: 20 }],
          method: "sainte_lague",
          umbralPct: 0.05,
          edits: { ...emptyEdits(), votos: { "28": { PP: 1000 } }, participacion: { "28": { censo: 5000 } } },
        },
      },
    },
    {
      id: "sim-b",
      label: "Derivada de A",
      ambito: "local",
      base: { kind: "escenario", parentId: "sim-a" },
      indicadores: {},
      fijados: [],
      derivados: {},
      ops: {},
    },
    {
      id: "glob",
      label: "Espectro",
      ambito: "global",
      base: { kind: "real" },
      indicadores: {},
      fijados: [],
      derivados: {},
      ops: {
        electoral: {
          eleccionId: "generales-2019-11-10",
          deltas: {},
          transferencias: [],
          method: "dhondt",
          umbralPct: 0.03,
          edits: { ...emptyEdits(), fusiones: [{ sigla: "Derecha", color: "#00f", miembros: ["PP", "VOX"], normalizado: true }] },
        },
      },
    },
  ],
  activeVersionId: "sim-b",
  activeGlobalVersionId: "glob",
} as unknown as WorkspacePayload;

describe("cargar un escenario guardado (schema 20, leído como 21)", () => {
  it("lo electoral sigue en ops.electoral y lo general en la versión", () => {
    const s = makeStore();
    expect(s.get().aplicarWorkspace(GUARDADO)).toBe(true);
    const st = s.get();
    expect(st.simVersions.map((v) => v.id)).toEqual(["sim-a", "sim-b", "glob"]);
    expect(st.activeVersionId).toBe("sim-b");
    expect(st.activeGlobalVersionId).toBe("glob");

    const a = st.simVersions[0];
    expect(a.base).toEqual({ kind: "real" });
    expect(opsDe(a)).toEqual((GUARDADO.simulaciones ?? [])[0].ops.electoral);
    expect(a.indicadores).toEqual({ "28": { "pib@2023": 300 } });
    expect(a.fijados).toEqual(["indicador:poblacion"]);
    expect(a.derivados["28"][0]).toMatchObject({ campo: "indicador:pib_pc", periodo: "2023" });

    // Una versión sin operaciones electorales se queda sin ellas (no se le inventan).
    expect(st.simVersions[1].base).toEqual({ kind: "escenario", parentId: "sim-a" });
    expect(st.simVersions[1].ops).toEqual({});
    expect(st.simVersions[2].ambito).toBe("global");
    expect(opsDe(st.simVersions[2])?.eleccionId).toBe("generales-2019-11-10");
    expect(opsDe(st.simVersions[2])?.edits.fusiones).toHaveLength(1);
  });

  it("guardar lo escribe igual: la ida y vuelta por JSON deja el payload y las versiones iguales", () => {
    const s = makeStore();
    s.get().aplicarWorkspace(GUARDADO);
    const snap = JSON.parse(JSON.stringify(s.get().capturarWorkspace())) as WorkspacePayload;
    expect(snap.schema).toBe(SCHEMA_WORKSPACE);
    expect(snap.simulaciones).toEqual(GUARDADO.simulaciones);

    const otra = makeStore();
    otra.get().aplicarWorkspace(snap);
    expect(otra.get().simVersions).toEqual(s.get().simVersions);
  });
});

describe("guardar un escenario hecho con la app (schema 21)", () => {
  it("ida y vuelta con operaciones electorales, ediciones de indicadores y una derivada", () => {
    const s = makeStore();
    s.set({ eleccionId: "e-2023" });
    const id = s.get().createVersion("Hipótesis");
    s.get().setVersionDelta(id, "PP", 2);
    s.get().addVersionTransferencia(id, "VOX", "PP", 10);
    s.get().setVersionMethod(id, "sainte_lague");
    s.get().setVersionEscanos(id, "28", 37);
    s.get().setActiveVersion(id);
    s.get().setCampo("28", "indicador:pib", 2, { "indicador:pib": 1 }, undefined, "2023");
    const hija = s.get().deriveVersion(id, "Hija");

    const snap = JSON.parse(JSON.stringify(s.get().capturarWorkspace())) as WorkspacePayload;
    expect(snap.schema).toBe(SCHEMA_WORKSPACE);
    const [madre, derivada] = snap.simulaciones ?? [];
    // La forma del núcleo: nada electoral fuera de `ops.electoral`.
    expect(Object.keys(madre).sort()).toEqual(["ambito", "base", "derivados", "fijados", "id", "indicadores", "label", "ops"]);
    expect(madre.ops.electoral).toMatchObject({
      eleccionId: "e-2023",
      deltas: { PP: 2 },
      transferencias: [{ desde: "VOX", hacia: "PP", pct: 10 }],
      method: "sainte_lague",
      umbralPct: BARRERA_POR_DEFECTO,
    });
    expect(madre.ops.electoral?.edits.escanos).toEqual({ "28": 37 });
    expect(madre.indicadores["28"]["pib@2023"]).toBe(2);
    expect(derivada).toMatchObject({ id: hija, base: { kind: "escenario", parentId: id } });
    // La derivada hereda la regla de reparto de su madre, con lo demás vacío.
    expect(derivada.ops.electoral).toMatchObject({ method: "sainte_lague", deltas: {} });

    const otra = makeStore();
    otra.set({ eleccionId: "otra" });
    expect(otra.get().aplicarWorkspace(snap)).toBe(true);
    expect(otra.get().simVersions).toEqual(s.get().simVersions);
    expect(otra.get().eleccionId).toBe("e-2023");
  });

  it("una versión que solo edita indicadores se guarda sin operaciones electorales", () => {
    const s = makeStore();
    s.set({ eleccionId: "e-2019" });
    const id = s.get().createVersion("Solo datos");
    expect(opsDe(s.get().simVersions[0])).toBeNull();
    const guardada = s.get().capturarWorkspace().simulaciones?.[0];
    expect(guardada).toEqual({
      id, label: "Solo datos", ambito: "local", base: { kind: "real" },
      indicadores: {}, fijados: [], derivados: {}, ops: {},
    });
  });

  it("las acciones electorales escriben en ops.electoral, en la elección que se mira", () => {
    const s = makeStore();
    s.set({ eleccionId: "e-2023" });
    const id = s.get().createVersion();
    s.get().setVersionDelta(id, "PP", 2);
    s.get().setVersionEscanos(id, "28", 37.4);
    const ops = opsDe(s.get().simVersions[0]);
    expect(ops).toMatchObject({ eleccionId: "e-2023", deltas: { PP: 2 }, method: DEFAULT_METHOD });
    expect(ops?.edits.escanos).toEqual({ "28": 37 });
    // Deshacer en una versión sin operaciones no las crea.
    const otra = s.get().createVersion();
    s.get().resetVersionDeltas(otra);
    expect(opsDe(s.get().simVersions[1])).toBeNull();
  });
});

describe("saneado de una versión guardada", () => {
  const ops = () => catalogo().operacionesEscenario();

  it("lo que no tiene id y nombre se descarta", () => {
    expect(sanearVersion({ label: "x" }, ops())).toBeNull();
    expect(sanearVersion({ id: "v" }, ops())).toBeNull();
    expect(sanearVersion(null, ops())).toBeNull();
    expect(sanearVersion("v", ops())).toBeNull();
  });

  it("lo mínimo carga con lo general vacío, local y sobre los datos reales", () => {
    expect(sanearVersion({ id: "v", label: "V" }, ops())).toEqual({
      id: "v", label: "V", ambito: "local", base: { kind: "real" },
      indicadores: {}, fijados: [], derivados: {}, ops: {},
    });
  });

  it("las operaciones electorales sin elección se quedan fuera; lo demás roto cae a lo de una simulación nueva", () => {
    expect(sanearVersion({ id: "v", label: "V", ops: { electoral: { deltas: { PP: 1 } } } }, ops())?.ops).toEqual({});
    const v = sanearVersion(
      {
        id: "v", label: "V",
        ops: { electoral: { eleccionId: "e", deltas: "no", transferencias: [{ desde: "A" }, 3], method: "inventado", umbralPct: "x", edits: 7 } },
      },
      ops(),
    );
    expect(opsDe(v)).toEqual({
      eleccionId: "e", deltas: {}, transferencias: [], method: DEFAULT_METHOD, umbralPct: BARRERA_POR_DEFECTO, edits: emptyEdits(),
    });
  });

  it("las de un dominio que no está (apagado o desconocido) no se leen", () => {
    const raw = { id: "v", label: "V", ops: { electoral: { eleccionId: "e" }, otro: { x: 1 } } };
    expect(Object.keys(sanearVersion(raw, ops())?.ops ?? {})).toEqual(["electoral"]);
    // Con el electoral apagado el catálogo no trae sus operaciones.
    expect(sanearVersion(raw, [])?.ops).toEqual({});
  });

  it("el dominio electoral se instala con su saneado", () => {
    expect(escenarioElectoral.sanearOps).toBe(sanearOpsElectorales);
    expect(ops().some((o) => o.dominio === "electoral" && o.sanearOps === sanearOpsElectorales)).toBe(true);
  });

  it("derivados que no son `Derivado` (los del schema 1-2, solo claves) se tiran", () => {
    const v = sanearVersion({ id: "v", label: "V", derivados: { "08": ["pib_pc"] } }, ops());
    expect(v?.derivados).toEqual({});
  });
});
