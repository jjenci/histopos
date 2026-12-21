// El gancho del comparador de dos builds (`window.__dmVista`, fase 3, S1): solo existe con
// `NEXT_PUBLIC_E2E_HOOKS=1`, y da la vista normalizada (códigos sin prefijo, lo que se lee en
// pantalla). Sin la variable tampoco viaja en el bundle: `next.config.ts` la fija siempre (vacía
// si no viene) para que Next sustituya la condición del Workbench y elimine el `import()` de la
// rama muerta. Comprobado a mano: tras un `next build` sin la variable,
// `grep -rl __dmVista web/.next/static web/.next/standalone` no da nada; con ella,
// `comparar-builds.sh` exige encontrarlo en `.next/static` de sus dos lados.

import { readFileSync } from "node:fs";
import path from "node:path";
import { render } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import ExponerVista, {
  codigoSinPrefijo,
  ganchoActivo,
  type Instantanea,
} from "@/lib/query/territorio/exponerVista";
import type { TerritoryData } from "@/lib/query/contratoVista";
import { TerritoryDataContext } from "@/lib/query/useTerritoryData";
import { useAppStore } from "@/lib/store";

type ConGancho = Window & { __dmVista?: () => Instantanea };
const gancho = () => (window as ConGancho).__dmVista;

const feature = (codigo: string, nombre: string) => ({
  type: "Feature" as const,
  id: codigo,
  properties: { clave: codigo, nombre },
  geometry: { type: "Point" as const, coordinates: [0, 0] },
});

/** Una vista mínima: dos filas (una con prefijo) y sus features, sin medida. */
const VISTA = {
  geom: { type: "FeatureCollection", features: [feature("CA:07", "Castilla y León"), feature("28", "Madrid")] },
  items: [
    { id: 1, clave: "CA:07", nombre: "Castilla y León" },
    { id: 2, clave: " 28 ", nombre: "Madrid" },
  ],
  itemsBase: [],
  medidas: [],
  loading: false,
  error: null,
  fusionesAplicadas: [],
  reasignacionesAplicadas: [],
  reasignacionesPendientes: new Map(),
  padresGeom: { type: "FeatureCollection", features: [feature("AGG:x:01", "Padre")] },
  extensiones: {},
} as unknown as TerritoryData;

/** Sin dato activo (el estado inicial): el dato del mapa no pide nada. */
function montar() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <TerritoryDataContext.Provider value={VISTA}>
        <button type="button" data-ficha="granularidad">
          <span>Granularidad</span>
          <span>Provincias</span>
        </button>
        <ExponerVista />
      </TerritoryDataContext.Provider>
    </QueryClientProvider>,
  );
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("el gancho del comparador (window.__dmVista)", () => {
  it("no existe sin NEXT_PUBLIC_E2E_HOOKS", () => {
    vi.stubEnv("NEXT_PUBLIC_E2E_HOOKS", "");
    expect(ganchoActivo()).toBe(false);
    const { unmount } = montar();
    expect(gancho()).toBeUndefined();
    unmount();
  });

  it("con NEXT_PUBLIC_E2E_HOOKS=1 da la vista normalizada, y se va al desmontar", () => {
    vi.stubEnv("NEXT_PUBLIC_E2E_HOOKS", "1");
    const { unmount } = montar();
    const v = gancho()?.();
    expect(v).toBeDefined();
    expect(Object.keys(v!.filas).sort()).toEqual(["07", "28"]);
    expect(v!.filas["07"]).toEqual({ nombre: "Castilla y León", valor: null, origen: null, marca: null });
    expect(Object.values(v!.features).flat().sort()).toEqual(["07", "28"]);
    expect(v!.padres).toEqual(["01"]);
    expect(v!.fichas.nivel).toBe("Provincias");
    expect(v!.camino).toEqual(useAppStore.getState().drillPath.map((p) => p.codigo));
    unmount();
    expect(gancho()).toBeUndefined();
  });

  it("los códigos van sin prefijos ni espacios", () => {
    expect(["CA:07", "AGG:ccaa:07", "id:281531", " 09059 ", "ADM:493"].map(codigoSinPrefijo)).toEqual([
      "07",
      "07",
      "281531",
      "09059",
      "493",
    ]);
  });

  it("el Workbench solo lo monta con la variable, con un import() en la rama que Next elimina", () => {
    // La variable siempre tiene valor al compilar: sin él, Next no sustituye la condición.
    const config = readFileSync(path.join(__dirname, "..", "..", "next.config.ts"), "utf8");
    expect(config).toMatch(/NEXT_PUBLIC_E2E_HOOKS: process\.env\.NEXT_PUBLIC_E2E_HOOKS \?\? ""/);
    const fuente = readFileSync(path.join(__dirname, "..", "..", "components", "workbench", "Workbench.tsx"), "utf8");
    expect(fuente).toMatch(
      /process\.env\.NEXT_PUBLIC_E2E_HOOKS === "1"\s*\?\s*lazy\(\(\) => import\("@\/lib\/query\/territorio\/exponerVista"\)\)\s*:\s*null/,
    );
    // Ningún import estático del módulo: con él llegaría al bundle aunque no se montase.
    expect(fuente).not.toMatch(/^import .*territorio\/exponerVista/m);
  });
});
