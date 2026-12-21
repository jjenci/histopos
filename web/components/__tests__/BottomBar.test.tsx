import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { es } from "@/lib/i18n/es";
import { ocultoA } from "./anchoSimulado";

// La BottomBar en móvil (§8) es la leyenda plegada: un botón «Leyenda · {dato}» que
// despliega la hoja sobre el lienzo. Se cortan sus hooks de datos para montarla suelta.

const STATE = {
  lens: { kind: "ganador" },
  nivel: "provincia",
  dato: { metrica: null, dimensiones: {} },
  leyendaMovilAbierta: false,
  setLeyendaMovilAbierta: vi.fn(),
};

vi.mock("@/lib/store", () => ({ useAppStore: (sel: (s: typeof STATE) => unknown) => sel(STATE) }));
vi.mock("@/lib/query/useCreditos", () => ({ useCreditos: () => ({}) }));
vi.mock("@/lib/query/useIndicadores", () => ({ useIndicadores: () => ({ indicadores: [] }) }));
vi.mock("@/components/procedencia/CreditosFuentes", () => ({ CreditosFuentes: () => <span data-testid="creditos" /> }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

import BottomBar from "@/components/workbench/BottomBar";

beforeEach(() => {
  STATE.leyendaMovilAbierta = false;
  STATE.setLeyendaMovilAbierta.mockClear();
});
afterEach(cleanup);

describe("BottomBar · leyenda plegable en móvil", () => {
  it("la fila de escritorio se ve desde sm; el botón móvil, solo por debajo", () => {
    render(<BottomBar />);
    const boton = screen.getByTestId("leyenda-movil");
    const fila = screen.getByText(/Partido más votado|ganador/i, { selector: "span.max-sm\\:hidden span, span.max-sm\\:hidden" });
    expect(ocultoA(boton, 390)).toBe(false);
    expect(ocultoA(boton, 640)).toBe(true);
    expect(ocultoA(fila, 390)).toBe(true);
    expect(ocultoA(fila, 1280)).toBe(false);
  });

  it("el botón dice qué dato pinta el mapa, nombra la hoja y la despliega", () => {
    render(<BottomBar />);
    const boton = screen.getByTestId("leyenda-movil");
    expect(boton.textContent).toContain(es.leyenda.movil.boton);
    expect(boton.getAttribute("aria-expanded")).toBe("false");
    expect(boton.getAttribute("aria-controls")).toBe("hoja-leyenda");
    fireEvent.click(boton);
    expect(STATE.setLeyendaMovilAbierta).toHaveBeenCalledWith(true);
  });

  it("abierta, el botón la pliega", () => {
    STATE.leyendaMovilAbierta = true;
    render(<BottomBar />);
    const boton = screen.getByTestId("leyenda-movil");
    expect(boton.getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(boton);
    expect(STATE.setLeyendaMovilAbierta).toHaveBeenCalledWith(false);
  });

  it("los créditos siguen en la fila a cualquier ancho", () => {
    render(<BottomBar />);
    const creditos = screen.getByTestId("creditos");
    expect(ocultoA(creditos, 390)).toBe(false);
    expect(ocultoA(creditos, 1280)).toBe(false);
  });

  it("junto a los créditos, el enlace a la página de licencias, a cualquier ancho", () => {
    render(<BottomBar />);
    const legal = screen.getByRole("link", { name: es.pie.legal });
    expect(legal.getAttribute("href")).toBe("/licencias");
    expect(ocultoA(legal, 390)).toBe(false);
    expect(ocultoA(legal, 1280)).toBe(false);
  });
});
