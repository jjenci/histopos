// @vitest-environment node
//
// /api/salud: sin parámetros no toca la BD; con `?bd=1`, `SELECT 1` con tope de 2 s y 503
// si falla, sin el mensaje de Postgres. Siempre `siteUrl` (booleano, nunca el valor).
// La BD se sustituye.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const consulta = vi.fn<() => Promise<unknown[]>>(async () => [{ uno: 1 }]);
vi.mock("@/lib/db", () => ({ sql: () => consulta() }));

async function pedir(qs = "") {
  const { GET } = await import("@/app/api/salud/route");
  return GET(new NextRequest(`http://x/api/salud${qs}`));
}

beforeEach(() => {
  consulta.mockReset();
  consulta.mockImplementation(async () => [{ uno: 1 }]);
  vi.stubEnv("SITE_URL", "");
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("/api/salud", () => {
  it("sin parámetros: 200 { ok: true }, no-store y sin tocar la BD", async () => {
    const r = await pedir();
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(await r.json()).toEqual({ ok: true, siteUrl: false });
    expect((await pedir("?bd=0")).status).toBe(200);
    expect(consulta).not.toHaveBeenCalled();
  });

  it("?bd=1 con la BD viva: 200 { ok: true, bd: true }", async () => {
    const r = await pedir("?bd=1");
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(await r.json()).toEqual({ ok: true, bd: true, siteUrl: false });
    expect(consulta).toHaveBeenCalledTimes(1);
  });

  it("?bd=1 con la BD caída: 503 sin el mensaje de Postgres", async () => {
    consulta.mockImplementation(async () => {
      throw Object.assign(new Error('password authentication failed for user "app_web" at db:5432'), { code: "28P01" });
    });
    const r = await pedir("?bd=1");
    expect(r.status).toBe(503);
    expect(r.headers.get("cache-control")).toBe("no-store");
    const texto = await r.text();
    expect(JSON.parse(texto)).toEqual({ ok: false, bd: false, siteUrl: false });
    expect(texto).not.toMatch(/app_web|password|28P01|5432/);
  });

  it("?bd=1 con la BD colgada: 503 al cumplirse los 2 s", async () => {
    vi.useFakeTimers();
    consulta.mockImplementation(() => new Promise(() => {}));
    const respuesta = pedir("?bd=1");
    await vi.advanceTimersByTimeAsync(1_999);
    let resuelta = false;
    void respuesta.then(() => (resuelta = true));
    await vi.advanceTimersByTimeAsync(0);
    expect(resuelta).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    const r = await respuesta;
    expect(r.status).toBe(503);
    expect(await r.json()).toEqual({ ok: false, bd: false, siteUrl: false });
  });

  it("siteUrl: true solo con una SITE_URL válida, y nunca su valor", async () => {
    vi.stubEnv("SITE_URL", "https://dominio-secreto.example/ruta");
    for (const qs of ["", "?bd=1"]) {
      const texto = await (await pedir(qs)).text();
      expect(JSON.parse(texto).siteUrl).toBe(true);
      expect(texto).not.toMatch(/dominio-secreto/);
    }
    vi.stubEnv("SITE_URL", "ftp://dominio.example");
    expect((await (await pedir()).json()).siteUrl).toBe(false);
    vi.stubEnv("SITE_URL", "no es una url");
    expect((await (await pedir()).json()).siteUrl).toBe(false);
    vi.stubEnv("SITE_URL", "");
    expect((await (await pedir()).json()).siteUrl).toBe(false);
  });
});
