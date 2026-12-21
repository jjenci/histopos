/**
 * El registro de dominios instala el catálogo de medidas y lentes en el núcleo al cargarse, y el
 * store lo importa por su efecto (`lib/store/index.ts`): tras importar el store, el catálogo trae
 * las medidas y las lentes de los dominios. Con los módulos recién cargados, sin el store, el núcleo está solo; así
 * se ve que es el import del store el que lo instala y no el `setupFiles` de los tests.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

beforeEach(() => {
  vi.resetModules();
});

describe("catálogo instalado por el store", () => {
  it("sin el store, el núcleo solo", async () => {
    const { catalogo } = await import("@/lib/core/medida");
    expect(catalogo().medidas().map((d) => d.kind)).toEqual(["indicador", "formula"]);
    expect(catalogo().lentes().map((d) => d.kind)).toEqual(["politico", "query"]);
  });

  it("tras importar el store, las medidas electorales", async () => {
    await import("@/lib/store");
    const { catalogo } = await import("@/lib/core/medida");
    const { sanearMetrica } = await import("@/lib/store/workspaceSchema");
    expect(catalogo().medida("pct_votos")?.dominio).toBe("electoral");
    // Las 20 de siempre y el resultado electoral (fase 2, E5).
    expect(catalogo().medidas().filter((d) => d.dominio === "electoral")).toHaveLength(21);
    expect(catalogo().medida("resultado")?.pintado).toBe("lente");
    expect(sanearMetrica({ kind: "pct_votos", sigla: "PSOE" })).toEqual({ kind: "pct_votos", sigla: "PSOE" });
    expect(catalogo().lente("podio")?.dominio).toBe("electoral");
    expect(catalogo().lente("gobierno")?.dominio).toBe("historico");
  });
});
