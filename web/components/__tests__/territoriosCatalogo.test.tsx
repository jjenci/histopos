import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import type { Cartografia } from "@/lib/core/territorios";

// /admin/territorios con el catálogo de cartografías (fase 3, S9): la ficha espera al catálogo,
// porque la fuente por defecto y la primera opción de cada lista salen de su orden; si la
// petición falla, sigue sin él (ids y orden alfabético) en vez de quedarse cargando.

const IGN: Cartografia = {
  id: "ign_es",
  nombre: "IGN (España)",
  proveedor: "",
  licencia: null,
  orden: 10,
  conFecha: false,
  reservaId: null,
  fuentes: ["ign_cnig_lineas_limite"],
};

const estado = vi.hoisted(() => ({
  fuentes: { data: undefined, isError: false } as { data?: { cartografias: unknown[] }; isError: boolean },
}));

vi.mock("@/lib/agentes/cliente", () => ({ resolverAgente: vi.fn() }));
vi.mock("@/components/territorios/datos", () => ({
  useSeleccion: () => ({
    entidad: 5,
    fuente: null,
    fecha: "2026-01-01",
    ir: null,
    seleccionar: vi.fn(),
    setFuente: vi.fn(),
    setFecha: vi.fn(),
    qs: "e=5",
  }),
  useFicha: () => ({
    data: {
      entidad: { id: 5, nombre: "Burgos" },
      padres: [
        { fuente_id: "geoboundaries_gbopen" },
        { fuente_id: "ign_cnig_lineas_limite" },
      ],
      hijos: [],
    },
    isLoading: false,
    error: null,
  }),
  useFuentes: () => estado.fuentes,
}));

import { TerritoriosProvider, useTerritorios } from "@/components/territorios/contexto";
import { useEntidadAbierta } from "@/components/territorios/comun";

function Sonda() {
  const { fuente, cartografias } = useTerritorios();
  const { contenido } = useEntidadAbierta();
  return (
    <div>
      <span data-testid="fuente">{fuente ?? "—"}</span>
      <span data-testid="catalogo">{cartografias.length}</span>
      <span data-testid="estado">{contenido ? "esperando" : "ficha"}</span>
    </div>
  );
}

const pintar = () =>
  render(
    <TerritoriosProvider>
      <Sonda />
    </TerritoriosProvider>,
  );

afterEach(cleanup);

describe("/admin/territorios y el catálogo de cartografías", () => {
  it("mientras llega el catálogo, la ficha espera y no elige fuente", () => {
    estado.fuentes = { data: undefined, isError: false };
    pintar();
    expect(screen.getByTestId("estado").textContent).toBe("esperando");
    expect(screen.getByTestId("fuente").textContent).toBe("—");
  });

  it("con el catálogo, la primera por su orden (no la alfabética)", () => {
    estado.fuentes = { data: { cartografias: [IGN] }, isError: false };
    pintar();
    expect(screen.getByTestId("estado").textContent).toBe("ficha");
    expect(screen.getByTestId("fuente").textContent).toBe("ign_cnig_lineas_limite");
    expect(screen.getByTestId("catalogo").textContent).toBe("1");
  });

  it("si la petición falla, sigue sin catálogo: orden alfabético", () => {
    estado.fuentes = { data: undefined, isError: true };
    pintar();
    expect(screen.getByTestId("estado").textContent).toBe("ficha");
    expect(screen.getByTestId("fuente").textContent).toBe("geoboundaries_gbopen");
    expect(screen.getByTestId("catalogo").textContent).toBe("0");
  });
});
