import { describe, expect, it } from "vitest";
import { gunzipSync } from "node:zlib";
import { casaIfNoneMatch, etagDebil, respuestaJson } from "../respuestaJson";

const grande = JSON.stringify({ features: Array.from({ length: 200 }, (_, i) => ({ id: i })) });

function peticion(acceptEncoding?: string): Request {
  return new Request("http://x/api/geom", {
    headers: acceptEncoding ? { "accept-encoding": acceptEncoding } : {},
  });
}

describe("respuestaJson", () => {
  it("comprime con gzip si el cliente lo acepta", async () => {
    const r = await respuestaJson(peticion("gzip, deflate, br"), grande, { "Cache-Control": "x" });
    expect(r.headers.get("content-encoding")).toBe("gzip");
    expect(r.headers.get("content-type")).toBe("application/json");
    expect(r.headers.get("cache-control")).toBe("x");
    expect(r.headers.get("vary")).toBe("Accept-Encoding");
    const cuerpo = gunzipSync(Buffer.from(await r.arrayBuffer())).toString("utf8");
    expect(cuerpo).toBe(grande);
  });

  it("sirve en claro si el cliente no acepta gzip", async () => {
    const r = await respuestaJson(peticion(), grande);
    expect(r.headers.get("content-encoding")).toBeNull();
    expect(await r.text()).toBe(grande);
  });

  it("no comprime cuerpos pequeños", async () => {
    const r = await respuestaJson(peticion("gzip"), '{"ok":true}');
    expect(r.headers.get("content-encoding")).toBeNull();
    expect(await r.json()).toEqual({ ok: true });
  });
});

describe("respuestaJson · ETag débil y 304", () => {
  const conCabeceras = (h: Record<string, string>) => new Request("http://x/api/indicadores", { headers: h });

  it("pone una ETag débil estable, la misma en claro y en gzip", async () => {
    const a = await respuestaJson(peticion(), grande);
    const b = await respuestaJson(peticion("gzip"), grande);
    const etag = a.headers.get("etag");
    expect(etag).toMatch(/^W\/".+"$/);
    expect(b.headers.get("etag")).toBe(etag);
    expect(etag).toBe(etagDebil(grande));
    expect((await respuestaJson(peticion(), grande + " ")).headers.get("etag")).not.toBe(etag);
  });

  it("If-None-Match que casa → 304 sin cuerpo, con ETag, Cache-Control y Vary", async () => {
    const etag = etagDebil(grande);
    for (const inm of [etag, etag.slice(2), `"otra", ${etag}`, "*"]) {
      const r = await respuestaJson(
        conCabeceras({ "if-none-match": inm, "accept-encoding": "gzip" }),
        grande,
        { "Cache-Control": "public, max-age=300" },
      );
      expect(r.status, inm).toBe(304);
      expect(await r.text()).toBe("");
      expect(r.headers.get("etag")).toBe(etag);
      expect(r.headers.get("cache-control")).toBe("public, max-age=300");
      expect(r.headers.get("vary")).toBe("Accept-Encoding");
      expect(r.headers.get("content-encoding")).toBeNull();
    }
  });

  it("If-None-Match que no casa → 200 con el cuerpo", async () => {
    const r = await respuestaJson(conCabeceras({ "if-none-match": 'W/"otra"' }), grande);
    expect(r.status).toBe(200);
    expect(await r.text()).toBe(grande);
  });

  it("casaIfNoneMatch: comparación débil, listas y comodín", () => {
    expect(casaIfNoneMatch(null, 'W/"a"')).toBe(false);
    expect(casaIfNoneMatch('"a"', 'W/"a"')).toBe(true);
    expect(casaIfNoneMatch('W/"b" , W/"a"', 'W/"a"')).toBe(true);
    expect(casaIfNoneMatch('W/"b"', 'W/"a"')).toBe(false);
    expect(casaIfNoneMatch(" * ", 'W/"a"')).toBe(true);
  });
});
