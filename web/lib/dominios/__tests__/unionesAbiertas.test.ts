// @vitest-environment node
/**
 * `QueryMetric` y `Lens` son uniones abiertas (docs/nucleo.md § 8): el núcleo
 * (`lib/core/medida.ts`) declara sus variantes y cada dominio añade las suyas con
 * `declare module "@/lib/core/medida"`.
 *
 * - Tipos (los comprueba `tsc`; en ejecución `expectTypeOf` no hace nada): con los dominios de hoy
 *   el conjunto de `kind` es EXACTAMENTE el de antes de abrir las uniones más el resultado
 *   electoral (`resultado`, que E5 hizo medida explícita: antes era `metrica: null`), cada
 *   variante conserva sus campos y la reexportación de `lib/store/types.ts` es el mismo tipo que
 *   la del núcleo.
 * - Enganche (en ejecución): cada fichero de dominio que amplía las uniones es solo de tipos (el
 *   bundle no lo importa) y `lib/store/types.ts` lo reexporta con `export type`, para que la
 *   ampliación esté en toda compilación que vea las uniones por ahí.
 * - Lo mismo con las operaciones de escenario (`OperacionesDeDominio`, `lib/core/escenario.ts`,
 *   fase 2, E18): hoy solo las amplía el electoral.
 */
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, expectTypeOf, it } from "vitest";
import type { OperacionesDeDominio, VersionEscenario } from "@/lib/core/escenario";
import type { Formula } from "@/lib/core/formula";
import type {
  LenteNucleo,
  Lens as LensNucleo,
  MedidaNucleo,
  QueryMetric as QueryMetricNucleo,
} from "@/lib/core/medida";
import type { LenteElectoral } from "@/lib/dominios/electoral/lentes";
import type { MedidaElectoral } from "@/lib/dominios/electoral/medidas";
import type { LenteHistorica } from "@/lib/dominios/historico/lentes";
import type { OpsElectorales, SimVersion } from "@/lib/dominios/electoral/opsEscenario";
import type { Lens, QueryMetric } from "@/lib/store/types";

// ─── Tipos ───────────────────────────────────────────────────────────────────

/**
 * Los `kind` de `QueryMetric` antes de abrir la unión (fase 2, E2): 2 del núcleo y 20 electorales;
 * y el resultado electoral, que E5 añade.
 */
type KindsMedidaHoy =
  | "resultado"
  | "pct_votos"
  | "votos_abs"
  | "escanos"
  | "coalicion_pct"
  | "grupo_votos"
  | "grupo_pct"
  | "grupo_escanos"
  | "ganador_bloque"
  | "escanos_total"
  | "participacion"
  | "censo"
  | "votantes"
  | "validos"
  | "blancos"
  | "nulos"
  | "ganador"
  | "indicador"
  | "ganador_en"
  | "delta_pct_votos"
  | "delta_participacion"
  | "flip_vs"
  | "formula";

/** Los `kind` de `Lens` antes de abrir la unión: 2 del núcleo, 4 electorales y 1 histórica. */
type KindsLenteHoy =
  | "ganador"
  | "ganador-gradual"
  | "participacion"
  | "podio"
  | "politico"
  | "gobierno"
  | "query";

/** `QueryMetric` entera, variante a variante, tal como estaba en `lib/store/types.ts`. */
type QueryMetricHoy =
  // Desde P8a2 (fase 5) el resultado lleva su jurisdicción, su vuelta y su tier (opcionales: sin ellos,
  // lo de antes).
  | { kind: "resultado"; jurisdiccion?: string; vuelta?: 1 | 2; tier?: 1 | 2 }
  | { kind: "pct_votos"; sigla: string }
  | { kind: "votos_abs"; sigla: string }
  | { kind: "escanos"; sigla: string }
  | { kind: "coalicion_pct"; siglas: string[] }
  | { kind: "grupo_votos"; siglas: string[] }
  | { kind: "grupo_pct"; siglas: string[] }
  | { kind: "grupo_escanos"; siglas: string[] }
  | { kind: "ganador_bloque"; grupos: Array<{ label: string; color: string; siglas: string[] }> }
  | { kind: "escanos_total" }
  | { kind: "participacion" }
  | { kind: "censo" }
  | { kind: "votantes" }
  | { kind: "validos" }
  | { kind: "blancos" }
  | { kind: "nulos" }
  | { kind: "ganador" }
  | { kind: "indicador"; codigo: string; variante?: Record<string, string>; dimensiones?: Record<string, string>; periodo?: string; fuente?: string; dataset?: string }
  // Las medidas cruzadas llevan el periodo contra el que leen desde la fase 5, P8c1 (antes `eleccionId`;
  // lo guardado así se traduce al leer: `compararPeriodo.test.ts`).
  | { kind: "ganador_en"; periodo: string }
  | { kind: "delta_pct_votos"; sigla: string; periodo: string }
  | { kind: "delta_participacion"; periodo: string }
  | { kind: "flip_vs"; periodo: string }
  | { kind: "formula"; formula: Formula };

/** `Lens` entera, tal como estaba en `lib/store/types.ts`. */
type LensHoy =
  | { kind: "ganador" }
  | { kind: "ganador-gradual" }
  | { kind: "participacion" }
  | { kind: "podio"; rank: 1 | 2 | 3 }
  | { kind: "politico" }
  | { kind: "gobierno" }
  | { kind: "query"; queryId: string };

describe("QueryMetric, unión abierta", () => {
  it("tiene los mismos kind que antes de abrirla", () => {
    expectTypeOf<QueryMetric["kind"]>().toEqualTypeOf<KindsMedidaHoy>();
  });

  it("cada variante conserva sus campos", () => {
    expectTypeOf<QueryMetric>().toEqualTypeOf<QueryMetricHoy>();
  });

  it("la de lib/store/types.ts es la del núcleo", () => {
    expectTypeOf<QueryMetric>().toEqualTypeOf<QueryMetricNucleo>();
  });

  it("el núcleo aporta indicador y fórmula; el dominio electoral, el resto", () => {
    expectTypeOf<MedidaNucleo["kind"]>().toEqualTypeOf<"indicador" | "formula">();
    expectTypeOf<MedidaElectoral["kind"]>().toEqualTypeOf<Exclude<KindsMedidaHoy, "indicador" | "formula">>();
  });
});

describe("Lens, unión abierta", () => {
  it("tiene los mismos kind que antes de abrirla", () => {
    expectTypeOf<Lens["kind"]>().toEqualTypeOf<KindsLenteHoy>();
  });

  it("cada variante conserva sus campos", () => {
    expectTypeOf<Lens>().toEqualTypeOf<LensHoy>();
  });

  it("la de lib/store/types.ts es la del núcleo", () => {
    expectTypeOf<Lens>().toEqualTypeOf<LensNucleo>();
  });

  it("el núcleo aporta politico y query; el electoral, cuatro; el histórico, gobierno", () => {
    expectTypeOf<LenteNucleo["kind"]>().toEqualTypeOf<"politico" | "query">();
    expectTypeOf<LenteElectoral["kind"]>().toEqualTypeOf<"ganador" | "ganador-gradual" | "participacion" | "podio">();
    expectTypeOf<LenteHistorica["kind"]>().toEqualTypeOf<"gobierno">();
  });
});

// ─── Enganche de las ampliaciones ────────────────────────────────────────────

const WEB = path.join(__dirname, "../../..");
const DOMINIOS = path.join(WEB, "lib/dominios");
const STORE_TYPES = path.join(WEB, "lib/store/types.ts");
const MODULO_NUCLEO = "@/lib/core/medida";

const esTest = (nombre: string) => nombre === "__tests__" || /\.test\.[cm]?[jt]sx?$/.test(nombre);

function barrer(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (esTest(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...barrer(full));
    else if (/\.tsx?$/.test(entry.name)) out.push(full);
  }
  return out;
}

const analizar = (fichero: string) =>
  ts.createSourceFile(fichero, fs.readFileSync(fichero, "utf8"), ts.ScriptTarget.Latest, true);

const ampliaNucleo = (st: ts.Statement) =>
  ts.isModuleDeclaration(st) && ts.isStringLiteral(st.name) && st.name.text === MODULO_NUCLEO;

/** ¿La sentencia de primer nivel desaparece al compilar? (tipos, `import type`, `export type`, ampliaciones). */
function soloTipos(st: ts.Statement): boolean {
  if (ts.isTypeAliasDeclaration(st) || ts.isInterfaceDeclaration(st)) return true;
  if (ts.isModuleDeclaration(st)) return ts.isStringLiteral(st.name);
  if (ts.isImportDeclaration(st)) return st.importClause?.isTypeOnly === true;
  if (ts.isExportDeclaration(st)) return st.isTypeOnly;
  return false;
}

/** `@/lib/dominios/x/y` de un fichero de `lib/dominios/x/y.ts`. */
const especificador = (fichero: string) =>
  "@/" + path.relative(WEB, fichero).split(path.sep).join("/").replace(/\.tsx?$/, "");

const AMPLIACIONES = barrer(DOMINIOS).filter((f) => analizar(f).statements.some(ampliaNucleo));

const MODULO_ESCENARIO = "@/lib/core/escenario";
const ampliaEscenario = (st: ts.Statement) =>
  ts.isModuleDeclaration(st) && ts.isStringLiteral(st.name) && st.name.text === MODULO_ESCENARIO;
const AMPLIACIONES_ESCENARIO = barrer(DOMINIOS).filter((f) => analizar(f).statements.some(ampliaEscenario));

describe("enganche de las ampliaciones de lib/core/medida", () => {
  it("el barrido encuentra las de los dominios de hoy", () => {
    expect(AMPLIACIONES.map(especificador).sort()).toEqual([
      "@/lib/dominios/electoral/lentes",
      "@/lib/dominios/electoral/medidas",
      "@/lib/dominios/historico/lentes",
    ]);
  });

  it.each(AMPLIACIONES.map((f) => [path.relative(WEB, f), f]))(
    "%s es solo de tipos: el bundle no necesita importarlo",
    (_rel, fichero) => {
      const ajenas = analizar(fichero)
        .statements.filter((st) => !soloTipos(st))
        .map((st) => st.getText().split("\n")[0]);
      expect(ajenas).toEqual([]);
    },
  );

  it("lib/store/types.ts reexporta cada una con export type", () => {
    const reexportadas = analizar(STORE_TYPES)
      .statements.filter(ts.isExportDeclaration)
      .filter((st) => st.isTypeOnly && st.moduleSpecifier && ts.isStringLiteral(st.moduleSpecifier))
      .map((st) => (st.moduleSpecifier as ts.StringLiteral).text);
    for (const f of AMPLIACIONES) expect(reexportadas).toContain(especificador(f));
  });
});

describe("OperacionesDeDominio, ampliada por los dominios (E18)", () => {
  it("el electoral declara las suyas bajo su id; SimVersion es la versión del núcleo", () => {
    expectTypeOf<keyof OperacionesDeDominio>().toEqualTypeOf<"electoral">();
    expectTypeOf<OperacionesDeDominio["electoral"]>().toEqualTypeOf<OpsElectorales>();
    expectTypeOf<SimVersion>().toEqualTypeOf<VersionEscenario>();
  });

  it("el barrido encuentra la del electoral, es solo de tipos y lib/store/types.ts la reexporta", () => {
    expect(AMPLIACIONES_ESCENARIO.map(especificador)).toEqual(["@/lib/dominios/electoral/opsEscenario"]);
    const reexportadas = analizar(STORE_TYPES)
      .statements.filter(ts.isExportDeclaration)
      .filter((st) => st.isTypeOnly && st.moduleSpecifier && ts.isStringLiteral(st.moduleSpecifier))
      .map((st) => (st.moduleSpecifier as ts.StringLiteral).text);
    for (const f of AMPLIACIONES_ESCENARIO) {
      const ajenas = analizar(f)
        .statements.filter((st) => !soloTipos(st))
        .map((st) => st.getText().split("\n")[0]);
      expect(ajenas).toEqual([]);
      expect(reexportadas).toContain(especificador(f));
    }
  });
});
