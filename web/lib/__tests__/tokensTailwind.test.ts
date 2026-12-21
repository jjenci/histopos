// @vitest-environment node
/**
 * Los tokens de `app/globals.css` llegan a Tailwind con los nombres de
 * docs/diseno-producto.md §4.7: compila el CSS con el mismo Tailwind de la app y mira la
 * regla que sale para cada clase que usarán los componentes.
 *
 * Hace falta porque Tailwind solo genera las clases que encuentra: hasta que un componente
 * escriba `bg-surface-3` o `z-popover`, ni el build ni el e2e verían que no existen. Y la escala
 * de texto, los radios y el motion sustituyen valores por defecto de Tailwind (`text-sm` pasa
 * de 14 a 13 px): se comprueba el valor que sale, no solo que la clase exista.
 */
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { compile } from "tailwindcss";
import { beforeAll, describe, expect, it } from "vitest";

const GLOBALS = path.join(__dirname, "../../app/globals.css");

/** Clase → declaraciones que debe llevar su regla. */
// prettier-ignore
const ESPERADO: Record<string, string[]> = {
  "bg-surface-3":          ["background-color: var(--surface-3)"],
  "border-border-control": ["border-color: var(--border-control)"],
  "border-control":        ["border-color: var(--border-control)"],
  "ring-focus":            ["--tw-ring-color: var(--focus)"],
  "outline-focus":         ["outline-color: var(--focus)"],
  "text-cat-1":            ["color: var(--cat-1)"],
  "bg-cat-8":              ["background-color: var(--cat-8)"],
  "shadow-2":              ["--tw-shadow: var(--shadow-2)"],
  "shadow-3":              ["--tw-shadow: var(--shadow-3)"],
  "num":                   ["font-variant-numeric: tabular-nums slashed-zero", 'font-feature-settings: "tnum" 1'],
  "foco":                  ["outline: 2px solid var(--focus)", "outline-offset: 2px"],
  "z-mapa-overlay":        ["z-index: 10"],
  "z-cabecera":            ["z-index: 20"],
  "z-popover":             ["z-index: 40"],
  "z-dialogo":             ["z-index: 50"],
  "z-toast":               ["z-index: 60"],
  "z-skip":                ["z-index: 70"],
  // Escala de texto (§4.3): tamaño e interlínea de cada paso, que `leading-*` aún puede pisar.
  "text-2xs":              ["font-size: var(--text-2xs)", "line-height: var(--tw-leading, var(--text-2xs--line-height))"],
  "text-xs":               ["font-size: var(--text-xs)", "line-height: var(--tw-leading, var(--text-xs--line-height))"],
  "text-sm":               ["font-size: var(--text-sm)", "line-height: var(--tw-leading, var(--text-sm--line-height))"],
  "text-md":               ["font-size: var(--text-md)", "line-height: var(--tw-leading, var(--text-md--line-height))"],
  "text-lg":               ["font-size: var(--text-lg)", "line-height: var(--tw-leading, var(--text-lg--line-height))"],
  "text-num-xl":           ["font-size: var(--text-num-xl)", "line-height: var(--tw-leading, var(--text-num-xl--line-height))"],
  // Pasos de portada (§4.3, solo `components/portada/`).
  "text-titulo":           ["font-size: var(--text-titulo)", "line-height: var(--tw-leading, var(--text-titulo--line-height))"],
  "text-display":          ["font-size: var(--text-display)", "line-height: var(--tw-leading, var(--text-display--line-height))"],
  // Radios y motion (§4.5).
  "rounded-xs":            ["border-radius: var(--radius-xs)"],
  "rounded-sm":            ["border-radius: var(--radius-sm)"],
  "rounded-md":            ["border-radius: var(--radius-md)"],
  "ease-std":              ["transition-timing-function: var(--ease-std)"],
  "ease-salida":           ["transition-timing-function: var(--ease-salida)"],
  "animate-entrar":        ["animation: var(--animate-entrar)"],
};

/** Valor de cada variable de la escala (§4.3, §4.5): sustituye al de Tailwind por defecto. */
// prettier-ignore
const VALORES: Record<string, string> = {
  "--text-2xs": "11px",   "--text-2xs--line-height": "14px",
  "--text-xs": "12px",    "--text-xs--line-height": "16px",
  "--text-sm": "13px",    "--text-sm--line-height": "18px",
  "--text-md": "14px",    "--text-md--line-height": "20px",
  "--text-lg": "18px",    "--text-lg--line-height": "24px",
  "--text-num-xl": "24px", "--text-num-xl--line-height": "28px",
  "--text-titulo": "28px", "--text-titulo--line-height": "34px",
  "--text-display": "40px", "--text-display--line-height": "44px",
  "--radius-xs": "3px",   "--radius-sm": "6px",   "--radius-md": "8px",
  "--ease-std": "cubic-bezier(0.2, 0, 0, 1)",
  "--ease-salida": "cubic-bezier(0.4, 0, 1, 1)",
  "--animate-entrar": "entrar 180ms var(--ease-std)",
};

/** Variantes: `@utility` (y no `@layer utilities`) es lo que las permite. */
const CON_VARIANTE = ["focus-visible:foco", "md:num"];

let salida = "";

/** Compila globals.css con el Tailwind de la app (cada `build` acumula sus clases). */
function compilar() {
  const indice = createRequire(import.meta.url).resolve("tailwindcss/index.css");
  return compile(fs.readFileSync(GLOBALS, "utf8"), {
    base: path.dirname(GLOBALS),
    loadStylesheet: async (id) => {
      if (id !== "tailwindcss") throw new Error(`@import inesperado en globals.css: ${id}`);
      return { path: indice, base: path.dirname(indice), content: fs.readFileSync(indice, "utf8") };
    },
  });
}

beforeAll(async () => {
  salida = (await compilar()).build([...Object.keys(ESPERADO), ...CON_VARIANTE]);
});

/** El cuerpo de la regla `.clase { … }` (sin anidar) de la salida, o `null` si no está. */
function regla(clase: string): string | null {
  const selector = "." + clase.replace(/[:]/g, "\\:");
  const i = salida.indexOf(`\n  ${selector} {`);
  if (i < 0) return null;
  const fin = salida.indexOf("\n  }", i);
  return salida.slice(i, fin);
}

describe("tokens en Tailwind (§4.7)", () => {
  it.each(Object.entries(ESPERADO))("%s", (clase, declaraciones) => {
    const cuerpo = regla(clase);
    expect(cuerpo, `Tailwind no genera .${clase}`).not.toBeNull();
    for (const d of declaraciones) expect(cuerpo).toContain(`${d};`);
  });

  it.each(CON_VARIANTE)("%s admite la variante", (clase) => {
    expect(regla(clase), `Tailwind no genera .${clase}`).not.toBeNull();
  });

  it.each(Object.entries(VALORES))("%s: %s", (variable, valor) => {
    const valores = [...salida.matchAll(new RegExp(`\\n\\s*${variable}:\\s*([^;]+);`, "g"))].map((m) => m[1]);
    // Una sola declaración: si quedara la de Tailwind por defecto, ganaría la última.
    expect(valores).toEqual([valor]);
  });

  it("animate-entrar sola arrastra --ease-std, que usa su valor", async () => {
    const sola = (await compilar()).build(["animate-entrar"]);
    expect(sola).toMatch(/--ease-std: cubic-bezier\(0\.2, 0, 0, 1\);/);
  });

  it("emite los @keyframes de animate-entrar", () => {
    expect(salida).toMatch(/@keyframes entrar\s*\{\s*from\s*\{\s*opacity: 0;\s*transform: translateY\(2px\);/);
  });

  it("no emite variables de tema que se refieran a sí mismas", () => {
    for (const [, nombre, valor] of salida.matchAll(/(--[\w-]+):\s*var\((--[\w-]+)\)/g)) {
      expect(valor, `${nombre}: var(${valor})`).not.toBe(nombre);
    }
  });
});
