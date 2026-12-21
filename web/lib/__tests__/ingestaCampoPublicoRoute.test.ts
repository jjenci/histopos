// @vitest-environment node
//
// El editor de campos admite `publico` (fase 7, A5): `PATCH /api/ingesta/meta/campos/:id` lo deja
// pasar a la capa de datos, y un valor que no es booleano se rechaza antes de tocar la BD.

import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const actualizarCampo = vi.fn(async (_id: number, _c: Record<string, unknown>) => {});
vi.mock("@/lib/ingesta/queries/meta", () => ({
  CampoProtegidoError: class extends Error {},
  ObjetoDesconocidoError: class extends Error {},
  actualizarCampo: (id: number, c: Record<string, unknown>) => actualizarCampo(id, c),
  borrarCampo: vi.fn(),
}));

async function patch(cuerpo: unknown) {
  const { PATCH } = await import("@/app/api/ingesta/meta/campos/[id]/route");
  const req = new NextRequest("http://x/api/ingesta/meta/campos/12", {
    method: "PATCH",
    body: JSON.stringify(cuerpo),
    headers: { "content-type": "application/json" },
  });
  return PATCH(req, { params: Promise.resolve({ id: "12" }) });
}

describe("PATCH /api/ingesta/meta/campos/:id · publico", () => {
  beforeEach(() => actualizarCampo.mockClear());

  it("admite publico y lo pasa a la capa de datos", async () => {
    const r = await patch({ publico: true });
    expect(r.status).toBe(200);
    expect(actualizarCampo).toHaveBeenCalledWith(12, { publico: true });
  });

  it("rechaza un publico que no es booleano", async () => {
    const r = await patch({ publico: "sí" });
    expect(r.status).toBe(400);
    expect(actualizarCampo).not.toHaveBeenCalled();
  });
});
