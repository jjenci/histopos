// @vitest-environment node
/**
 * La regla de lint de la paleta cruda (`diseno/paleta-cruda`, `eslint.config.mjs`, §4.1 y §4.7):
 * error en todo el código de la app (`components/`, `app/` y `lib/`), nada en los tests, nada con
 * los tokens ni con un color que va por `style`, y sin pisar la de i18n ni la de `texto-px` (en
 * flat config, dos bloques con la misma regla no se suman: por eso esta tampoco es
 * `no-restricted-syntax` a secas).
 */
import path from "node:path";
import { ESLint } from "eslint";
import { beforeAll, describe, expect, it } from "vitest";

const WEB = path.join(__dirname, "../..");
/** Un fichero cualquiera del código de la app (inventado: la regla va por carpetas). */
const FICHERO = "components/panels/Prueba.tsx";

let eslint: ESLint;
beforeAll(() => {
  eslint = new ESLint({ cwd: WEB });
});

/** `regla:gravedad` de cada mensaje (2 = error, 1 = aviso) al lintar `codigo` como `fichero`. */
async function lintar(fichero: string, codigo: string): Promise<string[]> {
  const [r] = await eslint.lintText(codigo, { filePath: path.join(WEB, fichero) });
  return r.messages.map((m) => `${m.ruleId}:${m.severity}`);
}

const clase = (c: string) => `export const C = ${JSON.stringify(c)};\n`;

describe("lint · diseno/paleta-cruda", () => {
  // Una ruta por zona: los paneles (PRs 24–28), lo de fuera de `panels` que migró el PR 28,
  // los componentes sueltos de `components/`, las páginas y `lib/` (PR 29).
  it.each([
    FICHERO,
    "components/panels/inspector/Prueba.tsx",
    "components/map/Prueba.tsx",
    "components/ui/Prueba.tsx",
    "components/Prueba.tsx",
    "app/prueba/page.tsx",
    "lib/query/Prueba.tsx",
    "lib/ingesta/prueba.ts",
  ])("error en %s, con la paleta y con text-[Npx]", async (f) => {
    expect((await lintar(f, clase("px-2 bg-gray-100 text-[10px]"))).sort()).toEqual([
      "diseno/paleta-cruda:2",
      "diseno/texto-px:2",
    ]);
  }, 60_000);

  it.each([
    "components/__tests__/Prueba.test.tsx",
    "lib/__tests__/prueba.test.ts",
    "components/admin/Prueba.test.tsx",
  ])("nada en un test (%s): afirman clases crudas a propósito", async (f) => {
    expect(await lintar(f, clase("px-2 bg-gray-100 text-[10px]"))).toEqual([]);
  });

  it("fuera de components/, app/ y lib/ no se mira (proxy.ts)", async () => {
    expect(await lintar("proxy.ts", clase("px-2 bg-gray-100"))).toEqual([]);
  });

  it.each([
    "bg-white",
    "text-black/50",
    "dark:bg-zinc-800",
    "hover:text-red-500",
    "dark:hover:bg-zinc-700",
    "border-t-slate-200",
    "ring-offset-white",
    "bg-red-900/40",
    "from-teal-50",
    "placeholder:text-gray-400",
    "fill-taupe-950",
  ])("salta con %s, también con variantes", async (c) => {
    expect(await lintar(FICHERO, clase(`px-2 ${c} rounded`))).toEqual(["diseno/paleta-cruda:2"]);
  });

  it("también en una plantilla (TemplateElement)", async () => {
    const codigo = "export const c = (x: boolean) => `px-2 ${x ? \"a\" : \"b\"} dark:border-zinc-700`;\n";
    expect(await lintar(FICHERO, codigo)).toEqual(["diseno/paleta-cruda:2"]);
  });

  it("los tokens no saltan", async () => {
    const tokens = [
      "text-fg text-fg-muted text-fg-subtle",
      "bg-surface-0 bg-surface-1 bg-surface-2/60 bg-surface-3",
      "border-border border-border-strong border-control border-border-control",
      "bg-accent text-accent-fg bg-accent-soft hover:bg-accent-hover ring-accent/60",
      "text-warning bg-danger-soft text-danger text-success",
      "bg-transparent border-transparent fill-current stroke-none text-2xs shadow-3",
    ].join(" ");
    expect(await lintar(FICHERO, clase(tokens))).toEqual([]);
  });

  it("un color que es un dato (partido) va por style y no salta", async () => {
    const codigo =
      "export function Muestra({ partido }: { partido: { color: string } }) {\n" +
      '  return <span className="inline-block h-2 w-2 rounded-full" style={{ background: partido.color, color: "white" }} />;\n' +
      "}\n";
    expect(await lintar(FICHERO, codigo)).toEqual([]);
  });

  it("la excepción del color de partido se marca en la línea, con su motivo", async () => {
    const codigo =
      "// eslint-disable-next-line diseno/paleta-cruda -- color de partido: prueba\n" +
      'export const C = "px-2 bg-red-600";\n';
    expect(await lintar(FICHERO, codigo)).toEqual([]);
  });

  it("palabras que se parecen no saltan", async () => {
    // Sin tono no es paleta («text-red» no es una clase de Tailwind), ni lo es un sufijo.
    expect(await lintar(FICHERO, clase("text-red bg-whitesmoke mi-bg-zinc-800 to-white-ish"))).toEqual([]);
  });

  it("convive con i18n y con texto-px en un fichero de la lista de i18n", async () => {
    // FranjaCifra está en la lista de i18n: las tres reglas saltan a la vez y en error, ninguna
    // pisa a otra.
    const codigo = `export function T() {\n  return <span className="text-[10px] bg-gray-100">Hola</span>;\n}\n`;
    const reglas = await lintar("components/panels/inspector/FranjaCifra.tsx", codigo);
    expect(reglas).toContain("no-restricted-syntax:2");
    expect(reglas).toContain("diseno/texto-px:2");
    expect(reglas).toContain("diseno/paleta-cruda:2");
  });
});
