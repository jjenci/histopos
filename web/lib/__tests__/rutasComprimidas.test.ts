// @vitest-environment node
//
// `/api/indicadores` (catálogo: ~2 MB en cada carga de la portada) salía con `NextResponse.json`: sin
// gzip y sin ETag (y `/api/simulador-baseline`, borrada en la fase 5, P11). Ahora pasan por `respuestaJson`, y esto fija
// que lo siguen haciendo: gzip si se acepta, ETag débil y 304 con `If-None-Match`. La SQL se
// sustituye. (`/api/hierarchy`, que también pasaba por aquí, se fue en la fase 3, C9b: la jerarquía
// sale de `/api/ubicaciones`, que pasa por `respuestaJson` igual.)

import { describe, expect, it, vi } from "vitest";
import { gunzipSync } from "node:zlib";
import { NextRequest } from "next/server";

// Lo bastante grande para pasar del umbral de compresión (1 KB).
const relleno = (n: number) => Array.from({ length: n }, (_, i) => ({ codigo: `X${i}`, nombre: `Nombre ${i}` }));

vi.mock("@/lib/queries", () => ({
  getVocabularioDimensiones: vi.fn(async () => ({})),
  getIndicadoresDisponibles: vi.fn(async () => relleno(80)),
  getNivelesTerritoriales: vi.fn(async () => ["mundo", "pais"]),
}));

// Los metadatos del dato no van a la BD aquí: el bloque `meta` tiene su test
// (`indicadoresMetaRoute.test.ts`).
vi.mock("@/lib/catalogo/metaDatoServidor", () => ({ asegurarMetaDato: vi.fn(async () => null) }));

type Ruta = (req: NextRequest) => Promise<Response>;
const RUTAS: Array<[string, () => Promise<Ruta>, string]> = [
  ["/api/indicadores (catálogo)", async () => (await import("@/app/api/indicadores/route")).GET, "/api/indicadores"],
];

describe.each(RUTAS)("%s pasa por respuestaJson", (_nombre, cargar, url) => {
  const pedir = async (h: Record<string, string>) => (await cargar())(new NextRequest(`http://x${url}`, { headers: h }));

  it("gzip si el cliente lo acepta, con ETag y la Cache-Control de siempre", async () => {
    const r = await pedir({ "accept-encoding": "gzip, br" });
    expect(r.status).toBe(200);
    expect(r.headers.get("content-encoding")).toBe("gzip");
    expect(r.headers.get("content-type")).toBe("application/json");
    expect(r.headers.get("etag")).toMatch(/^W\/"/);
    expect(r.headers.get("cache-control")).toMatch(/^public, max-age=\d+/);
    const json = JSON.parse(gunzipSync(Buffer.from(await r.arrayBuffer())).toString("utf8"));
    expect(typeof json).toBe("object");
  });

  it("If-None-Match con su ETag → 304 sin cuerpo", async () => {
    const etag = (await pedir({})).headers.get("etag")!;
    const r = await pedir({ "if-none-match": etag, "accept-encoding": "gzip" });
    expect(r.status).toBe(304);
    expect(await r.text()).toBe("");
    expect(r.headers.get("etag")).toBe(etag);
  });
});
