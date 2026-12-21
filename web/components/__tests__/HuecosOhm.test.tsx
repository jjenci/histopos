import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { HuecosOhm } from "@/components/admin/HuecosOhm";
import { URL_PROCEDIMIENTO_EDITORIAL } from "@/lib/core/territorios";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function montar() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <HuecosOhm />
    </QueryClientProvider>,
  );
}

const respuesta = (cuerpo: unknown, ok = true) => vi.fn(async () => ({ ok, status: ok ? 200 : 504, json: async () => cuerpo }));

describe("HuecosOhm", () => {
  it("no pide nada hasta pulsar «Calcular backlog»", () => {
    const f = respuesta({});
    vi.stubGlobal("fetch", f);
    montar();
    expect(screen.getByText("Calcular backlog")).toBeDefined();
    expect(f).not.toHaveBeenCalled();
  });

  it("sin la 154 enseña el aviso", async () => {
    vi.stubGlobal("fetch", respuesta({ disponible: false, motivo: "Falta la migración 154 (hist.huecos_ohm())." }));
    montar();
    fireEvent.click(screen.getByText("Calcular backlog"));
    expect(await screen.findByRole("note")).toBeDefined();
    expect(screen.getByRole("note").textContent).toContain("154");
    expect(screen.queryByTestId("tabla-huecos-ohm")).toBeNull();
  });

  it("pinta la tabla con totales por tipo, enlace al mapa y al procedimiento", async () => {
    vi.stubGlobal(
      "fetch",
      respuesta({
        disponible: true,
        total: 3,
        totales: { rechazo: 2, nombre_repetido: 1 },
        calculadoEn: "2026-10-26T10:00:00.000Z",
        cache: false,
        huecos: [
          { tipo: "rechazo", accion: "linde", nombre: "Chile", ref: "ohm_relation:1", relation_id: 1, vigencia: "[1890-01-01,1900-01-01)", anios: 10, km2: 750000, km2_fuente: "mediana", zoom_min: 3, vecinas: 4, cubierta_por: null, puntos: 12.34, facilidad: 1, motivo: "rechazada: sin ways outer", fixme: null, polity_id: "p1" },
          { tipo: "nombre_repetido", accion: "identidad", nombre: "Francia", ref: null, relation_id: null, vigencia: "[1500-01-01,1600-01-01)", anios: 100, km2: null, km2_fuente: null, zoom_min: null, vecinas: null, cubierta_por: null, puntos: 0.5, facilidad: 1, motivo: null, fixme: null, polity_id: "p2" },
        ],
      }),
    );
    montar();
    fireEvent.click(screen.getByText("Calcular backlog"));
    expect(await screen.findByTestId("tabla-huecos-ohm")).toBeDefined();
    expect(screen.getByText("Todos (3)")).toBeDefined();
    expect(screen.getByText("Relación rechazada (2)")).toBeDefined();
    const mapa = screen.getByText("ver en el mapa") as HTMLAnchorElement;
    expect(mapa.getAttribute("href")).toBe("/?n=pais&fr=openhistoricalmap&as=1890");
    // El hueco de identidad no lleva enlace al mapa y apunta al catálogo de alias.
    expect(screen.getAllByText("ver en el mapa")).toHaveLength(1);
    expect(screen.getByText("catálogo de alias").getAttribute("href")).toBe(URL_PROCEDIMIENTO_EDITORIAL);
    expect(screen.getByText("12,34")).toBeDefined();
  });

  it("un error del servidor se enseña", async () => {
    vi.stubGlobal("fetch", respuesta({ message: "El cálculo del backlog tardó más de 60 s" }, false));
    montar();
    fireEvent.click(screen.getByText("Calcular backlog"));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("60 s"));
  });
});
