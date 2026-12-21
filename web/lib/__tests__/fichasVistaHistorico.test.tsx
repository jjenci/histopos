// La incidencia 51: con fronteras históricas y sin métrica, la cabecera no habla de
// elecciones: la ficha «Tiempo» no nombra una elección española y el editor de la
// codificación no ofrece lentes electorales (con su motivo).

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAppStore } from "@/lib/store";
import { FUENTE_FRONTERAS_HIST } from "@/lib/__tests__/fixtures/cartografiasConFecha";

vi.mock("@/lib/query/useFuentesNombradas", () => ({ useFuentesNombradas: () => [] }));
vi.mock("@/lib/query/useFuentesComparables", () => ({
  useFuentesComparables: () => ({ a: null, nombreDe: () => "", fuentes: [] }),
}));
vi.mock("@/lib/query/useAmbito", () => ({
  useAmbito: () => ({ ambito: null, ancestroDe: () => null }),
}));
vi.mock("@/lib/query/useTerritoryData", () => ({
  useTerritoryData: () => ({
    filasNivel: () => [],
    paisItems: [],
    itemsBase: [],
    extensiones: {},
    ambitoDivision: null,
  }),
}));
vi.mock("@/lib/query/territorio/useUnidadesDeLaRaiz", () => ({
  useUnidadesDeLaRaiz: () => ({ nivel: null, unidades: [], servidas: [], nombreDe: () => undefined, cargando: false }),
}));
// Los peldaños de la ficha «Ámbito» y los nombres por clave (fase 3, C12a), sin red.
vi.mock("@/lib/query/territorio/usePasosAmbito", () => ({
  usePasosAmbito: () => ({ pasos: [], nombreDe: () => null, unidadesVista: [] }),
  useEntraAlElegir: () => async () => false,
}));
vi.mock("@/lib/query/useIndicadores", () => ({
  useIndicadores: () => ({ indicadores: [], vocabulario: [] }),
}));
vi.mock("@/lib/dominios/electoral/useElecciones", () => ({
  useElecciones: () => ({
    elecciones: [{ id: "g2023", denominacion: "Generales 2023", fecha: "2023-07-23" }],
  }),
}));
vi.mock("@/lib/query/useHierarchy", () => ({
  useHierarchy: () => ({
    hierarchy: {
      level: () => undefined,
      childLevel: () => null,
      esDescendiente: () => false,
      raiz: { codigo: "ES", nombre: "España", nivel: "nacion" },
      levels: [],
    },
  }),
}));
// La cinta, con el cursor del dominio que se mira (el electoral declara el suyo, `Dominio.marcasTiempo`, D10).
vi.mock("@/lib/query/useEjeTiempo", async () => {
  const { marcasTiempoElectoral } = await import("@/lib/dominios/electoral/tiempo");
  const { useDominioActivo } = await import("@/lib/hooks/useDominioActivo");
  const { useAppStore: store } = await import("@/lib/store");
  return {
    useEjeTiempo: () => {
      const activo = useDominioActivo()?.id;
      const eleccionId = store((s) => s.eleccionId);
      const cursor = activo === "electoral" ? marcasTiempoElectoral({ respuesta: [{ id: "g2023", denominacion: "Generales 2023", fecha: "2023-07-23" }], estado: eleccionId }).cursor : null;
      return { anio: 1500, periodoServido: null, cursor };
    },
  };
});

import FichasVista from "@/components/workbench/FichasVista";

beforeEach(() => {
  useAppStore.setState({ eleccionId: "g2023", lens: { kind: "politico" } });
});
afterEach(() => {
  cleanup();
  useAppStore.setState({ fuenteFronteras: null, dato: { ...useAppStore.getState().dato, metrica: null } });
});

const ficha = (etiqueta: string) => screen.getByRole("button", { name: new RegExp(`^${etiqueta}:`) });

describe("FichasVista con fronteras históricas", () => {
  it("sin fronteras históricas y con el resultado, la ficha Tiempo nombra la elección (control)", () => {
    useAppStore.getState().setDato({ metrica: { kind: "resultado" } });
    render(<FichasVista />);
    expect(ficha("Tiempo").getAttribute("title")).toMatch(/Generales 2023/);
  });

  it("sin dato (el aterrizaje), la ficha Tiempo no nombra ninguna elección", () => {
    render(<FichasVista />);
    expect(ficha("Tiempo").getAttribute("title")).not.toMatch(/Generales/);
  });

  it("al pasar a fronteras históricas, el resultado cae a sin dato y la ficha Tiempo deja la elección", () => {
    useAppStore.getState().setDato({ metrica: { kind: "resultado" } });
    useAppStore.getState().setFuenteFronteras(FUENTE_FRONTERAS_HIST);
    render(<FichasVista />);
    expect(useAppStore.getState().dato.metrica).toBeNull();
    expect(ficha("Tiempo").getAttribute("title")).not.toMatch(/Generales/);
  });

  it("con fronteras históricas y sin métrica, la ficha Tiempo no nombra ninguna elección", () => {
    useAppStore.setState({ fuenteFronteras: FUENTE_FRONTERAS_HIST });
    render(<FichasVista />);
    expect(useAppStore.getState().dato.metrica).toBeNull();
    expect(ficha("Tiempo").getAttribute("title")).not.toMatch(/Generales/);
  });

  it("el editor de Codificación no ofrece lentes electorales y dice por qué", () => {
    useAppStore.setState({ fuenteFronteras: FUENTE_FRONTERAS_HIST });
    render(<FichasVista />);
    fireEvent.click(ficha("Codificación"));
    expect(screen.getAllByText(/Mapa político/).length).toBeGreaterThan(0);
    expect(screen.queryByText("Ganador")).toBeNull();
    expect(screen.queryByText("Participación")).toBeNull();
    expect(screen.getByText(/no hay lentes electorales/)).toBeTruthy();
  });

  it("sin fronteras históricas el editor sí ofrece «Ganador»", () => {
    render(<FichasVista />);
    fireEvent.click(ficha("Codificación"));
    expect(screen.getByText("Ganador")).toBeTruthy();
  });
});

// C2b, ronda 1: con una cartografía que no sirve el nivel en curso (Francia nivel 2 → Natural
// Earth, que solo sirve el 1) la jerarquía no lo tiene; la ficha no enseña la clave en crudo.
describe("Granularidad de un nivel servido que la jerarquía no tiene", () => {
  afterEach(() => useAppStore.setState({ nivel: "pais", drillPath: [] }));

  it("la etiqueta genérica por su profundidad, no «2»", () => {
    useAppStore.setState({ nivel: "2", drillPath: [{ nivel: "pais", codigo: "FRA" }] });
    render(<FichasVista />);
    expect(ficha("Granularidad").textContent).toContain("Divisiones de nivel 2");
  });

  it("una clave que no es un nivel servido (ni está en el catálogo) sale como está, como antes", () => {
    useAppStore.setState({ nivel: "provincia" });
    render(<FichasVista />);
    expect(ficha("Granularidad").textContent).toBe("Granularidadprovincia");
  });
});
