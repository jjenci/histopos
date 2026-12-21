import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import BarraComparacion from "@/components/map/BarraComparacion";
import { comparar, rotuloComparacion } from "@/lib/core/compare";

afterEach(cleanup);

describe("BarraComparacion — la diferencia, rotulada", () => {
  it("enseña el rótulo y «Quitar comparación» avisa", () => {
    const onQuitar = vi.fn();
    render(<BarraComparacion rotulo="2020 ⇄ 2015 · Δ Población +826.413" onQuitar={onQuitar} />);
    expect(screen.getByTestId("barra-comparacion").textContent).toContain("2020 ⇄ 2015 · Δ Población +826.413");
    fireEvent.click(screen.getByLabelText("Quitar comparación"));
    expect(onQuitar).toHaveBeenCalled();
  });

  it("dice de qué no hay dato, en vez de dejar el mapa en blanco sin explicación", () => {
    render(<BarraComparacion rotulo="2020 ⇄ 1999" sinDato nombreB="1999" onQuitar={vi.fn()} />);
    expect(screen.getByTestId("barra-comparacion").textContent).toContain("sin dato en 1999");
  });

  it("mientras carga no acusa «sin dato»", () => {
    render(<BarraComparacion rotulo="A ⇄ B" sinDato loading onQuitar={vi.fn()} />);
    expect(screen.getByTestId("barra-comparacion").textContent).not.toContain("sin dato");
  });
});

describe("BarraComparacion — contraste por fuente", () => {
  it("rotula las dos fuentes por su nombre y dice cuál no tiene dato", () => {
    const rotulo = rotuloComparacion(
      { a: "Eurostat", b: "INE", metrica: "Población" },
      comparar(47_400_000, 46_900_000, "entero"),
      "entero",
    );
    render(<BarraComparacion rotulo={rotulo} sinDato nombreB="INE" onQuitar={vi.fn()} />);
    const txt = screen.getByTestId("barra-comparacion").textContent ?? "";
    expect(txt).toContain("Eurostat ⇄ INE · Δ Población +500.000");
    expect(txt).toContain("sin dato en INE");
  });
});
