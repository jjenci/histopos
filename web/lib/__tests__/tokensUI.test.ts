/**
 * `lib/ui/tokens.ts`: los tokens de la interfaz son una vista de los del mapa (un solo lector,
 * un solo observador del tema), y la paleta categórica va en orden fijo y sin ciclar (§4.2).
 */
import { afterEach, describe, expect, it } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { TOKENS_POR_DEFECTO } from "@/lib/map/tokensMapa";
import { MAX_CATEGORIAS, colorCategoria, colorOtros, leerTokens, useTokens } from "@/lib/ui/tokens";

const html = () => document.documentElement;

afterEach(() => {
  cleanup();
  html().className = "";
});

describe("lib/ui/tokens", () => {
  it("leerTokens da los del tema activo (sin CSS, los de globals.css)", () => {
    expect(leerTokens().cat).toEqual(TOKENS_POR_DEFECTO.claro.cat);
    expect(leerTokens().surface1).toBe("#ffffff");
    html().classList.add("dark");
    expect(leerTokens().cat).toEqual(TOKENS_POR_DEFECTO.oscuro.cat);
    expect(leerTokens().surface1).toBe("#14171c");
  });

  it("ocho categorías en orden; de la novena en adelante, «Otros» (neutro), nunca cicladas", () => {
    const t = leerTokens();
    expect(MAX_CATEGORIAS).toBe(8);
    expect(Array.from({ length: 8 }, (_, i) => colorCategoria(i, t))).toEqual(t.cat);
    expect(colorCategoria(8, t)).toBe(colorOtros(t));
    expect(colorCategoria(15, t)).toBe(t.fgSubtle);
    expect(colorCategoria(-1, t)).toBe(t.fgSubtle);
    // Hex o rgb(): lo que entienden la leyenda, el SVG y un canvas.
    for (let i = 0; i < 10; i++) expect(colorCategoria(i, t)).toMatch(/^(#[0-9a-f]{6}|rgba?\()/i);
  });

  it("useTokens re-renderiza al cambiar de tema y conserva la identidad entre medias", async () => {
    const { result, rerender } = renderHook(() => useTokens());
    const antes = result.current;
    rerender();
    expect(result.current).toBe(antes);
    expect(antes.tema).toBe("claro");
    await act(async () => {
      html().classList.add("dark");
      await Promise.resolve();
    });
    expect(result.current.tema).toBe("oscuro");
    expect(result.current.cat).toEqual(TOKENS_POR_DEFECTO.oscuro.cat);
  });
});
