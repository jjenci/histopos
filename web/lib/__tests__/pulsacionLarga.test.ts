import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { crearPulsacionLarga } from "@/lib/map/pulsacionLarga";

// La pulsación larga del mapa en táctil (§8), sin MapLibre: solo los puntos y el reloj.

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const crear = () => {
  const alDisparar = vi.fn();
  const p = crearPulsacionLarga<string>({ alDisparar, ahora: () => Date.now() });
  return { p, alDisparar };
};

describe("pulsación larga", () => {
  it("dispara a los 500 ms con el punto de partida y la carga, y marca la supresión", () => {
    const { p, alDisparar } = crear();
    expect(p.suprimeHasta()).toBe(-Infinity);
    p.empezar({ x: 10, y: 20 }, "28");
    vi.advanceTimersByTime(499);
    expect(alDisparar).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(alDisparar).toHaveBeenCalledWith({ x: 10, y: 20 }, "28");
    expect(p.suprimeHasta()).toBe(Date.now() + 1000);
  });

  it("no dispara si el dedo se levanta antes", () => {
    const { p, alDisparar } = crear();
    p.empezar({ x: 0, y: 0 }, "28");
    vi.advanceTimersByTime(300);
    p.terminar();
    vi.advanceTimersByTime(500);
    expect(alDisparar).not.toHaveBeenCalled();
  });

  it("un movimiento pequeño se tolera; uno mayor de 8 px lo cancela", () => {
    const { p, alDisparar } = crear();
    p.empezar({ x: 0, y: 0 }, "28");
    p.mover({ x: 3, y: 4 });
    vi.advanceTimersByTime(500);
    expect(alDisparar).toHaveBeenCalledTimes(1);
    p.empezar({ x: 0, y: 0 }, "08");
    p.mover({ x: 6, y: 8 });
    vi.advanceTimersByTime(500);
    expect(alDisparar).toHaveBeenCalledTimes(1);
  });

  it("un segundo dedo (pellizco) lo cancela, y con dos dedos no empieza", () => {
    const { p, alDisparar } = crear();
    p.empezar({ x: 0, y: 0 }, "28");
    p.mover({ x: 0, y: 0 }, 2);
    vi.advanceTimersByTime(500);
    expect(alDisparar).not.toHaveBeenCalled();
    p.empezar({ x: 0, y: 0 }, "28", 2);
    vi.advanceTimersByTime(500);
    expect(alDisparar).not.toHaveBeenCalled();
  });

  it("empezar otra vez sustituye a la anterior", () => {
    const { p, alDisparar } = crear();
    p.empezar({ x: 0, y: 0 }, "28");
    vi.advanceTimersByTime(300);
    p.empezar({ x: 50, y: 50 }, "08");
    vi.advanceTimersByTime(300);
    expect(alDisparar).not.toHaveBeenCalled();
    vi.advanceTimersByTime(200);
    expect(alDisparar).toHaveBeenCalledWith({ x: 50, y: 50 }, "08");
  });
});
