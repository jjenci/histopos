// @vitest-environment node
/**
 * `NEXT_PUBLIC_DOMINIOS_APAGADOS`: lista de ids por comas; vacía, todos encendidos; un id que no
 * es de ningún dominio se avisa y no apaga nada. El registro la lee al cargarse (constante por
 * build).
 */
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { dominiosApagados, MANIFIESTOS } from "@/lib/dominios/encendidos";

let aviso: MockInstance<typeof console.warn>;
beforeEach(() => {
  aviso = vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  aviso.mockRestore();
  vi.unstubAllEnvs();
  vi.resetModules();
});

const apagados = (crudo: string | undefined) => [...dominiosApagados(crudo)].sort();

describe("dominiosApagados", () => {
  it.each([[undefined], [""], ["   "], [" , ,"]])("%j: ninguno apagado, sin aviso", (crudo) => {
    vi.stubEnv("NEXT_PUBLIC_DOMINIOS_APAGADOS", "");
    expect(apagados(crudo)).toEqual([]);
    expect(aviso).not.toHaveBeenCalled();
  });

  it("apaga los ids de la lista, sin mirar espacios ni mayúsculas", () => {
    expect(apagados("historico")).toEqual(["historico"]);
    expect(apagados(" Electoral , historico ")).toEqual(["electoral", "historico"]);
    expect(apagados("electoral,electoral")).toEqual(["electoral"]);
    expect(aviso).not.toHaveBeenCalled();
  });

  it("un id desconocido se avisa y no apaga nada", () => {
    expect(apagados("electoral,inventado")).toEqual(["electoral"]);
    expect(aviso).toHaveBeenCalledTimes(1);
    expect(String(aviso.mock.calls[0][0])).toContain("«inventado»");
  });

  it("valida contra los manifiestos que recibe", () => {
    expect([...dominiosApagados("a,electoral", [{ ...MANIFIESTOS[0], id: "a" }])]).toEqual(["a"]);
    expect(aviso).toHaveBeenCalledTimes(1);
  });

  it("sin argumento lee la variable", () => {
    vi.stubEnv("NEXT_PUBLIC_DOMINIOS_APAGADOS", "historico");
    expect([...dominiosApagados()]).toEqual(["historico"]);
  });
});

describe("el registro y la variable", () => {
  it("el registro se arma al cargarse con lo que diga la variable", async () => {
    vi.stubEnv("NEXT_PUBLIC_DOMINIOS_APAGADOS", "historico");
    vi.resetModules();
    const { REGISTRO } = await import("@/lib/dominios/registro");
    expect(REGISTRO.dominios.map((d) => d.id)).toEqual(["electoral"]);
    expect(REGISTRO.encendido("electoral")).toBe(true);
    expect(REGISTRO.encendido("historico")).toBe(false);
  });

  it("con un id desconocido el registro los tiene todos", async () => {
    vi.stubEnv("NEXT_PUBLIC_DOMINIOS_APAGADOS", "inventado");
    vi.resetModules();
    const { REGISTRO } = await import("@/lib/dominios/registro");
    expect(REGISTRO.dominios.map((d) => d.id)).toEqual(MANIFIESTOS.map((m) => m.id));
    expect(aviso).toHaveBeenCalledTimes(1);
  });
});
