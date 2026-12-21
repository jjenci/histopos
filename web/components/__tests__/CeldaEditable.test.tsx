import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { CeldaEditable, PuntoOrigen, parsearNumero } from "@/components/ui/CeldaEditable";

afterEach(cleanup);

// Un solo gesto de edición para Inspector, Tabla y rejilla temporal.

describe("CeldaEditable", () => {
  it("con doble clic abre el input, y Enter confirma con coma decimal", () => {
    const onCommit = vi.fn();
    render(
      <CeldaEditable valor={10} onCommit={onCommit} campo="PIB" disparo="dblclick">
        10
      </CeldaEditable>,
    );
    const boton = screen.getByLabelText("Editar PIB");
    fireEvent.click(boton);
    expect(screen.queryByLabelText("Nuevo valor de PIB")).toBeNull(); // el clic simple no abre
    fireEvent.doubleClick(boton);
    const input = screen.getByLabelText("Nuevo valor de PIB") as HTMLInputElement;
    expect(input.value).toBe("10");
    fireEvent.change(input, { target: { value: "12,5" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onCommit).toHaveBeenCalledWith(12.5);
    expect(screen.queryByLabelText("Nuevo valor de PIB")).toBeNull();
  });

  it("con clic simple (Inspector) también abre; Escape no confirma", () => {
    const onCommit = vi.fn();
    render(<CeldaEditable valor={3} onCommit={onCommit} campo="Censo">3</CeldaEditable>);
    fireEvent.click(screen.getByLabelText("Editar Censo"));
    const input = screen.getByLabelText("Nuevo valor de Censo");
    fireEvent.change(input, { target: { value: "99" } });
    fireEvent.keyDown(input, { key: "Escape" });
    expect(onCommit).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Editar Censo")).toBeTruthy();
  });

  it("el mismo valor, o un texto vacío o no numérico, no confirma", () => {
    const onCommit = vi.fn();
    render(<CeldaEditable valor={3} onCommit={onCommit} campo="X">3</CeldaEditable>);
    fireEvent.click(screen.getByLabelText("Editar X"));
    fireEvent.blur(screen.getByLabelText("Nuevo valor de X"));
    expect(onCommit).not.toHaveBeenCalled();
    fireEvent.click(screen.getByLabelText("Editar X"));
    fireEvent.change(screen.getByLabelText("Nuevo valor de X"), { target: { value: "abc" } });
    fireEvent.blur(screen.getByLabelText("Nuevo valor de X"));
    expect(onCommit).not.toHaveBeenCalled();
  });

  it("bloqueada: no abre y explica el motivo con un candado", () => {
    const onCommit = vi.fn();
    render(
      <CeldaEditable valor={3} onCommit={onCommit} campo="IPC" bloqueado="número índice" disparo="dblclick">
        3
      </CeldaEditable>,
    );
    const celda = screen.getByLabelText("IPC no editable");
    expect(celda.getAttribute("title")).toContain("número índice");
    fireEvent.doubleClick(celda);
    expect(screen.queryByLabelText("Nuevo valor de IPC")).toBeNull();
  });
});

describe("CeldaEditable · a quién va la edición", () => {
  it("confirma contra lo que había en foco al ABRIR, aunque el padre cambie de foco", () => {
    const madrid = vi.fn();
    const toledo = vi.fn();
    const { rerender } = render(
      <CeldaEditable valor={100} onCommit={madrid} campo="Censo">100</CeldaEditable>,
    );
    fireEvent.click(screen.getByLabelText("Editar Censo"));
    const input = screen.getByLabelText("Nuevo valor de Censo");
    fireEvent.change(input, { target: { value: "120" } });
    // El ratón pasa por otra ubicación: el Inspector re-renderiza con otro destino.
    rerender(<CeldaEditable valor={50} onCommit={toledo} campo="Censo">50</CeldaEditable>);
    fireEvent.blur(screen.getByLabelText("Nuevo valor de Censo"));
    expect(madrid).toHaveBeenCalledWith(120);
    expect(toledo).not.toHaveBeenCalled();
  });
});

// Un porcentaje se ve como «66,2 %» pero se guarda como 0,662. Editaba la fracción:
// quien veía 66,2 % y escribía 70 guardaba 70, que son 7000 %.
describe("CeldaEditable · porcentajes", () => {
  it("se abre con lo que se ve y confirma la fracción", () => {
    const onCommit = vi.fn();
    render(
      <CeldaEditable valor={0.662} onCommit={onCommit} campo="Participación" porcentaje>
        66,2 %
      </CeldaEditable>,
    );
    fireEvent.click(screen.getByLabelText("Editar Participación"));
    const input = screen.getByLabelText("Nuevo valor de Participación") as HTMLInputElement;
    expect(input.value).toBe("66,2");
    fireEvent.change(input, { target: { value: "70" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onCommit).toHaveBeenCalledWith(0.7);
  });

  it("los decimales escritos no arrastran ruido binario", () => {
    const onCommit = vi.fn();
    render(<CeldaEditable valor={0.5} onCommit={onCommit} campo="P" porcentaje>50,0 %</CeldaEditable>);
    fireEvent.click(screen.getByLabelText("Editar P"));
    fireEvent.change(screen.getByLabelText("Nuevo valor de P"), { target: { value: "55,1" } });
    fireEvent.blur(screen.getByLabelText("Nuevo valor de P"));
    expect(onCommit).toHaveBeenCalledWith(0.551); // 55.1 / 100 es 0.5509999999999999
  });

  it("abrir y salir sin tocar no guarda el redondeo de lo que se ve", () => {
    const onCommit = vi.fn();
    render(<CeldaEditable valor={0.66234} onCommit={onCommit} campo="P" porcentaje>66,2 %</CeldaEditable>);
    fireEvent.click(screen.getByLabelText("Editar P"));
    expect((screen.getByLabelText("Nuevo valor de P") as HTMLInputElement).value).toBe("66,2");
    fireEvent.blur(screen.getByLabelText("Nuevo valor de P"));
    expect(onCommit).not.toHaveBeenCalled();
  });

  it("sin la marca, el número se edita tal cual aunque sea menor que 1", () => {
    const onCommit = vi.fn();
    render(<CeldaEditable valor={0.5} onCommit={onCommit} campo="Tasa">0,5</CeldaEditable>);
    fireEvent.click(screen.getByLabelText("Editar Tasa"));
    const input = screen.getByLabelText("Nuevo valor de Tasa") as HTMLInputElement;
    expect(input.value).toBe("0,5");
    fireEvent.change(input, { target: { value: "70" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onCommit).toHaveBeenCalledWith(70);
  });
});

describe("parsearNumero", () => {
  it("el punto agrupa miles a la española", () => {
    expect(parsearNumero("35.000")).toBe(35000);
    expect(parsearNumero("1.234,5")).toBe(1234.5);
    expect(parsearNumero("1.234.567")).toBe(1234567);
    expect(parsearNumero("1 234 567")).toBe(1234567);
  });

  it("un único separador que no agrupa miles es el decimal, sea coma o punto", () => {
    expect(parsearNumero("0,5")).toBe(0.5);
    expect(parsearNumero("0.5")).toBe(0.5);
    expect(parsearNumero("1234.56")).toBe(1234.56);
    expect(parsearNumero("-12,5")).toBe(-12.5);
    expect(parsearNumero("1,234.5")).toBe(1234.5);
  });

  it("lo que no es un número no se guarda", () => {
    expect(parsearNumero("")).toBeNull();
    expect(parsearNumero("abc")).toBeNull();
    expect(parsearNumero("1.23.4")).toBeNull();
    expect(parsearNumero("12,5,3")).toBeNull();
  });
});

describe("PuntoOrigen", () => {
  it("no pinta nada para real y marca edit/derivada", () => {
    const { container, rerender } = render(<PuntoOrigen origen="real" />);
    expect(container.querySelector("[data-origen]")).toBeNull();
    rerender(<PuntoOrigen origen="edit" />);
    expect(container.querySelector("[data-origen='edit']")).toBeTruthy();
    rerender(<PuntoOrigen origen="derivada" />);
    expect(container.querySelector("[data-origen='derivada']")).toBeTruthy();
  });
});
