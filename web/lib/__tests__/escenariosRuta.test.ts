// @vitest-environment node
//
// /api/escenarios?tipo= (tarea 15; columna `tipo`, migración 165): la lista de escenarios y la
// de vistas guardadas son la misma tabla, separadas por su tipo. Sin parámetro, los escenarios.

import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const listEscenarios = vi.fn(async (...a: unknown[]) => (void a, [{ id: "1", nombre: "x" }]));
const createEscenario = vi.fn(async (...a: unknown[]) => (void a, { id: "2", nombre: "y" }));

vi.mock("@/lib/queries", () => ({
  listEscenarios: (...a: unknown[]) => listEscenarios(...a),
  createEscenario: (...a: unknown[]) => createEscenario(...a),
}));

beforeEach(() => {
  listEscenarios.mockClear();
  createEscenario.mockClear();
});

const get = async (qs = "") => {
  const { GET } = await import("@/app/api/escenarios/route");
  return GET(new NextRequest(`http://x/api/escenarios${qs}`));
};

const post = async (cuerpo: unknown) => {
  const { POST } = await import("@/app/api/escenarios/route");
  return POST(
    new NextRequest("http://x/api/escenarios", {
      method: "POST",
      body: JSON.stringify(cuerpo),
      headers: { "Content-Type": "application/json" },
    }),
  );
};

describe("GET /api/escenarios", () => {
  it("sin parámetro devuelve los escenarios, no las vistas", async () => {
    const r = await get();
    expect(r.status).toBe(200);
    expect(listEscenarios).toHaveBeenCalledWith("escenario");
  });

  it.each(["escenario", "vista"])("?tipo=%s llega a la consulta", async (tipo) => {
    const r = await get(`?tipo=${tipo}`);
    expect(r.status).toBe(200);
    expect(listEscenarios).toHaveBeenCalledWith(tipo);
  });

  it.each(["todos", "otra-cosa"])("?tipo=%s es un 400 y no toca la BD", async (tipo) => {
    const r = await get(`?tipo=${tipo}`);
    expect(r.status).toBe(400);
    expect(listEscenarios).not.toHaveBeenCalled();
  });
});

describe("POST /api/escenarios", () => {
  it("una vista guardada se crea con su tipo, sin marca en la descripción, y el payload tal cual", async () => {
    const payload = { schema: 20, vistaGuardada: { id: "", nombre: "Mía" } };
    const r = await post({ nombre: "Mía", tipo: "vista", payload });
    expect(r.status).toBe(201);
    expect(createEscenario).toHaveBeenCalledWith("Mía", null, payload, "vista");
  });

  it("sin tipo es un escenario", async () => {
    const payload = { schema: 20, vista: {} };
    const r = await post({ nombre: "Esc", descripcion: "notas", payload });
    expect(r.status).toBe(201);
    expect(createEscenario).toHaveBeenCalledWith("Esc", "notas", payload, "escenario");
  });

  it("un tipo desconocido es un 400 y no toca la BD", async () => {
    const r = await post({ nombre: "Esc", tipo: "todos", payload: {} });
    expect(r.status).toBe(400);
    expect(createEscenario).not.toHaveBeenCalled();
  });
});
