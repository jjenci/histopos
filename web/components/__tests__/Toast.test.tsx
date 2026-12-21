import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, cleanup, fireEvent, act, within } from "@testing-library/react";
import { ToastViewport } from "@/components/ui/Toast";
import {
  DURACION_AVISO_MS,
  MAX_AVISOS,
  avisar,
  cerrarAviso,
  useToastStore,
} from "@/lib/store/toastSlice";
import { es } from "@/lib/i18n/es";

const region = () => screen.getByRole("region", { name: es.toast.region });
const textos = () => Array.from(region().querySelectorAll("[data-aviso]")).map((n) => n.textContent);
const aviso = (texto: string) => screen.getByText(texto).closest("[data-aviso]") as HTMLElement;
const pasar = (ms: number) =>
  act(() => {
    vi.advanceTimersByTime(ms);
  });
const publicar = (...args: Parameters<typeof avisar>) => {
  let id = "";
  act(() => {
    id = avisar(...args);
  });
  return id;
};

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  useToastStore.getState().limpiarAvisos();
  vi.useRealTimers();
});

describe("ToastViewport: la región", () => {
  it("hay UNA región polite, presente aunque no haya avisos", () => {
    render(<ToastViewport />);
    expect(region().getAttribute("aria-live")).toBe("polite");
    expect(region().children).toHaveLength(0);
    expect(document.querySelectorAll("[aria-live]")).toHaveLength(1);
  });

  it("el error que provoca el usuario es role=alert; el resto, no", () => {
    render(<ToastViewport />);
    publicar({ tono: "ok", mensaje: "Guardado como v3" });
    publicar({ tono: "error", mensaje: "El job falló en segundo plano" });
    publicar({ tono: "error", alerta: true, mensaje: "No se pudo guardar" });
    const alertas = screen.getAllByRole("alert");
    expect(alertas).toHaveLength(1);
    expect(alertas[0].textContent).toContain("No se pudo guardar");
    // Los tres van dentro de la misma región.
    expect(within(region()).getByText("Guardado como v3")).toBeTruthy();
    expect(within(region()).getByText("El job falló en segundo plano")).toBeTruthy();
  });

  it("× cierra el aviso", () => {
    render(<ToastViewport />);
    publicar({ tono: "info", mensaje: "Hola" });
    fireEvent.click(within(aviso("Hola")).getByRole("button", { name: es.toast.cerrar }));
    expect(screen.queryByText("Hola")).toBeNull();
  });
});

describe("ToastViewport: la cola", () => {
  it(`como mucho ${MAX_AVISOS}: sale el más viejo, y el más reciente va al final`, () => {
    render(<ToastViewport />);
    for (const m of ["uno", "dos", "tres", "cuatro"]) publicar({ tono: "info", mensaje: m });
    expect(textos()).toEqual(["dos", "tres", "cuatro"]);
  });

  it("un error no lo echa uno que caduca solo: sale antes el que se iba a ir de todas formas", () => {
    render(<ToastViewport />);
    publicar({ tono: "error", alerta: true, mensaje: "fallo" });
    for (const m of ["uno", "dos", "tres"]) publicar({ tono: "ok", mensaje: m });
    expect(textos()).toEqual(["fallo", "dos", "tres"]);
  });

  it("si todos son fijos, sale el más viejo (nunca el recién llegado)", () => {
    render(<ToastViewport />);
    for (const m of ["e1", "e2", "e3", "e4"]) publicar({ tono: "error", mensaje: m });
    expect(textos()).toEqual(["e2", "e3", "e4"]);
  });

  it("el mismo id sustituye en vez de apilar, y la cuenta atrás vuelve a empezar", () => {
    render(<ToastViewport />);
    publicar({ id: "copiado", tono: "ok", mensaje: "Enlace copiado" });
    pasar(DURACION_AVISO_MS - 1000);
    publicar({ id: "copiado", tono: "ok", mensaje: "Enlace copiado" });
    expect(textos()).toEqual(["Enlace copiado"]);
    pasar(DURACION_AVISO_MS - 1000);
    expect(screen.queryByText("Enlace copiado")).not.toBeNull();
    pasar(1000);
    expect(screen.queryByText("Enlace copiado")).toBeNull();
  });

  it("cerrarAviso por id lo quita desde fuera de React", () => {
    render(<ToastViewport />);
    const id = publicar({ tono: "error", mensaje: "fallo" });
    act(() => cerrarAviso(id));
    expect(screen.queryByText("fallo")).toBeNull();
  });
});

describe("ToastViewport: caducidad", () => {
  it(`desaparece solo a los ${DURACION_AVISO_MS / 1000} s`, () => {
    render(<ToastViewport />);
    publicar({ tono: "ok", mensaje: "Guardado como v3" });
    pasar(DURACION_AVISO_MS - 1);
    expect(screen.queryByText("Guardado como v3")).not.toBeNull();
    pasar(1);
    expect(screen.queryByText("Guardado como v3")).toBeNull();
  });

  it("duracionMs alarga (o acorta) lo que dura uno: el «Deshacer» de Admin pide 10 s", () => {
    render(<ToastViewport />);
    publicar({ tono: "ok", mensaje: "«PP» guardado", duracionMs: 10_000 });
    pasar(DURACION_AVISO_MS);
    expect(screen.queryByText("«PP» guardado")).not.toBeNull();
    pasar(10_000 - DURACION_AVISO_MS - 1);
    expect(screen.queryByText("«PP» guardado")).not.toBeNull();
    pasar(1);
    expect(screen.queryByText("«PP» guardado")).toBeNull();
  });

  it("el de error no caduca, y el persistente tampoco", () => {
    render(<ToastViewport />);
    publicar({ tono: "error", mensaje: "No se pudo guardar" });
    publicar({ tono: "ok", persistente: true, mensaje: "Job terminado" });
    pasar(10 * DURACION_AVISO_MS);
    expect(screen.queryByText("No se pudo guardar")).not.toBeNull();
    expect(screen.queryByText("Job terminado")).not.toBeNull();
  });

  it("con el ratón encima no caduca; al salir sigue con lo que le quedaba", () => {
    render(<ToastViewport />);
    publicar({ tono: "info", mensaje: "Hola" });
    pasar(2000);
    fireEvent.mouseEnter(aviso("Hola"));
    pasar(10 * DURACION_AVISO_MS);
    expect(screen.queryByText("Hola")).not.toBeNull();
    fireEvent.mouseLeave(aviso("Hola"));
    pasar(DURACION_AVISO_MS - 2000 - 1);
    expect(screen.queryByText("Hola")).not.toBeNull();
    pasar(1);
    expect(screen.queryByText("Hola")).toBeNull();
  });

  it("con el foco dentro no caduca; al salir, sí", () => {
    render(
      <>
        <button>fuera</button>
        <ToastViewport />
      </>,
    );
    publicar({ tono: "info", mensaje: "Hola" });
    act(() => within(aviso("Hola")).getByRole("button", { name: es.toast.cerrar }).focus());
    pasar(10 * DURACION_AVISO_MS);
    expect(screen.queryByText("Hola")).not.toBeNull();
    act(() => screen.getByRole("button", { name: "fuera" }).focus());
    pasar(DURACION_AVISO_MS);
    expect(screen.queryByText("Hola")).toBeNull();
  });
});

describe("ToastViewport: acción", () => {
  it("la acción se ejecuta y el aviso se cierra", () => {
    render(<ToastViewport />);
    const reintentar = vi.fn();
    publicar({
      tono: "error",
      alerta: true,
      mensaje: "No se pudo guardar",
      accion: { etiqueta: es.toast.reintentar, alPulsar: reintentar },
    });
    fireEvent.click(screen.getByRole("button", { name: es.toast.reintentar }));
    expect(reintentar).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("No se pudo guardar")).toBeNull();
  });
});

describe("ToastViewport: teclado", () => {
  it("F8 lleva el foco al aviso más reciente; Esc lo cierra y devuelve el foco", () => {
    render(
      <>
        <input aria-label="campo" />
        <ToastViewport />
      </>,
    );
    const campo = screen.getByRole("textbox", { name: "campo" });
    act(() => campo.focus());
    publicar({ tono: "info", mensaje: "viejo" });
    publicar({ tono: "info", mensaje: "nuevo" });

    fireEvent.keyDown(window, { key: "F8" });
    expect(document.activeElement).toBe(aviso("nuevo"));

    // Con el foco dentro no caduca.
    pasar(10 * DURACION_AVISO_MS);
    expect(screen.queryByText("nuevo")).not.toBeNull();

    fireEvent.keyDown(aviso("nuevo"), { key: "Escape" });
    expect(screen.queryByText("nuevo")).toBeNull();
    expect(document.activeElement).toBe(campo);
  });

  it("F8 sin avisos no hace nada", () => {
    render(
      <>
        <input aria-label="campo" />
        <ToastViewport />
      </>,
    );
    const campo = screen.getByRole("textbox", { name: "campo" });
    act(() => campo.focus());
    fireEvent.keyDown(window, { key: "F8" });
    expect(document.activeElement).toBe(campo);
  });
});
