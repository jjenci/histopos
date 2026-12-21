// @vitest-environment node
//
// `GET /api/acceso`: lo que la interfaz (`AppNav`) sabe de la sesión, ya que la cookie es
// `httpOnly`. `paginasPrivadas` tiene que coincidir con lo que hará `proxy.ts` con /admin e
// /ingesta, también en desarrollo sin token (abre) y en producción sin token (cierra).

import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { COOKIE, MAX_EDAD, sello } from "@/lib/acceso";

const TOKEN = "clave-buena-de-prueba-con-longitud";

async function estado(cookie?: string) {
  vi.resetModules();
  const { GET } = await import("@/app/api/acceso/route");
  const req = new NextRequest("http://localhost:3000/api/acceso", {
    headers: cookie ? { cookie: `${COOKIE}=${cookie}` } : {},
  });
  const res = await GET(req);
  expect(res.headers.get("cache-control")).toBe("no-store");
  return res.json();
}

afterEach(() => vi.unstubAllEnvs());

describe("GET /api/acceso", () => {
  it("con la cookie buena: autenticado y con acceso a las páginas privadas", async () => {
    vi.stubEnv("DATAMAPS_ADMIN_TOKEN", TOKEN);
    expect(await estado(sello(TOKEN))).toEqual({ autenticado: true, paginasPrivadas: true });
  });

  it("sin cookie (o con una falsa) y con token: ni lo uno ni lo otro", async () => {
    vi.stubEnv("DATAMAPS_ADMIN_TOKEN", TOKEN);
    expect(await estado()).toEqual({ autenticado: false, paginasPrivadas: false });
    expect(await estado("falsa")).toEqual({ autenticado: false, paginasPrivadas: false });
  });

  it("con la cookie caducada (sello v2 de hace 30 días): fuera", async () => {
    vi.stubEnv("DATAMAPS_ADMIN_TOKEN", TOKEN);
    const caducada = sello(TOKEN, Math.floor(Date.now() / 1000) - MAX_EDAD);
    expect(await estado(caducada)).toEqual({ autenticado: false, paginasPrivadas: false });
  });

  it("en desarrollo sin token las páginas abren sin sesión (fail-open del proxy)", async () => {
    vi.stubEnv("DATAMAPS_ADMIN_TOKEN", "");
    vi.stubEnv("NODE_ENV", "development");
    expect(await estado()).toEqual({ autenticado: false, paginasPrivadas: true });
  });

  it("en producción sin token no abren (el proxy responde 503)", async () => {
    vi.stubEnv("DATAMAPS_ADMIN_TOKEN", "");
    vi.stubEnv("NODE_ENV", "production");
    expect(await estado()).toEqual({ autenticado: false, paginasPrivadas: false });
  });
});
