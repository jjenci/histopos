// @vitest-environment node
//
// `/api/geom/efectiva`: el contrato de la ruta (qué se rechaza y con qué llama al cálculo), por clave
// y cartografía (fase 3, S10), la única forma desde C10: la de antes (`nivel` por nombre y `codigo`)
// se fue con el cliente que la pedía. El cálculo se sustituye: su SQL la vigila
// `contornoEfectivoBd.test.ts` (opt-in) y su lógica `contornoEfectivoCalculo.test.ts`.

import { describe, expect, it, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { MAX_PIEZAS } from "@/lib/core/contornoEfectivo";

const FC_GENERAL =
  '{"type":"FeatureCollection","cartografia":{"id":"ign_es","conFecha":false},"tolerancia":0.005,"features":[]}';

const leerContornoEfectivo = vi.fn<(args: unknown) => Promise<unknown>>(async () => ({ ok: true, fc: FC_GENERAL }));

vi.mock("@/lib/territorios/contornoEfectivo", () => ({
  leerContornoEfectivo: (args: unknown) => leerContornoEfectivo(args),
}));

async function get(qs: string) {
  const { GET } = await import("@/app/api/geom/efectiva/route");
  return GET(new NextRequest(`http://x/api/geom/efectiva?${qs}`));
}

const q = (o: Record<string, string>) => new URLSearchParams(o).toString();

beforeEach(() => {
  leerContornoEfectivo.mockClear();
});

describe("/api/geom/efectiva (por clave y cartografía)", () => {
  it("claves leídas, sin duplicados, y la tolerancia pedida", async () => {
    const r = await get(
      q({ ubicacion: "id:283077", sin: "id:283101,provincia:09,id:283101", con: "ine_municipio:26001", simplify: "0.01" }),
    );
    expect(r.status).toBe(200);
    expect(r.headers.get("Cache-Control")).toBe("public, max-age=3600, s-maxage=86400");
    expect(await r.text()).toBe(FC_GENERAL);
    expect(leerContornoEfectivo).toHaveBeenCalledWith({
      ubicacion: "id:283077",
      cartografia: null,
      profundidad: null,
      sin: ["id:283101", "provincia:09"],
      con: ["ine_municipio:26001"],
      tolerancia: 0.01,
      toleranciaCapa: null,
    });
  });

  it("la de la capa (`tolerancia=`, fase 3, C11b) viaja aparte de la pedida; las dos a la vez, 400", async () => {
    expect((await get(q({ ubicacion: "id:283077", sin: "id:283101", tolerancia: "0.0006" }))).status).toBe(200);
    expect(leerContornoEfectivo).toHaveBeenCalledWith(expect.objectContaining({ tolerancia: null, toleranciaCapa: 0.0006 }));
    leerContornoEfectivo.mockClear();
    const r = await get(q({ ubicacion: "id:283077", sin: "id:283101", tolerancia: "0.0006", simplify: "0.01" }));
    expect(r.status).toBe(400);
    expect(leerContornoEfectivo).not.toHaveBeenCalled();
  });

  it("sin simplify, la tolerancia la decide el cálculo (la del nivel de la ubicación): `null`", async () => {
    expect((await get(q({ ubicacion: "id:283077", sin: "id:283101" }))).status).toBe(200);
    expect(leerContornoEfectivo).toHaveBeenCalledWith(expect.objectContaining({ tolerancia: null, sin: ["id:283101"] }));
  });

  it("una virtual, con su cartografía y su profundidad", async () => {
    await get(q({ ubicacion: "VIR:leon", cartografia: "ign_es", nivel: "1", con: "id:283121" }));
    expect(leerContornoEfectivo).toHaveBeenCalledWith(
      expect.objectContaining({ ubicacion: "VIR:leon", cartografia: "ign_es", profundidad: 1, con: ["id:283121"] }),
    );
  });

  it("`gv` (la versión de los territorios que el cliente pone en la URL) no cambia nada", async () => {
    expect((await get(q({ ubicacion: "id:1", gv: "7" }))).status).toBe(200);
    expect(leerContornoEfectivo).toHaveBeenCalledWith(expect.objectContaining({ ubicacion: "id:1", tolerancia: null }));
  });

  it("la forma de antes (nivel por nombre, codigo, fuente) es 400, sin calcular nada", async () => {
    const viejas: Record<string, string>[] = [
      { nivel: "ccaa", codigo: "07", sin: "provincia:09", simplify: "0.01" },
      { nivel: "pais", codigo: "FRA", fuente: "natural_earth", sin: "adm1:ADM:505" },
      { ubicacion: "id:283077", codigo: "07" },
      { ubicacion: "id:283077", fuente: "natural_earth" },
      { ubicacion: "id:283077", nivel: "ccaa" },
    ];
    for (const v of viejas) expect((await get(q(v))).status, JSON.stringify(v)).toBe(400);
    expect(leerContornoEfectivo).not.toHaveBeenCalled();
  });

  it("un parámetro de más o una clave mal formada es 400", async () => {
    expect((await get(q({ ubicacion: "id:283077", ambito: "id:1" }))).status).toBe(400);
    expect((await get(q({ ubicacion: "Burgos" }))).status).toBe(400);
    expect((await get(q({ ubicacion: "id:x" }))).status).toBe(400);
    expect((await get(q({ ubicacion: "id:1", sin: "id:2,,id:3" }))).status).toBe(400);
    expect((await get(q({ ubicacion: "id:1", con: "VIR:otra" }))).status).toBe(400);
    expect((await get(q({ ubicacion: "id:1", cartografia: "IGN ES" }))).status).toBe(400);
    expect((await get(q({ ubicacion: "id:1", nivel: "1.5" }))).status).toBe(400);
    expect((await get(q({ ubicacion: "id:1", simplify: "-1" }))).status).toBe(400);
    expect((await get(q({ sin: "id:1" }))).status).toBe(400);
    expect(leerContornoEfectivo).not.toHaveBeenCalled();
  });

  it("más de MAX_PIEZAS piezas es 400; las exactas pasan", async () => {
    const ids = (desde: number, n: number) => Array.from({ length: n }, (_, i) => `id:${desde + i}`).join(",");
    const r = await get(q({ ubicacion: "id:1", sin: ids(1000, 150), con: ids(2000, 151) }));
    expect(r.status).toBe(400);
    expect((await r.json()).message).toMatch(new RegExp(String(MAX_PIEZAS)));
    expect((await get(q({ ubicacion: "id:1", sin: ids(1000, 150), con: ids(2000, 150) }))).status).toBe(200);
  });

  it("lo que el cálculo rechaza sale con su estado y su mensaje", async () => {
    leerContornoEfectivo.mockResolvedValueOnce({ ok: false, estado: 404, error: "not_found", mensaje: "ubicación no encontrada: id:9" });
    const r = await get(q({ ubicacion: "id:9" }));
    expect(r.status).toBe(404);
    expect(await r.json()).toEqual({ error: "not_found", message: "ubicación no encontrada: id:9" });
  });

  it("sin las migraciones 167-169, 503 esquema_pendiente; la BD que no contesta, 503 con Retry-After", async () => {
    leerContornoEfectivo.mockRejectedValueOnce(
      Object.assign(new Error("function geo.ubicacion_de(text) does not exist"), { code: "42883" }),
    );
    const r = await get(q({ ubicacion: "id:283077" }));
    expect(r.status).toBe(503);
    expect((await r.json()).error).toBe("esquema_pendiente");
    leerContornoEfectivo.mockRejectedValueOnce(Object.assign(new Error("canceling statement"), { code: "57014" }));
    const t = await get(q({ ubicacion: "id:283077" }));
    expect(t.status).toBe(503);
    expect(t.headers.get("Retry-After")).not.toBeNull();
  });
});
