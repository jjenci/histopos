/**
 * UN SOLO ESCRITOR DEL TIEMPO (generalización, fase 4, D8): trinquete.
 *
 * El tiempo de la vista (`tiempo` y lo que se deriva de él o lo acompaña: `anioEje`, `eleccionId`,
 * `asOf`, `anioVisto`, `anioPendiente`, y el periodo del dato) lo escribe solo el slice del tiempo
 * (`lib/store/tiempoSlice.ts`, con `setTiempo`) y lo que calcula `lib/store/tiempo.ts`. Este test
 * recorre el código de la app (sin tests) con el compilador de TypeScript (sintaxis, fichero a
 * fichero) y falla si alguien más:
 *   1. nombra un escritor de antes (`setEleccionId`, `setAsOf`, `setAnioEje`, `setAnioVisto`,
 *      `setAnioPendiente`), que ya no existen y no pueden volver;
 *   2. pasa un campo del tiempo a un escritor del store: `set` (en un fichero que crea slices con
 *      zustand), `setState` (también desestructurado de `useAppStore`) o un alias de cualquiera
 *      (`const poner = set`). El objeto puede ir directo, devuelto por la función que se le pasa,
 *      en una variable del mismo fichero (`const patch = {…}; set(patch)`, también rellenada luego
 *      con `patch.asOf = …`, `patch["eleccionId"] = …`, `patch.anioEje ??= …` u
 *      `Object.assign(patch, {…})`), devuelto por una función del mismo fichero que se esparce en
 *      él (`set({ ...miParche(s) })`), o como `produce` de immer (`d.asOf = …`);
 *   3. mete un `periodo` en el dato o en la selección que escribe (`set({ dato: { ...s.dato,
 *      periodo } })`, `datosSeleccion: xs.map((d) => ({ ...d, periodo }))`, `d.dato.periodo = …`);
 *   4. escribe sobre el estado vivo (`useAppStore.getState().asOf = …`);
 *   5. pide a `setDato`/`elegirDatoSeleccion` un `periodo` (directo o en una variable del fichero).
 * Lo que no es una escritura del store no cuenta: leer `s.eleccionId`, construir la B de una
 * comparación o el payload de un escenario, un `Map.set`/`URLSearchParams.set`, un parámetro
 * `set` de una función que no es un slice, o un objeto local que no se pasa al store.
 *
 * LÍMITES CONOCIDOS (no se ven sin seguir tipos ni ficheros): un parche construido en OTRO fichero
 * y esparcido o pasado al store (por diseño, así escribe el slice del tiempo desde `tiempo.ts`; el
 * dato y su periodo los calculan además las cascadas de `lib/core/seleccionDatos.ts` con el año de
 * la cinta); un objeto que viaja por parámetros o por otra variable intermedia antes de llegar a
 * `set`; nombres de campo calculados (`patch[k] = …`); y un setter guardado en un objeto o pasado
 * como argumento. La mitad de abajo prueba que el detector ve cada forma que sí cubre.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { CAMPOS_TIEMPO, conCursor, cursorEnAnio, sanearAsOf } from "@/lib/store/tiempo";
import { TIEMPO_ULTIMO } from "@/lib/core/tiempo";

const WEB = path.resolve(__dirname, "../..");
/** Los únicos que escriben el tiempo: el slice y lo puro que calcula. */
const PERMITIDOS: ReadonlySet<string> = new Set(["lib/store/tiempo.ts", "lib/store/tiempoSlice.ts"]);
const ESCRITORES_DE_ANTES = new Set(["setEleccionId", "setAsOf", "setAnioEje", "setAnioVisto", "setAnioPendiente"]);
const CAMPOS = new Set<string>(CAMPOS_TIEMPO);
const ESCRITORES_DEL_DATO = new Set(["setDato", "elegirDatoSeleccion"]);
/** Donde vive el periodo del dato dentro de lo que se escribe. */
const CON_PERIODO = new Set(["dato", "datosSeleccion"]);
const DIRS = ["app", "components", "lib", "proxy.ts", "instrumentation.ts"];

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
    const r = path.join(rel, e);
    if (/\.test\.(ts|tsx)$/.test(e) || e.endsWith(".d.ts")) continue;
    out.push(...ficheros(r));
  }
  return out;
}

/** El nombre de una propiedad de un literal (`a`, `"a"`), o `null` (calculado, spread). */
function nombreDe(p: ts.ObjectLiteralElementLike): string | null {
  if (ts.isPropertyAssignment(p) || ts.isShorthandPropertyAssignment(p) || ts.isMethodDeclaration(p)) {
    const n = p.name;
    if (ts.isIdentifier(n) || ts.isStringLiteral(n)) return n.text;
  }
  return null;
}

const sinEnvoltorio = (e: ts.Expression): ts.Expression => {
  while (ts.isParenthesizedExpression(e) || ts.isAsExpression(e) || ts.isSatisfiesExpression(e) || ts.isNonNullExpression(e)) {
    e = e.expression;
  }
  return e;
};

/** Lo que una función devuelve (su cuerpo si es una expresión, o sus `return`). */
function devueltos(f: ts.SignatureDeclaration & { body?: ts.Node }): ts.Expression[] {
  const cuerpo = f.body;
  if (!cuerpo) return [];
  if (!ts.isBlock(cuerpo)) return [cuerpo as ts.Expression];
  const out: ts.Expression[] = [];
  const visitar = (n: ts.Node): void => {
    if (ts.isFunctionLike(n)) return;
    if (ts.isReturnStatement(n) && n.expression) out.push(n.expression);
    ts.forEachChild(n, visitar);
  };
  ts.forEachChild(cuerpo, visitar);
  return out;
}

/** El nombre de lo que se llama: `set`, `setState` en `useAppStore.setState`, `setDato` en `get().setDato`. */
function llamado(c: ts.CallExpression): string | null {
  const f = c.expression;
  if (ts.isIdentifier(f)) return f.text;
  if (ts.isPropertyAccessExpression(f)) return f.name.text;
  return null;
}

/** El identificador del que cuelga una cadena (`patch` en `patch.dato.periodo`). */
function raiz(e: ts.Expression): ts.Expression {
  for (;;) {
    e = sinEnvoltorio(e);
    if (ts.isPropertyAccessExpression(e) || ts.isElementAccessExpression(e)) e = e.expression;
    else return e;
  }
}

/** El campo que nombra un acceso (`asOf` en `x.asOf` o `x["asOf"]`), o `null`. */
function campoDe(e: ts.Expression): string | null {
  if (ts.isPropertyAccessExpression(e)) return e.name.text;
  if (ts.isElementAccessExpression(e) && ts.isStringLiteralLike(e.argumentExpression)) return e.argumentExpression.text;
  return null;
}

/** ¿Pasa la cadena por el estado vivo del store (`…getState()…`)? */
function porEstadoVivo(e: ts.Expression): boolean {
  for (;;) {
    e = sinEnvoltorio(e);
    if (ts.isCallExpression(e)) {
      if (llamado(e) === "getState") return true;
      e = e.expression;
    } else if (ts.isPropertyAccessExpression(e) || ts.isElementAccessExpression(e)) e = e.expression;
    else return false;
  }
}

/** ¿Es `x.periodo` con `x` dentro del dato o de la selección (`d.dato.periodo`, `s.datosSeleccion[0].periodo`)? */
function esPeriodoDelDato(e: ts.Expression): boolean {
  if (campoDe(e) !== "periodo") return false;
  let x = sinEnvoltorio((e as ts.PropertyAccessExpression | ts.ElementAccessExpression).expression);
  for (;;) {
    const c = campoDe(x);
    if (c !== null && CON_PERIODO.has(c)) return true;
    if (ts.isPropertyAccessExpression(x) || ts.isElementAccessExpression(x)) x = sinEnvoltorio(x.expression);
    else return false;
  }
}

const ASIGNACIONES = new Set([
  ts.SyntaxKind.EqualsToken,
  ts.SyntaxKind.QuestionQuestionEqualsToken,
  ts.SyntaxKind.BarBarEqualsToken,
  ts.SyntaxKind.AmpersandAmpersandEqualsToken,
  ts.SyntaxKind.PlusEqualsToken,
  ts.SyntaxKind.MinusEqualsToken,
]);

export interface Infraccion {
  fichero: string;
  linea: number;
  que: string;
}

/** Las escrituras del tiempo de un fuente (sin mirar si el fichero es de los permitidos). */
export function escriturasDelTiempo(fichero: string, texto: string): Infraccion[] {
  const sf = ts.createSourceFile(fichero, texto, ts.ScriptTarget.Latest, true, fichero.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const out: Infraccion[] = [];
  const vistos = new Set<string>();
  const anotar = (n: ts.Node, que: string) => {
    const linea = sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1;
    const k = `${linea}|${que}`;
    if (vistos.has(k)) return;
    vistos.add(k);
    out.push({ fichero, linea, que });
  };

  // ── 1. Lo que hay en el fichero: si crea slices, sus variables, sus funciones y los alias ──
  const creaSlices = sf.statements.some(
    (s) => ts.isImportDeclaration(s) && ts.isStringLiteral(s.moduleSpecifier) && s.moduleSpecifier.text === "zustand",
  );
  const escritores = new Set<string>(["setState", ...(creaSlices ? ["set"] : [])]);
  const iniciales = new Map<string, ts.Expression[]>();
  const funciones = new Map<string, (ts.SignatureDeclaration & { body?: ts.Node })[]>();
  const anadir = <T,>(m: Map<string, T[]>, k: string, v: T) => m.set(k, [...(m.get(k) ?? []), v]);
  const recoger = (n: ts.Node): void => {
    if (ts.isVariableDeclaration(n) && n.initializer) {
      const ini = sinEnvoltorio(n.initializer);
      if (ts.isIdentifier(n.name)) {
        anadir(iniciales, n.name.text, n.initializer);
        if (ts.isArrowFunction(ini) || ts.isFunctionExpression(ini)) anadir(funciones, n.name.text, ini);
        // Alias de un escritor: `const poner = set`, `const fijar = useAppStore.setState`.
        if ((ts.isIdentifier(ini) && escritores.has(ini.text)) || (ts.isPropertyAccessExpression(ini) && ini.name.text === "setState")) {
          escritores.add(n.name.text);
        }
      } else if (ts.isObjectBindingPattern(n.name)) {
        // `const { setState } = useAppStore` y `const { setState: fijar } = …`.
        for (const el of n.name.elements) {
          const de = el.propertyName && ts.isIdentifier(el.propertyName) ? el.propertyName.text : ts.isIdentifier(el.name) ? el.name.text : null;
          if (de === "setState" && ts.isIdentifier(el.name)) escritores.add(el.name.text);
        }
      }
    }
    if (ts.isFunctionDeclaration(n) && n.name) anadir(funciones, n.name.text, n);
    ts.forEachChild(n, recoger);
  };
  recoger(sf);
  recoger(sf); // los alias de un alias

  /** Las expresiones que un valor entrega al store: él, lo que devuelve, su variable, su `produce`. */
  const entregados = (e: ts.Expression, prof = 0): ts.Expression[] => {
    e = sinEnvoltorio(e);
    if (prof > 4) return [];
    if (ts.isConditionalExpression(e)) return [...entregados(e.whenTrue, prof + 1), ...entregados(e.whenFalse, prof + 1)];
    if (ts.isArrowFunction(e) || ts.isFunctionExpression(e)) return devueltos(e).flatMap((x) => entregados(x, prof + 1));
    if (ts.isIdentifier(e)) return [e, ...(iniciales.get(e.text) ?? []).flatMap((x) => entregados(x, prof + 1))];
    return [e];
  };

  /** Mira un objeto que llega a un escritor: sus campos, el periodo del dato dentro y lo esparcido. */
  const mirarLiteral = (lit: ts.ObjectLiteralExpression, quien: string, prof = 0): void => {
    for (const p of lit.properties) {
      const k = nombreDe(p);
      if (k && CAMPOS.has(k)) anotar(p, `${quien}({ ${k} })`);
      if (k && CON_PERIODO.has(k) && ts.isPropertyAssignment(p)) buscarPeriodo(p.initializer, `${quien}({ ${k}: { periodo } })`);
      if (ts.isSpreadAssignment(p) && prof < 3) {
        const x = sinEnvoltorio(p.expression);
        // `...miParche(s)`: lo que devuelve una función del mismo fichero; `...p`, `...(c ? {…} : {})`.
        const esparcidos =
          ts.isCallExpression(x) && ts.isIdentifier(x.expression)
            ? (funciones.get(x.expression.text) ?? []).flatMap((f) => devueltos(f).flatMap((y) => entregados(y)))
            : entregados(x);
        for (const d of esparcidos) if (ts.isObjectLiteralExpression(d)) mirarLiteral(d, quien, prof + 1);
      }
    }
  };

  /** Un `periodo` en un literal de objeto dentro de lo que se escribe como dato o selección. */
  const buscarPeriodo = (e: ts.Node, que: string): void => {
    const visitar = (n: ts.Node): void => {
      if (ts.isObjectLiteralExpression(n) && n.properties.some((p) => nombreDe(p) === "periodo")) anotar(n, que);
      ts.forEachChild(n, visitar);
    };
    visitar(e);
  };

  /** Asignaciones dentro de un `produce` (immer) sobre su borrador. */
  const mirarProduce = (f: ts.Expression, quien: string): void => {
    f = sinEnvoltorio(f);
    if (!(ts.isArrowFunction(f) || ts.isFunctionExpression(f))) return;
    const borrador = f.parameters[0]?.name;
    if (!borrador || !ts.isIdentifier(borrador)) return;
    const visitar = (n: ts.Node): void => {
      if (ts.isBinaryExpression(n) && ASIGNACIONES.has(n.operatorToken.kind)) {
        const izq = sinEnvoltorio(n.left);
        const r = raiz(izq);
        if (ts.isIdentifier(r) && r.text === borrador.text) {
          const c = campoDe(izq);
          if (c && CAMPOS.has(c)) anotar(n, `${quien}(produce: .${c} =)`);
          if (esPeriodoDelDato(izq)) anotar(n, `${quien}(produce: dato.periodo =)`);
        }
      }
      ts.forEachChild(n, visitar);
    };
    if (f.body) visitar(f.body);
  };

  /** Los nombres de variable que acaban en un escritor (`set(patch)`): sus asignaciones cuentan. */
  const parches = new Set<string>();
  const mirarEscrito = (arg: ts.Expression, quien: string) => {
    const x = sinEnvoltorio(arg);
    if (ts.isIdentifier(x)) parches.add(x.text);
    if (ts.isCallExpression(x) && llamado(x) === "produce" && x.arguments[0]) mirarProduce(x.arguments[0], quien);
    for (const d of entregados(arg)) {
      if (ts.isObjectLiteralExpression(d)) mirarLiteral(d, quien);
      if (ts.isCallExpression(d) && llamado(d) === "produce" && d.arguments[0]) mirarProduce(d.arguments[0], quien);
    }
  };

  // ── 2. Las escrituras ─────────────────────────────────────────────────────
  const visitar = (n: ts.Node): void => {
    if (ts.isIdentifier(n) && ESCRITORES_DE_ANTES.has(n.text)) anotar(n, `escritor de antes: ${n.text}`);
    if (ts.isCallExpression(n)) {
      const nombre = llamado(n);
      const esEscritor =
        (ts.isIdentifier(n.expression) && escritores.has(n.expression.text)) ||
        (ts.isPropertyAccessExpression(n.expression) && n.expression.name.text === "setState");
      if (esEscritor && nombre && n.arguments[0]) mirarEscrito(n.arguments[0], nombre);
      if (nombre && ESCRITORES_DEL_DATO.has(nombre)) {
        for (const a of n.arguments) {
          for (const d of entregados(a)) {
            if (ts.isObjectLiteralExpression(d) && d.properties.some((p) => nombreDe(p) === "periodo")) anotar(d, `${nombre}({ periodo })`);
          }
        }
      }
    }
    ts.forEachChild(n, visitar);
  };
  visitar(sf);

  // Lo que se le pone a una variable que acaba en el store, y lo que se escribe en el estado vivo.
  const visitarParches = (n: ts.Node): void => {
    if (ts.isBinaryExpression(n) && ASIGNACIONES.has(n.operatorToken.kind)) {
      const izq = sinEnvoltorio(n.left);
      const r = raiz(izq);
      const c = campoDe(izq);
      const alStore = (ts.isIdentifier(r) && parches.has(r.text)) || porEstadoVivo(izq);
      if (alStore && c && CAMPOS.has(c)) anotar(n, `asignación a .${c}`);
      if (alStore && esPeriodoDelDato(izq)) anotar(n, "asignación a dato.periodo");
      // `patch.dato = { ...dato, periodo }`.
      if (alStore && c && CON_PERIODO.has(c)) buscarPeriodo(n.right, `asignación a .${c} con periodo`);
    }
    if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && n.expression.name.text === "assign") {
      const [destino, ...fuentes] = n.arguments;
      const d = destino ? sinEnvoltorio(destino) : null;
      if (d && ts.isIdentifier(d) && parches.has(d.text)) {
        for (const f of fuentes) for (const x of entregados(f)) if (ts.isObjectLiteralExpression(x)) mirarLiteral(x, "Object.assign");
      }
    }
    ts.forEachChild(n, visitarParches);
  };
  visitarParches(sf);
  return out;
}

/** Las infracciones de un fichero de la app: ninguna en los permitidos. */
export function infraccionesDe(fichero: string, texto: string): Infraccion[] {
  return PERMITIDOS.has(fichero) ? [] : escriturasDelTiempo(fichero, texto);
}

describe("un solo escritor del tiempo de la vista (fase 4, D8)", () => {
  it("ningún fichero de la app fuera del slice del tiempo escribe el tiempo", () => {
    const todos = DIRS.flatMap(ficheros);
    expect(todos.length).toBeGreaterThan(500);
    const infracciones = todos
      .flatMap((f) => infraccionesDe(f, readFileSync(path.join(WEB, f), "utf8")))
      .map((i) => `${i.fichero}:${i.linea} ${i.que}`);
    expect(infracciones).toEqual([]);
  }, 120_000);

  it("los permitidos son el slice del tiempo y lo puro que calcula, y nada más", () => {
    expect([...PERMITIDOS].sort()).toEqual(["lib/store/tiempo.ts", "lib/store/tiempoSlice.ts"]);
    // Cualquier otro fichero del store, o de donde sea, se mira entero.
    const escribe = "import { create } from 'zustand';\nexport const x = (set) => ({ a: () => set({ asOf: '1900' }) });";
    for (const f of ["lib/store/viewSlice.ts", "lib/store/workspaceSlice.ts", "lib/core/ejeTiempo.ts", "components/X.tsx"]) {
      expect(infraccionesDe(f, escribe), f).toHaveLength(1);
    }
    expect(infraccionesDe("lib/store/tiempoSlice.ts", escribe)).toEqual([]);
  });

  it("el slice del tiempo sí escribe (si no, el recorrido no estaría mirando nada)", () => {
    const enSlice = escriturasDelTiempo(
      "lib/store/tiempoSlice.ts",
      readFileSync(path.join(WEB, "lib/store/tiempoSlice.ts"), "utf8"),
    );
    expect(enSlice.length).toBeGreaterThan(5);
  });
});

describe("el detector ve cada forma de escribir el tiempo", () => {
  const ve = (codigo: string, fichero = "x.ts") => escriturasDelTiempo(fichero, codigo).map((i) => i.que);
  const SLICE = 'import type { StateCreator } from "zustand";\n';

  it("los escritores de antes, también como referencia", () => {
    expect(ve("s.getState().setEleccionId('x');")).toEqual(["escritor de antes: setEleccionId"]);
    expect(ve("const f = useAppStore((s) => s.setAsOf);")).toEqual(["escritor de antes: setAsOf"]);
    expect(ve("x.setAnioEje(1); y.setAnioVisto(2); z.setAnioPendiente(3);")).toHaveLength(3);
  });

  it("un `set` de un slice o un `setState` con un campo del tiempo, directo o devuelto", () => {
    expect(ve(`${SLICE}set({ asOf: '1900' });`)).toEqual(["set({ asOf })"]);
    expect(ve("useAppStore.setState({ eleccionId: 'x', nivel: 'pais' });")).toEqual(["setState({ eleccionId })"]);
    expect(ve(`${SLICE}set((s) => ({ anioEje: 1 }));`)).toEqual(["set({ anioEje })"]);
    expect(ve(`${SLICE}set((s) => { if (a) return { tiempo: t }; return {}; });`)).toEqual(["set({ tiempo })"]);
    expect(ve(`${SLICE}set((s) => (c ? { anioVisto: 1 } : { anioPendiente: 2 }));`)).toEqual([
      "set({ anioVisto })",
      "set({ anioPendiente })",
    ]);
    expect(ve(`${SLICE}set({ 'asOf': x } as Partial<AppState>);`)).toEqual(["set({ asOf })"]);
    expect(ve("useAppStore.setState((s) => ({ anioVisto: s.anioVisto }));")).toEqual(["setState({ anioVisto })"]);
  });

  it("un objeto construido aparte, rellenado después o esparcido desde una función del fichero", () => {
    expect(ve(`${SLICE}const patch = { asOf: '1900' }; set(patch);`)).toEqual(["set({ asOf })"]);
    expect(ve(`${SLICE}const patch: Partial<AppState> = {}; Object.assign(patch, { asOf: '1700' }); set(patch);`)).toEqual([
      "Object.assign({ asOf })",
    ]);
    expect(ve(`${SLICE}const patch = {}; patch["eleccionId"] = 'y'; patch.anioEje ??= 3; set(patch);`)).toEqual([
      "asignación a .eleccionId",
      "asignación a .anioEje",
    ]);
    expect(ve(`${SLICE}function miParche(s) { return { anioPendiente: 1 }; }\nset((s) => ({ nivel: 'x', ...miParche(s) }));`)).toEqual([
      "set({ anioPendiente })",
    ]);
    expect(ve(`${SLICE}const p = { asOf: 1 }; set({ ...p, ...(c ? { anioEje: 2 } : {}) });`)).toEqual(["set({ asOf })", "set({ anioEje })"]);
    expect(ve(`${SLICE}const patch = {}; patch.dato = { ...d, periodo: '1' }; set(patch);`)).toEqual(["asignación a .dato con periodo"]);
  });

  it("un alias del escritor y `setState` desestructurado", () => {
    expect(ve(`${SLICE}const poner = set; poner({ anioEje: 2000 });`)).toEqual(["poner({ anioEje })"]);
    expect(ve("const { setState } = useAppStore; setState({ eleccionId: 'z' });")).toEqual(["setState({ eleccionId })"]);
    expect(ve("const { setState: fijar } = useAppStore; fijar({ asOf: 'z' });")).toEqual(["fijar({ asOf })"]);
    expect(ve("const fijar = useAppStore.setState; fijar({ tiempo: t });")).toEqual(["fijar({ tiempo })"]);
  });

  it("el periodo dentro del dato o de la selección que se escribe, y con immer", () => {
    expect(ve(`${SLICE}set((s) => ({ dato: { ...s.dato, periodo: '2020' } }));`)).toEqual(["set({ dato: { periodo } })"]);
    expect(ve(`${SLICE}set((s) => ({ datosSeleccion: s.datosSeleccion.map((d) => ({ ...d, periodo: '2020' })) }));`)).toEqual([
      "set({ datosSeleccion: { periodo } })",
    ]);
    expect(
      ve("useAppStore.setState(produce((d) => { d.asOf = '1600'; d.dato.periodo = '1999'; d.datosSeleccion[0].periodo = null; }));"),
    ).toEqual(["setState(produce: .asOf =)", "setState(produce: dato.periodo =)"]);
    expect(ve("useAppStore.getState().asOf = '1'; useAppStore.getState().dato.periodo = '2';")).toEqual([
      "asignación a .asOf",
      "asignación a dato.periodo",
    ]);
  });

  it("un periodo pedido al dato, directo o en una variable", () => {
    expect(ve("setDato({ periodo: '2020' });")).toEqual(["setDato({ periodo })"]);
    expect(ve("get().elegirDatoSeleccion(1, { metrica: m, periodo: p });")).toEqual(["elegirDatoSeleccion({ periodo })"]);
    expect(ve("const { setDato } = useAppStore.getState(); const p = { periodo: '2002' }; setDato(p);")).toEqual(["setDato({ periodo })"]);
  });

  it("lo que no es escribir no cuenta", () => {
    expect(ve("const id = useAppStore((s) => s.eleccionId); const b = { eleccionId: id };")).toEqual([]);
    expect(ve(`${SLICE}setDato({ metrica: m }); set({ nivel: 'pais' }); const p = { asOf: x };`)).toEqual([]);
    expect(ve("setTiempo({ tipo: 'periodo', periodo: p });")).toEqual([]);
    expect(ve("// setEleccionId, setAsOf: solo en un comentario")).toEqual([]);
    expect(ve("const params = new URLSearchParams(); params.set('el', s.eleccionId); new Map().set('k', { anioEje: 1 });")).toEqual([]);
    // Un `set` que no es de un slice (un fichero sin zustand) y un objeto local.
    expect(ve("export function local(set) { set({ asOf: '1' }); const out = {}; out.asOf = '2'; return out; }")).toEqual([]);
    // Un dato construido con su periodo que no se escribe en el store (el payload de un escenario).
    expect(ve(`${SLICE}const vista = { dato: { ...dato, periodo: '2020' } }; aplicar(vista);`)).toEqual([]);
    // `cambio.asOf = …` sobre un valor que se devuelve, no que se escribe (`aplicarAnio`).
    expect(ve("const cambio = { anioEje: 1 }; cambio.asOf = 'x'; return cambio;")).toEqual([]);
  });
});

describe("lo puro del tiempo (`lib/store/tiempo.ts`)", () => {
  it("el cursor: `tiempo` y su año van siempre juntos", () => {
    expect(cursorEnAnio(2021)).toEqual({ tiempo: { anio: 2021, instante: null }, anioEje: 2021 });
    expect(cursorEnAnio(null)).toEqual({ tiempo: TIEMPO_ULTIMO, anioEje: null });
    expect(conCursor({ anio: -44, instante: null })).toEqual({ tiempo: { anio: -44, instante: null }, anioEje: -44 });
  });

  it("la fecha del mapa que acepta el store", () => {
    expect(sanearAsOf("1700")).toBe("1700");
    expect(sanearAsOf("1914-06-28")).toBe("1914-06-28");
    expect(sanearAsOf("0")).toBeNull();
    expect(sanearAsOf(null)).toBeNull();
  });
});
