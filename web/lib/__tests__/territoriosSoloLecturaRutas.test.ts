// @vitest-environment node
//
// Las fronteras de OpenHistoricalMap (filas espejo de hist.territory_shape) son de
// solo lectura en las rutas de /api/admin/territorios/fronteras: 409 OHM_ESPEJO con
// el enlace al procedimiento y sin llegar a `geo.gestion_*`, también al simular.

import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { URL_PROCEDIMIENTO_EDITORIAL } from "@/lib/core/territorios";

const ok = { id: 7, avisos: [], espejo: [] };
const g = {
  poner: vi.fn<(...a: unknown[]) => Promise<typeof ok>>(async () => ok),
  editar: vi.fn<(...a: unknown[]) => Promise<typeof ok>>(async () => ok),
  borrar: vi.fn<(...a: unknown[]) => Promise<typeof ok>>(async () => ok),
  copiar: vi.fn<(...a: unknown[]) => Promise<typeof ok>>(async () => ok),
  derivar: vi.fn<(...a: unknown[]) => Promise<typeof ok>>(async () => ok),
  transferir: vi.fn<(...a: unknown[]) => Promise<typeof ok>>(async () => ok),
};
const e = {
  frontera: vi.fn<(id: number) => Promise<boolean>>(async () => false),
  entidadFuente: vi.fn<(ents: number[], fuente: string) => Promise<boolean>>(async () => false),
  geojson: vi.fn<(id: number) => Promise<string>>(async () => '{"type":"Feature"}'),
};

vi.mock("@/lib/territorios/gestion", () => ({
  fronteraPoner: (...a: unknown[]) => g.poner(...a),
  fronteraEditar: (...a: unknown[]) => g.editar(...a),
  fronteraBorrar: (...a: unknown[]) => g.borrar(...a),
  fronteraCopiar: (...a: unknown[]) => g.copiar(...a),
  fronteraDerivar: (...a: unknown[]) => g.derivar(...a),
  fronteraTransferir: (...a: unknown[]) => g.transferir(...a),
}));
vi.mock("@/lib/territorios/consulta", () => ({ fronteraGeojson: (id: number) => e.geojson(id) }));
// Solo las dos consultas a la BD; `respuestaSoloLectura` es la de verdad.
vi.mock("@/lib/territorios/espejo", async (orig) => ({
  ...(await orig<typeof import("@/lib/territorios/espejo")>()),
  fronteraEspejada: (id: number) => e.frontera(id),
  entidadFuenteEspejada: (ents: number[], f: string) => e.entidadFuente(ents, f),
}));

const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const req = (method: string, url: string, body?: unknown) =>
  new NextRequest(`http://x${url}`, {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
    headers: { "Content-Type": "application/json" },
  });
const cuadrado = { type: "Polygon", coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] };

beforeEach(() => {
  for (const f of [...Object.values(g), e.frontera, e.entidadFuente, e.geojson]) f.mockClear();
  e.frontera.mockImplementation(async () => false);
  e.entidadFuente.mockImplementation(async () => false);
});

async function esSoloLectura(r: Response) {
  expect(r.status).toBe(409);
  const j = await r.json();
  expect(j.error).toBe("read_only");
  expect(j.codigo).toBe("OHM_ESPEJO");
  expect(j.message).toContain(URL_PROCEDIMIENTO_EDITORIAL);
  expect(j.ayuda).toBe(URL_PROCEDIMIENTO_EDITORIAL);
}

describe("POST /fronteras (subir)", () => {
  const llamar = async (extra: object = {}) => {
    const { POST } = await import("@/app/api/admin/territorios/fronteras/route");
    return POST(req("POST", "/api/admin/territorios/fronteras", { entidad: 3, fuente: "openhistoricalmap", geojson: cuadrado, ...extra }));
  };
  it("espejada: 409 y no llega a gestión, también simulando", async () => {
    e.entidadFuente.mockImplementation(async () => true);
    await esSoloLectura(await llamar());
    await esSoloLectura(await llamar({ simular: true }));
    expect(e.entidadFuente).toHaveBeenCalledWith([3], "openhistoricalmap");
    expect(g.poner).not.toHaveBeenCalled();
  });
  it("no espejada: 200 y se llama", async () => {
    expect((await llamar()).status).toBe(200);
    expect(g.poner).toHaveBeenCalledTimes(1);
  });
});

describe("/fronteras/[id]", () => {
  const patch = async (extra: object = {}) => {
    const { PATCH } = await import("@/app/api/admin/territorios/fronteras/[id]/route");
    return PATCH(req("PATCH", "/api/admin/territorios/fronteras/9", { certeza: "alta", ...extra }), ctx("9"));
  };
  const del = async (qs = "") => {
    const { DELETE } = await import("@/app/api/admin/territorios/fronteras/[id]/route");
    return DELETE(req("DELETE", `/api/admin/territorios/fronteras/9${qs}`), ctx("9"));
  };

  it("PATCH espejada: 409, también simulando", async () => {
    e.frontera.mockImplementation(async () => true);
    await esSoloLectura(await patch());
    await esSoloLectura(await patch({ simular: true }));
    expect(e.frontera).toHaveBeenCalledWith(9);
    expect(g.editar).not.toHaveBeenCalled();
  });
  it("DELETE espejada: 409, también con ?simular=1", async () => {
    e.frontera.mockImplementation(async () => true);
    await esSoloLectura(await del());
    await esSoloLectura(await del("?simular=1"));
    expect(g.borrar).not.toHaveBeenCalled();
  });
  it("no espejada: PATCH y DELETE llegan a gestión", async () => {
    expect((await patch()).status).toBe(200);
    expect((await del()).status).toBe(200);
    expect(g.editar).toHaveBeenCalledTimes(1);
    expect(g.borrar).toHaveBeenCalledWith(9, false);
  });
  it("un cuerpo inválido sigue siendo 400 sin consultar la BD", async () => {
    expect((await patch({ certeza: undefined })).status).toBe(400);
    expect(e.frontera).not.toHaveBeenCalled();
  });
  it("GET (descargar) no pasa por el guard", async () => {
    e.frontera.mockImplementation(async () => true);
    const { GET } = await import("@/app/api/admin/territorios/fronteras/[id]/route");
    const r = await GET(req("GET", "/api/admin/territorios/fronteras/9"), ctx("9"));
    expect(r.status).toBe(200);
    expect(e.frontera).not.toHaveBeenCalled();
  });
});

describe("POST /fronteras/copiar", () => {
  const llamar = async (extra: object = {}) => {
    const { POST } = await import("@/app/api/admin/territorios/fronteras/copiar/route");
    return POST(req("POST", "/api/admin/territorios/fronteras/copiar", { entidad: 3, origen: "ign", destino: "openhistoricalmap", ...extra }));
  };
  it("destino espejado: 409 (también simulando) y no copia", async () => {
    e.entidadFuente.mockImplementation(async () => true);
    await esSoloLectura(await llamar());
    await esSoloLectura(await llamar({ simular: true }));
    expect(e.entidadFuente).toHaveBeenCalledWith([3], "openhistoricalmap");
    expect(g.copiar).not.toHaveBeenCalled();
  });
  it("el origen puede ser OHM: solo se comprueba el destino", async () => {
    const { POST } = await import("@/app/api/admin/territorios/fronteras/copiar/route");
    const r = await POST(req("POST", "/api/admin/territorios/fronteras/copiar", { entidad: 3, origen: "openhistoricalmap", destino: "ign" }));
    expect(r.status).toBe(200);
    expect(e.entidadFuente).toHaveBeenCalledWith([3], "ign");
    expect(g.copiar).toHaveBeenCalledTimes(1);
  });
});

describe("POST /fronteras/derivar", () => {
  const llamar = async (extra: object = {}) => {
    const { POST } = await import("@/app/api/admin/territorios/fronteras/derivar/route");
    return POST(req("POST", "/api/admin/territorios/fronteras/derivar", { entidad: 3, fuenteJerarquia: "ign", ...extra }));
  };
  it("espejada: 409, también simulando", async () => {
    e.entidadFuente.mockImplementation(async () => true);
    await esSoloLectura(await llamar());
    await esSoloLectura(await llamar({ simular: true }));
    expect(g.derivar).not.toHaveBeenCalled();
  });
  it("sin fuenteFrontera comprueba la de la jerarquía; con ella, la de contornos", async () => {
    expect((await llamar()).status).toBe(200);
    expect(e.entidadFuente).toHaveBeenLastCalledWith([3], "ign");
    await llamar({ fuenteFrontera: "openhistoricalmap" });
    expect(e.entidadFuente).toHaveBeenLastCalledWith([3], "openhistoricalmap");
  });
});

describe("POST /fronteras/transferir", () => {
  const llamar = async (extra: object = {}) => {
    const { POST } = await import("@/app/api/admin/territorios/fronteras/transferir/route");
    return POST(req("POST", "/api/admin/territorios/fronteras/transferir", { de: 3, a: 4, fuente: "openhistoricalmap", parteEntidad: 5, ...extra }));
  };
  it("espejada: 409, también simulando; se comprueban origen y destino", async () => {
    e.entidadFuente.mockImplementation(async () => true);
    await esSoloLectura(await llamar());
    await esSoloLectura(await llamar({ simular: true }));
    expect(e.entidadFuente).toHaveBeenCalledWith([3, 4], "openhistoricalmap");
    expect(g.transferir).not.toHaveBeenCalled();
  });
  it("no espejada: 200", async () => {
    expect((await llamar({ fuente: "ign" })).status).toBe(200);
    expect(g.transferir).toHaveBeenCalledTimes(1);
  });
});
