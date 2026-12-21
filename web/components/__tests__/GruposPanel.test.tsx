import { conBloque } from "@/lib/__tests__/_bloque";
import type { ResultadoPlano } from "@/lib/dominios/electoral/tipos";
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { buildHierarchy } from "@/lib/core/hierarchy";
import type { SelectionGroup } from "@/lib/types";

// La lista de un grupo enseña miembros de CUALQUIER nivel, pero cada fila lleva sólo el
// código con el que se pinta. Estas pruebas fijan que lo que sale de la lista hacia el
// store es el MIEMBRO (nivel + código) y no ese código a secas, y que la fusión del
// grupo se rotula con las unidades del nivel en pantalla.

const selectTerritory = vi.fn();
const selectMiembro = vi.fn();
const setInspectorFocoGrupo = vi.fn();
const quitarMiembroDeGrupo = vi.fn();
const crearFusion = vi.fn<(f: { nivel: string; codigos: string[]; label: string }) => string | null>(() => null);

const H = buildHierarchy({
  niveles: [
    { key: "ccaa", depth: 0, entityType: "ca", labelSing: "CCAA", labelPlur: "CCAA" },
    { key: "provincia", depth: 1, entityType: "provincia", labelSing: "Prov", labelPlur: "Provs" },
  ],
  edges: [{ hijoCodigo: "09", hijoNivel: "provincia", padreCodigo: "07", padreNivel: "ccaa" }],
  raiz: null,
});

const ubi = (codigo: string, nombre: string): ResultadoAmbito =>
  conBloque({ id: 1, clave: codigo, nombre, ganador: null, partidos: [], participacion: null } as unknown as ResultadoPlano) as ResultadoAmbito;

// Vista por CCAA: los items del nivel son las comunidades; las provincias van aparte.
const CCAA = [ubi("AGG:ccaa:09", "Cataluña"), ubi("AGG:ccaa:13", "Madrid")];
const PROVINCIAS = [ubi("09", "Burgos"), ubi("13", "Ciudad Real")];

const GRUPO: SelectionGroup = {
  id: "g1",
  label: "Mixto",
  color: "#3b82f6",
  miembros: [
    { nivel: "ccaa", codigo: "13" },
    { nivel: "provincia", codigo: "09" }, // Burgos; en la vista de CCAA «09» es Cataluña
    { nivel: "ccaa", codigo: "09" },
  ],
};

const soltarWbAncla = vi.fn();

const STATE = {
  selectionGroups: [GRUPO],
  activeGroupId: "g1",
  inspectorFocoGrupoId: "g1" as string | null,
  nivel: "ccaa",
  modoLibre: false,
  grupoReparto: "suma",
  fusiones: [],
  createGroup: vi.fn(),
  deleteGroup: vi.fn(),
  renameGroup: vi.fn(),
  setActiveGroup: vi.fn(),
  restoreGroup: vi.fn(),
  quitarMiembroDeGrupo,
  setModoLibre: vi.fn(),
  setGrupoReparto: vi.fn(),
  setInspectorFocoGrupo,
  setWbPanelTab: vi.fn(),
  crearFusion,
  wbAncla: null as "unidades" | null,
  soltarWbAncla,
};

vi.mock("@/lib/store", () => ({ useAppStore: (sel: (s: typeof STATE) => unknown) => sel(STATE) }));
// Mirando datos: ningún dominio pone nada en el hueco de Grupos.
vi.mock("@/lib/hooks/useDominioActivo", () => ({ useDominioActivo: () => null }));
// Mirando datos: ningún dominio añade columnas a la lista de miembros.
// El nombre por clave de un miembro sin fila (R39): sin React Query en la prueba.
const nombresPorClave = new Map<string, string>();
vi.mock("@/lib/query/territorio/nombresUbicacion", () => ({
  useNombresDeUbicaciones: () => (m: { codigo: string }) => nombresPorClave.get(m.codigo) ?? null,
}));
vi.mock("@/lib/hooks/useColumnasLista", () => ({ useColumnasLista: () => [] }));
vi.mock("@/lib/query/useHierarchy", () => ({ useHierarchy: () => ({ hierarchy: H, isLoading: false }) }));
vi.mock("@/lib/query/useTerritoryData", () => ({
  // Las filas de un nivel que no es el de la vista (fase 3, C6b: antes `scenProvAjustado`, las provincias).
  useTerritoryData: () => ({ items: CCAA, filasNivel: (n: string) => (n === "provincia" ? PROVINCIAS : []) }),
}));
vi.mock("@/lib/query/useDatoActivo", () => ({
  useDatoActivo: () => ({ metrica: null, enriquecer: (items: ResultadoAmbito[]) => items }),
}));
vi.mock("@/lib/query/useSavedAmbitos", () => ({
  useSavedAmbitos: () => ({ ambitos: [], loading: false, saving: false, removing: false }),
}));
vi.mock("@/lib/store/useTerritoryInteraction", () => ({
  useTerritoryInteraction: () => ({ selectTerritory, selectMiembro }),
}));
// Las tarjetas de «Unidades del escenario» tienen sus propias pruebas
// (`TarjetaReasignar.test.tsx`); aquí solo importa DÓNDE se enseñan.
vi.mock("@/components/panels/FuncionalidadesPanel", () => ({
  TarjetaFusionar: () => <section data-testid="tarjeta-fusionar" />,
  TarjetaReasignar: () => <section data-testid="tarjeta-reasignar" />,
}));

import GruposPanel from "@/components/panels/GruposPanel";
import type { ResultadoAmbito } from "@/lib/dominios/electoral/tipos";

const scrollIntoView = vi.fn();

beforeEach(() => {
  // jsdom no implementa el desplazamiento.
  Element.prototype.scrollIntoView = scrollIntoView;
  scrollIntoView.mockClear();
  soltarWbAncla.mockClear();
  STATE.wbAncla = null;
  STATE.fusiones = [];
  selectTerritory.mockClear();
  selectMiembro.mockClear();
  setInspectorFocoGrupo.mockClear();
  quitarMiembroDeGrupo.mockClear();
  crearFusion.mockClear();
});
afterEach(cleanup);

describe("GruposPanel · clic en una ubicación del grupo", () => {
  it("selecciona el miembro que nombra la fila, no su código leído en el nivel en pantalla", () => {
    render(<GruposPanel />);
    // La fila de Burgos es la segunda, en el orden del grupo.
    fireEvent.click(screen.getAllByTitle(/^Ver .* en el Inspector$/)[1]);
    expect(selectMiembro).toHaveBeenCalledWith({ nivel: "provincia", codigo: "09" });
    expect(selectTerritory).not.toHaveBeenCalled();
    expect(setInspectorFocoGrupo).toHaveBeenCalledWith(null); // suelta el grupo
  });

  it("un miembro del nivel en pantalla también viaja con su nivel", () => {
    render(<GruposPanel />);
    fireEvent.click(screen.getAllByTitle(/^Ver .* en el Inspector$/)[0]);
    expect(selectMiembro).toHaveBeenCalledWith({ nivel: "ccaa", codigo: "13" });
  });
});

describe("GruposPanel · dos filas con el mismo código", () => {
  it("cada una actúa sobre su miembro (provincia 09 y CCAA 09 conviven en el grupo)", () => {
    render(<GruposPanel />);
    fireEvent.click(screen.getAllByTitle(/^Ver .* en el Inspector$/)[2]);
    expect(selectMiembro).toHaveBeenCalledWith({ nivel: "ccaa", codigo: "09" });
    fireEvent.click(screen.getAllByText("×")[2]);
    expect(quitarMiembroDeGrupo).toHaveBeenCalledWith("g1", { nivel: "ccaa", codigo: "09" });
  });
});

describe("GruposPanel · fusionar el grupo", () => {
  it("rotula la fusión con las unidades del nivel en pantalla", () => {
    render(<GruposPanel />);
    fireEvent.click(screen.getByText("⧉ Fusionar"));
    const f = crearFusion.mock.calls[0][0];
    expect(f.nivel).toBe("ccaa");
    expect(f.codigos).toEqual(["13", "09"]);
    // Ni «Ciudad Real + Burgos» (las provincias homónimas) ni los códigos a secas.
    expect(f.label).toBe("Madrid + Cataluña");
  });
});

describe("GruposPanel · Unidades del escenario (rail de cinco secciones, §3.4)", () => {
  const bloque = () => screen.getByRole("region", { name: "Unidades del escenario" });

  it("enseña las tarjetas de fusionar y reasignar al final, en un bloque con nombre", () => {
    render(<GruposPanel />);
    const b = bloque();
    // Fusionar primero: es lo que se hace a partir de un grupo.
    const tarjetas = [...b.querySelectorAll("[data-testid]")].map((e) => e.getAttribute("data-testid"));
    expect(tarjetas).toEqual(["tarjeta-fusionar", "tarjeta-reasignar"]);
    // Es lo último del panel: todo lo de los grupos va antes.
    expect(b.parentElement?.lastElementChild).toBe(b);
  });

  it("«⧉ Fusionar» crea la fusión, baja hasta el bloque y le da el foco", () => {
    crearFusion.mockReturnValueOnce("f1");
    render(<GruposPanel />);
    fireEvent.click(screen.getByText("⧉ Fusionar"));
    expect(selectTerritory).toHaveBeenCalledWith("FUS:f1");
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    expect(scrollIntoView.mock.contexts[0]).toBe(bloque());
    expect(document.activeElement).toBe(bloque());
  });

  it("si la fusión no se crea (tope alcanzado), no se mueve nada", () => {
    render(<GruposPanel />);
    fireEvent.click(screen.getByText("⧉ Fusionar"));
    expect(scrollIntoView).not.toHaveBeenCalled();
    expect(document.activeElement).not.toBe(bloque());
  });

  it("el salto pedido desde el mapa (ancla «unidades») baja al bloque y la suelta", () => {
    STATE.wbAncla = "unidades";
    render(<GruposPanel />);
    expect(scrollIntoView.mock.contexts[0]).toBe(bloque());
    expect(document.activeElement).toBe(bloque());
    expect(soltarWbAncla).toHaveBeenCalledTimes(1);
  });

  it("sin ancla, abrir Grupos no mueve la vista", () => {
    render(<GruposPanel />);
    expect(scrollIntoView).not.toHaveBeenCalled();
    expect(soltarWbAncla).not.toHaveBeenCalled();
  });
});

describe("GruposPanel · el estado de los conmutadores no va solo en color (§4.1)", () => {
  it("«Aislar en mapa» dice si está pulsado y «BD» si tiene la lista abierta", () => {
    render(<GruposPanel />);
    const aislar = screen.getByRole("button", { name: /Aislar en mapa/ });
    expect(aislar.getAttribute("aria-pressed")).toBe("false");
    const bd = screen.getByTitle("Ámbitos guardados en la base de datos");
    expect(bd.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(bd);
    expect(bd.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText("Ámbitos guardados en BD")).toBeTruthy();
  });
});

describe("GruposPanel · un miembro de otro nivel (fase 3, C6b)", () => {
  it("se resuelve con las filas que la vista conoce de su nivel (`filasNivel`), no con las del nivel en pantalla", () => {
    render(<GruposPanel />);
    // Burgos (provincia 09) mirando comunidades: su fila sale de `filasNivel("provincia")`.
    expect(screen.getAllByTitle(/^Ver .* en el Inspector$/)[1].getAttribute("title")).toBe("Ver Burgos en el Inspector");
  });

  // R39 (fase 7): sin fila cargada, la lista enseñaba la clave interna (`id:283101`).
  describe("sin fila cargada", () => {
    const original = GRUPO.miembros;
    afterEach(() => {
      GRUPO.miembros = original;
      nombresPorClave.clear();
    });

    it("no enseña `id:N`: el texto neutro mientras no hay nombre", () => {
      GRUPO.miembros = [{ nivel: "provincia", codigo: "09" }, { nivel: "municipio", codigo: "id:283101" }];
      render(<GruposPanel />);
      expect(screen.queryByText(/id:283101/)).toBeNull();
      expect(screen.getAllByTitle(/^Ver .* en el Inspector$/).map((b) => b.getAttribute("title"))).toEqual(["Ver Burgos en el Inspector", "Ver Ubicación sin nombre en el Inspector"]);
    });

    it("con el nombre por su clave, el nombre", () => {
      GRUPO.miembros = [{ nivel: "provincia", codigo: "09" }, { nivel: "municipio", codigo: "id:283101" }];
      nombresPorClave.set("id:283101", "Villadiego");
      render(<GruposPanel />);
      expect(screen.queryByText(/id:283101/)).toBeNull();
      expect(screen.getByTitle("Ver Villadiego en el Inspector")).toBeTruthy();
    });
  });
});
