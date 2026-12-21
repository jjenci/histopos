import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { usePointerDrag } from "@/lib/hooks/usePointerDrag";

// Capturar el puntero en `pointerdown` hace que el navegador entregue el `click` al
// elemento que captura y no al botón que se pulsó (jsdom no reproduce ese desvío, así
// que aquí se fija la causa: CUÁNDO se captura). Con `umbral`, un gesto que no llega a
// moverse no captura nunca; uno que arrastra, sí.

const capturar = vi.fn();
const onMove = vi.fn();
const onEnd = vi.fn();

function Cinta({ umbral }: { umbral?: number }) {
  const drag = usePointerDrag({ onMove, onEnd, umbral });
  return (
    <div data-testid="cinta" onPointerDown={drag.onPointerDown}>
      <button type="button">2019</button>
    </div>
  );
}

beforeEach(() => {
  capturar.mockClear();
  onMove.mockClear();
  onEnd.mockClear();
  // jsdom no implementa la captura de puntero.
  HTMLElement.prototype.setPointerCapture = capturar;
});
afterEach(cleanup);

// El jsdom de este proyecto no trae `PointerEvent` (`fireEvent.pointerDown` cae a un
// `Event` pelado, sin botón ni coordenadas): un `MouseEvent` con su `pointerId`.
function puntero(tipo: string, en: Element, x = 0) {
  const ev = new MouseEvent(tipo, { bubbles: tipo !== "pointerleave", cancelable: true, button: 0, clientX: x, clientY: 0 });
  Object.defineProperty(ev, "pointerId", { value: 1 });
  fireEvent(en, ev);
}

describe("usePointerDrag", () => {
  it("sin umbral captura al pulsar (el tirador del cajón)", () => {
    render(<Cinta />);
    puntero("pointerdown", screen.getByTestId("cinta"), 10);
    expect(capturar).toHaveBeenCalledTimes(1);
  });

  it("con umbral, un clic sobre un botón hijo NO captura el puntero", () => {
    render(<Cinta umbral={4} />);
    const boton = screen.getByRole("button");
    puntero("pointerdown", boton, 10);
    puntero("pointermove", boton, 12);
    puntero("pointerup", boton, 12);
    expect(capturar).not.toHaveBeenCalled();
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it("con umbral, captura una vez en cuanto el gesto es un arrastre", () => {
    render(<Cinta umbral={4} />);
    const boton = screen.getByRole("button");
    puntero("pointerdown", boton, 10);
    puntero("pointermove", boton, 20);
    puntero("pointermove", boton, 40);
    expect(capturar).toHaveBeenCalledTimes(1);
    expect(onMove).toHaveBeenLastCalledWith(30, 0);
    puntero("pointerup", screen.getByTestId("cinta"));
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it("con umbral, salirse del elemento antes de cruzarlo también captura", () => {
    render(<Cinta umbral={4} />);
    const cinta = screen.getByTestId("cinta");
    puntero("pointerdown", cinta, 10);
    puntero("pointerleave", cinta);
    expect(capturar).toHaveBeenCalledTimes(1);
  });

  it("al soltar deja de escuchar: un movimiento posterior no cuenta", () => {
    render(<Cinta umbral={4} />);
    const cinta = screen.getByTestId("cinta");
    puntero("pointerdown", cinta, 10);
    puntero("pointerup", cinta);
    puntero("pointermove", cinta, 90);
    puntero("pointerleave", cinta);
    expect(onMove).not.toHaveBeenCalled();
    expect(capturar).not.toHaveBeenCalled();
  });
});
