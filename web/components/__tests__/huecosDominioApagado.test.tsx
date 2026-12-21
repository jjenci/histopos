/**
 * Con el dominio electoral apagado (la variable, como en producción), ni simulación ni distrito
 * único (generalización, fase 2, E14): Grupos y Escenarios componen los huecos del dominio que se
 * mira, y uno apagado no rellena ninguno. Con el registro y el dominio activo de verdad: el mismo
 * estado (el resultado electoral en el mapa, un grupo con ubicaciones) enseña lo electoral con el
 * dominio encendido y nada con él apagado. Lo único doblado: el store (un objeto) y lo que pide
 * datos.
 */
import { conBloque } from "@/lib/__tests__/_bloque";
import type { ResultadoPlano } from "@/lib/dominios/electoral/tipos";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import type { ComponentType } from "react";
import { buildHierarchy } from "@/lib/core/hierarchy";
import { t } from "@/lib/i18n";
import type { SelectionGroup } from "@/lib/types";

const H = buildHierarchy({
  niveles: [{ key: "provincia", depth: 0, entityType: "provincia", labelSing: "Prov", labelPlur: "Provs" }],
  edges: [],
  raiz: null,
});
const ubi = (codigo: string, nombre: string): ResultadoAmbito =>
  conBloque({ id: 1, clave: codigo, nombre, ganador: null, partidos: [], participacion: null } as unknown as ResultadoPlano) as ResultadoAmbito;
const PROVINCIAS = [ubi("09", "Burgos"), ubi("28", "Madrid")];
const GRUPO: SelectionGroup = {
  id: "g1",
  label: "Meseta",
  color: "#3b82f6",
  miembros: [
    { nivel: "provincia", codigo: "09" },
    { nivel: "provincia", codigo: "28" },
  ],
};

/** Lo que miraría una elección: el resultado en el mapa, pintado por la lente Ganador. */
const STATE: Record<string, unknown> = {
  dato: { metrica: { kind: "resultado" } },
  lens: { kind: "ganador" },
  fuenteFronteras: null,
  eleccionActiva: null,
  selectionGroups: [GRUPO],
  activeGroupId: "g1",
  inspectorFocoGrupoId: null,
  nivel: "provincia",
  modoLibre: false,
  grupoReparto: "suma",
  fusiones: [],
  wbAncla: null,
  simVersions: [],
  activeVersionId: "real",
  activeGlobalVersionId: null,
  escenarioActivo: null,
  capturarWorkspace: () => ({}),
};
vi.mock("@/lib/store", () => ({ useAppStore: (sel: (s: typeof STATE) => unknown) => sel(STATE) }));
// El nombre por clave de un miembro sin fila (R39): sin React Query en la prueba.
vi.mock("@/lib/query/territorio/nombresUbicacion", () => ({ useNombresDeUbicaciones: () => () => null }));
vi.mock("@/lib/hooks/useColumnasLista", () => ({ useColumnasLista: () => [] }));
vi.mock("@/lib/query/useHierarchy", () => ({ useHierarchy: () => ({ hierarchy: H, isLoading: false }) }));
vi.mock("@/lib/query/useTerritoryData", () => ({
  useTerritoryData: () => ({ items: PROVINCIAS, filasNivel: () => PROVINCIAS, extensiones: {} }),
}));
vi.mock("@/lib/query/useDatoActivo", () => ({
  useDatoActivo: () => ({ metrica: null, enriquecer: (items: ResultadoAmbito[]) => items }),
}));
vi.mock("@/lib/query/useSavedAmbitos", () => ({
  useSavedAmbitos: () => ({ ambitos: [], loading: false, saving: false, removing: false }),
}));
vi.mock("@/lib/store/useTerritoryInteraction", () => ({
  useTerritoryInteraction: () => ({ selectTerritory: vi.fn(), selectMiembro: vi.fn() }),
}));
vi.mock("@/components/panels/FuncionalidadesPanel", () => ({
  TarjetaFusionar: () => null,
  TarjetaReasignar: () => null,
}));
vi.mock("@/lib/query/useIndicadores", () => ({ useIndicadores: () => ({ indicadores: [], vocabulario: [], loading: false }) }));
vi.mock("@/lib/query/useEscenarios", () => ({
  useEscenarios: () => ({
    escenarios: [], loading: false, error: null,
    create: { mutateAsync: vi.fn(), isPending: false },
    saveVersion: { mutateAsync: vi.fn(), isPending: false },
    rename: { mutateAsync: vi.fn(), isPending: false },
    remove: { mutateAsync: vi.fn(), isPending: false },
    cargar: vi.fn(),
  }),
}));

import GruposPanel from "@/components/panels/GruposPanel";
import EscenariosPanel from "@/components/panels/EscenariosPanel";
import type { ResultadoAmbito } from "@/lib/dominios/electoral/tipos";

afterEach(cleanup);

const DISTRITO_UNICO = t("paneles.grupos.distritoUnico");
const NUEVA_SIMULACION = t("paneles.escenarios.nuevaSimulacion");
const GLOBALES = t("paneles.escenarios.global.titulo");
const REGLAS = t("paneles.escenarios.reglas.titulo");

describe("con el dominio electoral encendido (control)", () => {
  it("el mismo estado enseña el distrito único y la simulación", () => {
    render(<GruposPanel />);
    expect(screen.getByText(DISTRITO_UNICO)).toBeTruthy();
    cleanup();
    render(<EscenariosPanel />);
    expect(screen.getByText(NUEVA_SIMULACION)).toBeTruthy();
    expect(screen.getByText(GLOBALES)).toBeTruthy();
    expect(screen.getByText(REGLAS)).toBeTruthy();
  });
});

describe("con el dominio electoral apagado (la variable, como en producción)", () => {
  let m: { Grupos: ComponentType; Escenarios: ComponentType };

  beforeAll(async () => {
    vi.stubEnv("NEXT_PUBLIC_DOMINIOS_APAGADOS", "electoral");
    vi.resetModules();
    m = {
      Grupos: (await import("@/components/panels/GruposPanel")).default,
      Escenarios: (await import("@/components/panels/EscenariosPanel")).default,
    };
  }, 60_000);

  afterAll(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("Grupos: sin distrito único", () => {
    render(<m.Grupos />);
    expect(screen.queryByText(DISTRITO_UNICO)).toBeNull();
    expect(screen.queryByText(t("paneles.grupos.escanos"))).toBeNull();
  });

  it("Escenarios: sin simulación, ni globales ni reglas; el árbol de escenarios del dato", () => {
    render(<m.Escenarios />);
    expect(screen.queryByText(NUEVA_SIMULACION)).toBeNull();
    expect(screen.queryByText(GLOBALES)).toBeNull();
    expect(screen.queryByText(REGLAS)).toBeNull();
    expect(screen.getByText(t("paneles.escenarios.datoTitulo"))).toBeTruthy();
    const nuevo = screen.getByRole("button", { name: t("paneles.escenarios.nuevoEscenario") }) as HTMLButtonElement;
    expect(nuevo.disabled).toBe(false);
  });
});
