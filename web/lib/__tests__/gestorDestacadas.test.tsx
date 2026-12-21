// El Gestor de datos pinta los chips de atajo (expresiones destacadas) de CUALQUIER indicador que
// las tenga en el catálogo de la BD, no solo del PIB y la población (fase 1, A4). Con el fixture
// de la BD del PC en la 163 (`vitest.setup.ts`), `rnb` enseña sus cuatro atajos sin que la app
// sepa nada de `rnb`.
//
// Lo que pide red o pinta otras secciones se sustituye por dobles: aquí solo importa la fila de
// chips de «Recorte».

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAppStore } from "@/lib/store";
import { DATO_INICIAL } from "@/lib/core/datoActivo";
import type { IndicadorDisponible } from "@/lib/types";
import { PIB, POBLACION, VOCABULARIO } from "./_catalogoPibPoblacion";

const RNB: IndicadorDisponible = {
  codigo: "rnb",
  nombre: "Renta nacional bruta",
  unidad: null,
  variantes: [],
  expresiones: [],
  expresionDefecto: undefined,
  fuentes: [],
};
const GINI: IndicadorDisponible = { ...RNB, codigo: "gini", nombre: "Gini" };

vi.mock("@/lib/query/useIndicadores", () => ({
  useIndicadores: () => ({
    indicadores: [PIB, POBLACION, RNB, GINI],
    vocabulario: VOCABULARIO,
    loading: false,
    completo: true,
  }),
}));
vi.mock("@/lib/query/useTerritoryData", () => ({ useTerritoryData: () => ({ extensiones: {} }) }));
vi.mock("@/lib/query/useDatoActivo", () => ({
  useDatoActivo: () => ({
    licenciaActiva: null,
    combinacion: null,
    fuenteResuelta: null,
    resolucionActiva: null,
    periodoActivo: null,
  }),
}));
vi.mock("@/components/panels/MetricsPanel", () => ({ default: () => null }));
vi.mock("@/components/panels/FuentesDato", () => ({ default: () => null }));
vi.mock("@/components/panels/SeleccionDatos", () => ({ default: () => null }));
vi.mock("@/components/panels/calculos/CalculosSeccion", () => ({ default: () => null }));
vi.mock("@/components/panels/SelectorExpresion", () => ({ default: () => null }));

const { default: GestorDatosPanel } = await import("@/components/panels/GestorDatosPanel");

const conIndicador = (codigo: string, dimensiones: Record<string, string> | null = null) =>
  useAppStore.setState({ dato: { ...DATO_INICIAL, metrica: { kind: "indicador", codigo }, dimensiones } });

/** Los rótulos de la fila de chips, sin «Automática». */
function chips(): string[] {
  const automatica = screen.queryByRole("button", { name: "Automática" });
  if (!automatica) return [];
  return [...(automatica.parentElement?.parentElement?.querySelectorAll("button") ?? [])]
    .map((b) => b.textContent ?? "")
    .filter((t) => t !== "Automática");
}

const inicial = useAppStore.getState();
beforeEach(() => useAppStore.setState(inicial, true));
afterEach(cleanup);

describe("GestorDatosPanel — chips de expresiones destacadas", () => {
  it("`rnb` enseña sus cuatro atajos del catálogo, por orden", () => {
    conIndicador("rnb");
    render(<GestorDatosPanel />);
    expect(chips()).toEqual(["RNB per cápita (Atlas)", "RNB PPA per cápita", "RNB (Atlas)", "RNB PPA"]);
  });

  it("el PIB y la población, los de siempre", () => {
    conIndicador("pib");
    const { unmount } = render(<GestorDatosPanel />);
    expect(chips()).toEqual(["PIB", "PIB PPA", "PIB per cápita", "PIB PPA per cápita"]);
    unmount();
    conIndicador("poblacion");
    render(<GestorDatosPanel />);
    expect(chips()).toEqual(["Población", "Densidad", "% 0-14 años", "% 65 años o más", "% urbana"]);
  });

  it("un indicador sin destacadas no pinta la fila", () => {
    conIndicador("gini");
    render(<GestorDatosPanel />);
    expect(screen.queryByRole("button", { name: "Automática" })).toBeNull();
  });

  it("el chip de la expresión activa está pulsado, y pulsar otro la cambia", () => {
    conIndicador("rnb", { normalizacion: "per_capita", conversion: "atlas", precios: "corrientes", moneda: "USD" });
    render(<GestorDatosPanel />);
    expect(screen.getByRole("button", { name: "RNB per cápita (Atlas)" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "RNB PPA" }).getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(screen.getByRole("button", { name: "RNB PPA" }));
    expect(useAppStore.getState().dato.dimensiones).toEqual({
      normalizacion: "total",
      conversion: "ppa",
      precios: "corrientes",
      moneda: "int$",
    });
  });
});
