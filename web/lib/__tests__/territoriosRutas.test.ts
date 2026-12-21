// @vitest-environment node
//
// Rutas de /api/admin/territorios: validación del cuerpo (400 antes de tocar la BD),
// traducción de los rechazos de `geo.gestion_*` (DM001 ciclo → 409, DM404 → 404,
// DM005 geometría → 400, 23P01 solape → 409, 42883 sin migrar → 503, 42501 sin
// permiso del rol app_web → 403) y que `simular` llega a la capa de gestión. Las funciones SQL se sustituyen.

import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const ok = { id: 7, avisos: [], espejo: ["geo.municipio 1: padre 2"] };
const g = {
  mover: vi.fn<(...a: unknown[]) => Promise<typeof ok>>(async () => ok),
  crear: vi.fn<(...a: unknown[]) => Promise<typeof ok>>(async () => ok),
  cerrar: vi.fn<(...a: unknown[]) => Promise<typeof ok>>(async () => ok),
  eliminar: vi.fn<(...a: unknown[]) => Promise<typeof ok>>(async () => ok),
  fronteraPoner: vi.fn<(...a: unknown[]) => Promise<typeof ok>>(async () => ok),
};

vi.mock("@/lib/territorios/gestion", () => ({
  mover: (...a: unknown[]) => g.mover(...a),
  crear: (...a: unknown[]) => g.crear(...a),
  cerrar: (...a: unknown[]) => g.cerrar(...a),
  eliminar: (...a: unknown[]) => g.eliminar(...a),
  fronteraPoner: (...a: unknown[]) => g.fronteraPoner(...a),
}));
vi.mock("@/lib/territorios/consulta", () => ({ fichaGestion: vi.fn(async () => null) }));
// Los guards de «solo lectura OHM» consultan la BD: aquí ninguna frontera es espejo.
vi.mock("@/lib/territorios/espejo", () => ({
  fronteraEspejada: vi.fn(async () => false),
  entidadFuenteEspejada: vi.fn(async () => false),
  respuestaSoloLectura: vi.fn(),
}));

function pgError(code: string, message: string) {
  return Object.assign(new Error(message), { code });
}

const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const post = (url: string, body: unknown) =>
  new NextRequest(`http://x${url}`, { method: "POST", body: JSON.stringify(body), headers: { "Content-Type": "application/json" } });

beforeEach(() => {
  for (const f of Object.values(g)) {
    f.mockClear();
    f.mockImplementation(async () => ok);
  }
});

describe("mover", () => {
  async function mover(body: unknown, id = "5") {
    const { POST } = await import("@/app/api/admin/territorios/entidades/[id]/mover/route");
    return POST(post(`/api/admin/territorios/entidades/${id}/mover`, body), ctx(id));
  }

  it("pasa los parámetros y devuelve avisos y espejo", async () => {
    const r = await mover({ padre: 9, fuentes: ["ign_cnig_lineas_limite"], fecha: "2026-01-01", transferir: true });
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual(ok);
    expect(g.mover).toHaveBeenCalledWith(5, { padre: 9, fuentes: ["ign_cnig_lineas_limite"], fecha: "2026-01-01", transferir: true }, undefined);
  });

  it("simular llega a la capa de gestión", async () => {
    await mover({ padre: 9, fuentes: ["x"], simular: true });
    expect(g.mover.mock.calls[0][2]).toBe(true);
  });

  it("cuerpo inválido es 400 sin tocar la BD", async () => {
    expect((await mover({ padre: 9, fuentes: [] })).status).toBe(400);
    expect((await mover({ padre: -1, fuentes: ["x"] })).status).toBe(400);
    expect((await mover({ padre: 9, fuentes: ["x"], fecha: "1/1/2026" })).status).toBe(400);
    expect((await mover({ padre: 9, fuentes: ["x"] }, "abc")).status).toBe(400);
    expect(g.mover).not.toHaveBeenCalled();
  });

  it("un ciclo es 409 con el mensaje de la BD", async () => {
    g.mover.mockRejectedValueOnce(pgError("DM001", "«Madrid» está dentro de «Madrid»: ciclo"));
    const r = await mover({ padre: 9, fuentes: ["x"] });
    expect(r.status).toBe(409);
    expect((await r.json()).message).toContain("ciclo");
  });

  it("no existe es 404; vigencia inválida 400; solape 409; sin migrar 503", async () => {
    g.mover.mockRejectedValueOnce(pgError("DM404", "No existe la entidad 5"));
    expect((await mover({ padre: 9, fuentes: ["x"] })).status).toBe(404);
    g.mover.mockRejectedValueOnce(pgError("DM004", "no vigente"));
    expect((await mover({ padre: 9, fuentes: ["x"] })).status).toBe(400);
    g.mover.mockRejectedValueOnce(pgError("23P01", "conflicting key value violates exclusion constraint"));
    expect((await mover({ padre: 9, fuentes: ["x"] })).status).toBe(409);
    g.mover.mockRejectedValueOnce(pgError("42883", "function geo.gestion_mover does not exist"));
    expect((await mover({ padre: 9, fuentes: ["x"] })).status).toBe(503);
  });

  it("sin permiso del rol de la web (42501) es 403 con app_web en el mensaje", async () => {
    g.mover.mockRejectedValueOnce(pgError("42501", "permission denied for function gestion_mover"));
    const r = await mover({ padre: 9, fuentes: ["x"] });
    expect(r.status).toBe(403);
    expect((await r.json()).message).toContain("app_web");
  });

  it("un error desconocido no se disfraza", async () => {
    g.mover.mockRejectedValueOnce(new Error("se cayó la red"));
    await expect(mover({ padre: 9, fuentes: ["x"] })).rejects.toThrow("se cayó la red");
  });
});

describe("crear", () => {
  async function crear(body: unknown) {
    const { POST } = await import("@/app/api/admin/territorios/entidades/route");
    return POST(post("/api/admin/territorios/entidades", body));
  }
  it("201 al crear, 200 al simular", async () => {
    expect((await crear({ nombre: "Nueva", codigos: [] })).status).toBe(201);
    expect((await crear({ nombre: "Nueva", simular: true })).status).toBe(200);
  });
  it("con padre exige la fuente", async () => {
    expect((await crear({ nombre: "Nueva", padre: 3 })).status).toBe(400);
    expect(g.crear).not.toHaveBeenCalled();
  });
  it("sin nombre es 400", async () => {
    expect((await crear({ nombre: "  " })).status).toBe(400);
  });
});

describe("cerrar y eliminar", () => {
  it("cerrar con hijos vigentes es 409", async () => {
    g.cerrar.mockRejectedValueOnce(pgError("DM003", "«Madrid» tiene 179 hijos vigentes"));
    const { POST } = await import("@/app/api/admin/territorios/entidades/[id]/cerrar/route");
    const r = await POST(post("/api/admin/territorios/entidades/5/cerrar", { fecha: "2026-01-01" }), ctx("5"));
    expect(r.status).toBe(409);
  });
  it("eliminar con ?simular=1 simula", async () => {
    const { DELETE } = await import("@/app/api/admin/territorios/entidades/[id]/route");
    await DELETE(new NextRequest("http://x/api/admin/territorios/entidades/5?simular=1", { method: "DELETE" }), ctx("5"));
    expect(g.eliminar).toHaveBeenCalledWith(5, true);
  });
  it("eliminar algo cargado es 409 (DM002)", async () => {
    g.eliminar.mockRejectedValueOnce(pgError("DM002", "viene de una carga: ciérrala"));
    const { DELETE } = await import("@/app/api/admin/territorios/entidades/[id]/route");
    const r = await DELETE(new NextRequest("http://x/api/admin/territorios/entidades/5", { method: "DELETE" }), ctx("5"));
    expect(r.status).toBe(409);
  });
});

describe("fronteras", () => {
  async function poner(body: unknown) {
    const { POST } = await import("@/app/api/admin/territorios/fronteras/route");
    return POST(post("/api/admin/territorios/fronteras", body));
  }
  const cuadrado = { type: "Polygon", coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] };

  it("normaliza el GeoJSON a MultiPolygon antes de mandarlo", async () => {
    const r = await poner({ entidad: 3, fuente: "natural_earth", geojson: cuadrado });
    expect(r.status).toBe(200);
    const p = g.fronteraPoner.mock.calls[0][0] as { geojson: { type: string }; modo: string };
    expect(p.geojson.type).toBe("MultiPolygon");
    expect(p.modo).toBe("version");
  });

  it("un GeoJSON que no es un polígono es 400 sin tocar la BD", async () => {
    const r = await poner({ entidad: 3, fuente: "x", geojson: { type: "Point", coordinates: [0, 0] } });
    expect(r.status).toBe(400);
    expect(g.fronteraPoner).not.toHaveBeenCalled();
  });

  it("una geometría que la BD no puede limpiar es 400 (DM005)", async () => {
    g.fronteraPoner.mockRejectedValueOnce(pgError("DM005", "La geometría no contiene polígonos"));
    expect((await poner({ entidad: 3, fuente: "x", geojson: cuadrado })).status).toBe(400);
  });
});
