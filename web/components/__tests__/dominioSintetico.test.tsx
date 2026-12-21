import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { FilaAmbito } from "@/lib/core/projection";
import type { DescriptorMedida } from "@/lib/core/medida";
import type { Dominio, InterfazDominio } from "@/lib/dominios/tipos";
import type { PlantillaConsulta } from "@/lib/query/queryTemplates";
import type { QueryMetric } from "@/lib/store/types";

// Un dominio que no existe en la app registra una medida, una columna de partida, una acción de
// columna y una plantilla de consulta (fase 2, E13). Mirando lo suyo, la Tabla abre con su
// columna y su botón, y Consultas ofrece su medida y su plantilla, sin una línea de código de la
// Tabla ni de Consultas que lo nombre: todo sale del registro (catálogo e interfaz). Lo único
// doblado es lo que pide datos (las filas, la red) y cuál es el dominio activo.

const S = vi.hoisted(() => {
  const KIND = "sintetica";
  const medida = { kind: KIND } as unknown as QueryMetric;
  const descriptor = {
    kind: KIND,
    dominio: "sintetico",
    tipo: "numero",
    agregacion: "suma",
    pintado: "coropleta",
    ofrecidaEn: new Set(["tabla", "consulta"]),
    param: "none",
    label: () => "Medida sintética",
    optionLabel: () => "Medida sintética…",
    aTexto: () => KIND,
    deTexto: (resto: string | null) => (resto ? undefined : medida),
    validar: () => medida,
    crear: () => medida,
    leer: () => 7,
  } as unknown as DescriptorMedida;
  const dominio = {
    id: "sintetico",
    claveNombre: "dominios.historico.nombre",
    estado: "estable",
    rutasApi: [],
    medidas: [descriptor],
  } as unknown as Dominio;
  const plantilla: PlantillaConsulta = {
    label: "Sintética por encima de cero",
    description: "La plantilla del dominio sintético.",
    build: () => ({
      label: "Sintética > 0", highlightColor: "#000", periodo: null, nivel: null, mode: "match", gradientMetric: null,
      root: { kind: "leaf", condition: { metric: medida, operator: "gt", value: 0 } },
    }),
  };
  const interfaz: InterfazDominio = {
    id: "sintetico",
    tabla: {
      columnasPartida: () => [medida],
      acciones: [
        {
          id: "otra",
          Componente: ({ anadir, className }) => (
            <button className={className} onClick={() => anadir([medida])}>
              + sintética
            </button>
          ),
        },
      ],
    },
    plantillasConsulta: () => [plantilla],
  };
  return { medida, dominio, interfaz, plantilla };
});

vi.mock("@/lib/dominios/interfaz", async () => {
  const real = await vi.importActual<typeof import("@/lib/dominios/interfaz")>("@/lib/dominios/interfaz");
  const { crearRegistro, TODOS } = await vi.importActual<typeof import("@/lib/dominios/registro")>("@/lib/dominios/registro");
  const registro = crearRegistro([...TODOS, S.dominio], new Set());
  return {
    ...real,
    INTERFAZ: real.crearInterfaz(registro, [...TODOS.map((d) => d.id), "sintetico"], [...real.INTERFACES, S.interfaz]),
  };
});
// Lo que se mira es del dominio sintético.
vi.mock("@/lib/hooks/useDominioActivo", () => ({ useDominioActivo: () => S.dominio }));

const fila = (codigo: string, nombre: string): FilaAmbito => ({
  clave: codigo, nombre, color: null, etiqueta: null, valores: [7], procedencias: [null],
  sujeto: { tipo: "ubicacion", codigo },
});
const ITEMS = [{ id: 1, clave: "08", nombre: "Barcelona" }, { id: 2, clave: "28", nombre: "Madrid" }];
const QUERY = {
  id: "q1", label: "Todas", highlightColor: "#f59e0b", mode: "match", gradientMetric: null,
  root: { kind: "and", children: [] },
};
const STATE = {
  nivel: "provincia",
  eleccionId: "e",
  selectedCodigo: null,
  lens: { kind: "politico" },
  fuenteFronteras: null,
  dato: { metrica: null, dimensiones: undefined },
  datosSeleccion: [],
  datoEnMapa: null,
  formulas: [],
  savedQueries: [QUERY],
  activeQueryId: "q1",
  selectionGroups: [],
  setInspectorFocoGrupo: vi.fn(),
  anadirDatoSeleccion: vi.fn(),
  mostrarDatoSeleccion: vi.fn(),
  elegirDatoSeleccion: vi.fn(),
  quitarDatoSeleccion: vi.fn(),
  setDato: vi.fn(),
  createQuery: vi.fn(),
  deleteQuery: vi.fn(),
  setActiveQuery: vi.fn(),
  updateQuery: vi.fn(),
  setLens: vi.fn(),
  createGroup: vi.fn(),
  setActiveGroup: vi.fn(),
  toggleInActiveGroup: vi.fn(),
};
vi.mock("@/lib/store", () => ({ useAppStore: (sel: (s: typeof STATE) => unknown) => sel(STATE) }));
vi.mock("@tanstack/react-virtual", () => ({
  useVirtualizer: ({ count }: { count: number }) => ({
    getTotalSize: () => count * 28,
    getVirtualItems: () => Array.from({ length: count }, (_, i) => ({ index: i, start: i * 28, end: (i + 1) * 28, size: 28, key: i })),
    scrollToIndex: vi.fn(),
    measureElement: vi.fn(),
  }),
}));
vi.mock("@/lib/query/useSlice", () => ({
  useAmbitoSlice: () => ({
    rows: [fila("08", "Barcelona"), fila("28", "Madrid")],
    filasSujetos: [],
    items: ITEMS,
    itemsBase: ITEMS,
    ctxSujetos: { grupos: [], fusiones: [], hierarchy: null, nivel: "provincia", nombreAmbito: "España" },
    ctx: new Map(),
    registry: {},
    periodoByCodigo: new Map(),
    loading: false,
  }),
}));
vi.mock("@/lib/query/useTerritoryData", async () => {
  const { createContext } = await import("react");
  return { TerritoryDataContext: createContext(null), useTerritoryData: () => ({ items: ITEMS, itemsBase: ITEMS }) };
});
vi.mock("@/lib/query/useIndicadores", () => ({
  useIndicadores: () => ({ indicadores: [], vocabulario: [], loading: false }),
}));
vi.mock("@/lib/query/useDatoActivo", () => ({
  metricaDelDato: (d: { metrica: unknown }) => d.metrica ?? null,
  reqDe: () => ({}),
  useDatoActivo: () => ({ loading: false, enriquecer: (items: unknown[]) => items }),
}));
vi.mock("@/lib/query/useCrossEleccionData", () => ({ useCrossEleccionData: () => ({ ctx: new Map(), loading: false }) }));
vi.mock("@/lib/query/useSavedViews", () => ({
  useSavedViews: () => ({
    views: [], loading: false, error: null,
    create: { mutate: vi.fn(), isPending: false },
    remove: { mutate: vi.fn(), isPending: false },
  }),
}));
vi.mock("@/lib/query/useEdicionCampo", () => ({
  useEdicionCampo: () => ({ bloqueoDe: () => undefined, editar: vi.fn(), origenDe: () => "real" }),
}));
vi.mock("@/lib/store/useTerritoryInteraction", () => ({
  useTerritoryInteraction: () => ({ hoverTerritory: vi.fn(), selectTerritory: vi.fn() }),
}));
vi.mock("@/lib/query/useFuentesNombradas", () => ({ useFuentesNombradas: () => [] }));
vi.mock("@/lib/query/useFronterasHist", () => ({ useFronterasHist: () => ({ creditos: [] }) }));
vi.mock("@/components/charts/export", () => ({ exportCSV: vi.fn() }));

import TablaPanel from "@/components/panels/TablaPanel";
import QueryPanel from "@/components/panels/QueryPanel";
import { instalarCatalogo } from "@/lib/core/medida";
import { crearRegistro, REGISTRO, TODOS } from "@/lib/dominios/registro";

beforeAll(() => {
  // El catálogo de la app con la medida sintética (lo que instala el registro de un build que
  // trajera el dominio).
  instalarCatalogo(crearRegistro([...TODOS, S.dominio], new Set()).catalogo);
});
afterAll(() => instalarCatalogo(REGISTRO.catalogo));
afterEach(cleanup);

/** Los `value` de las opciones de un `<select>`. */
const opciones = (select: Element) => Array.from(select.querySelectorAll("option")).map((o) => o.getAttribute("value"));

describe("un dominio sintético en la Tabla", () => {
  it("abre con su columna de partida, ofrece su medida y su acción de columna, y nada electoral", () => {
    render(<TablaPanel />);
    const cabeceras = screen.getAllByRole("columnheader").slice(2).map((c) => c.textContent);
    expect(cabeceras).toEqual(["Medida sintética"]);
    const selector = screen.getAllByRole("combobox")[0];
    expect(opciones(selector)).toContain("sintetica");
    expect(opciones(selector)).not.toContain("participacion");
    expect(screen.queryByText("+ bloques")).toBeNull();
    fireEvent.click(screen.getByText("+ sintética"));
    expect(screen.getAllByRole("columnheader")).toHaveLength(4);
  });
});

describe("un dominio sintético en Consultas", () => {
  it("su plantilla sale en la lista y su medida en el constructor de condiciones", () => {
    render(<QueryPanel />);
    fireEvent.click(screen.getByText("Plantillas"));
    expect(screen.getByText(S.plantilla.label)).toBeTruthy();
    expect(screen.queryByText("Ganadas por un partido")).toBeNull();
    // La condición nueva arranca en la primera medida ofrecida: la suya.
    fireEvent.click(screen.getByText("+ Añadir condición"));
    const root = STATE.updateQuery.mock.lastCall?.[1].root as { children: { condition: { metric: unknown } }[] };
    expect(root.children[0].condition.metric).toEqual(S.medida);
  });
});
