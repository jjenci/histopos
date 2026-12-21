import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BarraFiltros } from "@/components/explorador/BarraFiltros";
import { FILTROS_VACIOS, numFiltros } from "@/lib/agentes/filtros";
import { es } from "@/lib/i18n/es";
import { ocultoA } from "./anchoSimulado";

// La barra de filtros del Explorador en móvil (§8, regla 5): plegada tras «Filtros (N)».

vi.mock("@/lib/agentes/cliente", () => ({ getTiposRelacion: async () => [] }));

const T = es.explorador.filtros;
const pintar = (filtros = FILTROS_VACIOS) => {
  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={cliente}>
      <BarraFiltros filtros={filtros} esEntidad onCambio={() => {}} onLimpiar={() => {}} />
    </QueryClientProvider>,
  );
};

afterEach(cleanup);

describe("BarraFiltros", () => {
  it("numFiltros cuenta los ejes puestos", () => {
    expect(numFiltros(FILTROS_VACIOS)).toBe(0);
    expect(numFiltros({ ...FILTROS_VACIOS, q: "Madrid", desde: 1900 })).toBe(2);
  });

  it("sin filtros arranca plegada en móvil; el botón la despliega y la pliega", () => {
    pintar();
    const boton = screen.getByRole("button", { name: T.plegados });
    expect(ocultoA(boton, 390)).toBe(false);
    expect(ocultoA(boton, 640)).toBe(true);
    const campos = document.getElementById(boton.getAttribute("aria-controls")!)!;
    expect(boton.getAttribute("aria-expanded")).toBe("false");
    expect(ocultoA(campos, 390)).toBe(true);
    // Desde `sm` los campos se ven siempre, esté como esté el botón.
    expect(ocultoA(campos, 640)).toBe(false);
    fireEvent.click(boton);
    expect(boton.getAttribute("aria-expanded")).toBe("true");
    expect(ocultoA(campos, 390)).toBe(false);
  });

  it("con filtros puestos arranca abierta y el botón dice cuántos", () => {
    pintar({ ...FILTROS_VACIOS, q: "Madrid" });
    const boton = screen.getByRole("button", { name: "Filtros (1)" });
    expect(boton.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("button", { name: T.limpiar })).toBeTruthy();
  });

  it("los campos ocupan el ancho entero en móvil", () => {
    pintar();
    expect(screen.getByLabelText(T.buscar).closest("label")!.className).toContain("max-sm:w-full");
  });
});
