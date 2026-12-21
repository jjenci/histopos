// La raya de P11 (fase 5 de la generalización): las tres rutas electorales de antes —`/api/results`,
// `/api/simulador-baseline` y `/api/elections`— se borraron. Lo electoral se pide por la ruta general
// (`/api/datos`) y por el catálogo (`/api/catalogo?dominio=electoral`). Este test fija que no vuelven:
//
//   1. No existe su carpeta en `app/api/` (las tres URL contestan 404, como cualquier ruta que no existe).
//   2. Ningún fichero de código de `app/`, `lib/` o `components/` (sin los tests) las NOMBRA en una
//      cadena: ni una URL que se pida, ni una ruta de un manifiesto o de `proxy.ts`. Los comentarios que
//      cuentan la historia (de dónde salía algo) no cuentan: se leen las cadenas del árbol de
//      TypeScript, no el texto.
//
// Los tests sí pueden nombrarlas (afirman que nadie las pide, o graban lo que daban antes de borrarlas).

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const WEB = path.resolve(__dirname, "../..");
const CARPETAS = ["app", "lib", "components"];
const RUTAS = ["results", "simulador-baseline", "elections"] as const;
/** Una de las tres como ruta: `/api/<ruta>` seguida de fin, `?`, `/`, `&` o comillas (no `/api/resultsX`). */
const NOMBRA = new RegExp(`/api/(${RUTAS.join("|")})(?![A-Za-z0-9_-])`);
const ES_TEST = /(^|\/)__tests__\/|\.test\.[cm]?[jt]sx?$/;

function* ficheros(dir: string): Generator<string> {
  for (const n of readdirSync(dir)) {
    const p = path.join(dir, n);
    if (statSync(p).isDirectory()) yield* ficheros(p);
    else if (/\.(ts|tsx|mts|cts|js|mjs|cjs|jsx)$/.test(n)) yield p;
  }
}

/** Las cadenas de un fichero de código (literales y trozos de plantilla), sin comentarios: del árbol de TypeScript. */
function cadenas(texto: string, tsx: boolean): string[] {
  const sf = ts.createSourceFile(tsx ? "x.tsx" : "x.ts", texto, ts.ScriptTarget.Latest, false, tsx ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const out: string[] = [];
  const visitar = (n: ts.Node): void => {
    if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) out.push(n.text);
    else if (ts.isTemplateExpression(n)) {
      out.push(n.head.text);
      for (const sp of n.templateSpans) out.push(sp.literal.text);
    }
    ts.forEachChild(n, visitar);
  };
  visitar(sf);
  return out;
}

/** Los ficheros de código (sin tests) que nombran una de las tres rutas en una cadena, con la cadena. */
function quienLasNombra(): string[] {
  const out: string[] = [];
  for (const c of CARPETAS) {
    for (const f of ficheros(path.join(WEB, c))) {
      const rel = path.relative(WEB, f);
      if (ES_TEST.test(rel)) continue;
      const texto = readFileSync(f, "utf8");
      if (!NOMBRA.test(texto)) continue;
      for (const s of cadenas(texto, f.endsWith("x"))) if (NOMBRA.test(s)) out.push(`${rel}: ${s}`);
    }
  }
  return out;
}

describe("las rutas electorales de antes no vuelven (fase 5, P11)", () => {
  it("no existe su carpeta en app/api/", () => {
    for (const r of RUTAS) expect(existsSync(path.join(WEB, "app", "api", r)), r).toBe(false);
  });

  it("ningún código de app/, lib/ o components/ las nombra en una cadena", () => {
    expect(quienLasNombra()).toEqual([]);
  });

  it("la red caza una URL en una cadena y en una plantilla, y no un comentario ni otra ruta", () => {
    const caza = (t: string) => cadenas(t, false).filter((s) => NOMBRA.test(s));
    expect(caza('fetch("/api/elections")')).toHaveLength(1);
    expect(caza("const u = `/api/results?eleccion=${e}&nivel=${n}`;")).toHaveLength(1);
    expect(caza("const u = `${base}/api/simulador-baseline?eleccion=${e}`;")).toHaveLength(1);
    expect(caza("// antes, `/api/results`\n/* y /api/elections */ const x = 1;")).toEqual([]);
    expect(caza('const r = "/api/resultsx"; const d = "/api/datos";')).toEqual([]);
  });
});
