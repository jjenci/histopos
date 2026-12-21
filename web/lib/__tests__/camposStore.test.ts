import { describe, it, expect } from "vitest";
import { claveEfectiva } from "@/lib/core/claveIndicador";
import { createViewSlice } from "@/lib/store/viewSlice";
import { createTiempoSlice } from "@/lib/store/tiempoSlice";
import { createVersionsSlice } from "@/lib/store/versionsSlice";
import { SCHEMA_WORKSPACE, createWorkspaceSlice } from "@/lib/store/workspaceSlice";
import { createSelectionSlice } from "@/lib/store/selectionSlice";
import { createQuerySlice } from "@/lib/store/querySlice";
import { createClassificationSlice } from "@/lib/store/classificationSlice";
import { enriquecerConIndicadores } from "@/lib/query/useIndicadorData";
import { origenDeTerritorio } from "@/lib/core/origen";
import type { AppState, VersionEscenario, WorkspacePayload } from "@/lib/store/types";
import type { ResultadoAmbito } from "@/lib/dominios/electoral/tipos";
import { columnas } from "@/lib/__tests__/_columnas";

/** Store mínimo en memoria (mismo patrón que `workspace.test.ts`). */
function makeStore() {
  let state = {} as AppState;
  const set = (partial: unknown) => {
    const next =
      typeof partial === "function"
        ? (partial as (s: AppState) => Partial<AppState>)(state)
        : partial;
    state = { ...state, ...(next as Partial<AppState>) };
  };
  const get = () => state;
  state = {
    ...state,
    ...createViewSlice(set as never, get as never, {} as never),
    ...createTiempoSlice(set as never, get as never, {} as never),
    ...createSelectionSlice(set as never, get as never, {} as never),
    ...createQuerySlice(set as never, get as never, {} as never),
    ...createClassificationSlice(set as never, get as never, {} as never),
    ...createVersionsSlice(set as never, get as never, {} as never),
    ...createWorkspaceSlice(set as never, get as never, {} as never),
  } as AppState;
  return { get, set: (p: Partial<AppState>) => set(p) };
}

const PIB = "indicador:pib";
const POB = "indicador:poblacion";
// El PIB per cápita es `pib` con dimensiones desde la 088: su campo y su override
// van por la clave EFECTIVA.
const PIB_PC_COD = claveEfectiva("pib", {
  normalizacion: "per_capita", conversion: "mercado", precios: "corrientes", moneda: "USD",
});
const PIB_PC = `indicador:${PIB_PC_COD}`;

/** Valores observados de España a nivel país (FMI: PIB en 1e9 US$, población en 1e6). */
const ESP = { [PIB]: 1725, [POB]: 48.8, [PIB_PC]: 35348.36 };

/** Claves de campo de una lista de derivados (lo que antes era la lista entera). */
const campos = (ds: { campo: string }[] | undefined) => (ds ?? []).map((d) => d.campo);

function versionActiva(s: ReturnType<typeof makeStore>): VersionEscenario {
  const v = s.get().simVersions.find((x) => x.id === s.get().activeVersionId);
  if (!v) throw new Error("no hay versión activa");
  return v;
}

describe("versionsSlice: setCampo", () => {
  it("editando desde «Real» crea la simulación al vuelo y la deja activa", () => {
    const s = makeStore();
    expect(s.get().activeVersionId).toBe("real");

    s.get().setCampo("ESP", PIB, 1897.5, ESP);

    expect(s.get().activeVersionId).not.toBe("real");
    expect(s.get().simVersions).toHaveLength(1);
    expect(versionActiva(s).label).toBe("Simulación 1");
  });

  it("escribe el campo editado y el que absorbe, como overrides de indicador", () => {
    const s = makeStore();
    const conflictos = s.get().setCampo("ESP", PIB, 1897.5, ESP);

    const v = versionActiva(s);
    expect(conflictos).toEqual([]);
    expect(v.indicadores.ESP.pib).toBe(1897.5);
    // +10 % de PIB con la misma población = +10 % de PIB pc.
    expect(v.indicadores.ESP[PIB_PC_COD]).toBeCloseTo(38883.196, 3);
    // La población no se toca: es la última de la prioridad.
    expect(v.indicadores.ESP.poblacion).toBeUndefined();
  });

  it("respeta los campos fijados: con población y PIB pc fijados, se mueve el PIB", () => {
    const s = makeStore();
    const id = s.get().createVersion();
    s.set({ activeVersionId: id });
    s.get().toggleFijado(POB);
    s.get().toggleFijado(PIB_PC);

    s.get().setCampo("ESP", POB, 61, ESP);

    const v = versionActiva(s);
    expect(v.fijados).toEqual([POB, PIB_PC]);
    expect(v.indicadores.ESP.poblacion).toBe(61);
    expect(v.indicadores.ESP.pib).toBeCloseTo(2156.25, 4);
    expect(v.indicadores.ESP[PIB_PC_COD]).toBeUndefined();
  });

  it("con todo fijado devuelve el conflicto y no deriva nada", () => {
    const s = makeStore();
    const id = s.get().createVersion();
    s.set({ activeVersionId: id });
    for (const c of [PIB, POB, PIB_PC]) s.get().toggleFijado(c);

    const conflictos = s.get().setCampo("ESP", PIB, 1897.5, ESP);

    expect(conflictos).toHaveLength(1);
    expect(conflictos[0].motivo).toBe("sin_absorbente");
    const v = versionActiva(s);
    // El valor editado sí se guarda; lo que no ocurre es la propagación.
    expect(v.indicadores.ESP.pib).toBe(1897.5);
    expect(v.indicadores.ESP[PIB_PC_COD]).toBeUndefined();
    expect(v.derivados.ESP).toBeUndefined();
  });

  it("un campo fijado se puede soltar y vuelve a poder absorber", () => {
    const s = makeStore();
    const id = s.get().createVersion();
    s.set({ activeVersionId: id });
    s.get().toggleFijado(PIB_PC);
    expect(versionActiva(s).fijados).toEqual([PIB_PC]);
    s.get().toggleFijado(PIB_PC);
    expect(versionActiva(s).fijados).toEqual([]);
  });

  it("los indicadores de una CCAA sí se editan: tienen override propio", () => {
    const s = makeStore();
    s.get().setCampo("AGG:ccaa:09", PIB, 300, { [PIB]: 250 });
    expect(versionActiva(s).indicadores["AGG:ccaa:09"].pib).toBe(300);
  });

  it("anota los campos derivados y saca de la lista el que se edita a mano", () => {
    const s = makeStore();
    s.get().setCampo("ESP", PIB, 1897.5, ESP);
    expect(campos(versionActiva(s).derivados.ESP)).toEqual([PIB_PC]);

    // Ahora el usuario escribe a mano el que antes era derivado: deja de serlo.
    const actuales = { ...ESP, [PIB]: 1897.5, [PIB_PC]: 38883.196 };
    s.get().setCampo("ESP", PIB_PC, 40000, actuales);
    const v = versionActiva(s);
    expect(campos(v.derivados.ESP)).not.toContain(PIB_PC);
    expect(v.indicadores.ESP[PIB_PC_COD]).toBe(40000);
  });

  it("guarda la relación, los operandos y la constante que movieron el campo", () => {
    // Sin esto la interfaz solo puede adivinar de dónde sale el número: el campo
    // derivado aquí participa además en otra identidad del catálogo.
    const s = makeStore();
    s.get().setCampo("ESP", PIB, 1897.5, ESP);
    const [d] = versionActiva(s).derivados.ESP;
    expect(d.campo).toBe(PIB_PC);
    expect(d.relacion).toBe("pib_pc");
    // El operando es el otro campo de la identidad, con el valor que tenía al despejar.
    expect(d.operandos[POB]).toBe(ESP[POB]);
    expect(d.k).toBeCloseTo(ESP[PIB] / (ESP[POB] * ESP[PIB_PC]), 12);
    // Y el valor derivado cumple la identidad con esa constante.
    expect(ESP[POB] * d.valor * d.k).toBeCloseTo(1897.5, 6);
  });

  it("resetCampos limpia overrides y fijados", () => {
    const s = makeStore();
    s.get().setCampo("ESP", PIB, 1897.5, ESP);
    const id = s.get().activeVersionId as string;
    s.get().toggleFijado(POB);
    expect(versionActiva(s).fijados).toEqual([POB]);

    s.get().resetCampos(id);
    expect(versionActiva(s).indicadores).toEqual({});
    expect(versionActiva(s).derivados).toEqual({});
    expect(versionActiva(s).fijados).toEqual([]);
  });

  it("resetCampos con ubicación solo borra la de esa ubicación", () => {
    const s = makeStore();
    s.get().setCampo("ESP", PIB, 1897.5, ESP);
    const id = s.get().activeVersionId as string;
    s.get().setCampo("FRA", PIB, 3000, { ...ESP, [PIB]: 2900 });

    s.get().resetCampos(id, "ESP");
    expect(versionActiva(s).indicadores.ESP).toBeUndefined();
    expect(versionActiva(s).indicadores.FRA).toBeDefined();
  });
});

describe("versionsSlice: setCampo con periodo", () => {
  it("guarda la edición bajo `cod@periodo` y el derivado con su periodo", () => {
    const s = makeStore();
    s.get().setCampo("ESP", PIB, 1897.5, ESP, undefined, "2015");
    const v = versionActiva(s);
    expect(v.indicadores.ESP["pib@2015"]).toBe(1897.5);
    expect(v.indicadores.ESP.pib).toBeUndefined();
    expect(v.indicadores.ESP[`${PIB_PC_COD}@2015`]).toBeCloseTo(38883.196, 3);
    expect(v.derivados.ESP.map((d) => [d.campo, d.periodo])).toEqual([[PIB_PC, "2015"]]);
  });

  it("editar otro periodo no borra la derivación del primero; repetir el mismo la sustituye", () => {
    const s = makeStore();
    s.get().setCampo("ESP", PIB, 1897.5, ESP, undefined, "2015");
    s.get().setCampo("ESP", PIB, 2000, ESP, undefined, "2016");
    expect(versionActiva(s).derivados.ESP.map((d) => d.periodo)).toEqual(["2015", "2016"]);
    s.get().setCampo("ESP", PIB, 2100, ESP, undefined, "2016");
    const v = versionActiva(s);
    // 2015 sigue intacto; en 2016 no hay dos derivaciones del mismo campo y la que
    // queda es la más reciente (operando PIB = 2100).
    expect(v.derivados.ESP.filter((d) => d.periodo === "2015")).toHaveLength(1);
    const d2016 = v.derivados.ESP.filter((d) => d.periodo === "2016");
    expect(new Set(d2016.map((d) => d.campo)).size).toBe(d2016.length);
    expect(d2016.find((d) => d.campo === PIB_PC)?.operandos[PIB]).toBe(2100);
    expect(v.indicadores.ESP["pib@2016"]).toBe(2100);
  });

  it("sin periodo escribe la clave pelada de siempre", () => {
    const s = makeStore();
    s.get().setCampo("ESP", PIB, 1897.5, ESP, undefined, null);
    expect(versionActiva(s).indicadores.ESP.pib).toBe(1897.5);
  });
});

describe("enriquecerConIndicadores: overrides por periodo", () => {
  const items = [
    { clave: "ESP", nombre: "España", partidos: [], participacion: null, ganador: null },
  ] as unknown as ResultadoAmbito[];
  const byCodigo = new Map([["pib", new Map([["ESP", 1725]])]]);
  const overrides = { ESP: { "pib@2015": 1897.5, pob: 50 } };

  it("mirando 2015 aplica la edición de 2015; mirando 2016, el observado", () => {
    const en2015 = enriquecerConIndicadores(items, byCodigo, overrides, undefined, undefined, new Map([["pib", "2015"]]));
    expect(columnas(en2015[0]).indicadores?.pib).toBe(1897.5);
    const en2016 = enriquecerConIndicadores(items, byCodigo, overrides, undefined, undefined, new Map([["pib", "2016"]]));
    expect(columnas(en2016[0]).indicadores?.pib).toBe(1725);
  });

  it("la clave pelada aplica en cualquier periodo, y sin `periodoByCodigo` solo aplica la pelada", () => {
    const out = enriquecerConIndicadores(items, byCodigo, overrides);
    expect(columnas(out[0]).indicadores?.pib).toBe(1725);
    expect(columnas(out[0]).indicadores?.pob).toBe(50);
  });
});

describe("versionsSlice: setCampoAgregado", () => {
  // Dos miembros con PIB 100 y 300 (Σ 400) y su población y per-cápita coherentes.
  const A = { [PIB]: 100, [POB]: 10, [PIB_PC]: 10000 };
  const B = { [PIB]: 300, [POB]: 10, [PIB_PC]: 30000 };
  const miembros = [
    { codigo: "A", valores: A, directo: true },
    { codigo: "B", valores: B, directo: true },
  ];

  it("reparte a los miembros, recalcula sus derivados y crea la simulación una sola vez", () => {
    const s = makeStore();
    const r = s.get().setCampoAgregado({ campo: PIB, valor: 800, valorActual: 400, periodo: "2015", miembros });
    expect(r).toEqual({ conflictos: [] });
    expect(s.get().simVersions).toHaveLength(1);
    const v = versionActiva(s);
    expect(v.indicadores.A["pib@2015"]).toBe(200);
    expect(v.indicadores.B["pib@2015"]).toBe(600);
    // El per-cápita de cada miembro se recalcula con SU población.
    expect(v.indicadores.A[`${PIB_PC_COD}@2015`]).toBeCloseTo(20000, 6);
    expect(v.indicadores.B[`${PIB_PC_COD}@2015`]).toBeCloseTo(60000, 6);
    expect(v.derivados.A[0]).toMatchObject({ campo: PIB_PC, periodo: "2015" });
  });

  it("rechaza sin escribir: licencia, miembro reconstruido, número índice", () => {
    const s = makeStore();
    expect(
      s.get().setCampoAgregado({
        campo: PIB, valor: 1, valorActual: 400, periodo: null,
        miembros: [{ ...miembros[0], noDerivables: new Set([PIB]) }, miembros[1]],
      }).motivo,
    ).toBe("licencia");
    expect(
      s.get().setCampoAgregado({
        campo: PIB, valor: 1, valorActual: 400, periodo: null,
        miembros: [miembros[0], { ...miembros[1], directo: false }],
      }).motivo,
    ).toBe("miembro_reconstruido");
    expect(
      s.get().setCampoAgregado({
        campo: "indicador:tipo_interes", valor: 1, valorActual: 2, periodo: null,
        miembros: [{ codigo: "A", valores: { "indicador:tipo_interes": 2 }, directo: true }],
      }).motivo,
    ).toBe("no_agregable");
    // Nada de lo anterior creó una simulación.
    expect(s.get().activeVersionId).toBe("real");
    expect(s.get().simVersions).toHaveLength(0);
  });

  it("un miembro sin dato queda intacto", () => {
    const s = makeStore();
    s.get().setCampoAgregado({
      campo: PIB, valor: 200, valorActual: 100, periodo: null,
      miembros: [miembros[0], { codigo: "C", valores: {}, directo: true }],
    });
    const v = versionActiva(s);
    expect(v.indicadores.A.pib).toBe(200);
    expect(v.indicadores.C).toBeUndefined();
  });
});

describe("workspace: los campos viajan en el escenario", () => {
  it("roundtrip conserva overrides y fijados, y captura el schema vigente", () => {
    const s = makeStore();
    s.get().setCampo("ESP", PIB, 1897.5, ESP);
    s.get().toggleFijado(POB);

    const payload = s.get().capturarWorkspace();
    // Contra la constante y no contra un literal: este test es sobre los campos, no sobre
    // el número.
    expect(payload.schema).toBe(SCHEMA_WORKSPACE);

    // Se destruye el estado y se restaura desde el payload.
    s.set({ simVersions: [], activeVersionId: "real" });
    s.get().aplicarWorkspace(payload);

    const v = versionActiva(s);
    expect(v.indicadores.ESP.pib).toBe(1897.5);
    expect(v.indicadores.ESP[PIB_PC_COD]).toBeCloseTo(38883.196, 3);
    expect(v.fijados).toEqual([POB]);
  });

  it("roundtrip conserva las claves con periodo y el periodo de cada derivado", () => {
    const s = makeStore();
    s.get().setCampo("ESP", PIB, 1897.5, ESP, undefined, "2015");
    const payload = s.get().capturarWorkspace();
    s.set({ simVersions: [], activeVersionId: "real" });
    s.get().aplicarWorkspace(JSON.parse(JSON.stringify(payload)));
    const v = versionActiva(s);
    expect(v.indicadores.ESP["pib@2015"]).toBe(1897.5);
    expect(v.derivados.ESP[0].periodo).toBe("2015");
  });

  it("una versión guardada sin ediciones generales carga con ellas vacías", () => {
    const s = makeStore();
    const sinEdiciones = {
      schema: SCHEMA_WORKSPACE,
      simulaciones: [{ id: "v-min", label: "Mínima", ambito: "local", base: { kind: "real" }, ops: {} }],
      activeVersionId: "v-min",
    } as unknown as WorkspacePayload;

    s.get().aplicarWorkspace(sinEdiciones);

    const v = versionActiva(s);
    expect(v.label).toBe("Mínima");
    expect(v.indicadores).toEqual({});
    expect(v.fijados).toEqual([]);
    expect(v.derivados).toEqual({});
  });
});

describe("enriquecerConIndicadores: overrides de campo", () => {
  const items: ResultadoAmbito[] = [
    { clave: "ESP", nombre: "España", partidos: [], participacion: null, ganador: null },
    { clave: "FRA", nombre: "Francia", partidos: [], participacion: null, ganador: null },
  ] as unknown as ResultadoAmbito[];

  it("el override pisa al valor observado, y solo en su ubicación", () => {
    const byCodigo = new Map([["pib", new Map([["ESP", 1725], ["FRA", 3000]])]]);
    const out = enriquecerConIndicadores(items, byCodigo, { ESP: { pib: 1897.5 } });
    expect(columnas(out[0]).indicadores?.pib).toBe(1897.5);
    expect(columnas(out[1]).indicadores?.pib).toBe(3000);
  });

  it("un override sin dato observado detrás también llega a la celda", () => {
    const out = enriquecerConIndicadores(items, new Map(), { ESP: { pib: 42 } });
    expect(columnas(out[0]).indicadores?.pib).toBe(42);
    expect(columnas(out[1]).indicadores).toBeUndefined();
  });

  it("sin overrides ni datos devuelve los items intactos (misma identidad)", () => {
    expect(enriquecerConIndicadores(items, new Map(), {})).toBe(items);
  });
});

describe("origen: procedencia de un territorio con campos editados", () => {
  const base: VersionEscenario = {
    id: "v1",
    label: "Sim",
    ambito: "local",
    base: { kind: "real" },
    indicadores: {},
    fijados: [],
    derivados: {},
    ops: {},
  };

  it("un campo editado marca el territorio como «edit»", () => {
    const v = { ...base, indicadores: { ESP: { pib: 1897.5 } } };
    expect(origenDeTerritorio(v, "ESP")).toBe("edit");
    expect(origenDeTerritorio(v, "FRA")).toBe("real");
  });

  it("un campo movido por una relación marca «derivada»", () => {
    const v = {
      ...base,
      indicadores: { ESP: { pib: 1897.5, [PIB_PC_COD]: 38883.196 } },
      derivados: {
        ESP: [
          { campo: PIB_PC, valor: 38883.196, relacion: "pib_pc", operandos: { [POB]: 48.8 }, k: 1e-3 },
        ],
      },
    };
    expect(origenDeTerritorio(v, "ESP")).toBe("derivada");
  });
});
