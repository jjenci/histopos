// La raya de C14b (fase 3 de la generalización): la clave de una feature, un item o una fila de la
// app se llama `clave`; `codigo_ine` es solo el nombre de las columnas de la BD que la guardan (las
// tablas no se renombran). Este test fija que el nombre viejo no vuelve:
//
//   1. Dentro de una consulta (`sql\`…\``) puede nombrar la columna, pero nunca ser el nombre con que
//      sale (`AS codigo_ine`, `'codigo_ine'` en un `json_build_object`): eso es la clave de la app.
//   2. Fuera del SQL solo queda en EXCEPCIONES, fichero a fichero, con su cuenta exacta y su porqué.
//   3. En los datos de los tests (JSON de respuestas grabadas, dorados, instantáneas), ninguna, salvo
//      los resúmenes de la paridad grabados con el nombre de antes (`fixtures/paridad/`), que el arnés
//      normaliza (`normalizarNombreViejo`, `scripts/nucleo/paridad.mjs`).
//
// Un nombre compuesto (`provincia_codigo_ine`) no es este campo: son columnas de las tablas viejas
// por nivel, y solo quedan en tests que comprueban que ya no salen.
//
// Y el «hecho cuando» de `CA:` (plan de la fase 3): el prefijo de las comunidades no aparece en el
// código de `web/lib` salvo en `GRAFIA_ANTERIOR` (`lib/core/coloreadoPolitico.ts`), la tabla que
// mantiene los colores del mapa político (decisión del dueño: no cambian).

import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const WEB = path.resolve(__dirname, "../..");
const FUERA = new Set(["node_modules", ".next", "e2e-out", "coverage", "test-results", "playwright-report"]);
const PALABRA = /(?<![A-Za-z0-9_$])codigo_ine(?![A-Za-z0-9_$])/g;
const ESTE = "lib/__tests__/codigoIneSoloSql.test.ts";

/** Fuera del SQL: fichero (desde web/) → cuántas veces y por qué. */
const EXCEPCIONES: Record<string, { n: number; porque: string }> = {
  "lib/export/campoCodigo.ts": {
    n: 1,
    porque: "`CAMPO_CODIGO_EXPORTADO`: el nombre con que la clave sale en el CSV y el GeoJSON exportados (visible)",
  },
  "lib/__tests__/exportVista.test.ts": { n: 7, porque: "fija ese nombre visible en el GeoJSON exportado" },
  "components/__tests__/QueryPanel.test.tsx": { n: 1, porque: "fija ese nombre visible en el CSV de Consultas" },
  "lib/ingesta/queries/linaje.ts": {
    n: 4,
    porque: "el linaje de una observación enseña sus columnas de la BD por su nombre (`PanelLinaje.tsx`)",
  },
  "lib/ingesta/tipos.ts": { n: 1, porque: "la fila de una observación de la ingesta, con sus columnas" },
  "lib/__tests__/ingestaMetamodelo.test.ts": { n: 2, porque: "un campo del metamodelo: la columna `codigo_ine` de una tabla" },
  "scripts/nucleo/paridad.mjs": { n: 4, porque: "el arnés de la paridad: `viejo/` está grabado con el nombre de antes" },
  "lib/__tests__/paridadApi.test.ts": { n: 19, porque: "los tests del arnés: respuestas con el nombre de antes y su normalización" },
  "lib/__tests__/sinFiltroDeFuente.test.ts": {
    n: 4,
    porque: "fija el SQL de la lectura `todas` de la herencia de D3 (una fila por la columna del código guardado, como hoy)",
  },
  "lib/__tests__/datosRuta.test.ts": { n: 3, porque: "el doble de la BD reconoce esa misma lectura `todas` por su SQL (D3, ronda 1)" },
  "lib/__tests__/datosHerenciaD6a.test.ts": { n: 1, porque: "la copia del doble de `datosRuta.test.ts` (D6b), con esa misma lectura" },
};

function* ficheros(dir: string): Generator<string> {
  for (const n of readdirSync(dir)) {
    if (FUERA.has(n)) continue;
    const p = path.join(dir, n);
    if (statSync(p).isDirectory()) yield* ficheros(p);
    else yield p;
  }
}

const rel = (p: string) => path.relative(WEB, p).split(path.sep).join("/");

/** Los ficheros de código que se miran (también los `.cjs`, `.cts` y `.jsx`). */
const CODIGO = /\.(ts|tsx|mts|cts|mjs|cjs|js|jsx)$/;

const tipoDe = (nombre: string) =>
  /\.(tsx|jsx)$/.test(nombre) ? ts.ScriptKind.TSX : /\.(ts|mts|cts)$/.test(nombre) ? ts.ScriptKind.TS : ts.ScriptKind.JS;

/** Las plantillas `sql\`…\`` de un fichero: sus tramos de texto y su texto con `${…}` como `__X__`. */
function plantillasSql(nombre: string, texto: string): Array<{ tramos: Array<[number, number]>; texto: string }> {
  const sf = ts.createSourceFile(nombre, texto, ts.ScriptTarget.Latest, true, tipoDe(nombre));
  const out: Array<{ tramos: Array<[number, number]>; texto: string }> = [];
  const visitar = (n: ts.Node) => {
    if (ts.isTaggedTemplateExpression(n) && /^sql(\.|$)/.test(n.tag.getText())) {
      const t = n.template;
      const tramos: Array<[number, number]> = ts.isNoSubstitutionTemplateLiteral(t)
        ? [[t.getStart(), t.getEnd()]]
        : [[t.head.getStart(), t.head.getEnd()], ...t.templateSpans.map((x): [number, number] => [x.literal.getStart(), x.literal.getEnd()])];
      out.push({ tramos, texto: tramos.map(([a, b]) => texto.slice(a, b)).join(" __X__ ") });
    }
    ts.forEachChild(n, visitar);
  };
  visitar(sf);
  return out;
}

const tramosSql = (nombre: string, texto: string) => plantillasSql(nombre, texto).flatMap((p) => p.tramos);

/**
 * Las expresiones de las listas de `SELECT` de primer nivel de una consulta (las que salen hacia la
 * app: no las de una CTE ni las de una subconsulta, que van entre paréntesis). Quita comentarios `--`
 * y literales `'…'` antes de contar paréntesis.
 */
function columnasDeSalida(sqlTexto: string): string[] {
  const t = sqlTexto.replace(/--[^\n]*/g, " ").replace(/'(?:[^']|'')*'/g, "''");
  const out: string[] = [];
  const re = /\bSELECT\b/gi;
  for (const m of t.matchAll(re)) {
    let prof = 0;
    for (let i = 0; i < m.index!; i++) prof += t[i] === "(" ? 1 : t[i] === ")" ? -1 : 0;
    if (prof !== 0) continue;
    // Hasta el FROM de su nivel (o el final, o lo que cierra un paréntesis de fuera).
    let i = m.index! + m[0].length;
    let p = 0;
    let actual = "";
    for (; i < t.length; i++) {
      const c = t[i];
      if (c === "(") p++;
      if (c === ")") {
        if (p === 0) break;
        p--;
      }
      if (p === 0 && /^\bFROM\b/i.test(t.slice(i - 1 < 0 ? 0 : i, i + 5)) && /[^A-Za-z0-9_]/.test(t[i - 1] ?? " ")) break;
      if (p === 0 && c === ",") {
        out.push(actual.trim());
        actual = "";
      } else actual += c;
    }
    if (actual.trim()) out.push(actual.trim());
  }
  return out;
}

/** Una expresión de salida que lleva `codigo_ine` sin un alias propio (`AS <nombre>`) al final. */
const sinAlias = (expr: string) => /(?<![A-Za-z0-9_$])codigo_ine(?![A-Za-z0-9_$])/.test(expr) && !/\bAS\s+[A-Za-z_][A-Za-z0-9_]*\s*(__X__\s*)?$/i.test(expr);

type Aparicion = { fichero: string; pos: number; enSql: boolean; deSalida: boolean };

/** Todas las apariciones de la palabra en web/, salvo `fixtures/paridad/` y este test. */
function apariciones(): Aparicion[] {
  const out: Aparicion[] = [];
  for (const abs of ficheros(WEB)) {
    const r = rel(abs);
    if (r === ESTE || r.includes("__tests__/fixtures/paridad/")) continue;
    if (!CODIGO.test(r) && !/\.(json|txt|snap|md|tsv)$/.test(r)) continue;
    const texto = readFileSync(abs, "utf8");
    if (!texto.includes("codigo_ine")) continue;
    const sql = CODIGO.test(r) ? tramosSql(r, texto) : [];
    for (const m of texto.matchAll(PALABRA)) {
      const pos = m.index!;
      const enSql = sql.some(([a, b]) => pos >= a && pos < b);
      const antes = texto.slice(Math.max(0, pos - 40), pos);
      const deSalida = /\bAS\s+$/i.test(antes) || /['"]$/.test(antes);
      out.push({ fichero: r, pos, enSql, deSalida });
    }
  }
  return out;
}

describe("`codigo_ine` solo nombra columnas de la BD (fase 3, C14b)", () => {
  const todas = apariciones();

  it("dentro del SQL nombra la columna, nunca la clave con que sale una fila", () => {
    const deSalida = todas.filter((a) => a.enSql && a.deSalida).map((a) => `${a.fichero}@${a.pos}`);
    expect(deSalida).toEqual([]);
    // Con cualquier número de blancos entre el AS y el nombre.
    expect(/\bAS\s+$/i.test("s.codigo AS    ")).toBe(true);
    // Y hay SQL que la lee: si esto llega a 0, la raya ya no hace falta.
    expect(todas.some((a) => a.enSql)).toBe(true);
  });

  it("fuera del SQL, solo las excepciones, con su cuenta exacta", () => {
    const fuera = new Map<string, number>();
    for (const a of todas) if (!a.enSql) fuera.set(a.fichero, (fuera.get(a.fichero) ?? 0) + 1);
    const esperadas = Object.fromEntries(Object.entries(EXCEPCIONES).map(([f, e]) => [f, e.n]));
    expect(Object.fromEntries([...fuera].sort())).toEqual(esperadas);
  });

  it("cada excepción dice por qué", () => {
    for (const e of Object.values(EXCEPCIONES)) expect(e.porque.length).toBeGreaterThan(20);
  });
});

describe("el prefijo `CA:` de las comunidades solo en `GRAFIA_ANTERIOR` (fase 3, hecho cuando)", () => {
  it("en el código de web/lib, solo en la tabla de colores de antes y su comentario", () => {
    const PREFIJO = /(?<![\p{L}\p{N}_])CA:/gu;
    const casos: string[] = [];
    for (const abs of ficheros(path.join(WEB, "lib"))) {
      const r = rel(abs);
      if (r.includes("__tests__/") || !CODIGO.test(r)) continue;
      const texto = readFileSync(abs, "utf8");
      for (const m of texto.matchAll(PREFIJO)) {
        const linea = texto.slice(0, m.index).split("\n").length;
        casos.push(`${r}:${linea}`);
      }
    }
    const tabla = readFileSync(path.join(WEB, "lib/core/coloreadoPolitico.ts"), "utf8");
    const ini = tabla.indexOf("const GRAFIA_ANTERIOR");
    const fin = tabla.indexOf("};", ini);
    expect(ini).toBeGreaterThan(0);
    // Las del fichero de colores caen en la tabla o en el comentario que la precede.
    const linea = (pos: number) => tabla.slice(0, pos).split("\n").length;
    const desde = linea(tabla.lastIndexOf("/**", ini));
    const hasta = linea(fin);
    const fueraDeLaTabla = casos.filter((c) => {
      const [f, l] = c.split(":");
      return f !== "lib/core/coloreadoPolitico.ts" || Number(l) < desde || Number(l) > hasta;
    });
    expect(fueraDeLaTabla).toEqual([]);
    expect(casos.length).toBeGreaterThan(0);
  });
});

describe("una columna `codigo_ine` que sale de una consulta de la app lleva su alias (C14b)", () => {
  it("toda expresión de la lista de SELECT de primer nivel con `codigo_ine` termina en `AS <nombre>`", () => {
    const fallos: string[] = [];
    let miradas = 0;
    for (const abs of ficheros(WEB)) {
      const r = rel(abs);
      // La ingesta enseña las columnas de la BD por su nombre (el linaje): ahí sale `codigo_ine` tal cual.
      if (r.includes("__tests__/") || r.startsWith("lib/ingesta/") || !CODIGO.test(r)) continue;
      const texto = readFileSync(abs, "utf8");
      if (!texto.includes("codigo_ine")) continue;
      for (const p of plantillasSql(r, texto)) {
        for (const expr of columnasDeSalida(p.texto)) {
          if (!/(?<![A-Za-z0-9_$])codigo_ine(?![A-Za-z0-9_$])/.test(expr)) continue;
          miradas++;
          if (sinAlias(expr)) fallos.push(`${r}: ${expr.replace(/\s+/g, " ")}`);
        }
      }
    }
    expect(fallos).toEqual([]);
    // Las que quedan desde P11 (fase 5: las de los resultados, la baseline y las mesas se fueron con sus
    // rutas): si esto baja a 0, el test no mira nada.
    expect(miradas).toBeGreaterThanOrEqual(2);
  });

  it("caza el alias que falta y deja pasar lo que no sale", () => {
    const salida = (sql: string) => columnasDeSalida(sql).filter(sinAlias);
    expect(salida("SELECT p.id AS ambito_id, p.codigo_ine, p.nombre FROM geo.provincia p ORDER BY p.codigo_ine")).toEqual(["p.codigo_ine"]);
    expect(salida("SELECT DISTINCT ON (o.codigo_ine) o.codigo_ine, o.valor FROM o WHERE o.codigo_ine IS NOT NULL")).toEqual([
      "DISTINCT ON (o.codigo_ine) o.codigo_ine",
    ]);
    expect(salida("SELECT DISTINCT ON (o.codigo_ine) o.codigo_ine AS clave, o.valor FROM o")).toEqual([]);
    expect(salida("SELECT trim(s.codigo_ine) AS clave, COALESCE(me.nombre, trim(me.codigo_ine)) AS nombre __X__ FROM s")).toEqual([]);
    // Una CTE o una subconsulta no salen hacia la app.
    expect(salida("WITH mesas AS (SELECT me.id, me.codigo_ine FROM geo.mesa_electoral me) SELECT trim(me.codigo_ine) AS clave FROM mesas me")).toEqual([]);
    expect(salida("SELECT x.a AS clave FROM (SELECT m.codigo_ine AS a FROM m) x WHERE x.a IN (SELECT codigo_ine FROM y)")).toEqual([]);
    // Comentarios y literales no cuentan.
    expect(salida("SELECT 1 AS uno -- p.codigo_ine,\n FROM t")).toEqual([]);
  });
});
