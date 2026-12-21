/**
 * LAS MEDIDAS DE UNA FILA, EN SUS CELDAS (generalización, fase 4, D6c): trinquete.
 *
 * Una fila lleva sus medidas en `valores[claveMedida]` (una `Celda` por medida: valor, origen,
 * fuente, licencia y valores por fuente). Se leen con `celdaDe` (y lo que sale de ella: `valorDe`,
 * `numeroDe`, `celdasDeFila`, `tieneValores`) y se escriben con `EditorValores` y `conValores`, todo
 * en `lib/core/fila.ts`. Las columnas planas de antes (`indicadores`, `indicadoresProcedencia`,
 * `indicadoresFuente`, `indicadoresPorFuente`, `licencias`) ya no existen.
 *
 * Este test recorre el código de la app (sin tests) con el compilador de TypeScript, CON tipos, y
 * falla si alguien fuera de `lib/core/fila.ts`:
 *   1. lee o escribe la propiedad `valores` de una fila (`f.valores`, `f["valores"]`,
 *      `const { valores } = f`, un literal `{ valores: … }` que se escribe como fila, `f.valores = …`):
 *      la propiedad es la de `ValoresFila` (también a través de `Fila`, `Pick`, `Partial` o una
 *      intersección), no cualquier `valores` (las columnas de una fila de la Tabla, `FilaAmbito`, o
 *      las de una fila del contrato, `FilaCeldas`, son otra cosa);
 *   2. nombra una columna plana de antes como propiedad (`.indicadoresProcedencia`,
 *      `.indicadoresFuente`, `.indicadoresPorFuente`: nombres que no usa nada más);
 * y que la fila no vuelve a declarar ninguna de esas columnas.
 *
 * LÍMITES CONOCIDOS: copiar una fila entera (`{ ...f }`) es legítimo y no cuenta; un acceso por un
 * nombre calculado (`f[k]`) no se ve; y `indicadores`/`licencias` son nombres de más cosas (el
 * catálogo, la licencia de una respuesta), así que de esos solo se prueba que la fila no los declara.
 */
import { readdirSync, statSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, expectTypeOf, it } from "vitest";
import type { Fila, ValoresFila } from "@/lib/core/fila";

const WEB = path.resolve(__dirname, "../..");
const FILA = "lib/core/fila.ts";
const DIRS = ["app", "components", "lib", "proxy.ts", "instrumentation.ts"];
const COLUMNAS_DE_ANTES = new Set(["indicadoresProcedencia", "indicadoresFuente", "indicadoresPorFuente"]);

function ficheros(rel: string): string[] {
  const abs = path.join(WEB, rel);
  let st;
  try {
    st = statSync(abs);
  } catch {
    return [];
  }
  if (st.isFile()) return /\.(ts|tsx)$/.test(rel) ? [rel] : [];
  const out: string[] = [];
  for (const e of readdirSync(abs)) {
    if (e === "node_modules" || e === "__tests__" || e.startsWith(".")) continue;
    if (/\.test\.(ts|tsx)$/.test(e) || e.endsWith(".d.ts")) continue;
    out.push(...ficheros(path.join(rel, e)));
  }
  return out;
}

interface Hallazgo {
  fichero: string;
  linea: number;
  texto: string;
}

/** El programa de la app (sus ficheros, sin tests) con las opciones de `tsconfig.json`. */
function programa(rels: readonly string[]): ts.Program {
  const cfg = ts.getParsedCommandLineOfConfigFile(path.join(WEB, "tsconfig.json"), {}, {
    ...ts.sys,
    onUnRecoverableConfigFileDiagnostic: (d) => {
      throw new Error(ts.flattenDiagnosticMessageText(d.messageText, "\n"));
    },
  })!;
  const opciones: ts.CompilerOptions = { ...cfg.options, noEmit: true, incremental: false, tsBuildInfoFile: undefined };
  return ts.createProgram(rels.map((r) => path.join(WEB, r)), opciones);
}

/**
 * Lo que hace cada fichero con las medidas de una fila fuera de `lib/core/fila.ts` (ver la cabecera).
 * `declaracion`: la de `ValoresFila.valores`.
 */
function buscar(p: ts.Program, rels: readonly string[]): Hallazgo[] {
  const checker = p.getTypeChecker();
  const fila = p.getSourceFile(path.join(WEB, FILA))!;
  let declaracion: ts.Declaration | null = null;
  fila.forEachChild((n) => {
    if (ts.isInterfaceDeclaration(n) && n.name.text === "ValoresFila") {
      for (const m of n.members) if (m.name && ts.isIdentifier(m.name) && m.name.text === "valores") declaracion = m;
    }
  });
  if (!declaracion) throw new Error("no encuentro `ValoresFila.valores` en lib/core/fila.ts");
  const esLaDeFila = (s: ts.Symbol | undefined): boolean => {
    if (!s) return false;
    const r = s.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(s) : s;
    return (r.declarations ?? []).some((d) => d === declaracion);
  };
  const deTipo = (t: ts.Type): boolean => {
    const tipos = t.isUnionOrIntersection() ? t.types : [t];
    return tipos.some((x) => esLaDeFila(checker.getPropertyOfType(checker.getApparentType(x), "valores")));
  };
  const out: Hallazgo[] = [];
  for (const rel of rels) {
    if (rel === FILA) continue;
    const sf = p.getSourceFile(path.join(WEB, rel));
    if (!sf) continue;
    const anotar = (n: ts.Node) => {
      const { line } = sf.getLineAndCharacterOfPosition(n.getStart(sf));
      out.push({ fichero: rel, linea: line + 1, texto: n.getText(sf).replace(/\s+/g, " ").slice(0, 120) });
    };
    const visitar = (n: ts.Node): void => {
      // 1. `f.valores` / `f["valores"]`.
      if (ts.isPropertyAccessExpression(n) && n.name.text === "valores" && esLaDeFila(checker.getSymbolAtLocation(n.name))) anotar(n);
      else if (ts.isElementAccessExpression(n) && ts.isStringLiteral(n.argumentExpression) && n.argumentExpression.text === "valores"
        && deTipo(checker.getTypeAtLocation(n.expression))) anotar(n);
      // `const { valores } = f`.
      else if (ts.isBindingElement(n) && ts.isObjectBindingPattern(n.parent)) {
        const nombre = n.propertyName ?? n.name;
        if (ts.isIdentifier(nombre) && nombre.text === "valores" && deTipo(checker.getTypeAtLocation(n.parent))) anotar(n);
      }
      // `{ valores: … }` escrito como fila (su tipo contextual es el de una fila).
      else if ((ts.isPropertyAssignment(n) || ts.isShorthandPropertyAssignment(n)) && ts.isIdentifier(n.name) && n.name.text === "valores"
        && ts.isObjectLiteralExpression(n.parent)) {
        const t = checker.getContextualType(n.parent);
        if (t && deTipo(t)) anotar(n);
      }
      // 2. Las columnas de antes.
      if (ts.isPropertyAccessExpression(n) && COLUMNAS_DE_ANTES.has(n.name.text)) anotar(n);
      if ((ts.isPropertyAssignment(n) || ts.isShorthandPropertyAssignment(n) || ts.isPropertySignature(n))
        && n.name && ts.isIdentifier(n.name) && COLUMNAS_DE_ANTES.has(n.name.text)) anotar(n);
      n.forEachChild(visitar);
    };
    visitar(sf);
  }
  return out;
}

const RELS = DIRS.flatMap(ficheros);
let memo: { p: ts.Program; hallazgos: Hallazgo[] } | null = null;
const resultado = () => {
  if (!memo) {
    const p = programa(RELS);
    memo = { p, hallazgos: buscar(p, RELS) };
  }
  return memo;
};

describe("las medidas de una fila, solo en sus celdas (`celdaDe` y su escritor)", () => {
  it("nadie fuera de lib/core/fila.ts toca `valores` de una fila ni nombra una columna de antes", () => {
    expect(RELS).toContain(FILA);
    expect(RELS.length).toBeGreaterThan(300);
    const { hallazgos } = resultado();
    expect(hallazgos.map((h) => `${h.fichero}:${h.linea} ${h.texto}`)).toEqual([]);
  }, 300_000);

  it("la fila no declara las columnas de antes", () => {
    expectTypeOf<keyof ValoresFila>().toEqualTypeOf<"valores" | "reasignacion">();
    type Antes = "indicadores" | "indicadoresProcedencia" | "indicadoresFuente" | "indicadoresPorFuente" | "licencias";
    expectTypeOf<Extract<keyof Fila, Antes>>().toEqualTypeOf<never>();
  });
});

describe("el detector ve cada forma que cubre", () => {
  /** Un fichero de prueba en `lib/` (para que `@/` resuelva), con lo que importa de verdad. */
  function detectar(codigo: string): string[] {
    const rel = "lib/__trinquete_fila__.ts";
    const abs = path.join(WEB, rel);
    const p0 = resultado().p;
    const host = ts.createCompilerHost(p0.getCompilerOptions());
    const leer = host.readFile.bind(host);
    host.readFile = (f) => (path.resolve(f) === abs ? codigo : leer(f));
    host.fileExists = ((ex) => (f: string) => path.resolve(f) === abs || ex(f))(host.fileExists.bind(host));
    const getSf = host.getSourceFile.bind(host);
    host.getSourceFile = (f, v, onErr, nuevo) =>
      path.resolve(f) === abs ? ts.createSourceFile(f, codigo, v, true) : p0.getSourceFile(f) ?? getSf(f, v, onErr, nuevo);
    const p = ts.createProgram([abs, path.join(WEB, FILA)], p0.getCompilerOptions(), host, p0);
    return buscar(p, [rel]).map((h) => h.texto);
  }

  const CABECERA = `import { celdaDe, type Fila, type ValoresFila } from "@/lib/core/fila";\nimport type { FilaAmbito } from "@/lib/core/projection";\n`;

  it("lecturas, escrituras y destructuraciones de la fila", () => {
    const vistos = detectar(`${CABECERA}
      export function a(f: Fila) { return f.valores; }
      export function b(f: Pick<Fila, "clave" | "valores">) { return f["valores"]; }
      export function c(f: Fila) { const { valores, ...resto } = f; return [valores, resto]; }
      export function d(f: Fila): Fila { return { ...f, valores: undefined }; }
      export function e(f: Partial<ValoresFila> & { x: 1 }) { f.valores = {}; }
      export function g(f: Fila) { return (f as { indicadoresProcedencia?: unknown }).indicadoresProcedencia; }
    `);
    expect(vistos).toEqual([
      "f.valores",
      'f["valores"]',
      "valores",
      "valores: undefined",
      "f.valores",
      "(f as { indicadoresProcedencia?: unknown }).indicadoresProcedencia",
      "indicadoresProcedencia?: unknown",
    ]);
  }, 300_000);

  it("lo que no es la fila no cuenta: la fila de la Tabla, un objeto cualquiera, copiar la fila, `celdaDe`", () => {
    const vistos = detectar(`${CABECERA}
      export function a(r: FilaAmbito) { return r.valores[0]; }
      export function b(o: { valores: number[] }) { const { valores } = o; return [valores, o.valores, { valores: [1] }]; }
      export function c(f: Fila): Fila { return { ...f, clave: "x" }; }
      export function d(f: Fila) { return celdaDe(f, "ind:x"); }
    `);
    expect(vistos).toEqual([]);
  }, 300_000);
});
