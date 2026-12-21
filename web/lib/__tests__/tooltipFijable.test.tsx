// Mecánica de la ficha de hover (estilo Victoria 3) y su render.
//
// Se prueba aquí y no en el navegador porque es puro comportamiento temporal
// (retardo de fijado, margen de gracia al salir) y con temporizadores falsos se
// verifica exacto, sin depender de lo rápido que mueva el ratón nadie.

import { act, fireEvent, render, screen } from "@testing-library/react";
import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useTooltipFijable } from "@/lib/hooks/useTooltipFijable";
import { GRACIA_CIERRE_MS, RETARDO_FIJADO_MS } from "@/lib/core/tooltip";
import MapTooltip from "@/components/map/MapTooltip";
import type { ContenidoFicha } from "@/lib/core/tooltip";

describe("useTooltipFijable", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("abre una ficha compacta que sigue al cursor", () => {
    const { result } = renderHook(() => useTooltipFijable());
    act(() => result.current.alHover("08", { x: 10, y: 20 }));
    expect(result.current.estado).toEqual({ codigo: "08", punto: { x: 10, y: 20 }, fijada: false });
    act(() => result.current.alHover("08", { x: 40, y: 50 }));
    expect(result.current.estado?.punto).toEqual({ x: 40, y: 50 });
  });

  it("se fija al mantener el cursor y entonces deja de seguirlo", () => {
    const { result } = renderHook(() => useTooltipFijable());
    act(() => result.current.alHover("08", { x: 10, y: 20 }));
    act(() => void vi.advanceTimersByTime(RETARDO_FIJADO_MS));
    expect(result.current.estado?.fijada).toBe(true);
    // Ya fijada, el movimiento del ratón no la mueve.
    act(() => result.current.alHover("08", { x: 300, y: 400 }));
    expect(result.current.estado?.punto).toEqual({ x: 10, y: 20 });
  });

  it("cambiar de ubicación reinicia la cuenta atrás", () => {
    const { result } = renderHook(() => useTooltipFijable());
    act(() => result.current.alHover("08", { x: 10, y: 20 }));
    act(() => void vi.advanceTimersByTime(RETARDO_FIJADO_MS - 50));
    act(() => result.current.alHover("28", { x: 60, y: 70 }));
    expect(result.current.estado).toMatchObject({ codigo: "28", fijada: false });
    // El temporizador viejo no puede fijar la ficha nueva antes de tiempo.
    act(() => void vi.advanceTimersByTime(60));
    expect(result.current.estado?.fijada).toBe(false);
    act(() => void vi.advanceTimersByTime(RETARDO_FIJADO_MS));
    expect(result.current.estado?.fijada).toBe(true);
  });

  it("la ficha compacta se va con el cursor; la fijada espera a que llegues a ella", () => {
    const { result } = renderHook(() => useTooltipFijable());
    act(() => result.current.alHover("08", { x: 10, y: 20 }));
    act(() => result.current.alHover(null));
    expect(result.current.estado).toBeNull();

    act(() => result.current.alHover("08", { x: 10, y: 20 }));
    act(() => void vi.advanceTimersByTime(RETARDO_FIJADO_MS));
    act(() => result.current.alHover(null));
    expect(result.current.estado?.fijada).toBe(true); // sigue viva durante la gracia
    act(() => void vi.advanceTimersByTime(GRACIA_CIERRE_MS));
    expect(result.current.estado).toBeNull();
  });

  it("entrar en la ficha cancela el cierre; salir de ella la cierra", () => {
    const { result } = renderHook(() => useTooltipFijable());
    act(() => result.current.alHover("08", { x: 10, y: 20 }));
    act(() => void vi.advanceTimersByTime(RETARDO_FIJADO_MS));
    act(() => result.current.alHover(null));
    act(() => result.current.alEntrarEnFicha());
    act(() => void vi.advanceTimersByTime(GRACIA_CIERRE_MS * 4));
    expect(result.current.estado?.fijada).toBe(true);
    act(() => result.current.alSalirDeFicha());
    expect(result.current.estado).toBeNull();
  });

  it("Esc cierra la ficha fijada", () => {
    const { result } = renderHook(() => useTooltipFijable());
    act(() => result.current.alHover("08", { x: 10, y: 20 }));
    act(() => void vi.advanceTimersByTime(RETARDO_FIJADO_MS));
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    });
    expect(result.current.estado).toBeNull();
  });

  it("con el interruptor apagado no abre nada, y cierra lo abierto", () => {
    const { result, rerender } = renderHook(({ activo }) => useTooltipFijable({ activo }), {
      initialProps: { activo: true },
    });
    act(() => result.current.alHover("08", { x: 10, y: 20 }));
    expect(result.current.estado).not.toBeNull();
    rerender({ activo: false });
    expect(result.current.estado).toBeNull();
    act(() => result.current.alHover("28", { x: 1, y: 1 }));
    expect(result.current.estado).toBeNull();
  });
});

const CONTENIDO: ContenidoFicha = {
  titulo: "Barcelona",
  subtitulo: "Provincia · 08",
  filas: [{ label: "Población", valor: "5.700.000", destacada: true }],
  extra: [{ label: "PP", valor: "40,0 %" }],
  aviso: "Valor reconstruido: agregado desde 3 de 4 provincias",
};

describe("MapTooltip", () => {
  it("compacta: sin detalle y transparente al ratón (no se come el hover del mapa)", () => {
    render(
      <MapTooltip
        contenido={CONTENIDO}
        punto={{ x: 10, y: 10 }}
        fijada={false}
        onEnter={() => {}}
        onLeave={() => {}}
        onClose={() => {}}
      />,
    );
    expect(screen.getByText("Barcelona")).toBeDefined();
    expect(screen.getByText("5.700.000")).toBeDefined();
    expect(screen.queryByText("Detalle")).toBeNull();
    expect(screen.getByTestId("map-tooltip").className).toContain("pointer-events-none");
  });

  it("fijada: despliega el detalle, se puede cerrar y recibe el ratón", () => {
    const onClose = vi.fn();
    render(
      <MapTooltip
        contenido={CONTENIDO}
        punto={{ x: 10, y: 10 }}
        fijada
        onEnter={() => {}}
        onLeave={() => {}}
        onClose={onClose}
      />,
    );
    expect(screen.getByText("Detalle")).toBeDefined();
    expect(screen.getByText("PP")).toBeDefined();
    expect(screen.getByText(/reconstruido/i)).toBeDefined();
    expect(screen.getByTestId("map-tooltip").className).toContain("pointer-events-auto");
    fireEvent.click(screen.getByLabelText("Cerrar la ficha"));
    expect(onClose).toHaveBeenCalled();
  });
});
