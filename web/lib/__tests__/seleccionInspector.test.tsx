// Fase 3, C6b (ELL-106, NIV-69): seleccionar una ubicación lleva al Inspector en CUALQUIER nivel —un
// país, una subregión, una comunidad, una provincia, un municipio, una sección, una división del mundo,
// una circunscripción—, por el mapa (`selectTerritory`) y por una lista que conoce el nivel de cada
// fila (`selectMiembro`). Antes solo en las provincias (la circunscripción del simulador): en el resto
// el panel no seguía a la selección. Una pestaña de análisis abierta (Tabla, Series, Dispersión) no
// se cambia: la selección se ve en ella.

import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useAppStore } from "@/lib/store";
import { useTerritoryInteraction } from "@/lib/store/useTerritoryInteraction";
import { NIVELES_CARGADOS } from "./_nivelesCargados";

vi.mock("@/lib/query/useAmbito", () => ({ useAmbito: () => ({ ambito: null }) }));
vi.mock("@/lib/query/useHierarchy", async () => {
  const { JERARQUIA_COMPUESTA } = await import("./_nivelesCargados");
  return { useHierarchy: () => ({ hierarchy: JERARQUIA_COMPUESTA }) };
});

beforeEach(() => {
  useAppStore.setState({ drillPath: [], selectedCodigo: null, hoveredCodigo: null, wbVista: "dividida" });
});

describe("seleccionar enfoca el Inspector en cualquier nivel", () => {
  it.each(NIVELES_CARGADOS)("%s: un clic en el mapa lleva al Inspector", (nivel) => {
    useAppStore.setState({ nivel, wbPanelTab: "json" });
    const { result } = renderHook(() => useTerritoryInteraction());
    act(() => result.current.selectTerritory("id:1"));
    expect(useAppStore.getState().selectedCodigo).toBe("id:1");
    expect(useAppStore.getState().wbPanelTab).toBe("inspector");
  });

  it.each(NIVELES_CARGADOS)("%s: un miembro de una lista lleva al Inspector", (nivel) => {
    useAppStore.setState({ nivel, wbPanelTab: "json" });
    const { result } = renderHook(() => useTerritoryInteraction());
    act(() => result.current.selectMiembro({ nivel: "municipio", codigo: "09059" }));
    expect(useAppStore.getState().wbPanelTab).toBe("inspector");
  });

  it("una pestaña de análisis abierta se queda: la selección se ve en ella", () => {
    useAppStore.setState({ nivel: "municipio", wbPanelTab: "tabla" });
    const { result } = renderHook(() => useTerritoryInteraction());
    act(() => result.current.selectTerritory("09059"));
    expect(useAppStore.getState().selectedCodigo).toBe("09059");
    expect(useAppStore.getState().wbPanelTab).toBe("tabla");
  });
});
