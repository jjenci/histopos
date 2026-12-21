import { describe, it, expect, vi, afterEach } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createRef } from "react";
import { Popover } from "@/components/ui/Popover";

// El disparador de un `Popover` conserva sus props y su ref, como el de `Tooltip` desde el
// PR 2. Antes, el `cloneElement` ponía encima el `onClick` del popover y su ref de referencia:
// el `onClick={(e) => e.stopPropagation()}` del ⓘ de la leyenda (`BotonFuenteDato`) nunca se
// ejecutaba y el clic seguía subiendo.

afterEach(cleanup);

describe("Popover · el disparador conserva lo suyo", () => {
  it("su onClick se encadena con el del popover: se ejecuta y el panel se abre", async () => {
    const onClick = vi.fn();
    render(
      <Popover content={() => <p>Panel</p>}>
        <button type="button" onClick={onClick}>
          Abrir
        </button>
      </Popover>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Abrir" }));
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(await screen.findByText("Panel")).toBeDefined();
  });

  it("un stopPropagation del disparador frena el clic antes del contenedor", async () => {
    const enContenedor = vi.fn();
    render(
      <div onClick={enContenedor}>
        <Popover content={() => <p>Panel</p>}>
          <button type="button" onClick={(e) => e.stopPropagation()}>
            ⓘ
          </button>
        </Popover>
      </div>,
    );
    fireEvent.click(screen.getByRole("button", { name: "ⓘ" }));
    expect(enContenedor).not.toHaveBeenCalled();
    expect(await screen.findByText("Panel")).toBeDefined();
  });

  it("su ref llega, de objeto o de callback", () => {
    const ref = createRef<HTMLButtonElement>();
    const cb = vi.fn();
    render(
      <>
        <Popover content={() => <p>Uno</p>}>
          <button type="button" ref={ref}>
            Uno
          </button>
        </Popover>
        <Popover content={() => <p>Dos</p>}>
          <button type="button" ref={cb}>
            Dos
          </button>
        </Popover>
      </>,
    );
    expect(ref.current).toBe(screen.getByRole("button", { name: "Uno" }));
    expect(cb).toHaveBeenCalledWith(screen.getByRole("button", { name: "Dos" }));
  });

  it("lo que declara el hijo manda; lo del rol lo pone el popover", () => {
    render(
      <Popover content={() => <p>Panel</p>}>
        <button type="button" aria-label="Fuentes" data-x="1">
          ⓘ
        </button>
      </Popover>,
    );
    const boton = screen.getByRole("button", { name: "Fuentes" });
    expect(boton.getAttribute("data-x")).toBe("1");
    expect(boton.getAttribute("aria-haspopup")).toBe("dialog");
    expect(boton.getAttribute("aria-expanded")).toBe("false");
  });
});
