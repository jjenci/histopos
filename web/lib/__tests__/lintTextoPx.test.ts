// @vitest-environment node
/**
 * La regla de lint de la escala tipográfica (`diseno/texto-px`, `eslint.config.mjs`, §4.3):
 * error con un `text-[Npx]` en todo el código de la app (`components/`, `app/` y `lib/`), nada
 * en los tests y, en un fichero que también está en la lista de i18n, las dos reglas a la vez
 * (en flat config, dos bloques con la misma regla no se suman: por eso esta no es
 * `no-restricted-syntax` a secas).
 */
import path from "node:path";
import { ESLint } from "eslint";
import { beforeAll, describe, expect, it } from "vitest";

const WEB = path.join(__dirname, "../..");

let eslint: ESLint;
beforeAll(() => {
  eslint = new ESLint({ cwd: WEB });
});

/** `regla:gravedad` de cada mensaje (2 = error, 1 = aviso) al lintar `codigo` como `fichero`. */
async function lintar(fichero: string, codigo: string): Promise<string[]> {
  const [r] = await eslint.lintText(codigo, { filePath: path.join(WEB, fichero) });
  return r.messages.map((m) => `${m.ruleId}:${m.severity}`);
}

const LITERAL = `export const C = "px-2 text-[10px] text-fg-subtle";\n`;
const PLANTILLA = "export const c = (x: boolean) => `px-2 ${x ? \"\" : \"\"} md:text-[9px]`;\n";
const ESCALA = `export const C = "px-2 text-2xs text-fg-subtle";\n`;

describe("lint · diseno/texto-px", () => {
  it.each([
    "components/map/Prueba.ts",
    "components/panels/Prueba.tsx",
    "components/Prueba.tsx",
    "app/prueba/page.tsx",
    "lib/query/Prueba.tsx",
    "lib/core/prueba.ts",
  ])("error con text-[10px] en %s", async (f) => {
    expect(await lintar(f, LITERAL)).toEqual(["diseno/texto-px:2"]);
  }, 60_000);

  it("también en una plantilla (TemplateElement)", async () => {
    expect(await lintar("components/ui/Prueba.ts", PLANTILLA)).toEqual(["diseno/texto-px:2"]);
  });

  it.each([
    "components/__tests__/Prueba.test.tsx",
    "lib/__tests__/prueba.test.ts",
    "components/map/Prueba.test.tsx",
  ])("nada en un test (%s)", async (f) => {
    expect(await lintar(f, LITERAL)).toEqual([]);
  });

  it("la escala no salta", async () => {
    expect(await lintar("components/map/Prueba.ts", ESCALA)).toEqual([]);
  });

  it("convive con la regla de i18n en un fichero de las dos listas", async () => {
    const codigo = `export function T() {\n  return <span className="text-[10px]">Hola</span>;\n}\n`;
    const reglas = await lintar("components/workbench/Timeline.tsx", codigo);
    expect(reglas).toContain("diseno/texto-px:2");
    expect(reglas).toContain("no-restricted-syntax:2");
  });
});
