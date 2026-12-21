// @vitest-environment node
//
// TRINQUETE de la gramática de las etiquetas de periodo (fase 4, D11b): solo `lib/core/etiquetaPeriodo.ts`
// lee el texto de una etiqueta (`2024`, `2024-T2`, `2024-M06`, `2024-06-03`). El año, el orden y la
// frecuencia de un periodo los da el servidor (el catálogo, `IndicadorNivel.anios`; `/api/datos`,
// `PeriodoServido`); lo que solo existe como texto se lee con la gramática. Este test falla si otro
// fichero de la app vuelve a analizar una etiqueta:
//   · con una expresión regular de dentro del año (`-M`, `-T`, `-S`, `[SMT]`) o de un año de una a
//     cuatro cifras en una línea que habla de un periodo o una etiqueta;
//   · cortando o partiendo su texto (`periodo.slice(…)`, `etiqueta.split(…)`, `parseInt(periodo…)`);
//   · o con los nombres de las lecturas que se fueron (`anioDePeriodo`, `esAnioPelado`,
//     `ordenarPeriodos`, `frecuenciaDeEtiqueta`).
// Lo que queda fuera de la huella del paso está apuntado en `PENDIENTES` con su recuento: puede bajar
// (y entonces hay que bajar el número aquí), nunca subir.

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const WEB = join(__dirname, "..", "..");
const RAICES = ["lib", "components", "app"];
const GRAMATICA = "lib/core/etiquetaPeriodo.ts";

/** Lo que aún lee etiquetas fuera de la gramática, de otros pasos: solo puede bajar. */
const PENDIENTES: Readonly<Record<string, number>> = {
  // El nodo `periodo` de una fórmula guardada se valida con su propia forma (`-[A-Z]\d{1,2}`).
  "lib/core/formula.ts": 1,
  // El año de la reasignación del escenario, desde el periodo del dato.
  "lib/query/useProxyReasignacion.ts": 1,
};

function ficheros(dir: string): string[] {
  const out: string[] = [];
  for (const e of readdirSync(dir)) {
    const p = join(dir, e);
    if (statSync(p).isDirectory()) {
      if (e === "__tests__" || e === "node_modules") continue;
      out.push(...ficheros(p));
    } else if (/\.(ts|tsx)$/.test(e) && !/\.(test|spec)\.tsx?$/.test(e) && !e.endsWith(".d.ts")) {
      out.push(p);
    }
  }
  return out;
}

/** Las expresiones regulares literales de una línea (aproximado: basta para el código de la app). */
const RE_LITERAL = /(?:^|[=(,:!&|?;{}\[]|\breturn)\s*\/((?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^/\\\n[])+)\/[dgimsuy]*/g;
/** Una regex de dentro del año: un semestre, un trimestre o un mes. */
const SUBANUAL = /-\[?[SMT]|\[[SMT]{2,3}\]|\[[SMT]-/;
/** Un año de una a cuatro cifras (el corte de una etiqueta). */
const ANIO_CORTO = /\\d\{1,4\}/;
/** La línea habla de un periodo o una etiqueta. */
const DE_PERIODO = /periodo|etiqueta/i;
/** Cortar o partir el texto de un periodo o una etiqueta. */
const CORTE = [
  /\b\w*(?:periodo|etiqueta)(?:Servido|Activo|Pedido)?\s*(?:\?\.|\.)\s*(?:slice|substring|substr|split|charAt|startsWith|endsWith|match)\(/i,
  /\b(?:parseInt|parseFloat)\(\s*\w*(?:periodo|etiqueta)/i,
];
const NOMBRES_IDOS = /\b(?:anioDePeriodo|esAnioPelado|ordenarPeriodos|frecuenciaDeEtiqueta)\b/;

/** Las líneas que leen una etiqueta, con su motivo. */
function lecturas(texto: string): string[] {
  const out: string[] = [];
  texto.split("\n").forEach((linea, i) => {
    const codigo = linea.replace(/^\s*(\/\/|\*|\/\*).*$/, "");
    if (!codigo.trim()) return;
    const motivo = (m: string) => out.push(`${i + 1}: ${m}: ${linea.trim()}`);
    if (NOMBRES_IDOS.test(codigo)) motivo("nombre de una lectura que se fue");
    for (const m of codigo.matchAll(RE_LITERAL)) {
      const fuente = m[1]!;
      if (SUBANUAL.test(fuente)) motivo("regex de dentro del año");
      else if (ANIO_CORTO.test(fuente) && DE_PERIODO.test(codigo)) motivo("regex del año de una etiqueta");
    }
    if (CORTE.some((re) => re.test(codigo))) motivo("corta el texto de una etiqueta");
  });
  return out;
}

describe("la gramática de las etiquetas, en un solo módulo", () => {
  const todos = RAICES.flatMap((r) => ficheros(join(WEB, r))).map((p) => relative(WEB, p).split("\\").join("/"));

  it("el detector ve las lecturas de hoy y las de antes (control positivo)", () => {
    expect(lecturas(readFileSync(join(WEB, GRAMATICA), "utf8")).length).toBeGreaterThan(4);
    expect(lecturas(`const m = /^(-?\\d{1,4})(?:$|-)/.exec(periodo ?? "");`)).toHaveLength(1);
    expect(lecturas(`const tri = /^(\\d{4})-T(\\d)$/.exec(p);`)).toHaveLength(1);
    expect(lecturas(`  const anio = (p: string) => parseInt(periodo, 10);`)).toHaveLength(1);
    expect(lecturas(`if (dato.periodo.slice(0, 4) === "2024") {}`)).toHaveLength(1);
    expect(lecturas(`return ordenarPeriodos(xs);`)).toHaveLength(1);
    // Cortar una LISTA de periodos no es leer una etiqueta.
    expect(lecturas(`return periodos.slice(Math.max(0, fin - n), fin);`)).toEqual([]);
    // Una fecha o un `t=` no son etiquetas.
    expect(lecturas(`if (/^-?\\d{1,4}$/.test(txt)) {}`)).toEqual([]);
    expect(lecturas(`const m = /^(\\d{1,4})-(\\d{2})-(\\d{2})( BC)?$/.exec(f.trim());`)).toEqual([]);
  });

  it("fuera de la gramática nadie lee una etiqueta (salvo lo pendiente, que solo baja)", () => {
    const encontrados: Record<string, string[]> = {};
    for (const f of todos) {
      if (f === GRAMATICA) continue;
      const l = lecturas(readFileSync(join(WEB, f), "utf8"));
      if (l.length > 0) encontrados[f] = l;
    }
    const nuevos = Object.entries(encontrados).filter(([f, l]) => l.length > (PENDIENTES[f] ?? 0));
    expect(nuevos, "leen etiquetas fuera de lib/core/etiquetaPeriodo.ts: usad la gramática o lo tipado del servidor").toEqual([]);
    const bajados = Object.entries(PENDIENTES).filter(([f, n]) => (encontrados[f]?.length ?? 0) < n);
    expect(bajados, "han bajado: bajad su número en PENDIENTES").toEqual([]);
  });
});
