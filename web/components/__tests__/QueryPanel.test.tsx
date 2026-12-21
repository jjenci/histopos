import { conBloque } from "@/lib/__tests__/_bloque";
import type { ResultadoPlano } from "@/lib/dominios/electoral/tipos";
import { describe, it, expect, vi, afterAll, afterEach, beforeAll, beforeEach } from "vitest";
import { conColumnas } from "@/lib/__tests__/_columnas";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { createSelectionSlice, MAX_GROUPS } from "@/lib/store/selectionSlice";
import type { AppState } from "@/lib/store/types";

// «→ Grupo de selección» vuelca las coincidencias de la consulta en un grupo NUEVO.
// Con el máximo de grupos no hay grupo nuevo que crear, y `createGroup` devuelve el id
// del último: el botón alternaba las coincidencias dentro de ese grupo ajeno.

const ubi = (codigo: string, nombre: string): ResultadoAmbito =>
  conBloque({ id: 1, clave: codigo, nombre, ganador: null, partidos: [], participacion: null } as unknown as ResultadoPlano) as ResultadoAmbito;
const ITEMS = [ubi("08", "Barcelona"), ubi("28", "Madrid")];

const QUERY = {
  id: "q1",
  label: "Todas",
  highlightColor: "#f59e0b",
  root: { kind: "and", children: [] }, // sin condiciones: coincide con todos
  mode: "match",
  gradientMetric: null,
};

// El slice de selección REAL sobre un store de bolsillo: lo que se comprueba es qué
// les pasa a los grupos, no a qué funciones se llama.
let state = {} as AppState;
const set = (partial: unknown) => {
  const next = typeof partial === "function" ? (partial as (s: AppState) => Partial<AppState>)(state) : partial;
  state = { ...state, ...(next as Partial<AppState>) };
};
const get = () => state;

// Con `getState`: las plantillas electorales leen la elección que se mira (sus valores por defecto, P10b).
vi.mock("@/lib/store", () => ({
  useAppStore: Object.assign((sel: (s: AppState) => unknown) => sel(state), { getState: () => state }),
}));
vi.mock("@/lib/query/useTerritoryData", () => ({ useTerritoryData: () => ({ items: ITEMS }) }));
vi.mock("@/lib/query/useCrossEleccionData", () => ({
  useCrossEleccionData: () => ({ ctx: new Map(), loading: false }),
}));
vi.mock("@/lib/query/useSavedViews", () => ({
  useSavedViews: () => ({
    views: [], loading: false, error: null,
    create: { mutate: vi.fn(), isPending: false },
    remove: { mutate: vi.fn(), isPending: false },
  }),
}));
vi.mock("@/components/panels/MetricPicker", () => ({ default: () => <span>picker</span> }));
const exportCSV = vi.hoisted(() => vi.fn());
vi.mock("@/components/charts/export", () => ({ exportCSV }));
// Los créditos de las fuentes históricas que se estén dibujando; vacío = el fichero de siempre.
let creditosFronteras: unknown[] = [];
vi.mock("@/lib/query/useFronterasHist", () => ({ useFronterasHist: () => ({ creditos: creditosFronteras }) }));
// El dominio y el dato activo los fija cada prueba; el enriquecedor pega la renta a mano.
let dominio: "elecciones" | "datos" = "elecciones";
vi.mock("@/lib/hooks/useDominioActivo", () => ({
  useDominioActivo: () => (dominio === "elecciones" ? { id: "electoral" } : null),
}));
vi.mock("@/lib/query/useIndicadores", () => ({
  useIndicadores: () => ({ indicadores: [{ codigo: "renta", nombre: "Renta media" }], vocabulario: [], loading: false }),
}));
vi.mock("@/lib/query/useDatoActivo", () => ({
  metricaDelDato: (d: { metrica: unknown }) => d.metrica,
  useDatoActivo: () => ({
    loading: false,
    enriquecer: (items: ResultadoAmbito[]) =>
      items.map((it) => conColumnas({ ...it, indicadores: { renta: it.clave === "08" ? 30 : 10 } })),
  }),
}));

import QueryPanel from "@/components/panels/QueryPanel";
import { creditosDeFronteras } from "@/lib/dominios/historico/atribucionFronteras";
import { ATRIBUCION_HBM, HBM } from "@/lib/__tests__/fixturesFronterasHist";
import type { ResultadoAmbito } from "@/lib/dominios/electoral/tipos";
import { vaciarCatalogoElectoral } from "@/lib/dominios/electoral/catalogo";
import { registrarCatalogoConPlantillas } from "@/lib/dominios/electoral/__tests__/_catalogoElectoral";

// Las plantillas electorales con los valores por defecto del catálogo de la BD (P10b).
beforeAll(registrarCatalogoConPlantillas);
afterAll(vaciarCatalogoElectoral);

beforeEach(() => {
  dominio = "elecciones";
  creditosFronteras = [];
  exportCSV.mockClear();
  state = {
    nivel: "provincia",
    dato: { metrica: null, dimensiones: undefined },
    savedQueries: [QUERY],
    activeQueryId: "q1",
    lens: { kind: "ganador" },
    createQuery: vi.fn(),
    deleteQuery: vi.fn(),
    setActiveQuery: vi.fn(),
    updateQuery: vi.fn(),
    setLens: vi.fn(),
    ...createSelectionSlice(set as never, get as never, {} as never),
  } as unknown as AppState;
});
afterEach(cleanup);

const miembrosDe = () => state.selectionGroups.map((g) => g.miembros.map((m) => m.codigo));

describe("QueryPanel · → Grupo de selección", () => {
  it("con hueco crea un grupo con las coincidencias", () => {
    render(<QueryPanel />);
    fireEvent.click(screen.getByText("→ Grupo de selección"));
    expect(state.selectionGroups).toHaveLength(1);
    expect(state.selectionGroups[0].label).toBe("Resultado: Todas");
    expect(miembrosDe()).toEqual([["08", "28"]]);
  });

  it("con el máximo de grupos no toca ninguno y lo dice", () => {
    for (let i = 0; i < MAX_GROUPS; i++) state.createGroup(`G${i}`);
    // El último grupo ya tiene Madrid: alternar las coincidencias se lo quitaba y le
    // añadía Barcelona.
    state.toggleInGroup(state.selectionGroups[MAX_GROUPS - 1].id, "28");
    const antes = miembrosDe();
    const activo = state.activeGroupId;

    render(<QueryPanel />);
    const boton = screen.getByText("→ Grupo de selección") as HTMLButtonElement;
    expect(boton.disabled).toBe(true);
    expect(boton.title).toContain(`Máximo de ${MAX_GROUPS} grupos`);
    fireEvent.click(boton);

    expect(state.selectionGroups).toHaveLength(MAX_GROUPS);
    expect(miembrosDe()).toEqual(antes);
    expect(state.activeGroupId).toBe(activo);
  });
});

// Con un indicador activo el panel sigue existiendo: las condiciones leen
// indicadores, la tabla de coincidencias enseña sus valores y una consulta que
// hable de votos se queda en espera en vez de contar un cero.
describe("QueryPanel · dominio de datos", () => {
  const RENTA = { kind: "indicador", codigo: "renta" };

  beforeEach(() => {
    dominio = "datos";
    state = { ...state, dato: { metrica: RENTA, dimensiones: undefined } } as unknown as AppState;
  });

  it("evalúa condiciones sobre el indicador y enseña su valor por coincidencia", () => {
    state.savedQueries = [
      {
        ...QUERY,
        root: { kind: "leaf", condition: { metric: RENTA, operator: "gt", value: 20 } },
      },
    ] as never;
    render(<QueryPanel />);
    // 1 territorio coincide (Barcelona: 30); las filas van virtualizadas y jsdom no
    // tiene alto, así que lo que se comprueba es el recuento y la cabecera.
    expect(screen.getByText("1")).toBeTruthy();
    expect(screen.getByText(/territorios coinciden de 2/)).toBeTruthy();
    expect(screen.getByText("Renta media")).toBeTruthy(); // la columna es el indicador
    expect(screen.queryByText("Ganador")).toBeNull();
  });

  it("una consulta electoral no se evalúa con un dato: lo dice y no deja resaltar", () => {
    state.savedQueries = [
      {
        ...QUERY,
        root: { kind: "leaf", condition: { metric: { kind: "ganador" }, operator: "eq", value: "PP" } },
      },
    ] as never;
    render(<QueryPanel />);
    expect(screen.getByRole("note").textContent).toContain("lee métricas de una elección");
    // El aviso no va solo en color (§4.1): lleva su icono.
    expect(screen.getByRole("note").querySelector("svg")).not.toBeNull();
    expect((screen.getByText("Resaltar en mapa") as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByText(/territorios coinciden/)).toBeNull();
  });

  it("las plantillas son las del indicador activo", () => {
    render(<QueryPanel />);
    fireEvent.click(screen.getByText("Plantillas"));
    expect(screen.getByText("Renta media (gradiente)")).toBeTruthy();
    expect(screen.queryByText("Ganadas por un partido")).toBeNull();
  });
});

describe("QueryPanel · CSV con una fuente histórica", () => {
  const CSV = /CSV/;

  it("abre con la atribución y la licencia de la fuente", () => {
    creditosFronteras = creditosDeFronteras(HBM, null);
    render(<QueryPanel />);
    fireEvent.click(screen.getByRole("button", { name: CSV }));
    const filas = exportCSV.mock.lastCall?.[2] as unknown[][];
    const comentarios = filas.filter((f) => String(f[0]).startsWith("# ")).map((f) => f[0]);
    expect(comentarios).toContain(`# ${ATRIBUCION_HBM}`);
    expect(comentarios.some((l) => String(l).includes(HBM.codigoUrl as string))).toBe(true);
    expect(String(filas[0][0]).startsWith("# ")).toBe(true);
  });

  it("sin ella el fichero es el de siempre", () => {
    render(<QueryPanel />);
    fireEvent.click(screen.getByRole("button", { name: CSV }));
    const filas = exportCSV.mock.lastCall?.[2] as unknown[][];
    expect(filas.some((f) => String(f[0]).startsWith("# "))).toBe(false);
    // La primera columna se llama como siempre en el fichero, aunque en la app sea `clave` (C14b).
    expect((exportCSV.mock.lastCall?.[1] as string[])[0]).toBe("codigo_ine");
  });
});

// Una sola lista de medidas y la misma regla de columnas y plantillas para todos los dominios
// (fase 2, E13; UI-12, UI-35, UI-36): lo que aporta cada dominio sale del registro.
describe("QueryPanel · por dominio", () => {
  const RENTA = { kind: "indicador", codigo: "renta" };
  const conRenta = () => {
    state.savedQueries = [
      { ...QUERY, root: { kind: "leaf", condition: { metric: RENTA, operator: "gt", value: 20 } } },
    ] as never;
  };
  const cabeceras = () => screen.getAllByRole("columnheader").map((c) => c.textContent);
  /** La condición que crea «+ Añadir condición» (`updateQuery(id, { root })`). */
  const condicionNueva = () => {
    fireEvent.click(screen.getByText("+ Añadir condición"));
    const root = (state.updateQuery as ReturnType<typeof vi.fn>).mock.lastCall?.[1].root as {
      children: { condition: { metric: { kind: string } } }[];
    };
    return root.children.at(-1)!.condition;
  };

  it("con una elección, una consulta que cruza «renta > X» enseña la renta junto a las de siempre", () => {
    conRenta();
    render(<QueryPanel />);
    expect(cabeceras()).toEqual(["Territorio", "Ganador", "Participación", "Censo", "Renta media"]);
  });

  it("con una elección, la condición nueva arranca en la participación y las plantillas son las electorales", () => {
    render(<QueryPanel />);
    expect(condicionNueva().metric).toEqual({ kind: "participacion" });
    fireEvent.click(screen.getByText("Plantillas"));
    expect(screen.getByText("Ganadas por un partido")).toBeTruthy();
  });

  describe("sin dato", () => {
    beforeEach(() => {
      dominio = "datos";
    });

    it("la condición nueva nace con un indicador, no con la participación (UI-12)", () => {
      render(<QueryPanel />);
      expect(condicionNueva()).toMatchObject({ metric: { kind: "indicador" }, operator: "gte", value: 0 });
    });

    it("no hay plantillas ni columnas electorales", () => {
      conRenta();
      render(<QueryPanel />);
      expect(cabeceras()).toEqual(["Territorio", "Renta media"]);
      fireEvent.click(screen.getByText("Plantillas"));
      expect(screen.queryByText("Ganadas por un partido")).toBeNull();
      expect(screen.queryByText(/gradiente/)).toBeNull();
    });
  });
});

