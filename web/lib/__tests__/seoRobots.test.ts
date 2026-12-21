import { afterEach, describe, expect, it, vi } from "vitest";
import { RUTAS_NO_INDEXABLES, reglasRobots } from "@/lib/seo/robots";

describe("reglasRobots", () => {
  it("sin SITE_URL: Disallow / y sin línea Sitemap", () => {
    const r = reglasRobots(null);
    expect(r).toEqual({ rules: { userAgent: "*", disallow: "/" } });
    expect(r).not.toHaveProperty("sitemap");
  });

  it("con SITE_URL: permite todo, bloquea lo que no es contenido y anuncia el sitemap absoluto", () => {
    const r = reglasRobots("https://datamaps.example");
    expect(r.sitemap).toBe("https://datamaps.example/sitemap.xml");
    const regla = Array.isArray(r.rules) ? r.rules[0] : r.rules;
    expect(regla.allow).toBe("/");
    for (const ruta of ["/admin", "/ingesta", "/acceso", "/api", "/explorador/ir", "/explorador?"]) {
      expect(regla.disallow, ruta).toContain(ruta);
    }
    expect(regla.disallow).toEqual(RUTAS_NO_INDEXABLES);
  });

  it("no bloquea los estáticos de Next ni las fichas", () => {
    const regla = (reglasRobots("https://d.example").rules as { disallow: string[] }[])[0];
    expect(regla.disallow.some((d) => "/_next/static/x.js".startsWith(d))).toBe(false);
    expect(regla.disallow.some((d) => "/explorador/entidad:ine_ccaa:09".startsWith(d))).toBe(false);
  });
});

describe("app/robots.ts lee SITE_URL en cada petición", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("con y sin variable", async () => {
    const { default: robots, dynamic } = await import("@/app/robots");
    expect(dynamic).toBe("force-dynamic");
    vi.stubEnv("SITE_URL", "");
    expect(robots()).toEqual({ rules: { userAgent: "*", disallow: "/" } });
    vi.stubEnv("SITE_URL", "https://datamaps.example/");
    expect(robots().sitemap).toBe("https://datamaps.example/sitemap.xml");
  });
});
