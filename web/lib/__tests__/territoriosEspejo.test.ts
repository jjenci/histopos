// @vitest-environment node
//
// Consultas del guard de «solo lectura OHM»: qué se pregunta a la BD y cómo se
// traduce, y la forma del 409.

import { beforeEach, describe, expect, it, vi } from "vitest";
import { URL_PROCEDIMIENTO_EDITORIAL } from "@/lib/core/territorios";

const llamadas: { texto: string; valores: unknown[] }[] = [];
let filas: unknown[] = [];
vi.mock("@/lib/db", () => ({
  sql: (strings: TemplateStringsArray, ...valores: unknown[]) => {
    llamadas.push({ texto: strings.join("?"), valores });
    return Promise.resolve(filas);
  },
}));

beforeEach(() => {
  llamadas.length = 0;
  filas = [];
});

describe("fronteraEspejada", () => {
  it("pregunta por el id y el origen hist.territory_shape", async () => {
    const { fronteraEspejada } = await import("@/lib/territorios/espejo");
    filas = [{ n: 1 }];
    expect(await fronteraEspejada(42)).toBe(true);
    expect(llamadas[0].valores).toEqual([42]);
    expect(llamadas[0].texto).toContain("origen_modelo = 'hist.territory_shape'");
  });
  it("0 filas es false", async () => {
    const { fronteraEspejada } = await import("@/lib/territorios/espejo");
    expect(await fronteraEspejada(42)).toBe(false);
  });
});

describe("entidadFuenteEspejada", () => {
  it("pasa las entidades y la fuente", async () => {
    const { entidadFuenteEspejada } = await import("@/lib/territorios/espejo");
    filas = [{ n: 1 }];
    expect(await entidadFuenteEspejada([3, 4], "openhistoricalmap")).toBe(true);
    expect(llamadas[0].valores).toEqual([[3, 4], "openhistoricalmap"]);
    expect(llamadas[0].texto).toContain("origen_modelo = 'hist.territory_shape'");
  });
  it("0 filas es false", async () => {
    const { entidadFuenteEspejada } = await import("@/lib/territorios/espejo");
    expect(await entidadFuenteEspejada([3], "ign")).toBe(false);
  });
});

describe("respuestaSoloLectura", () => {
  it("409 JSON con código, mensaje y ayuda", async () => {
    const { respuestaSoloLectura } = await import("@/lib/territorios/espejo");
    const r = respuestaSoloLectura();
    expect(r.status).toBe(409);
    const j = await r.json();
    expect(j).toMatchObject({ error: "read_only", codigo: "OHM_ESPEJO", ayuda: URL_PROCEDIMIENTO_EDITORIAL });
    expect(j.message).toContain("solo lectura");
    expect(j.message).toContain(URL_PROCEDIMIENTO_EDITORIAL);
  });
});
