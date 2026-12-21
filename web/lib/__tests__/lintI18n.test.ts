// @vitest-environment node
/**
 * La lista de ficheros migrados a `t()` (`I18N_MIGRADOS`, `eslint.config.mjs`, docs/i18n.md):
 * sin duplicados, en orden, sin ficheros que ya no existen y, en cada uno, la regla de texto
 * cableado de verdad aplicada. Lo último es lo que se rompe sin avisar con un glob mal escrito
 * (`app/admin/[entidad]/page.tsx` sin escapar es una clase de caracteres y no casa con nada).
 */
import { existsSync } from "node:fs";
import path from "node:path";
import { ESLint } from "eslint";
import { beforeAll, describe, expect, it } from "vitest";
import { I18N_MIGRADOS } from "../../eslint.config.mjs";

const WEB = path.join(__dirname, "../..");

/** El glob de la lista, de vuelta a ruta: solo se escapan corchetes y paréntesis. */
const ruta = (glob: string) => glob.replace(/\\([[\]()])/g, "$1");

let eslint: ESLint;
beforeAll(() => {
  eslint = new ESLint({ cwd: WEB });
});

/** ¿Lleva `fichero` la regla de i18n (la `no-restricted-syntax` con el selector de JSXText)? */
async function conReglaI18n(fichero: string): Promise<boolean> {
  const cfg = await eslint.calculateConfigForFile(path.join(WEB, fichero));
  const regla = cfg?.rules?.["no-restricted-syntax"];
  if (!Array.isArray(regla)) return false;
  return (regla[0] === 2 || regla[0] === "error") && JSON.stringify(regla).includes("JSXText");
}

describe("lint · lista de i18n", () => {
  it("sin duplicados y en orden alfabético", () => {
    expect(new Set(I18N_MIGRADOS).size).toBe(I18N_MIGRADOS.length);
    expect(I18N_MIGRADOS).toEqual([...I18N_MIGRADOS].sort());
  });

  it.each(I18N_MIGRADOS.map(ruta))("%s existe y lleva la regla", async (f) => {
    expect(existsSync(path.join(WEB, f))).toBe(true);
    expect(await conReglaI18n(f)).toBe(true);
  }, 60_000);

  it("un fichero fuera de la lista no la lleva", async () => {
    expect(await conReglaI18n("components/workbench/Prueba.tsx")).toBe(false);
  });

  it("en una ruta con corchetes, el texto cableado salta de verdad", async () => {
    const codigo = `export default function P() {\n  return <span title="Hola">Hola</span>;\n}\n`;
    const [r] = await eslint.lintText(codigo, {
      filePath: path.join(WEB, "app/(es)/admin/[entidad]/[id]/page.tsx"),
    });
    // Un mensaje por el texto del JSX y otro por el atributo `title`.
    expect(r.messages.map((m) => `${m.ruleId}:${m.severity}`)).toEqual([
      "no-restricted-syntax:2",
      "no-restricted-syntax:2",
    ]);
  });
});
