import { describe, it, expect, vi, afterEach } from "vitest";
import { renderHook } from "@testing-library/react";
import { useHoverDisponible } from "@/lib/hooks/usePuntoCorte";

// `(hover: hover)`: en táctil la ficha al pasar el cursor no existe (§8).

afterEach(() => vi.unstubAllGlobals());

const conMatchMedia = (respuesta: (consulta: string) => boolean) =>
  vi.stubGlobal("matchMedia", (consulta: string) => ({
    matches: respuesta(consulta),
    media: consulta,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));

describe("useHoverDisponible", () => {
  it("sin matchMedia (servidor, jsdom) da por hecho el escritorio", () => {
    expect(renderHook(() => useHoverDisponible()).result.current).toBe(true);
  });
  it("con hover de verdad, true; en táctil, false", () => {
    conMatchMedia((q) => q === "(hover: hover)");
    expect(renderHook(() => useHoverDisponible()).result.current).toBe(true);
    conMatchMedia(() => false);
    expect(renderHook(() => useHoverDisponible()).result.current).toBe(false);
  });
});
