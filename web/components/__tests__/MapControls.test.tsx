import { conBloque } from "@/lib/__tests__/_bloque";
import type { ResultadoPlano } from "@/lib/dominios/electoral/tipos";
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import type { SelectionGroup } from "@/lib/types";

// El atajo «fusionar» del recordatorio de grupo. La fusión se hace con las unidades del
// nivel en pantalla y su rótulo por defecto tiene que nombrarlas a ELLAS: los códigos
// se repiten entre niveles (CCAA 09 = Cataluña, provincia 09 = Burgos).

const crearFusion = vi.fn<(f: { nivel: string; codigos: string[]; label: string }) => string | null>(() => "f1");

const ubi = (codigo: string, nombre: string): ResultadoAmbito =>
  conBloque({ id: 1, clave: codigo, nombre, ganador: null, partidos: [], participacion: null } as unknown as ResultadoPlano) as ResultadoAmbito;

const PROVINCIAS = [ubi("09", "Burgos"), ubi("13", "Ciudad Real"), ubi("28", "Madrid")];
const CCAA = [ubi("AGG:ccaa:09", "Cataluña"), ubi("AGG:ccaa:13", "Comunidad de Madrid")];

const grupo = (miembros: SelectionGroup["miembros"]): SelectionGroup => ({
  id: "g1", label: "Mi grupo", color: "#3b82f6", miembros,
});

const STATE = {
  nivel: "ccaa",
  expandidas: [] as string[],
  colapsadas: [] as string[],
  modoLibre: false,
  setModoLibre: vi.fn(),
  navegacionZoom: false,
  setNavegacionZoom: vi.fn(),
  fichaHover: false,
  setFichaHover: vi.fn(),
  resetFrontera: vi.fn(),
  activeGroupId: "g1",
  selectionGroups: [] as SelectionGroup[],
  gruposVisibles: true,
  setGruposVisibles: vi.fn(),
  gruposEstilo: "relleno",
  setGruposEstilo: vi.fn(),
  fronterasSuperiores: true,
  setFronterasSuperiores: vi.fn(),
  setInspectorFocoGrupo: vi.fn(),
  setWbPanelTab: vi.fn(),
  setWbSeccion: vi.fn(),
  crearFusion,
  fusiones: [] as unknown[],
  reasignaciones: [] as unknown[],
  fusionesVisibles: true,
  setFusionesVisibles: vi.fn(),
  onboardingDismissed: true,
};
let itemsBase: ResultadoAmbito[] = CCAA;

vi.mock("@/lib/store", () => ({ useAppStore: (sel: (s: typeof STATE) => unknown) => sel(STATE) }));
vi.mock("@/lib/query/useAmbito", () => ({ useAmbito: () => ({ ambito: null }) }));
// Sin jerarquía: la frontera de detalle no opera y no hay pista del gesto (fase 3, C11: por la jerarquía).
vi.mock("@/lib/query/useHierarchy", async () => {
  const { buildHierarchy } = await import("@/lib/core/hierarchy");
  const hierarchy = buildHierarchy(undefined);
  return { useHierarchy: () => ({ hierarchy }) };
});
vi.mock("@/lib/query/useTerritoryData", () => ({
  // Las filas que el punto único conoce de un nivel (fase 3, C6b: antes `provItems`, siempre las provincias).
  useTerritoryData: () => ({ filasNivel: (n: string) => (n === "provincia" ? PROVINCIAS : []), itemsBase }),
}));
vi.mock("@/components/map/FronteraToolbar", () => ({ default: () => null }));
vi.mock("@/components/map/FuenteFronterasSelector", () => ({ default: () => null }));
vi.mock("@/components/map/OpcionesMapaMovil", () => ({ default: () => null }));
vi.mock("@/components/map/MapaBaseSelector", () => ({ default: () => null }));

import MapControls from "@/components/map/MapControls";
import { ocultoA } from "./anchoSimulado";
import type { ResultadoAmbito } from "@/lib/dominios/electoral/tipos";

beforeEach(() => {
  crearFusion.mockClear();
  STATE.setWbSeccion.mockClear();
});
afterEach(cleanup);

describe("MapControls · fusionar el grupo activo", () => {
  it("en la vista de CCAA rotula con las comunidades, no con las provincias homónimas", () => {
    STATE.nivel = "ccaa";
    itemsBase = CCAA;
    STATE.selectionGroups = [grupo([{ nivel: "ccaa", codigo: "09" }, { nivel: "ccaa", codigo: "13" }])];
    render(<MapControls />);
    fireEvent.click(screen.getByText("fusionar"));
    const f = crearFusion.mock.calls[0][0];
    expect(f.nivel).toBe("ccaa");
    expect(f.codigos).toEqual(["09", "13"]);
    expect(f.label).toBe("Cataluña + Comunidad de Madrid"); // era «Burgos + Ciudad Real»
    // La fusión se gestiona en Grupos › Unidades del escenario, y allí se lleva la vista.
    expect(STATE.setWbSeccion).toHaveBeenCalledWith("comparacion", "unidades");
  });

  it("en la vista de provincias sigue rotulando con las provincias", () => {
    STATE.nivel = "provincia";
    itemsBase = PROVINCIAS;
    STATE.selectionGroups = [grupo([{ nivel: "provincia", codigo: "09" }, { nivel: "provincia", codigo: "28" }])];
    render(<MapControls />);
    fireEvent.click(screen.getByText("fusionar"));
    expect(crearFusion.mock.calls[0][0].label).toBe("Burgos + Madrid");
  });
});

describe("MapControls · sin control «Marca» de reconstruido", () => {
  it("ya no hay conmutador Normal / Suave: la trama que regulaba se retiró del mapa", () => {
    render(<MapControls />);
    expect(screen.queryByTestId("marca-derivados")).toBeNull();
    expect(screen.queryByRole("button", { name: "Suave" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Normal" })).toBeNull();
  });
});

describe("MapControls · fronteras del nivel superior", () => {
  it("encendido: aria-pressed, título de ocultar y un clic las apaga", () => {
    STATE.fronterasSuperiores = true;
    STATE.setFronterasSuperiores.mockClear();
    render(<MapControls />);
    const boton = screen.getByRole("button", { name: "Fronteras superiores" });
    expect(boton.getAttribute("aria-pressed")).toBe("true");
    expect(boton.getAttribute("title")).toBe("Ocultar las fronteras del nivel superior");
    fireEvent.click(boton);
    expect(STATE.setFronterasSuperiores).toHaveBeenCalledWith(false);
  });

  it("apagado: título de mostrar y un clic las enciende", () => {
    STATE.fronterasSuperiores = false;
    STATE.setFronterasSuperiores.mockClear();
    render(<MapControls />);
    const boton = screen.getByRole("button", { name: "Fronteras superiores" });
    expect(boton.getAttribute("aria-pressed")).toBe("false");
    expect(boton.getAttribute("title")).toBe("Mostrar las fronteras del nivel superior");
    fireEvent.click(boton);
    expect(STATE.setFronterasSuperiores).toHaveBeenCalledWith(true);
    STATE.fronterasSuperiores = true;
  });
});

describe("MapControls · chip de fusiones y reasignaciones", () => {
  afterEach(() => {
    STATE.fusiones = [];
    STATE.reasignaciones = [];
  });

  it("«N fusiones» abre Grupos en el bloque «Unidades del escenario»", () => {
    STATE.fusiones = [{ id: "f1" }, { id: "f2" }];
    render(<MapControls />);
    const boton = screen.getByText("2 fusiones");
    expect(boton.getAttribute("title")).toMatch(/Grupos › Unidades del escenario/);
    fireEvent.click(boton);
    expect(STATE.setWbSeccion).toHaveBeenCalledWith("comparacion", "unidades");
  });

  it("«N reasignaciones» también: ya no hay sección «Funcionalidades»", () => {
    STATE.reasignaciones = [{ id: "r1" }];
    render(<MapControls />);
    const boton = screen.getByRole("button", { name: /1 reasignación/ });
    expect(boton.getAttribute("title")).toMatch(/Grupos › Unidades del escenario/);
    expect(boton.getAttribute("title")).not.toMatch(/Funcionalidades/);
    fireEvent.click(boton);
    expect(STATE.setWbSeccion).toHaveBeenCalledWith("comparacion", "unidades");
  });
});

describe("MapControls · en móvil (§8)", () => {
  it("los chips de escritorio se retiran por debajo de sm; los reúne el ⚙ «Opciones del mapa»", () => {
    STATE.fusiones = [{ id: "f1" }];
    STATE.selectionGroups = [grupo([{ nivel: "ccaa", codigo: "09" }])];
    render(<MapControls />);
    STATE.fusiones = [];
    STATE.selectionGroups = [];
    for (const el of [
      screen.getByTestId("navegacion-zoom"),
      screen.getByRole("button", { name: "Ficha" }),
      screen.getByRole("group", { name: "Cómo se dibuja el mapa" }),
      screen.getByRole("button", { name: "Grupos" }),
      screen.getByText("1 fusión"),
    ]) {
      expect(ocultoA(el, 390)).toBe(true);
      expect(ocultoA(el, 640)).toBe(false);
    }
  });
});
