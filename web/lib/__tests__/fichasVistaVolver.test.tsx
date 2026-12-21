// Fase 3, C6a y C12a: «Volver a» y el nombre del ámbito en las fichas. Los nombra la ubicación por su
// clave (`usePasosAmbito`, el índice de nombres de `/api/ubicaciones`), nunca por la clave ni por un
// literal: antes de C6a decía su código («Volver a 09»); desde C2b, la clave de una división
// («Volver a id:493»); y sin nombre de la raíz caía a «España» aunque se estuviera en Francia.

import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useAppStore } from "@/lib/store";

const BURGOS = "id:283101";
const nombres = { porClave: {} as Record<string, string> };

vi.mock("@/lib/query/useFuentesNombradas", () => ({ useFuentesNombradas: () => [] }));
vi.mock("@/lib/query/useFuentesComparables", () => ({
  useFuentesComparables: () => ({ a: null, nombreDe: () => "", fuentes: [] }),
}));
vi.mock("@/lib/query/useAmbito", () => ({
  useAmbito: () => ({ ambito: null, ancestroDe: () => null }),
}));
vi.mock("@/lib/query/useTerritoryData", () => ({
  useTerritoryData: () => ({ itemsBase: [], extensiones: {} }),
}));
vi.mock("@/lib/query/territorio/usePasosAmbito", () => ({
  usePasosAmbito: () => ({
    pasos: [],
    nombreDe: (m: { codigo: string }) => nombres.porClave[m.codigo] ?? null,
    unidadesVista: [],
  }),
  useEntraAlElegir: () => async () => false,
}));
vi.mock("@/lib/query/useIndicadores", () => ({
  useIndicadores: () => ({ indicadores: [], vocabulario: [] }),
}));
vi.mock("@/lib/dominios/electoral/useElecciones", () => ({
  useElecciones: () => ({ elecciones: [] }),
}));
// La rama de la raíz: España (`pais`) baja a sus comunidades y éstas a sus provincias; las divisiones
// («1») cuelgan de los demás países.
const RAIZ = { codigo: "id:281531", nombre: "España", nivel: "pais" };
const PADRE: Record<string, string | null> = { ccaa: "pais", provincia: "ccaa", municipio: "provincia", "1": "pais", pais: null };
vi.mock("@/lib/query/useHierarchy", () => ({
  useHierarchy: () => ({
    hierarchy: {
      level: (n: string) => ({ key: n, labelSing: `Nivel ${n}`, labelPlur: `Niveles ${n}` }),
      childLevel: (n: string, c?: string) => (n === "pais" ? (c === RAIZ.codigo ? "ccaa" : "1") : null),
      parentLevel: (n: string) => PADRE[n] ?? null,
      esDescendiente: (n: string, a: string) => {
        for (let p = PADRE[n] ?? null; p; p = PADRE[p] ?? null) if (p === a) return true;
        return false;
      },
      raiz: RAIZ,
      levels: [],
    },
  }),
}));
vi.mock("@/lib/query/useEjeTiempo", () => ({
  useEjeTiempo: () => ({ anio: 2026, periodoServido: null }),
}));

import FichasVista from "@/components/workbench/FichasVista";

const subir = () => document.querySelector('[data-ficha="subir"]')?.getAttribute("title") ?? null;

describe("«Volver a» por el nombre de la ubicación (fase 3, C6a y C12a)", () => {
  afterEach(() => {
    cleanup();
    nombres.porClave = {};
    useAppStore.setState({ nivel: "pais", drillPath: [] });
  });

  it("nombra el paso anterior por su nombre", () => {
    nombres.porClave = { [BURGOS]: "Burgos" };
    useAppStore.setState({
      nivel: "seccion",
      drillPath: [
        { nivel: "provincia", codigo: BURGOS },
        { nivel: "municipio", codigo: "id:283955" },
      ],
    });
    render(<FichasVista />);
    expect(subir()).toMatch(/Burgos$/);
  });

  it("sin su nombre aún, por el rótulo de su nivel: nunca por su clave", () => {
    useAppStore.setState({
      nivel: "seccion",
      drillPath: [
        { nivel: "provincia", codigo: BURGOS },
        { nivel: "municipio", codigo: "id:283955" },
      ],
    });
    render(<FichasVista />);
    expect(subir()).not.toMatch(/id:/);
    expect(subir()).toMatch(/Nivel provincia$/);
  });

  it("una división de otro país sin paso anterior sube al mundo, no a «España»", () => {
    nombres.porClave = { "id:493": "Auvergne-Rhône-Alpes" };
    useAppStore.setState({ nivel: "2", drillPath: [{ nivel: "1", codigo: "id:493" }] });
    render(<FichasVista />);
    expect(subir()).not.toMatch(/España/);
    expect(subir()).toMatch(/todo el mundo$/);
  });

  it("una comunidad sin paso anterior sube a la raíz, por su nombre", () => {
    nombres.porClave = { [RAIZ.codigo]: "España" };
    useAppStore.setState({ nivel: "provincia", drillPath: [{ nivel: "ccaa", codigo: "id:283077" }] });
    render(<FichasVista />);
    expect(subir()).toMatch(/España$/);
  });
});
