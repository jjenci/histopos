// @vitest-environment node
//
// La puerta única, de punta a punta salvo la SQL. El barrido del árbol de
// ficheros es la parte que cierra "por ruta es justo lo que se olvida al
// añadir la número 29": si el barrido devolviera una lista vacía, las
// aserciones 2 y 3 pasarían en falso, así que 1 tiene que ir primero y en serio.

import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { config, decidir, esHttps, type Deps } from "@/proxy";
import { RUTAS_EXENTAS, destinoSeguro } from "@/lib/core/acceso";

const API_DIR = path.join(__dirname, "../../app/api");

type RutaFichero = { url: string; metodos: string[] };

function convertirSegmento(nombre: string): string {
  return /^\[.+\]$/.test(nombre) ? "1" : nombre;
}

function barrerFicheros(dir: string, base: string): RutaFichero[] {
  const out: RutaFichero[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...barrerFicheros(full, `${base}/${convertirSegmento(entry.name)}`));
    } else if (entry.name === "route.ts") {
      const src = fs.readFileSync(full, "utf8");
      const metodos = [...src.matchAll(/export async function (POST|PUT|PATCH|DELETE)\b/g)].map(
        (m) => m[1],
      );
      if (metodos.length > 0) out.push({ url: base, metodos });
    }
  }
  return out;
}

const FICHEROS = barrerFicheros(API_DIR, "/api");
const HANDLERS = FICHEROS.flatMap((f) => f.metodos.map((metodo) => ({ url: f.url, metodo })));
// La ruta exenta (`/api/acceso`) es la única forma de entrar, así que sus
// escrituras pasan sin credencial a propósito: se prueba aparte (test 4).
const HANDLERS_PROTEGIDOS = HANDLERS.filter(
  (h) => !RUTAS_EXENTAS.includes(h.url as (typeof RUTAS_EXENTAS)[number]),
);

function mkDeps(over: Partial<Deps> = {}): Deps {
  return {
    credencialValida: () => false,
    tokenConfigurado: () => true,
    produccion: () => false,
    ...over,
  };
}

function mkReq(url: string, metodo = "GET", headers: Record<string, string> = {}): NextRequest {
  return new NextRequest(new URL(`http://localhost:3000${url}`), {
    method: metodo,
    headers: { host: "localhost:3000", ...headers },
  });
}

describe("barrido del árbol app/api", () => {
  it("encuentra al menos 28 ficheros y 36 handlers de escritura", () => {
    expect(FICHEROS.length).toBeGreaterThanOrEqual(28);
    expect(HANDLERS.length).toBeGreaterThanOrEqual(36);
  });
});

describe("decidir · escrituras sin credencial", () => {
  it("las 36+ escrituras de hoy (y la que se añada mañana) devuelven 401 sin credencial", async () => {
    for (const h of HANDLERS_PROTEGIDOS) {
      const res = await decidir(mkReq(h.url, h.metodo), mkDeps({ credencialValida: () => false }));
      expect(res.status, `${h.metodo} ${h.url}`).toBe(401);
    }
  });

  it("las mismas escrituras pasan con credencial válida", async () => {
    for (const h of HANDLERS_PROTEGIDOS) {
      const res = await decidir(mkReq(h.url, h.metodo), mkDeps({ credencialValida: () => true }));
      expect(res.status, `${h.metodo} ${h.url}`).toBe(200);
    }
  });
});

describe("decidir · la única ruta exenta", () => {
  it("POST /api/acceso pasa sin credencial", async () => {
    const res = await decidir(mkReq("/api/acceso", "POST"), mkDeps({ credencialValida: () => false }));
    expect(res.status).toBe(200);
  });
});

describe("decidir · lo público sigue público", () => {
  it.each([
    "/api/indicadores?indicador=pib&nivel=pais",
    "/api/geom",
    "/api/escenarios",
    "/api/saved-views?kind=group",
  ])("GET %s sin credencial → 200", async (url) => {
    const res = await decidir(mkReq(url), mkDeps({ credencialValida: () => false }));
    expect(res.status).toBe(200);
  });
});

describe("decidir · SEO: robots, sitemap y fichas públicas en producción", () => {
  // Un rastreador no lleva credencial. El matcher del proxy cubre estas rutas y la puerta
  // no debe interponerse: si `decidirAcceso` algún día cierra GET por defecto en producción,
  // esto avisa de que la web dejaría de poder indexarse.
  it.each([
    "/robots.txt",
    "/sitemap.xml",
    "/explorador/entidad:iso_3166_1_alpha3:ESP",
    "/explorador/entidad%3Aine_municipio%3A28079",
    "/explorador/entidad:iso_3166_1_alpha3:ESP/og.png",
    "/explorador/entidad%3Aine_ccaa%3A09/og.png",
  ])("GET %s sin credencial, en producción y con token configurado → pasa", async (url) => {
    const res = await decidir(
      mkReq(url),
      mkDeps({ credencialValida: () => false, produccion: () => true, tokenConfigurado: () => true }),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("location")).toBeNull();
  });

  it("el matcher del proxy incluye /robots.txt y /sitemap.xml", () => {
    const m = new RegExp(`^${config.matcher[0]}$`);
    expect(m.test("/robots.txt")).toBe(true);
    expect(m.test("/sitemap.xml")).toBe(true);
  });
});

describe("decidir · lectura privilegiada", () => {
  it.each(["/api/admin/partidos", "/api/ingesta/jobs"])("GET %s sin credencial → 401", async (url) => {
    const res = await decidir(mkReq(url), mkDeps({ credencialValida: () => false }));
    expect(res.status).toBe(401);
  });
});

describe("decidir · páginas privilegiadas", () => {
  it("GET /admin sin credencial redirige a /acceso?destino=%2Fadmin", async () => {
    const res = await decidir(mkReq("/admin"), mkDeps({ credencialValida: () => false }));
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toMatch(/\/acceso\?destino=%2Fadmin$/);
  });

  it("el destino conserva la query: el enlace del mapa vuelve a su ubicación tras entrar", async () => {
    const res = await decidir(
      mkReq("/admin/territorios?nivel=provincia&codigo=28"),
      mkDeps({ credencialValida: () => false }),
    );
    expect(res.status).toBe(307);
    const destino = new URL(res.headers.get("location")!).searchParams.get("destino");
    expect(destino).toBe("/admin/territorios?nivel=provincia&codigo=28");
  });

  it("GET /ingesta/procesos sin credencial redirige a /acceso?destino=%2Fingesta%2Fprocesos", async () => {
    const res = await decidir(mkReq("/ingesta/procesos"), mkDeps({ credencialValida: () => false }));
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toMatch(/\/acceso\?destino=%2Fingesta%2Fprocesos$/);
  });
});

// `/en/admin` existe de verdad (el árbol `app/(en)/en`): si la puerta solo mirara `/admin`,
// estas páginas quedarían abiertas sin que nada fallara.
describe("decidir · las rutas con prefijo de idioma pasan por la misma puerta", () => {
  it.each(["/en/admin", "/en/admin/partidos", "/en/admin/territorios/fronteras", "/en/ingesta", "/en/ingesta/procesos"])(
    "GET %s sin credencial redirige a /en/acceso, con su destino",
    async (ruta) => {
      const res = await decidir(mkReq(ruta), mkDeps({ credencialValida: () => false }));
      expect(res.status).toBe(307);
      const destino = new URL(res.headers.get("location")!);
      expect(destino.pathname).toBe("/en/acceso");
      expect(destino.searchParams.get("destino")).toBe(ruta);
    },
  );

  it("conserva la query en el destino", async () => {
    const res = await decidir(mkReq("/en/admin/territorios?nivel=provincia&codigo=28"), mkDeps());
    const destino = new URL(res.headers.get("location")!);
    expect(destino.searchParams.get("destino")).toBe("/en/admin/territorios?nivel=provincia&codigo=28");
  });

  it("con credencial pasa, y sin ella en producción sin token corta en 503", async () => {
    expect((await decidir(mkReq("/en/admin"), mkDeps({ credencialValida: () => true }))).status).toBe(200);
    const cerrado = await decidir(mkReq("/en/admin"), mkDeps({ tokenConfigurado: () => false, produccion: () => true }));
    expect(cerrado.status).toBe(503);
  });

  it("las páginas públicas en inglés no piden nada", async () => {
    for (const ruta of ["/en", "/en/explorador", "/en/explorador/entidad:iso_3166_1_alpha3:ESP", "/en/acceso"]) {
      expect((await decidir(mkReq(ruta), mkDeps())).status, ruta).toBe(200);
    }
  });

  it("una ruta que solo empieza igual no es privada ni idioma", async () => {
    expect((await decidir(mkReq("/english/admin"), mkDeps())).status).toBe(200);
    expect((await decidir(mkReq("/enadmin"), mkDeps())).status).toBe(200);
  });

  it("/en/api/admin tampoco se abre, aunque esa ruta no exista", async () => {
    expect((await decidir(mkReq("/en/api/admin/partidos"), mkDeps())).status).toBe(401);
  });
});

describe("decidir · fail-closed en producción, fail-open en desarrollo", () => {
  it("sin token configurado y en producción, una escritura corta en 503", async () => {
    const res = await decidir(
      mkReq("/api/escenarios", "POST"),
      mkDeps({ tokenConfigurado: () => false, produccion: () => true }),
    );
    expect(res.status).toBe(503);
  });

  it("sin token configurado y en desarrollo, la misma escritura pasa", async () => {
    const res = await decidir(
      mkReq("/api/escenarios", "POST"),
      mkDeps({ tokenConfigurado: () => false, produccion: () => false }),
    );
    expect(res.status).toBe(200);
  });
});

describe("decidir · origen cruzado", () => {
  it("una escritura con credencial válida pero Origin distinto del Host corta en 403", async () => {
    const res = await decidir(
      mkReq("/api/escenarios", "POST", { origin: "https://malo.example" }),
      mkDeps({ credencialValida: () => true }),
    );
    expect(res.status).toBe(403);
  });
});

// Fase 4, D4: la puerta ya no decide licencias. El 451 de `datos?serie=` lo contesta la ruta de la
// faceta con `lib/datos/licencia.ts` (`serieLicencia.test.ts`); aquí, que la puerta lo deja pasar sin
// preguntar nada y que no tiene con qué preguntar.
describe("decidir · la licencia no es de la puerta", () => {
  it.each([
    "/api/agentes/entidad%3Aid%3A1/datos?serie=7",
    "/api/agentes/entidad:id:281531/datos?serie=454817",
    "/api/agentes/entidad%3Aid%3A1/dat%6Fs?serie=7",
    "/api/agentes/raw_source:source_id:wmeat_state_gov/datos?serie=7",
  ])("GET %s pasa (200): lo decide la ruta", async (url) => {
    const res = await decidir(mkReq(url), mkDeps());
    expect(res.status).toBe(200);
    expect(res.headers.get("x-middleware-next")).toBe("1");
  });

  it("sus dependencias no tienen flags ni monetiza", () => {
    expect(Object.keys(mkDeps()).sort()).toEqual(["credencialValida", "produccion", "tokenConfigurado"]);
    const fuente = fs.readFileSync(path.join(__dirname, "../../proxy.ts"), "utf8");
    expect(fuente).not.toMatch(/flagsDeSerie|monetiza|decidirServicio|serieDePeticion|\b451\b/);
  });
});

describe("decidir · el matcher es contrato", () => {
  it("cubre todo salvo _next/static, _next/image y favicon.ico", () => {
    expect(config.matcher).toEqual(["/((?!_next/static|_next/image|favicon.ico).*)"]);
  });
});

describe("destinoSeguro · /acceso solo vuelve a rutas de esta app", () => {
  it("una ruta interna, con su query y su fragmento, se respeta", () => {
    expect(destinoSeguro("/admin/territorios?nivel=provincia&codigo=28")).toBe(
      "/admin/territorios?nivel=provincia&codigo=28",
    );
    expect(destinoSeguro("/ok?x=1#y")).toBe("/ok?x=1#y");
    expect(destinoSeguro("/")).toBe("/");
  });
  it("lo que saldría a otro host, o nada, vuelve a /", () => {
    for (const malo of [
      "https://malo.example",
      "//malo.example/x",
      "/\\malo.example",
      "/%5Cmalo.example",
      "/%5cmalo.example",
      "javascript:alert(1)",
      "admin",
      "",
      null,
      undefined,
    ]) {
      expect(destinoSeguro(malo), String(malo)).toBe("/");
    }
  });
  it("los caracteres de control y los espacios, que el navegador quita, también vuelven a /", () => {
    // `new URL("/\t/malo.example")` quita el tabulador y queda `//malo.example`: otro host.
    for (const malo of ["/\t/malo.example", "/\n//malo.example", "/\r\n/x", "/ /malo.example", "/x\u0000y", "/x\u007Fy"]) {
      expect(destinoSeguro(malo), JSON.stringify(malo)).toBe("/");
    }
  });
  it("una cadena absurda de larga vuelve a /", () => {
    expect(destinoSeguro(`/${"a".repeat(3000)}`)).toBe("/");
  });
});

describe("decidir · cabeceras de seguridad en toda respuesta", () => {
  it("una página lleva la CSP (sin nonce: las páginas son estáticas) y las cabeceras fijas", async () => {
    const res = await decidir(mkReq("/"), mkDeps());
    const csp = res.headers.get("content-security-policy");
    expect(csp).toContain("script-src 'self' 'unsafe-inline'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).not.toContain("nonce-");
    expect(res.headers.get("x-frame-options")).toBe("DENY");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
    // La petición sigue hacia Next tal cual: nada que reenviar (no hay nonce que leer).
    expect(res.headers.get("x-middleware-request-content-security-policy")).toBeNull();
  });

  it("una ruta de API lleva nosniff pero no CSP", async () => {
    const res = await decidir(mkReq("/api/geom"), mkDeps());
    expect(res.headers.get("content-security-policy")).toBeNull();
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
  });

  it("en desarrollo la CSP admite eval y websockets; en producción no", async () => {
    const dev = await decidir(mkReq("/"), mkDeps({ produccion: () => false }));
    expect(dev.headers.get("content-security-policy")).toContain("'unsafe-eval'");
    const prod = await decidir(mkReq("/"), mkDeps({ produccion: () => true }));
    expect(prod.headers.get("content-security-policy")).not.toContain("'unsafe-eval'");
    expect(prod.headers.get("content-security-policy")).not.toContain("ws:");
  });

  it("HSTS y upgrade-insecure-requests solo por HTTPS (HSTS, además, solo en producción)", async () => {
    const sin = await decidir(mkReq("/"), mkDeps({ produccion: () => true, https: () => false }));
    expect(sin.headers.get("strict-transport-security")).toBeNull();
    expect(sin.headers.get("content-security-policy")).not.toContain("upgrade-insecure-requests");
    const con = await decidir(mkReq("/"), mkDeps({ produccion: () => true, https: () => true }));
    expect(con.headers.get("strict-transport-security")).toMatch(/max-age=\d+/);
    expect(con.headers.get("content-security-policy")).toContain("upgrade-insecure-requests");
    const dev = await decidir(mkReq("/"), mkDeps({ produccion: () => false, https: () => true }));
    expect(dev.headers.get("strict-transport-security")).toBeNull();
  });

  it("`informe` manda Report-Only y `off` no manda CSP, pero sí el resto", async () => {
    const informe = await decidir(mkReq("/"), mkDeps({ csp: () => "informe" }));
    expect(informe.headers.get("content-security-policy")).toBeNull();
    expect(informe.headers.get("content-security-policy-report-only")).toContain("script-src 'self'");
    const off = await decidir(mkReq("/"), mkDeps({ csp: () => "off" }));
    expect(off.headers.get("content-security-policy")).toBeNull();
    expect(off.headers.get("content-security-policy-report-only")).toBeNull();
    expect(off.headers.get("x-frame-options")).toBe("DENY");
  });

  it("las respuestas propias (redirección, 401) también las llevan", async () => {
    const redir = await decidir(mkReq("/admin"), mkDeps({ credencialValida: () => false }));
    expect(redir.status).toBe(307);
    expect(redir.headers.get("x-frame-options")).toBe("DENY");
    const corte = await decidir(mkReq("/api/admin/x", "GET"), mkDeps({ credencialValida: () => false }));
    expect(corte.status).toBe(401);
    expect(corte.headers.get("x-content-type-options")).toBe("nosniff");
    expect(corte.headers.get("cache-control")).toBe("no-store");
  });

  it("sin `csp` ni `https` en las dependencias valen los del entorno: se aplica, y por HTTP", async () => {
    // `mkDeps()` no los trae (lo exige «sus dependencias no tienen flags ni monetiza», arriba).
    const res = await decidir(mkReq("/"), mkDeps());
    expect(res.headers.get("content-security-policy")).toContain("default-src 'self'");
    expect(res.headers.get("strict-transport-security")).toBeNull();
  });
});

describe("esHttps", () => {
  it("X-Forwarded-Proto: https o SITE_URL https; el `http` que rellena Next no decide", () => {
    const con = (proto?: string) => ({ headers: new Headers(proto ? { "x-forwarded-proto": proto } : {}) });
    expect(esHttps(con("https"), undefined)).toBe(true);
    expect(esHttps(con("https, http"), undefined)).toBe(true);
    expect(esHttps(con("http"), "https://x")).toBe(true);
    expect(esHttps(con("http"), undefined)).toBe(false);
    expect(esHttps(con(), "https://x")).toBe(true);
    expect(esHttps(con(), "http://x")).toBe(false);
    expect(esHttps(con(), undefined)).toBe(false);
  });
});
