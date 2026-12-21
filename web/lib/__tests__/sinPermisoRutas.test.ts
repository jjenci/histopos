// @vitest-environment node
//
// Con el rol `app_web` (migración 148 de datamaps-ingest), una escritura fuera de su
// matriz falla en Postgres con 42501. Cada ruta de escritura de /api/admin y /api/ingesta
// lo tiene que devolver como 403 que nombra el rol, no como el 409 «conflict» o el 500
// de su catch genérico. Las consultas se sustituyen por una que lanza el 42501.

import { describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

function pgError(code: string, message: string) {
  return Object.assign(new Error(message), { code });
}
const denegado = vi.fn<(...a: unknown[]) => Promise<never>>(async () => {
  throw pgError("42501", "permission denied for table x");
});

vi.mock("@/lib/dominios/electoral/servidor/admin", () => ({
  createPartido: denegado,
  updatePartido: denegado,
  createBloque: denegado,
  updateBloque: denegado,
  setEspectro: denegado,
  clearEspectro: denegado,
}));
vi.mock("@/lib/queries", () => ({
  createIndicador: denegado,
  updateIndicador: denegado,
  esPesoSumable: async () => true,
  updateUbicacion: denegado,
  esNivelUbicacion: (n: string) => ["nacion", "ccaa", "provincia", "municipio"].includes(n),
}));
vi.mock("@/lib/ingesta/queries/jobs", async (original) => ({
  ...(await original<typeof import("@/lib/ingesta/queries/jobs")>()),
  encolarJob: denegado,
}));
vi.mock("@/lib/ingesta/queries/meta", async (original) => ({
  ...(await original<typeof import("@/lib/ingesta/queries/meta")>()),
  crearRegistro: denegado,
  actualizarCampo: denegado,
  borrarCampo: denegado,
  crearObjetoNativo: denegado,
  crearCampo: denegado,
}));
vi.mock("@/lib/ingesta/queries/relaciones", async (original) => ({
  ...(await original<typeof import("@/lib/ingesta/queries/relaciones")>()),
  crearTipo: denegado,
  crearRelacion: denegado,
}));
vi.mock("@/lib/ingesta/queries/revision", () => ({
  marcarRevisadas: denegado,
  marcarGrupoRevisado: denegado,
  agruparSinMapear: denegado,
  listarSinMapear: denegado,
}));

const pide = (method: string, url: string, body?: unknown) =>
  new NextRequest(`http://x${url}`, {
    method,
    ...(body === undefined ? {} : { body: JSON.stringify(body), headers: { "Content-Type": "application/json" } }),
  });
const params = <T extends Record<string, string>>(p: T) => ({ params: Promise.resolve(p) });

async function esProhibido(r: Response) {
  expect(r.status).toBe(403);
  const cuerpo = await r.json();
  expect(cuerpo.error).toBe("forbidden");
  expect(cuerpo.message).toContain("app_web");
}

const UUID = "00000000-0000-4000-8000-000000000000";

describe("42501 → 403 en /api/admin", () => {
  it("partidos: alta y edición", async () => {
    const { POST } = await import("@/app/api/admin/partidos/route");
    await esProhibido(await POST(pide("POST", "/api/admin/partidos", { sigla: "X", nombre: "X", color_hex: "#123456" })));
    const { PATCH } = await import("@/app/api/admin/partidos/[id]/route");
    await esProhibido(
      await PATCH(
        pide("PATCH", "/api/admin/partidos/1", { sigla: "X", nombre: "X", color_hex: "#123456", canonico_id: 1 }),
        params({ id: "1" }),
      ),
    );
  });

  it("partidos: cualquier otro error sigue siendo el 409 de siempre", async () => {
    const { POST } = await import("@/app/api/admin/partidos/route");
    denegado.mockRejectedValueOnce(pgError("23505", "duplicate key value"));
    const r = await POST(pide("POST", "/api/admin/partidos", { sigla: "X", nombre: "X", color_hex: "#123456" }));
    expect(r.status).toBe(409);
  });

  it("bloques: alta y edición", async () => {
    const { POST } = await import("@/app/api/admin/bloques/route");
    await esProhibido(await POST(pide("POST", "/api/admin/bloques", { id: "b", label: "B", color_hex: "#123456", orden: 1 })));
    const { PATCH } = await import("@/app/api/admin/bloques/[id]/route");
    await esProhibido(
      await PATCH(pide("PATCH", "/api/admin/bloques/b", { label: "B", color_hex: "#123456", orden: 1 }), params({ id: "b" })),
    );
  });

  it("espectro: asignar y quitar", async () => {
    const { POST, DELETE } = await import("@/app/api/admin/espectro/route");
    await esProhibido(await POST(pide("POST", "/api/admin/espectro", { familia: "psoe", bloque_id: "izquierda" })));
    await esProhibido(await DELETE(pide("DELETE", "/api/admin/espectro?familia=psoe")));
  });

  it("indicadores: alta y edición", async () => {
    const { POST } = await import("@/app/api/admin/indicadores/route");
    const regla = { magnitud: "extensiva", agregacion: "suma" };
    await esProhibido(await POST(pide("POST", "/api/admin/indicadores", { codigo: "x", nombre: "X", ...regla })));
    const { PATCH } = await import("@/app/api/admin/indicadores/[codigo]/route");
    await esProhibido(
      await PATCH(
        pide("PATCH", "/api/admin/indicadores/x", { nombre: "X", unidad_defecto: "", descripcion: "", ...regla }),
        params({ codigo: "x" }),
      ),
    );
  });

  it("ubicaciones: edición de atributos", async () => {
    const { PATCH } = await import("@/app/api/admin/ubicaciones/route");
    await esProhibido(await PATCH(pide("PATCH", "/api/admin/ubicaciones", { nivel: "municipio", id: 1, nombre: "X" })));
  });
});

describe("42501 → 403 en /api/ingesta", () => {
  it("jobs: encolar", async () => {
    const { POST } = await import("@/app/api/ingesta/jobs/route");
    await esProhibido(await POST(pide("POST", "/api/ingesta/jobs", { comando: "ping" })));
  });

  it("registros: alta genérica", async () => {
    const { POST } = await import("@/app/api/ingesta/registros/[objeto]/route");
    await esProhibido(
      await POST(pide("POST", "/api/ingesta/registros/municipio", { datos: { nombre: "X" } }), params({ objeto: "municipio" })),
    );
  });

  it("metamodelo: campos (editar y borrar), objetos, campos de un objeto y tipos de relación", async () => {
    const campo = await import("@/app/api/ingesta/meta/campos/[id]/route");
    await esProhibido(await campo.PATCH(pide("PATCH", "/api/ingesta/meta/campos/1", { label: "X" }), params({ id: "1" })));
    await esProhibido(await campo.DELETE(pide("DELETE", "/api/ingesta/meta/campos/1"), params({ id: "1" })));

    const objetos = await import("@/app/api/ingesta/meta/objetos/route");
    await esProhibido(await objetos.POST(pide("POST", "/api/ingesta/meta/objetos", { clave: "x", label_sing: "X", label_plur: "Xs" })));

    const campos = await import("@/app/api/ingesta/meta/objetos/[clave]/campos/route");
    await esProhibido(
      await campos.POST(
        pide("POST", "/api/ingesta/meta/objetos/x/campos", { clave: "c", label: "C", tipo: "texto" }),
        params({ clave: "x" }),
      ),
    );

    const tipos = await import("@/app/api/ingesta/meta/relaciones/route");
    await esProhibido(await tipos.POST(pide("POST", "/api/ingesta/meta/relaciones", { clave: "r", label: "R", label_inversa: "R'" })));
  });

  it("relaciones del grafo: alta", async () => {
    const { POST } = await import("@/app/api/ingesta/relaciones/route");
    await esProhibido(
      await POST(pide("POST", "/api/ingesta/relaciones", { from_entity_id: UUID, to_entity_id: UUID.replace(/0$/, "1"), rel_type: "r" })),
    );
  });

  it("revisión: marcar revisadas", async () => {
    const { PATCH } = await import("@/app/api/ingesta/revision/route");
    await esProhibido(await PATCH(pide("PATCH", "/api/ingesta/revision", { ids: [UUID] })));
  });
});
