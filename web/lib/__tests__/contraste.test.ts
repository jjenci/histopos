// @vitest-environment node
/**
 * Contraste WCAG de los tokens de color de `app/globals.css` (docs/diseno-producto.md §4.1).
 *
 * Lee el CSS tal cual, saca las variables de `:root` (claro) y de `.dark` (oscuro) y comprueba
 * los pares de la tabla de abajo con la fórmula de luminancia relativa de WCAG 2.x:
 * texto ≥ 4,5 (1.4.3) y componentes de interfaz o gráficos ≥ 3 (1.4.11).
 *
 * Si un valor cambia en `globals.css` y deja de cumplir, falla aquí y no en una captura.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const CSS = fs.readFileSync(path.join(__dirname, "../../app/globals.css"), "utf8");

// ── Pares que se exigen ───────────────────────────────────────────────────────

type Tipo = "texto" | "grafico";

/** Mínimos de WCAG 2.2 AA: texto normal (1.4.3); bordes de control, foco y marcas (1.4.11). */
const MINIMO: Record<Tipo, number> = { texto: 4.5, grafico: 3 };

/** Las cuatro superficies sobre las que puede ir cualquier texto o control. */
const SUPERFICIES = ["--surface-0", "--surface-1", "--surface-2", "--surface-3"];

const CATEGORICOS = Array.from({ length: 8 }, (_, i) => `--cat-${i + 1}`);

/**
 * La tabla §4.1 (y la validación de la paleta categórica de §4.2): cada fila es un token en
 * primer plano, los fondos sobre los que se usa, el mínimo que se le exige y para qué sirve.
 * `--border` y `--border-strong` no están: son decorativos y no portan significado.
 */
// prettier-ignore
const PARES: readonly (readonly [token: string, sobre: readonly string[], tipo: Tipo, uso: string])[] = [
  ["--fg",             SUPERFICIES,        "texto",   "texto principal y cifras"],
  ["--fg-muted",       SUPERFICIES,        "texto",   "etiquetas y unidades"],
  ["--fg-subtle",      SUPERFICIES,        "texto",   "metadatos y placeholders"],
  ["--accent",         SUPERFICIES,        "texto",   "enlaces y acción primaria"],
  ["--success",        SUPERFICIES,        "texto",   "estado correcto (con icono y texto)"],
  ["--warning",        SUPERFICIES,        "texto",   "aviso (con icono y texto)"],
  ["--danger",         SUPERFICIES,        "texto",   "error (con icono y texto)"],
  ["--accent-fg",      ["--accent"],       "texto",   "texto del botón primario"],
  ["--accent-fg",      ["--accent-hover"], "texto",   "texto del botón primario en hover"],
  ["--accent",         ["--accent-soft"],  "texto",   "texto de un elemento seleccionado"],
  ["--danger",         ["--danger-soft"],  "texto",   "texto de un error resaltado"],
  ["--border-control", SUPERFICIES,        "grafico", "borde de inputs, selects y checkbox"],
  ["--focus",          SUPERFICIES,        "grafico", "anillo de foco"],
  ...CATEGORICOS.map((c) => [c, ["--surface-1"], "grafico", "marca categórica (series, grupos, fuentes)"] as const),
];

// ── Lectura de globals.css ────────────────────────────────────────────────────

type Variables = Map<string, string>;

/** Las reglas de primer nivel (sin anidar) del CSS, en orden: selectores y declaraciones. */
function reglas(css: string): { selectores: string[]; variables: Variables }[] {
  const sinComentarios = css.replace(/\/\*[\s\S]*?\*\//g, "");
  // Una regla de primer nivel empieza a principio de línea y no es un at-rule; el cuerpo no
  // tiene llaves (las reglas anidadas, como las de @media, van sangradas y no casan).
  const re = /^([^\s@{}][^{}]*?)\s*\{([^{}]*)\}/gm;
  const out: { selectores: string[]; variables: Variables }[] = [];
  for (const [, selector, cuerpo] of sinComentarios.matchAll(re)) {
    const variables: Variables = new Map();
    for (const [, nombre, valor] of cuerpo.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) {
      variables.set(nombre, valor.trim());
    }
    out.push({ selectores: selector.split(",").map((s) => s.trim()), variables });
  }
  return out;
}

/**
 * Las variables que ve `<html>` en un tema. En claro, las de `:root`. En oscuro, `<html>` es
 * `:root` y `.dark` a la vez: con la misma especificidad gana la regla que va después, así que
 * se aplican todas las que casan en el orden del fichero.
 */
function variablesDelTema(tema: "claro" | "oscuro"): Variables {
  const casan = tema === "claro" ? [":root"] : [":root", ".dark"];
  const vars: Variables = new Map();
  for (const r of reglas(CSS)) {
    if (r.selectores.some((s) => casan.includes(s))) for (const [k, v] of r.variables) vars.set(k, v);
  }
  return vars;
}

/** El valor final de una variable, siguiendo los `var(--x)`. */
function resolver(vars: Variables, nombre: string, vistos: string[] = []): string {
  if (vistos.includes(nombre)) throw new Error(`ciclo de var(): ${[...vistos, nombre].join(" → ")}`);
  const valor = vars.get(nombre);
  if (valor === undefined) throw new Error(`${nombre} no está definida`);
  const ref = /^var\(\s*(--[\w-]+)\s*\)$/.exec(valor);
  return ref ? resolver(vars, ref[1], [...vistos, nombre]) : valor;
}

// ── WCAG 2.x ──────────────────────────────────────────────────────────────────

/** `#rgb` o `#rrggbb` → [r, g, b] en 0…255. Sin alfa: un token de texto no puede ser translúcido. */
function rgb(hex: string): [number, number, number] {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex);
  if (!m) throw new Error(`«${hex}» no es un color opaco #rgb o #rrggbb`);
  const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join("") : m[1];
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
}

function luminancia(hex: string): number {
  const [r, g, b] = rgb(hex).map((c) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function ratio(a: string, b: string): number {
  const [claro, oscuro] = [luminancia(a), luminancia(b)].sort((x, y) => y - x);
  return (claro + 0.05) / (oscuro + 0.05);
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe("la fórmula de contraste", () => {
  it("da los extremos y un valor conocido", () => {
    expect(ratio("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(ratio("#fff", "#fff")).toBeCloseTo(1, 5);
    // sky-700 sobre blanco: el 5,9 que cita el documento de diseño.
    expect(ratio("#0369a1", "#ffffff")).toBeCloseTo(5.93, 2);
  });
});

describe.each(["claro", "oscuro"] as const)("contraste del tema %s (§4.1)", (tema) => {
  const vars = variablesDelTema(tema);
  const casos = PARES.flatMap(([token, sobre, tipo, uso]) =>
    sobre.map((fondo) => ({ token, fondo, tipo, uso, minimo: MINIMO[tipo] })),
  );

  it("lee los tokens del tema", () => {
    // Si el regex dejara de ver el bloque, todo lo demás fallaría por «no definida».
    expect(vars.size).toBeGreaterThan(40);
    expect(resolver(vars, "--fuente-1")).toBe(resolver(vars, "--cat-1"));
  });

  it.each(casos)("$token sobre $fondo ≥ $minimo ($uso)", ({ token, fondo, minimo }) => {
    const r = ratio(resolver(vars, token), resolver(vars, fondo));
    expect(r, `${token} sobre ${fondo} en ${tema}: ${r.toFixed(2)}`).toBeGreaterThanOrEqual(minimo);
  });
});
