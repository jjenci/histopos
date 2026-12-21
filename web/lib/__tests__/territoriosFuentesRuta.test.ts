// @vitest-environment node
//
// `/api/admin/territorios/fuentes` (fase 3, S9): además de las fuentes con jerarquía y con
// contornos, sirve el catálogo de cartografías con el que el cliente las nombra y las ordena.

import { describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import type { Cartografia } from "@/lib/core/territorios";

const IGN: Cartografia = {
  id: "ign_es",
  nombre: "IGN (España)",
  proveedor: "IGN CNIG e INE",
  licencia: null,
  orden: 10,
  conFecha: false,
  reservaId: "geoboundaries_cgaz",
  fuentes: ["ign_cnig_lineas_limite", "ine_cartografia_seccionado"],
};

const consulta = vi.hoisted(() => ({
  fuentesJerarquia: vi.fn(async (_fecha: string) => [{ fuente_id: "ign_cnig_lineas_limite", aristas: 8206 }]),
  fuentesFrontera: vi.fn(async () => [{ fuente_id: "ign_cnig_lineas_limite" }, { fuente_id: "natural_earth" }]),
  catalogoCartografias: vi.fn(async () => [] as Cartografia[]),
  gestionDisponible: vi.fn(async () => true),
}));
vi.mock("@/lib/territorios/consulta", () => consulta);

describe("GET /api/admin/territorios/fuentes", () => {
  it("jerarquía en la fecha, contornos, el catálogo de cartografías y si hay gestión", async () => {
    consulta.catalogoCartografias.mockResolvedValueOnce([IGN]);
    const { GET } = await import("@/app/api/admin/territorios/fuentes/route");
    const r = await GET(new NextRequest("http://x/api/admin/territorios/fuentes?fecha=2020-01-01"));
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(consulta.fuentesJerarquia).toHaveBeenCalledWith("2020-01-01");
    expect(await r.json()).toEqual({
      jerarquia: [{ fuente_id: "ign_cnig_lineas_limite", aristas: 8206 }],
      frontera: ["ign_cnig_lineas_limite", "natural_earth"],
      cartografias: [IGN],
      disponible: true,
    });
  });
});
