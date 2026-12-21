import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { useAppStore } from "@/lib/store";
import { useDominioActivo } from "@/lib/hooks/useDominioActivo";
import { useResultadoActivo } from "@/lib/dominios/electoral/useResultadoActivo";
import { FUENTE_FRONTERAS_HIST } from "@/lib/__tests__/fixtures/cartografiasConFecha";

// La incidencia 51, con la regla única (fase 2, E5): el dominio sale de la medida y, sin ella,
// de la lente. Sin dato no hay dominio con ninguna cartografía; el resultado electoral es del
// electoral y, sobre fronteras históricas, el store lo quita (`setFuenteFronteras`). Desde E16 no
// hay binario de la interfaz: lo que colgaba de él lo preguntan al dominio activo el módulo
// electoral (`useResultadoActivo`) y la cinta (desde D10, el cursor lo lleva el dominio activo si
// declara sus marcas, `Dominio.marcasTiempo`).

const INICIAL = useAppStore.getState();

afterEach(() => {
  cleanup();
  useAppStore.setState(INICIAL, true);
});

const useAmbos = () => ({
  activo: useDominioActivo()?.id ?? null,
  resultado: useResultadoActivo(),
  eje: useDominioActivo()?.marcasTiempo ? "elecciones" : "periodos",
});

const NINGUNO = { activo: null, resultado: false, eje: "periodos" };

describe("useDominioActivo, useResultadoActivo y el cursor de la cinta", () => {
  it("al abrir, sin dato: ningún dominio, con cualquier fuente", () => {
    expect(useAppStore.getState().dato.metrica).toBeNull();
    const { result } = renderHook(useAmbos);
    expect(result.current).toEqual(NINGUNO);
    act(() => useAppStore.setState({ fuenteFronteras: FUENTE_FRONTERAS_HIST }));
    expect(result.current).toEqual(NINGUNO);
  });

  it("con el resultado electoral, elecciones; al pasar a fronteras históricas cae a sin dato", () => {
    act(() => useAppStore.getState().setDato({ metrica: { kind: "resultado" } }));
    const { result } = renderHook(useAmbos);
    expect(result.current).toEqual({ activo: "electoral", resultado: true, eje: "elecciones" });
    expect(useAppStore.getState().lens).toEqual({ kind: "ganador" });
    act(() => useAppStore.getState().setFuenteFronteras(FUENTE_FRONTERAS_HIST));
    expect(useAppStore.getState().dato.metrica).toBeNull();
    expect(useAppStore.getState().lens).toEqual({ kind: "politico" });
    expect(result.current).toEqual(NINGUNO);
    // Volver a las de hoy no lo restaura: se queda sin dato.
    act(() => useAppStore.getState().setFuenteFronteras(null));
    expect(result.current).toEqual(NINGUNO);
  });

  it("la lente Gobierno sin dato es del dominio histórico", () => {
    act(() => useAppStore.getState().setLens({ kind: "gobierno" }));
    const { result } = renderHook(useAmbos);
    expect(result.current).toEqual({ activo: "historico", resultado: false, eje: "periodos" });
  });
});
