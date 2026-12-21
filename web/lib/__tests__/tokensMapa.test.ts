/**
 * `lib/map/tokensMapa.ts`: los tokens del tema leídos para MapLibre.
 *
 * - Los valores por defecto (los que se usan sin hoja de estilos: jsdom, servidor) son copia
 *   de `app/globals.css`: si alguien cambia un token en el CSS y no aquí, falla este test.
 * - Sin CSS, `leerTokensMapa` da los del tema que dice la clase `.dark` de `<html>`.
 * - `useTokensMapa` re-renderiza al cambiar de tema y conserva la identidad mientras no.
 */
import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import {
  TOKENS_POR_DEFECTO,
  VARIABLES_MAPA,
  leerTokensMapa,
  rgbaDe,
  useTokensMapa,
  type TemaMapa,
} from "@/lib/map/tokensMapa";

const CSS = fs.readFileSync(path.join(__dirname, "../../app/globals.css"), "utf8");

/** Variables de las reglas de primer nivel que casan con `<html>` en cada tema (como
 *  `contraste.test.ts`: en oscuro, `:root` y `.dark`, por orden del fichero). */
function variablesDelTema(tema: TemaMapa): Map<string, string> {
  const sinComentarios = CSS.replace(/\/\*[\s\S]*?\*\//g, "");
  const casan = tema === "claro" ? [":root"] : [":root", ".dark"];
  const vars = new Map<string, string>();
  for (const [, selector, cuerpo] of sinComentarios.matchAll(/^([^\s@{}][^{}]*?)\s*\{([^{}]*)\}/gm)) {
    if (!selector.split(",").some((s) => casan.includes(s.trim()))) continue;
    for (const [, nombre, valor] of cuerpo.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) vars.set(nombre, valor.trim());
  }
  return vars;
}

function resolver(vars: Map<string, string>, nombre: string): string {
  const valor = vars.get(nombre);
  if (valor === undefined) throw new Error(`${nombre} no está en globals.css`);
  const ref = /^var\(\s*(--[\w-]+)\s*\)$/.exec(valor);
  return ref ? resolver(vars, ref[1]) : valor;
}

const html = () => document.documentElement;

afterEach(() => {
  cleanup();
  html().className = "";
  html().removeAttribute("style");
});

describe.each(["claro", "oscuro"] as const)("los valores por defecto del tema %s son los de globals.css", (tema) => {
  const vars = variablesDelTema(tema);
  const def = TOKENS_POR_DEFECTO[tema];

  it("colores", () => {
    for (const [clave, variable] of Object.entries(VARIABLES_MAPA.colores)) {
      expect({ clave, valor: def[clave as keyof typeof def] }).toEqual({ clave, valor: resolver(vars, variable) });
    }
  });

  it("opacidades", () => {
    for (const [clave, variable] of Object.entries(VARIABLES_MAPA.numeros)) {
      expect(def[clave as keyof typeof def]).toBe(Number.parseFloat(resolver(vars, variable)));
    }
  });

  it("rampas categórica, secuencial y divergente", () => {
    for (const [clave, variables] of Object.entries(VARIABLES_MAPA.rampas)) {
      expect(def[clave as "cat" | "seq" | "div"]).toEqual(variables.map((v) => resolver(vars, v)));
    }
  });
});

describe("leerTokensMapa", () => {
  it("sin hoja de estilos da los del tema de <html>", () => {
    expect(leerTokensMapa()).toEqual(TOKENS_POR_DEFECTO.claro);
    html().classList.add("dark");
    expect(leerTokensMapa()).toEqual(TOKENS_POR_DEFECTO.oscuro);
  });

  it("lee lo que el CSS resuelve, y cada variable vacía cae a su valor por defecto", () => {
    html().style.setProperty("--map-borde", "#123456");
    html().style.setProperty("--map-borde-opacidad", "0.3");
    const t = leerTokensMapa();
    expect(t.borde).toBe("#123456");
    expect(t.bordeOpacidad).toBe(0.3);
    expect(t.trama).toBe(TOKENS_POR_DEFECTO.claro.trama);
  });
});

describe("useTokensMapa", () => {
  it("cambia al alternar .dark y conserva la identidad mientras los valores no cambien", async () => {
    const { result } = renderHook(() => useTokensMapa());
    const claro = result.current;
    expect(claro.tema).toBe("claro");

    await act(async () => {
      html().classList.add("dark");
      await Promise.resolve();
    });
    const oscuro = result.current;
    expect(oscuro).not.toBe(claro);
    expect(oscuro.tema).toBe("oscuro");
    expect(oscuro.borde).toBe(TOKENS_POR_DEFECTO.oscuro.borde);

    // Otra clase cualquiera en <html>: el observador salta, pero nada cambia.
    await act(async () => {
      html().classList.add("otra");
      await Promise.resolve();
    });
    expect(result.current).toBe(oscuro);

    await act(async () => {
      html().classList.remove("dark");
      await Promise.resolve();
    });
    expect(result.current.tema).toBe("claro");
  });
});

describe("rgbaDe", () => {
  it("entiende las formas en que llegan los tokens", () => {
    expect(rgbaDe("#151c28")).toEqual([21, 28, 40, 1]);
    expect(rgbaDe(" #FFF ")).toEqual([255, 255, 255, 1]);
    expect(rgbaDe("#0000")).toEqual([0, 0, 0, 0]);
    expect(rgbaDe("#e6e9ee80")?.slice(0, 3)).toEqual([230, 233, 238]);
    expect(rgbaDe("rgb(230, 233, 238)")).toEqual([230, 233, 238, 1]);
    expect(rgbaDe("rgba(0,0,0,0)")).toEqual([0, 0, 0, 0]);
    expect(rgbaDe("rgb(10 20 30 / 50%)")).toEqual([10, 20, 30, 0.5]);
    expect(rgbaDe("var(--map-trama)")).toBeNull();
    expect(rgbaDe("")).toBeNull();
  });
});
