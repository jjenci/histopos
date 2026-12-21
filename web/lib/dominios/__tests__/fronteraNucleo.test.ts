// @vitest-environment node
/**
 * El núcleo no importa dominios ni componentes (docs/nucleo.md § 8): barrido del árbol
 * `lib/core/**`, también lo que el lint no ve (`import()` y `require` dinámicos). La única
 * excepción son los especificadores EXACTOS de `NUCLEO_CON_COMPONENTES` (`eslint.config.mjs`). El
 * barrido va primero y en serio (patrón de `lib/__tests__/acceso.test.ts`): si no recorriera nada,
 * las últimas aserciones pasarían en falso.
 *
 * Y tampoco de forma transitiva: ningún fichero que el núcleo cargue en ejecución, siguiendo sus
 * imports fuera de `lib/core` (`lib/colors.ts`, `lib/store/…`, `lib/i18n/…`), también los
 * `import()` y `require` dinámicos (fase 2, E16), está en `lib/dominios/`. Los imports de solo
 * tipos no cuentan: se borran al compilar.
 */
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { NUCLEO_CON_COMPONENTES } from "../../../eslint.config.mjs";

const WEB = path.join(__dirname, "../../..");
const NUCLEO = path.join(WEB, "lib/core");
const DOMINIOS = path.join(WEB, "lib/dominios");
const COMPONENTES = path.join(WEB, "components");
const PERMITIDOS: Readonly<Record<string, readonly string[]>> = NUCLEO_CON_COMPONENTES;

const esTest = (nombre: string) => nombre === "__tests__" || /\.test\.[cm]?[jt]sx?$/.test(nombre);

function barrer(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (esTest(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...barrer(full));
    else if (/\.[cm]?[jt]sx?$/.test(entry.name)) out.push(full);
  }
  return out;
}

/** Los especificadores que importa un fuente: estáticos, reexportaciones, `import()` y `require`. */
function especificadores(src: string): string[] {
  const re = /(?:\bfrom\s*|\bimport\s*\(\s*|\brequire\s*\(\s*|^\s*import\s+)["'`]([^"'`]+)["'`]/gm;
  return [...src.matchAll(re)].map((m) => m[1]);
}

/** ¿El especificador, importado desde `fichero`, cae dentro de `carpeta` (o es ella)? */
function apuntaA(carpeta: string, fichero: string, esp: string): boolean {
  let destino: string;
  if (esp.startsWith("@/")) destino = path.join(WEB, esp.slice(2));
  else if (esp.startsWith(".")) destino = path.resolve(path.dirname(fichero), esp);
  else return false;
  return destino === carpeta || destino.startsWith(`${carpeta}${path.sep}`);
}

const FICHEROS = barrer(NUCLEO);
const IMPORTS = FICHEROS.flatMap((f) =>
  especificadores(fs.readFileSync(f, "utf8")).map((esp) => ({ fichero: path.relative(WEB, f), absoluto: f, esp })),
);
const DE_COMPONENTES = IMPORTS.filter((i) => apuntaA(COMPONENTES, i.absoluto, i.esp));

describe("frontera del núcleo · barrido de lib/core", () => {
  it("recorre el núcleo entero y ve sus imports", () => {
    expect(FICHEROS.length).toBeGreaterThanOrEqual(90);
    expect(IMPORTS.length).toBeGreaterThanOrEqual(300);
    const deSujeto = IMPORTS.filter((i) => i.fichero === "lib/core/sujeto.ts").map((i) => i.esp);
    expect(deSujeto).toContain("./ambito");
    // El import de la excepción se ve: si el barrido no lo viera, la de componentes pasaría en falso.
    expect(DE_COMPONENTES.length).toBeGreaterThan(0);
  });

  it("el detector reconoce cualquier forma de llegar a lib/dominios o a components", () => {
    const f = path.join(NUCLEO, "x.ts");
    const src = [
      'import { REGISTRO } from "@/lib/dominios/registro";',
      'import type {\n  Dominio,\n} from "../dominios/tipos";',
      'export * from "@/lib/dominios";',
      'import "../dominios/electoral/manifiesto";',
      'const m = await import("@/lib/dominios/registro");',
      'const n = require("../../lib/dominios/encendidos");',
      'import d from "../../lib/dominios";',
      'import e from "../dominios";',
    ].join("\n");
    const esps = especificadores(src);
    expect(esps).toHaveLength(8);
    expect(esps.every((e) => apuntaA(DOMINIOS, f, e))).toBe(true);
    for (const e of ["@/lib/i18n/es/dominios", "./dominioActivo", "@/lib/dominiosx/y"]) {
      expect(apuntaA(DOMINIOS, f, e), e).toBe(false);
    }
    for (const e of ["@/components", "@/components/ui/Button", "../../components", "../../components/ui/Button"]) {
      expect(apuntaA(COMPONENTES, f, e), e).toBe(true);
    }
    for (const e of ["@/lib/componentsx/y", "./components", "@/lib/core/components"]) {
      expect(apuntaA(COMPONENTES, f, e), e).toBe(false);
    }
  });

  it("ningún fichero de lib/core importa de lib/dominios", () => {
    const culpables = IMPORTS.filter((i) => apuntaA(DOMINIOS, i.absoluto, i.esp)).map(
      (i) => `${i.fichero} → ${i.esp}`,
    );
    expect(culpables).toEqual([]);
  });

  it("ningún fichero de lib/core importa de components, salvo los especificadores exactos de la lista", () => {
    const culpables = DE_COMPONENTES.filter((i) => !(PERMITIDOS[i.fichero] ?? []).includes(i.esp)).map(
      (i) => `${i.fichero} → ${i.esp}`,
    );
    expect(culpables).toEqual([]);
  });
});

describe("frontera del núcleo · NUCLEO_CON_COMPONENTES solo encoge", () => {
  it("ficheros de lib/core, en orden y con especificadores sin repetir", () => {
    const ficheros = Object.keys(PERMITIDOS);
    expect(ficheros).toEqual([...ficheros].sort());
    for (const [f, esps] of Object.entries(PERMITIDOS)) {
      expect(f.startsWith("lib/core/"), f).toBe(true);
      expect(new Set(esps).size, f).toBe(esps.length);
    }
  });

  it.each(Object.entries(PERMITIDOS))(
    "%s importa exactamente los especificadores permitidos (si deja uno, sale de la lista)",
    (f, permitidos) => {
      const importados = [...new Set(DE_COMPONENTES.filter((i) => i.fichero === f).map((i) => i.esp))].sort();
      expect(importados).toEqual([...permitidos].sort());
    },
  );
});

// ─── Cierre transitivo ───────────────────────────────────────────────────────

/**
 * Los especificadores que un fuente carga en ejecución: `import … from`, `import "…"` y
 * `export … from` estáticos, y `import("…")` y `require("…")` en cualquier punto (un módulo que
 * el núcleo alcanza puede cargar otro a demanda). Sin los de solo tipos (`import type`,
 * `export type`, los que solo traen `type X` y `typeof import("…")`), que el compilador borra
 * (`isolatedModules` sin `verbatimModuleSyntax`).
 */
function importsDeEjecucion(src: string, nombre = "x.ts"): string[] {
  const sf = ts.createSourceFile(nombre, src, ts.ScriptTarget.Latest, false, nombre.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const out: string[] = [];
  for (const st of sf.statements) {
    if (ts.isImportDeclaration(st) && ts.isStringLiteral(st.moduleSpecifier)) {
      const c = st.importClause;
      if (c?.isTypeOnly) continue;
      const nb = c?.namedBindings;
      if (c && !c.name && nb && ts.isNamedImports(nb) && nb.elements.length > 0 && nb.elements.every((e) => e.isTypeOnly))
        continue;
      out.push(st.moduleSpecifier.text);
    } else if (ts.isExportDeclaration(st) && st.moduleSpecifier && ts.isStringLiteral(st.moduleSpecifier)) {
      if (st.isTypeOnly) continue;
      const ec = st.exportClause;
      if (ec && ts.isNamedExports(ec) && ec.elements.length > 0 && ec.elements.every((e) => e.isTypeOnly)) continue;
      out.push(st.moduleSpecifier.text);
    }
  }
  const dinamicos = (n: ts.Node): void => {
    if (ts.isCallExpression(n) && n.arguments.length > 0 && ts.isStringLiteralLike(n.arguments[0])) {
      const esImport = n.expression.kind === ts.SyntaxKind.ImportKeyword;
      const esRequire = ts.isIdentifier(n.expression) && n.expression.text === "require";
      if (esImport || esRequire) out.push(n.arguments[0].text);
    }
    ts.forEachChild(n, dinamicos);
  };
  dinamicos(sf);
  return out;
}

const EXTENSIONES = ["", ".ts", ".tsx", ".js", ".mjs", ".jsx", "/index.ts", "/index.tsx", "/index.js"];
const esFuente = (f: string) => /\.[cm]?[jt]sx?$/.test(f);

/** El fichero al que apunta un especificador de la app (alias `@/` o relativo); `null` = un paquete. */
function resolver(desde: string, esp: string): string | null | undefined {
  let base: string;
  if (esp.startsWith("@/")) base = path.join(WEB, esp.slice(2));
  else if (esp.startsWith(".")) base = path.resolve(path.dirname(desde), esp);
  else return null; // node_modules: fuera del recorrido
  for (const ext of EXTENSIONES) {
    const f = base + ext;
    if (fs.existsSync(f) && fs.statSync(f).isFile()) return f;
  }
  return undefined;
}

interface Cierre {
  /** Fichero alcanzado → el que lo importa (los de partida, `null`). */
  padre: Map<string, string | null>;
  /** Imports de la app que no se resolvieron: si hubiera alguno, el recorrido no sería completo. */
  sinResolver: string[];
}

/** Todo lo que cargan en ejecución unos ficheros, siguiendo sus imports estáticos de la app. */
function cierre(desde: readonly string[]): Cierre {
  const padre = new Map<string, string | null>(desde.map((f) => [f, null]));
  const sinResolver: string[] = [];
  const pendientes = [...desde];
  while (pendientes.length > 0) {
    const f = pendientes.pop()!;
    if (!esFuente(f)) continue;
    for (const esp of importsDeEjecucion(fs.readFileSync(f, "utf8"), f)) {
      const destino = resolver(f, esp);
      if (destino === null) continue;
      if (destino === undefined) {
        sinResolver.push(`${path.relative(WEB, f)} → ${esp}`);
        continue;
      }
      if (padre.has(destino)) continue;
      padre.set(destino, f);
      pendientes.push(destino);
    }
  }
  return { padre, sinResolver };
}

/** La cadena de imports que lleva hasta un fichero alcanzado. */
function cadena(c: Cierre, f: string): string {
  const pasos: string[] = [];
  for (let x: string | null | undefined = f; x; x = c.padre.get(x)) pasos.unshift(path.relative(WEB, x));
  return pasos.join(" → ");
}

const enDominios = (f: string) => f.startsWith(`${DOMINIOS}${path.sep}`);
const DEL_NUCLEO = cierre(FICHEROS);

describe("frontera del núcleo · cierre transitivo", () => {
  it("el detector deja fuera los imports de solo tipos y ve los demás", () => {
    const src = [
      'import type { A } from "@/lib/dominios/a";',
      'import { type B, type C } from "@/lib/dominios/b";',
      'export type { D } from "@/lib/dominios/c";',
      'export { type E } from "@/lib/dominios/d";',
      'import { f, type G } from "@/lib/dominios/e";',
      'import h from "@/lib/dominios/f";',
      'import "@/lib/dominios/g";',
      'export { i } from "../dominios/h";',
      'export * from "../dominios/i";',
      'import * as j from "../dominios/j";',
      'type K = typeof import("@/lib/dominios/k");',
      'export async function l() { return (await import("@/lib/dominios/l")).x; }',
      'const m = () => require("../dominios/m");',
      'const Diferido = dynamic(() => import("../dominios/n"), { ssr: false });',
    ].join("\n");
    expect(importsDeEjecucion(src)).toEqual([
      "@/lib/dominios/e",
      "@/lib/dominios/f",
      "@/lib/dominios/g",
      "../dominios/h",
      "../dominios/i",
      "../dominios/j",
      "@/lib/dominios/l",
      "../dominios/m",
      "../dominios/n",
    ]);
  });

  it("sale del núcleo y resuelve todo lo que importa de la app", () => {
    const fuera = [...DEL_NUCLEO.padre.keys()].filter((f) => !f.startsWith(`${NUCLEO}${path.sep}`));
    expect(fuera.length).toBeGreaterThan(20);
    expect(DEL_NUCLEO.padre.has(path.join(WEB, "lib/colors.ts"))).toBe(true);
    expect(DEL_NUCLEO.padre.has(path.join(WEB, "lib/i18n/index.ts"))).toBe(true);
    expect(DEL_NUCLEO.sinResolver).toEqual([]);
  });

  it("el mismo recorrido, desde el store, sí llega a los dominios (el registro)", () => {
    const c = cierre([path.join(WEB, "lib/store/index.ts")]);
    expect(c.padre.has(path.join(DOMINIOS, "registro.ts"))).toBe(true);
  });

  it("nada de lo que el núcleo carga en ejecución está en lib/dominios", () => {
    const culpables = [...DEL_NUCLEO.padre.keys()].filter(enDominios).map((f) => cadena(DEL_NUCLEO, f));
    expect(culpables).toEqual([]);
  });
});

// ─── El registro no carga la interfaz ────────────────────────────────────────

/**
 * El store importa el registro para instalar el catálogo antes de sanear lo persistido
 * (`lib/store/index.ts`). Si el registro cargara componentes —que importan el store—, el orden
 * dependería de qué módulo se cargara primero, y con el registro primero (los `setupFiles` de
 * vitest, un componente que lo importe antes que el store) el store se crearía sin catálogo. Por
 * eso lo que un dominio aporta a la interfaz va aparte (`InterfazDominio`, `lib/dominios/interfaz.ts`).
 */
describe("el registro de dominios no carga la interfaz", () => {
  const REGISTRO_TS = path.join(DOMINIOS, "registro.ts");
  const STORE = path.join(WEB, "lib/store/index.ts");

  it("nada de lo que el registro carga en ejecución es un componente (.tsx) ni el store", () => {
    const c = cierre([REGISTRO_TS]);
    expect(c.sinResolver).toEqual([]);
    expect(c.padre.size).toBeGreaterThan(20);
    const culpables = [...c.padre.keys()].filter((f) => f.endsWith(".tsx") || f === STORE).map((f) => cadena(c, f));
    expect(culpables).toEqual([]);
  });

  it("la interfaz de los dominios sí carga sus paneles, y el store (el detector ve la diferencia)", () => {
    const c = cierre([path.join(DOMINIOS, "interfaz.ts")]);
    expect(c.padre.has(path.join(DOMINIOS, "electoral/ui/index.tsx"))).toBe(true);
    expect(c.padre.has(STORE)).toBe(true);
  });
});
