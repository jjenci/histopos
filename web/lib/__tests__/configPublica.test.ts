// @vitest-environment node
//
// Lo que el servidor cuenta al cliente (`lib/core/configPublica.ts`, `GET /api/config`): la
// beta solo con `1`; lo que llega al cliente se comprueba antes de usarse.

import { afterEach, describe, expect, it, vi } from "vitest";
import { CLAVE_BETA_VISTO, CONFIG_PUBLICA_DEFECTO, configPublicaDe, configPublicaDeEnv } from "@/lib/core/configPublica";

afterEach(() => vi.unstubAllEnvs());

describe("configPublicaDeEnv", () => {
  it("DATAMAPS_BETA=1 enciende la beta; cualquier otra cosa no", () => {
    expect(configPublicaDeEnv({ DATAMAPS_BETA: "1" }).beta).toBe(true);
    expect(configPublicaDeEnv({ DATAMAPS_BETA: "true" }).beta).toBe(false);
    expect(configPublicaDeEnv({}).beta).toBe(false);
  });
  it("el contacto y la versión llegan recortados o son null", () => {
    expect(configPublicaDeEnv({ DATAMAPS_CONTACTO: " a@b.c " }).contacto).toBe("a@b.c");
    expect(configPublicaDeEnv({ DATAMAPS_CONTACTO: "" }).contacto).toBeNull();
    expect(configPublicaDeEnv({ DATAMAPS_VERSION: " abc123 " }).version).toBe("abc123");
    expect(configPublicaDeEnv({}).version).toBeNull();
    expect(CONFIG_PUBLICA_DEFECTO).toEqual({ beta: false, contacto: null, version: null });
    expect(CLAVE_BETA_VISTO).toMatch(/^datamaps-/);
  });
});

describe("configPublicaDe", () => {
  it("acepta lo que sirve la ruta y rechaza lo que no tiene su forma", () => {
    expect(configPublicaDe({ beta: true, contacto: "a@b.c", version: "abc" })).toEqual({
      beta: true,
      contacto: "a@b.c",
      version: "abc",
    });
    expect(configPublicaDe({ beta: false, contacto: null, version: null })).toEqual(CONFIG_PUBLICA_DEFECTO);
    expect(configPublicaDe({ beta: true, contacto: 7 })).toEqual({ beta: true, contacto: null, version: null });
    expect(configPublicaDe({ beta: "1" })).toBeNull();
    expect(configPublicaDe({ autenticado: true })).toBeNull();
    expect(configPublicaDe(null)).toBeNull();
    expect(configPublicaDe("beta")).toBeNull();
  });
});

describe("GET /api/config", () => {
  it("sirve la configuración del entorno, sin caché, y nada más que eso", async () => {
    vi.stubEnv("DATAMAPS_BETA", "1");
    vi.stubEnv("DATAMAPS_CONTACTO", "contacto@x.es");
    vi.stubEnv("DATAMAPS_VERSION", "abc123");
    vi.stubEnv("DATAMAPS_ADMIN_TOKEN", "secreto-que-no-debe-salir");
    const { GET } = await import("@/app/api/config/route");
    const r = GET();
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    const texto = await r.text();
    expect(JSON.parse(texto)).toEqual({ beta: true, contacto: "contacto@x.es", version: "abc123" });
    expect(texto).not.toContain("secreto");
  });
});
