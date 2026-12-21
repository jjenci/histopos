import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, act } from "@testing-library/react";
import { es } from "@/lib/i18n/es";
import { ocultoA, simularAncho } from "./anchoSimulado";

// Regla 4 del responsive (§8): por debajo de 1024 px no hay edición; en su lugar, el aviso
// con el enlace copiable.

const avisar = vi.fn();
vi.mock("@/lib/store/toastSlice", () => ({ avisar: (a: unknown) => avisar(a) }));

import { SoloEscritorio } from "@/components/ui/SoloEscritorio";

// Solo el portapapeles: sustituir `navigator` entero deja sin `userAgent` al tooltip del botón.
const conPortapapeles = (writeText: () => Promise<void>) =>
  Object.defineProperty(window.navigator, "clipboard", { value: { writeText }, configurable: true });

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  avisar.mockClear();
});

describe("SoloEscritorio", () => {
  it("a 390 no monta los hijos y enseña el aviso; copiar lleva la URL al portapapeles y avisa", async () => {
    simularAncho(390);
    const writeText = vi.fn(async () => {});
    conPortapapeles(writeText);
    render(
      <SoloEscritorio>
        <p>editor</p>
      </SoloEscritorio>,
    );
    expect(screen.queryByText("editor")).toBeNull();
    expect(screen.getByText(es.soloEscritorio.titulo)).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: es.soloEscritorio.copiarEnlace }));
    });
    expect(writeText).toHaveBeenCalledWith(window.location.href);
    expect(avisar).toHaveBeenCalledWith(expect.objectContaining({ tono: "ok", mensaje: es.compartir.copiado }));
  });

  it("si no se puede copiar, deja el enlace en un campo seleccionable y lo dice", async () => {
    simularAncho(390);
    conPortapapeles(vi.fn(async () => {
      throw new Error("no");
    }));
    render(
      <SoloEscritorio>
        <p>editor</p>
      </SoloEscritorio>,
    );
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: es.soloEscritorio.copiarEnlace }));
    });
    expect(screen.getByRole("alert").textContent).toBe(es.compartir.falloCopiar);
    expect((screen.getByRole("textbox", { name: es.soloEscritorio.enlace }) as HTMLInputElement).value).toBe(
      window.location.href,
    );
  });

  it("a 1280 monta los hijos y el CSS esconde el aviso", () => {
    simularAncho(1280);
    render(
      <SoloEscritorio>
        <p>editor</p>
      </SoloEscritorio>,
    );
    expect(screen.getByText("editor")).toBeTruthy();
    const aviso = screen.getByText(es.soloEscritorio.titulo);
    expect(ocultoA(aviso, 1280)).toBe(true);
    expect(ocultoA(aviso, 900)).toBe(false);
  });
});
