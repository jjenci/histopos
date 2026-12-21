// @vitest-environment node
//
// Las cabeceras de seguridad y la CSP (`lib/core/cabeceras.ts`). La política va sin nonce
// (las páginas se prerenderizan), así que lo que protege es que `script-src` no admita otro
// origen y que los hosts externos del mapa salgan de sus constantes: añadir un proveedor de
// teselas sin pasar por la política rompe aquí, no en el navegador del visitante.

import { describe, expect, it } from "vitest";
import {
  HSTS,
  ORIGENES_MAPA,
  cabecerasSeguridad,
  llevaCsp,
  modoCspDe,
  politicaCsp,
} from "@/lib/core/cabeceras";
import { STYLE_URL } from "@/lib/map/estilo";
import { URL_DEM, URL_NE } from "@/lib/map/geografiaBase";

function directiva(csp: string, nombre: string): string {
  const d = csp.split(";").map((s) => s.trim()).find((s) => s.startsWith(`${nombre} `) || s === nombre);
  if (!d) throw new Error(`sin directiva ${nombre} en: ${csp}`);
  return d;
}

describe("politicaCsp", () => {
  const prod = politicaCsp({ desarrollo: false, https: true });
  const dev = politicaCsp({ desarrollo: true, https: false });

  it("script-src solo admite el propio origen y lo inline (sin nonce: páginas estáticas), nunca otro host", () => {
    expect(directiva(prod, "script-src")).toBe("script-src 'self' 'unsafe-inline'");
    expect(directiva(prod, "script-src")).not.toContain("http");
    expect(directiva(prod, "script-src")).not.toContain("'unsafe-eval'");
  });

  it("'unsafe-eval' y websockets (HMR) solo en desarrollo", () => {
    expect(directiva(dev, "script-src")).toContain("'unsafe-eval'");
    expect(directiva(dev, "connect-src")).toContain("ws: wss:");
    expect(directiva(prod, "connect-src")).not.toContain("ws:");
  });

  it("upgrade-insecure-requests solo por HTTPS: por HTTP dejaría la página sin su propio servidor", () => {
    expect(prod).toContain("upgrade-insecure-requests");
    expect(politicaCsp({ desarrollo: false, https: false })).not.toContain("upgrade-insecure-requests");
    expect(dev).not.toContain("upgrade-insecure-requests");
  });

  it("los hosts del estilo, de Natural Earth y del relieve están en img-src y connect-src", () => {
    const origenes = [STYLE_URL, URL_NE, URL_DEM].map((url) => new URL(url.replace(/\{[zxy]\}/g, "0")).origin);
    // La lista de la política va escrita a mano (el proxy no carga el mapa): tiene que ser
    // exactamente la de las constantes del mapa, ni un host de menos ni uno de más.
    expect([...ORIGENES_MAPA].sort()).toEqual([...new Set(origenes)].sort());
    for (const origen of origenes) {
      expect(directiva(prod, "img-src")).toContain(origen);
      expect(directiva(prod, "connect-src")).toContain(origen);
    }
  });

  it("lo que necesita MapLibre y lo que cierra el resto", () => {
    expect(directiva(prod, "worker-src")).toBe("worker-src 'self' blob:");
    expect(directiva(prod, "child-src")).toBe("child-src blob:");
    expect(directiva(prod, "img-src")).toContain("data: blob:");
    expect(directiva(prod, "style-src")).toBe("style-src 'self' 'unsafe-inline'");
    expect(directiva(prod, "object-src")).toBe("object-src 'none'");
    expect(directiva(prod, "frame-ancestors")).toBe("frame-ancestors 'none'");
    expect(directiva(prod, "base-uri")).toBe("base-uri 'self'");
    expect(directiva(prod, "form-action")).toBe("form-action 'self'");
    expect(directiva(prod, "default-src")).toBe("default-src 'self'");
  });
});

describe("cabecerasSeguridad", () => {
  const base = { csp: "default-src 'self'", modo: "aplicar" as const, produccion: true, https: true };

  it("las fijas van siempre", () => {
    const h = cabecerasSeguridad({ ...base, produccion: false, https: false });
    expect(h["X-Content-Type-Options"]).toBe("nosniff");
    expect(h["X-Frame-Options"]).toBe("DENY");
    expect(h["Referrer-Policy"]).toBe("strict-origin-when-cross-origin");
    expect(h["Permissions-Policy"]).toContain("geolocation=()");
    expect(h["Cross-Origin-Opener-Policy"]).toBe("same-origin");
  });

  it("HSTS solo en producción y por HTTPS", () => {
    expect(cabecerasSeguridad(base)["Strict-Transport-Security"]).toBe(HSTS);
    expect(cabecerasSeguridad({ ...base, https: false })["Strict-Transport-Security"]).toBeUndefined();
    expect(cabecerasSeguridad({ ...base, produccion: false })["Strict-Transport-Security"]).toBeUndefined();
  });

  it("el modo decide el nombre de la cabecera de la CSP, y `off` o sin política la omite", () => {
    expect(cabecerasSeguridad(base)["Content-Security-Policy"]).toBe("default-src 'self'");
    const informe = cabecerasSeguridad({ ...base, modo: "informe" });
    expect(informe["Content-Security-Policy-Report-Only"]).toBe("default-src 'self'");
    expect(informe["Content-Security-Policy"]).toBeUndefined();
    const off = cabecerasSeguridad({ ...base, modo: "off" });
    expect(off["Content-Security-Policy"]).toBeUndefined();
    expect(off["X-Frame-Options"]).toBe("DENY");
    expect(cabecerasSeguridad({ ...base, csp: null })["Content-Security-Policy"]).toBeUndefined();
  });
});

describe("modoCspDe y llevaCsp", () => {
  it("cualquier valor raro aplica la política", () => {
    expect(modoCspDe(undefined)).toBe("aplicar");
    expect(modoCspDe("")).toBe("aplicar");
    expect(modoCspDe("lo-que-sea")).toBe("aplicar");
    expect(modoCspDe("informe")).toBe("informe");
    expect(modoCspDe("off")).toBe("off");
  });
  it("las rutas de API no llevan CSP; las páginas sí", () => {
    expect(llevaCsp("/api/geom")).toBe(false);
    expect(llevaCsp("/api")).toBe(false);
    expect(llevaCsp("/apice")).toBe(true);
    expect(llevaCsp("/")).toBe(true);
    expect(llevaCsp("/explorador/x")).toBe(true);
  });
});
