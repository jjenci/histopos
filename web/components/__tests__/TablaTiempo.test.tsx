import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import TablaTiempo, { type FilaTiempo } from "@/components/panels/series/TablaTiempo";

afterEach(cleanup);

// La rejilla sujetos × periodos: la edición llega con SU periodo.

const FILAS: FilaTiempo[] = [
  { sujeto: { tipo: "ambito" }, nombre: "España", color: null, valores: [10, 20, null] },
  { sujeto: { tipo: "grupo", id: "g1" }, nombre: "Mi grupo", color: "#3b82f6", valores: [1, 2, 3] },
];
const PERIODOS = ["2014", "2015", "2016"];
const fmt = (v: number) => String(v);

describe("TablaTiempo", () => {
  it("doble clic en (España, 2015) → Enter llama a onEditar con ese periodo", () => {
    const onEditar = vi.fn();
    render(<TablaTiempo filas={FILAS} periodos={PERIODOS} periodoActivoIdx={1} formato={fmt} campo="PIB" onEditar={onEditar} />);
    fireEvent.doubleClick(screen.getByLabelText("Editar PIB de España en 2015"));
    const input = screen.getByLabelText("Nuevo valor de PIB de España en 2015");
    fireEvent.change(input, { target: { value: "25" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onEditar).toHaveBeenCalledWith({ tipo: "ambito" }, "2015", 25);
  });

  it("un sujeto bloqueado no ofrece edición y lo explica", () => {
    render(
      <TablaTiempo
        filas={FILAS} periodos={PERIODOS} periodoActivoIdx={-1} formato={fmt} campo="IPC"
        onEditar={vi.fn()} bloqueoDe={(s) => (s.tipo === "grupo" ? "número índice" : undefined)}
      />,
    );
    expect(screen.queryByLabelText("Editar IPC de Mi grupo en 2014")).toBeNull();
    expect(screen.getByLabelText("Editar IPC de España en 2014")).toBeTruthy();
    expect(screen.getAllByTitle("No editable: número índice")).toHaveLength(3);
  });

  it("sin onEditar es de solo lectura; clic en un periodo avisa; el nulo es un guion", () => {
    const onPeriodoClick = vi.fn();
    render(<TablaTiempo filas={FILAS} periodos={PERIODOS} periodoActivoIdx={0} formato={fmt} campo="PIB" onPeriodoClick={onPeriodoClick} />);
    expect(screen.queryByLabelText(/^Editar /)).toBeNull();
    fireEvent.click(screen.getByText("2016"));
    expect(onPeriodoClick).toHaveBeenCalledWith(2);
    expect(screen.getAllByText("—")).toHaveLength(1);
  });

  it("pinta el punto de origen de cada celda", () => {
    const { container } = render(
      <TablaTiempo
        filas={FILAS} periodos={PERIODOS} periodoActivoIdx={0} formato={fmt} campo="PIB"
        origenDe={(s, p) => (s.tipo === "ambito" && p === "2015" ? "edit" : "real")}
      />,
    );
    expect(container.querySelectorAll("[data-origen='edit']")).toHaveLength(1);
  });
});
