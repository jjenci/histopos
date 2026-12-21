import { describe, it, expect } from "vitest";
import { createViewSlice } from "@/lib/store/viewSlice";
import { createTiempoSlice } from "@/lib/store/tiempoSlice";
import { createContextoSlice } from "@/lib/store/contextoSlice";
import { createSelectionSlice } from "@/lib/store/selectionSlice";
import { createFusionSlice } from "@/lib/store/fusionSlice";
import { createReasignacionSlice } from "@/lib/store/reasignacionSlice";
import { createQuerySlice } from "@/lib/store/querySlice";
import { createClassificationSlice } from "@/lib/store/classificationSlice";
import { createClasesDatoSlice } from "@/lib/store/clasesDatoSlice";
import { createFormulasSlice } from "@/lib/store/formulasSlice";
import { createVersionsSlice } from "@/lib/store/versionsSlice";
import { createWorkspaceSlice, SCHEMA_WORKSPACE } from "@/lib/store/workspaceSlice";
import { createInspectorSlice } from "@/lib/store/inspectorSlice";
import { sanearDato } from "@/lib/store/workspaceSchema";
import { idDominioActivo } from "@/lib/core/dominioActivo";
import { expresableEnUrl, metricaATexto } from "@/lib/vista/urlVista";
import type { AppState, WorkspacePayload } from "@/lib/store/types";
import { DATO_INICIAL } from "@/lib/core/datoActivo";
import type { Formula } from "@/lib/core/formula";

function makeStore() {
  let state = {} as AppState;
  const set = (partial: unknown) => {
    const next = typeof partial === "function" ? (partial as (s: AppState) => Partial<AppState>)(state) : partial;
    state = { ...state, ...(next as Partial<AppState>) };
  };
  const get = () => state;
  const args = [set as never, get as never, {} as never] as const;
  state = {
    ...createViewSlice(...args),
    ...createTiempoSlice(...args),
    ...createContextoSlice(...args),
    ...createSelectionSlice(...args),
    ...createFusionSlice(...args),
    ...createReasignacionSlice(...args),
    ...createQuerySlice(...args),
    ...createClassificationSlice(...args),
    ...createClasesDatoSlice(...args),
    ...createFormulasSlice(...args),
    ...createVersionsSlice(...args),
    ...createWorkspaceSlice(...args),
    ...createInspectorSlice(...args),
  } as AppState;
  return { get, set: (p: Partial<AppState>) => set(p) };
}

const PIB_PC: Formula = {
  id: "fx1",
  nombre: "PIB per cápita (FMI / Maddison)",
  raiz: {
    tipo: "op", op: "cociente",
    a: { tipo: "dato", codigo: "pib", dataset: "imf_weo" },
    b: { tipo: "dato", codigo: "poblacion", dimensiones: { normalizacion: "total", metodo: "estimacion_historica" } },
  },
  plantilla: "per_capita",
};

describe("fórmulas en el workspace", () => {
  it("se guarda con el escenario y se recupera: catálogo, dato del mapa y columna", () => {
    const s = makeStore();
    expect(s.get().guardarFormula(PIB_PC)).toBe(true);
    s.get().setDato({ metrica: { kind: "formula", formula: PIB_PC }, periodo: "2020" });
    expect(s.get().datosSeleccion.map((d) => d.metrica?.kind)).toEqual(["formula"]);
    const snap = JSON.parse(JSON.stringify(s.get().capturarWorkspace())) as WorkspacePayload;
    expect(snap.schema).toBe(SCHEMA_WORKSPACE);
    expect(snap.formulas).toEqual([PIB_PC]);

    const t = makeStore();
    t.get().aplicarWorkspace(snap);
    expect(t.get().formulas).toEqual([PIB_PC]);
    expect(t.get().dato.metrica).toEqual({ kind: "formula", formula: PIB_PC });
    expect(t.get().dato.periodo).toBe("2020");
    expect(t.get().datosSeleccion[0].metrica).toEqual({ kind: "formula", formula: PIB_PC });
  });

  it("guardar una versión nueva la propaga por id al dato y a la selección", () => {
    const s = makeStore();
    s.get().guardarFormula(PIB_PC);
    s.get().setDato({ metrica: { kind: "formula", formula: PIB_PC } });
    const v2: Formula = { ...PIB_PC, nombre: "Otro nombre" };
    s.get().guardarFormula(v2);
    expect(s.get().formulas).toEqual([v2]);
    expect(s.get().dato.metrica).toEqual({ kind: "formula", formula: v2 });
    expect(s.get().datosSeleccion[0].metrica).toEqual({ kind: "formula", formula: v2 });
    // Borrarla del catálogo no rompe el dato que la pinta: lleva su copia.
    s.get().borrarFormula(v2.id);
    expect(s.get().formulas).toEqual([]);
    expect(s.get().dato.metrica?.kind).toBe("formula");
  });

  it("un payload sin `formulas` (una vista, un enlace) conserva el catálogo de la pantalla", () => {
    const s = makeStore();
    s.get().guardarFormula(PIB_PC);
    s.get().aplicarWorkspace({ schema: SCHEMA_WORKSPACE, vista: { dato: { ...DATO_INICIAL } } });
    expect(s.get().formulas).toEqual([PIB_PC]);
  });

  it("un dato con una fórmula que el catálogo no trae la añade al catálogo", () => {
    const s = makeStore();
    s.get().aplicarWorkspace({
      schema: SCHEMA_WORKSPACE,
      formulas: [],
      vista: { dato: { ...DATO_INICIAL, metrica: { kind: "formula", formula: PIB_PC } } },
    });
    expect(s.get().formulas.map((f) => f.id)).toEqual(["fx1"]);
  });

  it("una fórmula mal formada se descarta al sanear el dato (cae a sin dato)", () => {
    const mala = { ...PIB_PC, raiz: { tipo: "op", op: "potencia", a: PIB_PC.raiz, b: PIB_PC.raiz } };
    expect(sanearDato({ ...DATO_INICIAL, metrica: { kind: "formula", formula: mala } })?.metrica).toBeNull();
    expect(s0guardar(mala as unknown as Formula)).toBe(false);
  });

  it("convive con la lente gobierno: la fórmula manda en el mapa y, sin métrica, vuelve el gobierno", () => {
    const s = makeStore();
    s.get().setLens({ kind: "gobierno" });
    expect(idDominioActivo(s.get().dato.metrica, s.get().lens)).toBe("historico");
    // Elegir una fórmula no toca la lente: el dominio es el de la fórmula (el núcleo) y el
    // mapa pinta la fórmula (MapCanvas solo enciende la lente gobierno sin métrica).
    s.get().guardarFormula(PIB_PC);
    s.get().setDato({ metrica: { kind: "formula", formula: PIB_PC } });
    expect(s.get().lens).toEqual({ kind: "gobierno" });
    expect(s.get().dato.metrica?.kind).toBe("formula");
    expect(idDominioActivo(s.get().dato.metrica, s.get().lens)).toBeNull();
    // El escenario guarda las dos cosas y las devuelve juntas.
    const snap = JSON.parse(JSON.stringify(s.get().capturarWorkspace())) as WorkspacePayload;
    const t = makeStore();
    t.get().aplicarWorkspace(snap);
    expect(t.get().lens).toEqual({ kind: "gobierno" });
    expect(t.get().dato.metrica).toEqual({ kind: "formula", formula: PIB_PC });
    // Quitar la métrica devuelve la lente gobierno, en su dominio.
    t.get().setDato({ metrica: null });
    expect(t.get().lens).toEqual({ kind: "gobierno" });
    expect(idDominioActivo(t.get().dato.metrica, t.get().lens)).toBe("historico");
    expect(t.get().formulas).toEqual([PIB_PC]);
  });

  it("en la URL no viaja: se comparte por escenario, y lo dice", () => {
    expect(metricaATexto({ kind: "formula", formula: PIB_PC })).toBeNull();
    const r = expresableEnUrl({
      dato: { ...DATO_INICIAL, metrica: { kind: "formula", formula: PIB_PC } },
      lens: { kind: "ganador" }, selectionGroups: [], fusiones: [], reasignaciones: [],
      activeVersionId: "real", activeGlobalVersionId: null, comparacion: null,
    });
    expect(r.ok).toBe(false);
    expect(r.motivos).toEqual(["el dato es un cálculo: compártelo como escenario"]);
  });
});

function s0guardar(f: Formula): boolean {
  return makeStore().get().guardarFormula(f);
}
