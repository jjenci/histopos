/**
 * EL BLOQUE ELECTORAL DE UNA FILA, EN SU RANURA (generalización, fase 5, P6d): trinquete.
 *
 * El resultado electoral de una ubicación va en la ranura del dominio en la fila (la propiedad
 * `electoral`), no en columnas planas (`f.partidos`, `f.ganador`…). Se lee SOLO con `resultadoDe` y se
 * pone SOLO con `conBloqueElectoral` (o el parche `ranuraElectoral`), todo en
 * `lib/dominios/electoral/tipos.ts`. El tipo de la fila ya no lleva el bloque (`ResultadoAmbito = Fila`),
 * así que tsc no deja leerlo en plano; este test cubre lo que tsc no ve (una conversión de tipo, un
 * tipo que vuelva a cruzar `Fila` con el bloque) y que nadie toque la ranura fuera del lector y el escritor.
 *
 * Recorre el código de la app (sin tests) con el compilador de TypeScript, CON tipos, y anota cada vez
 * que, fuera de `tipos.ts`, sobre algo cuyo tipo es una fila (tiene la `clave` de `UbicacionFila`):
 *   1. se lee o se escribe la ranura (`f.electoral`, `f["electoral"]`, `{ electoral: … }` escrito como
 *      fila, `const { electoral } = f`);
 *   2. se lee o se escribe una columna del bloque en plano (`f.partidos`, `f["ganador"]`,
 *      `{ ...f, participacion }` escrito como fila, `const { partidos } = f`).
 * Lo único que puede hacerlo es la RUTA VIEJA (`/api/results`), que el servidor sigue armando en plano
 * hasta que se borre (P11): sus hallazgos están contados abajo y solo pueden bajar.
 *
 * LÍMITES CONOCIDOS (los de `filaValores.test.ts`): un acceso por un nombre calculado (`f[k]`) no se ve,
 * ni una fila que se haya pasado antes a `unknown`/`any`.
 */
import { readdirSync, statSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, expectTypeOf, it } from "vitest";
import type { Fila } from "@/lib/core/fila";
import { manifiestoElectoral } from "@/lib/dominios/electoral/manifiesto";
import { conBloqueElectoral, resultadoDe, type BloqueElectoral, type ResultadoAmbito } from "@/lib/dominios/electoral/tipos";

const WEB = path.resolve(__dirname, "../..");
const FILA = "lib/core/fila.ts";
const TIPOS = "lib/dominios/electoral/tipos.ts";
const DIRS = ["app", "components", "lib", "proxy.ts", "instrumentation.ts"];
const RANURA = "electoral";
const COLUMNAS = new Set([
  "ganador", "partidos", "participacion", "escanos_circunscripcion", "procedencia", "votos_no_aditivos", "votos_sin_sumar",
]);

/**
 * PUENTES CONTADOS: la ruta vieja armaba y servía las filas en plano (`ResultadoPlano`). Se borraron con
 * ella (P11): ninguno queda y el recuento solo puede bajar.
 */
const PUENTES: Readonly<Record<string, number>> = {};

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

/** Lo que hace cada fichero con el bloque de una fila fuera de `tipos.ts` (ver la cabecera). */
function buscar(p: ts.Program, rels: readonly string[]): Hallazgo[] {
  const checker = p.getTypeChecker();
  const fila = p.getSourceFile(path.join(WEB, FILA))!;
  let clave: ts.Declaration | null = null;
  fila.forEachChild((n) => {
    if (ts.isInterfaceDeclaration(n) && n.name.text === "UbicacionFila") {
      for (const m of n.members) if (m.name && ts.isIdentifier(m.name) && m.name.text === "clave") clave = m;
    }
  });
  if (!clave) throw new Error("no encuentro `UbicacionFila.clave` en lib/core/fila.ts");
  /** ¿Es (o incluye) una fila? La lleva su `clave`, la de `UbicacionFila`. */
  const esFila = (t: ts.Type): boolean => {
    const tipos = t.isUnionOrIntersection() ? t.types : [t];
    return tipos.some((x) => {
      const s = checker.getPropertyOfType(checker.getApparentType(x), "clave");
      return (s?.declarations ?? []).some((d) => d === clave);
    });
  };
  const vigilado = (nombre: string) => nombre === RANURA || COLUMNAS.has(nombre);
  const out: Hallazgo[] = [];
  for (const rel of rels) {
    if (rel === TIPOS) continue;
    const sf = p.getSourceFile(path.join(WEB, rel));
    if (!sf) continue;
    const anotar = (n: ts.Node) => {
      const { line } = sf.getLineAndCharacterOfPosition(n.getStart(sf));
      out.push({ fichero: rel, linea: line + 1, texto: n.getText(sf).replace(/\s+/g, " ").slice(0, 120) });
    };
    const visitar = (n: ts.Node): void => {
      // `f.partidos` / `f.electoral` / `f["partidos"]`.
      if (ts.isPropertyAccessExpression(n) && vigilado(n.name.text) && esFila(checker.getTypeAtLocation(n.expression))) anotar(n);
      else if (ts.isElementAccessExpression(n) && ts.isStringLiteral(n.argumentExpression) && vigilado(n.argumentExpression.text)
        && esFila(checker.getTypeAtLocation(n.expression))) anotar(n);
      // `const { partidos } = f`.
      else if (ts.isBindingElement(n) && ts.isObjectBindingPattern(n.parent)) {
        const nombre = n.propertyName ?? n.name;
        if (ts.isIdentifier(nombre) && vigilado(nombre.text) && esFila(checker.getTypeAtLocation(n.parent))) anotar(n);
      }
      // `{ partidos: … }` / `{ electoral: … }` escrito como fila (su tipo contextual, o el suyo, es el de una fila).
      else if ((ts.isPropertyAssignment(n) || ts.isShorthandPropertyAssignment(n)) && ts.isIdentifier(n.name) && vigilado(n.name.text)
        && ts.isObjectLiteralExpression(n.parent)) {
        const t = checker.getContextualType(n.parent) ?? checker.getTypeAtLocation(n.parent);
        if (esFila(t)) anotar(n);
      }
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

describe("el bloque electoral de una fila, solo en su ranura (`resultadoDe` y su escritor)", () => {
  it("fuera de tipos.ts nadie lee ni escribe la ranura ni una columna plana del bloque, salvo la ruta vieja (contada)", () => {
    expect(RELS).toContain(TIPOS);
    expect(RELS.length).toBeGreaterThan(300);
    const { hallazgos } = resultado();
    const fuera = hallazgos.filter((h) => !(h.fichero in PUENTES));
    expect(fuera.map((h) => `${h.fichero}:${h.linea} ${h.texto}`)).toEqual([]);
    const porFichero: Record<string, number> = {};
    for (const h of hallazgos) porFichero[h.fichero] = (porFichero[h.fichero] ?? 0) + 1;
    for (const [f, n] of Object.entries(PUENTES)) expect(porFichero[f] ?? 0, `${f}: los puentes solo pueden bajar`).toBeLessThanOrEqual(n);
  }, 300_000);

  it("el tipo de la fila no lleva el bloque; la ranura es la del id del dominio", () => {
    expectTypeOf<ResultadoAmbito>().toEqualTypeOf<Fila>();
    expectTypeOf<Extract<keyof Fila, keyof BloqueElectoral>>().toEqualTypeOf<never>();
    const f = conBloqueElectoral({ id: 1, clave: "x", nombre: "x" }, { ganador: null, partidos: [], participacion: null });
    expect(Object.keys(f)).toEqual(["id", "clave", "nombre", manifiestoElectoral.id]);
    expect(resultadoDe(f)).toEqual({ ganador: null, partidos: [], participacion: null });
  });
});

describe("el detector ve cada forma que cubre", () => {
  /** Un fichero de prueba en `lib/` (para que `@/` resuelva), con lo que importa de verdad. */
  function detectar(codigo: string): string[] {
    const rel = "lib/__trinquete_resultado__.ts";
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

  const CABECERA = `import type { Fila } from "@/lib/core/fila";\nimport { resultadoDe, type BloqueElectoral, type ResultadoPlano } from "@/lib/dominios/electoral/tipos";\n`;

  it("lecturas y escrituras planas o de la ranura sobre una fila", () => {
    const vistos = detectar(`${CABECERA}
      export function a(f: ResultadoPlano) { return f.partidos; }
      export function b(f: Fila) { return (f as Fila & BloqueElectoral)["ganador"]; }
      export function c(f: ResultadoPlano) { const { participacion } = f; return participacion; }
      export function d(f: Fila): Fila { return { ...f, votos_sin_sumar: true } as Fila; }
      export function e(f: Fila) { return (f as Fila & { electoral?: unknown }).electoral; }
      export function g(f: Fila): Fila { return { ...f, electoral: null } as Fila; }
    `);
    expect(vistos).toEqual([
      "f.partidos",
      '(f as Fila & BloqueElectoral)["ganador"]',
      "participacion",
      "votos_sin_sumar: true",
      "(f as Fila & { electoral?: unknown }).electoral",
      "electoral: null",
    ]);
  }, 300_000);

  it("lo que no es una fila no cuenta: el bloque leído con `resultadoDe`, un objeto cualquiera", () => {
    const vistos = detectar(`${CABECERA}
      export function a(f: Fila) { return resultadoDe(f)?.partidos; }
      export function b(x: BloqueElectoral) { const { ganador } = x; return [ganador, x.participacion, { partidos: [] }]; }
      export function c(o: { electoral: number }) { return o.electoral; }
      export function d(f: Fila): Fila { return { ...f, clave: "x" }; }
    `);
    expect(vistos).toEqual([]);
  }, 300_000);
});
