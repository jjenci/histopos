// @vitest-environment node
/**
 * Las fronteras de los dominios en `eslint.config.mjs` (docs/nucleo.md § 8): el núcleo no importa
 * dominios ni componentes, ni React ni los iconos de lucide en ejecución (`import type` sí), y el
 * motor electoral solo se importa desde su dominio. Son la misma
 * `no-restricted-imports` que la de i18n y en flat config el último bloque pisa al anterior, así
 * que aquí se mira la regla EFECTIVA fichero a fichero: que lleva la frontera y que no ha perdido
 * las rutas de i18n (`next/link`, `next/navigation`).
 */
import path from "node:path";
import { ESLint } from "eslint";
import { beforeAll, describe, expect, it } from "vitest";
import { componentesSalvo, FRONTERA_DOMINIOS, NUCLEO_CON_COMPONENTES } from "../../../eslint.config.mjs";

const WEB = path.join(__dirname, "../../..");

let eslint: ESLint;
beforeAll(() => {
  eslint = new ESLint({ cwd: WEB });
});

interface Grupo {
  group?: string[];
  regex?: string;
  allowTypeImports?: boolean;
  message: string;
}
interface Opciones {
  paths?: { name: string }[];
  patterns?: Grupo[];
}

/** La `no-restricted-imports` efectiva de un fichero: `null` si no la lleva. */
async function regla(fichero: string): Promise<Opciones | null> {
  const cfg = await eslint.calculateConfigForFile(path.join(WEB, fichero));
  const r = cfg?.rules?.["no-restricted-imports"];
  if (!Array.isArray(r) || (r[0] !== 2 && r[0] !== "error")) return null;
  return (r[1] ?? {}) as Opciones;
}

const rutas = (o: Opciones | null) => (o?.paths ?? []).map((p) => p.name);
const grupos = (o: Opciones | null) => o?.patterns ?? [];

/** Los errores de `no-restricted-imports` al lintar `codigo` como si fuera `fichero`. */
async function erroresDe(fichero: string, codigo: string): Promise<number> {
  const [r] = await eslint.lintText(codigo, { filePath: path.join(WEB, fichero) });
  return r.messages.filter((m) => m.ruleId === "no-restricted-imports" && m.severity === 2).length;
}

/** Los mensajes de `no-restricted-imports` al importar `especificador` desde `fichero`. */
async function errores(fichero: string, especificador: string): Promise<number> {
  return erroresDe(fichero, `import x from "${especificador}";\nexport default x;\n`);
}

const { dominios, dominiosRelativo, componentes, motorElectoral, react } = FRONTERA_DOMINIOS;
const I18N = ["next/link", "next/navigation"];

describe("lint · frontera de los dominios: la regla efectiva", () => {
  it.each([
    ["lib/core/x.ts", [dominios, dominiosRelativo, componentes, react]],
    ["lib/datos/x.ts", [dominios, dominiosRelativo, componentes, react]],
    [
      "lib/core/vistas.ts",
      [dominios, dominiosRelativo, componentesSalvo(NUCLEO_CON_COMPONENTES["lib/core/vistas.ts"]), react],
    ],
    ["lib/store/x.ts", [motorElectoral]],
    ["lib/query/x.tsx", [motorElectoral]],
    ["components/map/x.tsx", [motorElectoral]],
    ["app/(es)/x/page.tsx", [motorElectoral]],
    ["lib/dominios/registro.ts", [motorElectoral]],
    ["lib/dominios/historico/x.ts", [motorElectoral]],
    ["lib/dominios/electoral/x.ts", []],
  ])("%s: la frontera y las rutas de i18n", async (fichero, esperados) => {
    const o = await regla(fichero);
    expect(rutas(o)).toEqual(I18N);
    expect(grupos(o)).toEqual(esperados);
  }, 60_000);

  it.each(["lib/i18n/navegacion.tsx", "lib/core/__tests__/x.test.ts", "lib/__tests__/x.test.ts"])(
    "%s: sin la regla, como antes",
    async (fichero) => {
      expect(await regla(fichero)).toBeNull();
    },
    60_000,
  );
});

describe("lint · frontera de los dominios: de humo", () => {
  it.each([
    ["lib/core/x.ts", "@/lib/dominios/registro", 1],
    ["lib/datos/x.ts", "@/lib/dominios/servidor", 1],
    ["lib/datos/x.ts", "@/components/ui/Button", 1],
    ["lib/datos/x.ts", "@/lib/core/datos", 0],
    ["lib/core/x.ts", "@/lib/dominios", 1],
    ["lib/core/x.ts", "../dominios/electoral/manifiesto", 1],
    ["lib/core/x.ts", "../dominios", 1],
    ["lib/core/x.ts", "../../lib/dominios", 1],
    ["lib/core/sub/x.ts", "../../dominios", 1],
    ["lib/core/x.ts", "@/components/ui/Button", 1],
    ["lib/core/x.ts", "@/components", 1],
    ["lib/core/x.ts", "../../components/ui/Button", 1],
    ["lib/core/x.ts", "../../components", 1],
    ["lib/core/x.ts", "@/components/workbench/disposicion", 1],
    ["lib/core/x.ts", "next/link", 1],
    ["lib/core/x.ts", "@/lib/core/medida", 0],
    ["lib/core/x.ts", "@/lib/i18n", 0],
    ["lib/core/x.ts", "@/lib/i18n/es/dominios", 0],
    ["lib/core/x.ts", "@/lib/dominiosx/y", 0],
    ["lib/core/x.ts", "./dominioActivo", 0],
    ["lib/core/vistas.ts", "@/components/workbench/disposicion", 0],
    ["lib/core/vistas.ts", "@/components/workbench/disposicion.ts", 1],
    ["lib/core/vistas.ts", "@/components/workbench/disposicionX", 1],
    ["lib/core/vistas.ts", "@/components/workbench/PanelDatos", 1],
    ["lib/core/vistas.ts", "@/components/ui/Button", 1],
    ["lib/core/vistas.ts", "@/components", 1],
    ["lib/core/vistas.ts", "../../components/workbench/disposicion", 1],
    ["lib/core/vistas.ts", "../../components", 1],
    ["lib/core/vistas.ts", "@/lib/dominios/registro", 1],
    ["lib/core/vistas.ts", "../../lib/dominios", 1],
    ["lib/core/vistas.ts", "next/link", 1],
    ["components/x.tsx", "@/lib/dominios/electoral/motor/apportion", 1],
    ["components/x.tsx", "@/lib/dominios/electoral/motor", 1],
    ["components/x.tsx", "@/lib/dominios/registro", 0],
    ["components/x.tsx", "next/link", 1],
    ["lib/dominios/historico/x.ts", "../electoral/motor/apportion", 1],
    ["lib/dominios/electoral/x.ts", "./motor/apportion", 0],
    ["lib/dominios/electoral/ui/x.tsx", "@/lib/dominios/electoral/motor/apportion", 0],
    // React y los iconos: fuera del núcleo en ejecución (enmienda 12 de la fase 2).
    ["lib/core/x.ts", "react", 1],
    ["lib/core/x.ts", "react/jsx-runtime", 1],
    ["lib/core/x.ts", "react-dom", 1],
    ["lib/core/x.ts", "react-dom/client", 1],
    ["lib/core/x.ts", "lucide-react", 1],
    ["lib/core/sub/x.ts", "lucide-react", 1],
    ["lib/core/vistas.ts", "lucide-react", 1],
    ["lib/core/vistas.ts", "react", 1],
    ["lib/core/x.ts", "react-markdown", 0],
    ["lib/core/x.ts", "@/lib/core/reactivo", 0],
    ["lib/dominios/electoral/descriptoresLente.ts", "lucide-react", 0],
    ["components/x.tsx", "lucide-react", 0],
    ["components/x.tsx", "react", 0],
  ])("%s · import %s → %i error(es)", async (fichero, especificador, n) => {
    expect(await errores(fichero, especificador)).toBe(n);
  }, 60_000);

  it.each([
    ['import type { ComponentType } from "react";\nexport type X = ComponentType;\n', 0],
    ['import { type ReactNode } from "react";\nexport type X = ReactNode;\n', 0],
    ['import type { LucideIcon } from "lucide-react";\nexport type X = LucideIcon;\n', 0],
    ['export type { ReactNode } from "react";\n', 0],
    ['import { useMemo } from "react";\nexport const x = useMemo;\n', 1],
    ['import { Map as Mapa } from "lucide-react";\nexport const x = Mapa;\n', 1],
    ['import { type ReactNode, useState } from "react";\nexport const x = useState;\nexport type Y = ReactNode;\n', 1],
    ['export { useState } from "react";\n', 1],
    ['export * from "lucide-react";\n', 1],
    ['import "react";\n', 1],
  ])("lib/core: %s → %i error(es) (`import type` sí, en ejecución no)", async (codigo, n) => {
    expect(await erroresDe("lib/core/x.ts", codigo)).toBe(n);
  }, 60_000);
});
