import { describe, it, expect, vi, afterEach } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createRef } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Popover } from "@/components/ui/Popover";

// «Deshabilitado con motivo» (D6). Un `disabled` nativo no recibe foco ni ratón: el
// motivo no se podía leer. Con `motivoDeshabilitado` el botón sigue enfocable, el motivo
// es su descripción accesible y su tooltip, y no hace nada se pulse como se pulse.

afterEach(cleanup);

const MOTIVO = "Primer año con dato";

describe("Button con motivoDeshabilitado", () => {
  it("es enfocable, aria-disabled y expone el motivo como descripción (no en el nombre)", () => {
    render(<Button motivoDeshabilitado={MOTIVO}>Exportar</Button>);
    const boton = screen.getByRole("button", { name: "Exportar", description: MOTIVO });
    expect(boton.getAttribute("aria-disabled")).toBe("true");
    expect(boton.hasAttribute("disabled")).toBe(false);
    act(() => boton.focus());
    expect(document.activeElement).toBe(boton);
  });

  it("no dispara onClick con clic, ni con Enter ni Espacio, ni avisa al padre", () => {
    const onClick = vi.fn();
    const onKeyDown = vi.fn();
    const enPadre = vi.fn();
    render(
      <div onClick={enPadre}>
        <Button motivoDeshabilitado={MOTIVO} onClick={onClick} onKeyDown={onKeyDown}>
          Exportar
        </Button>
      </div>,
    );
    const boton = screen.getByRole("button", { name: "Exportar" });
    fireEvent.click(boton);
    // Enter y Espacio: el navegador fabricaría un `click`; aquí se cancelan antes.
    expect(fireEvent.keyDown(boton, { key: "Enter" })).toBe(false);
    expect(fireEvent.keyDown(boton, { key: " " })).toBe(false);
    expect(onClick).not.toHaveBeenCalled();
    expect(enPadre).not.toHaveBeenCalled();
    expect(onKeyDown).not.toHaveBeenCalled();
    // Las demás teclas siguen su curso (flechas de una barra, Escape de un diálogo).
    fireEvent.keyDown(boton, { key: "ArrowRight" });
    expect(onKeyDown).toHaveBeenCalledTimes(1);
  });

  it("un type=submit con motivo no envía su formulario", () => {
    const onSubmit = vi.fn((e: { preventDefault: () => void }) => e.preventDefault());
    render(
      <form onSubmit={onSubmit}>
        <Button type="submit" motivoDeshabilitado="Faltan 2 campos obligatorios">
          Guardar
        </Button>
      </form>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("enseña el motivo en un tooltip al llegar con el teclado", async () => {
    render(<Button motivoDeshabilitado={MOTIVO}>Exportar</Button>);
    expect(screen.queryByRole("tooltip")).toBeNull();
    act(() => screen.getByRole("button", { name: "Exportar" }).focus());
    expect((await screen.findByRole("tooltip")).textContent).toBe(MOTIVO);
    // El motivo sigue siendo LA descripción: el tooltip no la sustituye por la suya.
    expect(screen.getByRole("button", { name: "Exportar", description: MOTIVO })).toBeTruthy();
  });

  it("sin motivo, `disabled` sigue funcionando como siempre", () => {
    const onClick = vi.fn();
    render(
      <Button disabled onClick={onClick}>
        Exportar
      </Button>,
    );
    const boton = screen.getByRole("button", { name: "Exportar" }) as HTMLButtonElement;
    expect(boton.disabled).toBe(true);
    expect(boton.hasAttribute("aria-disabled")).toBe(false);
    expect(boton.hasAttribute("aria-describedby")).toBe(false);
    fireEvent.click(boton);
    expect(onClick).not.toHaveBeenCalled();
  });

  it("al quitar el motivo vuelve a responder, sin remontarse (conserva el foco)", () => {
    const onClick = vi.fn();
    const { rerender } = render(
      <Button motivoDeshabilitado={MOTIVO} onClick={onClick}>
        Exportar
      </Button>,
    );
    const boton = screen.getByRole("button", { name: "Exportar" });
    act(() => boton.focus());
    rerender(<Button onClick={onClick}>Exportar</Button>);
    expect(screen.getByRole("button", { name: "Exportar" })).toBe(boton);
    expect(document.activeElement).toBe(boton);
    expect(boton.hasAttribute("aria-disabled")).toBe(false);
    fireEvent.click(boton);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("el motivo se suma a un aria-describedby propio, no lo pisa", () => {
    render(
      <>
        <p id="ayuda">Ayuda</p>
        <Button aria-describedby="ayuda" motivoDeshabilitado={MOTIVO}>
          Exportar
        </Button>
      </>,
    );
    expect(screen.getByRole("button", { name: "Exportar", description: `Ayuda ${MOTIVO}` })).toBeTruthy();
  });
});

describe("IconButton con motivoDeshabilitado", () => {
  it("mantiene la etiqueta como nombre, el motivo como descripción y no hace nada", () => {
    const onClick = vi.fn();
    render(<IconButton label="Año siguiente" icon={<span />} motivoDeshabilitado={MOTIVO} onClick={onClick} />);
    const boton = screen.getByRole("button", { name: "Año siguiente", description: MOTIVO });
    expect(boton.getAttribute("aria-disabled")).toBe("true");
    expect(boton.hasAttribute("disabled")).toBe(false);
    fireEvent.click(boton);
    expect(fireEvent.keyDown(boton, { key: "Enter" })).toBe(false);
    expect(onClick).not.toHaveBeenCalled();
  });

  it("el tooltip lleva etiqueta y motivo, aunque el tooltip esté apagado", async () => {
    render(<IconButton label="Exportar" tooltip={false} icon={<span />} motivoDeshabilitado={MOTIVO} />);
    act(() => screen.getByRole("button", { name: "Exportar" }).focus());
    const tooltip = await screen.findByRole("tooltip");
    expect(tooltip.textContent).toContain("Exportar");
    expect(tooltip.textContent).toContain(MOTIVO);
  });
});

// La trampa medida en una entrega anterior: el `cloneElement` de `Tooltip` PISABA la ref
// que el padre pasa al hijo, y el panel de un `Popover` cuyo disparador era un
// `IconButton` aparecía en la esquina superior izquierda. Ahora `Tooltip` fusiona refs.
describe("refs a través del Tooltip", () => {
  it("Button con motivo (envuelto en Tooltip) entrega su ref", () => {
    const ref = createRef<HTMLButtonElement>();
    render(
      <Button ref={ref} motivoDeshabilitado={MOTIVO}>
        Exportar
      </Button>,
    );
    expect(ref.current).toBe(screen.getByRole("button", { name: "Exportar" }));
  });

  it("IconButton con tooltip entrega su ref (antes llegaba null)", () => {
    const ref = createRef<HTMLButtonElement>();
    const cb = vi.fn();
    render(
      <>
        <IconButton ref={ref} label="Uno" icon={<span />} />
        <IconButton ref={cb} label="Dos" icon={<span />} motivoDeshabilitado={MOTIVO} />
      </>,
    );
    expect(ref.current).toBe(screen.getByRole("button", { name: "Uno" }));
    expect(cb).toHaveBeenCalledWith(screen.getByRole("button", { name: "Dos" }));
  });

  it("un Popover con un IconButton con tooltip como disparador se coloca respecto a él", async () => {
    render(
      <Popover content={() => <p>Panel</p>}>
        <IconButton label="Abrir" icon={<span />} />
      </Popover>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Abrir" }));
    const panel = (await screen.findByText("Panel")).parentElement as HTMLElement;
    // Sin referencia, `useFloating` no calcula nada y el panel se queda en (0, 0): la
    // esquina superior izquierda. Con ella, el `offset(6)` lo separa del botón.
    await waitFor(() => expect(panel.style.transform).not.toBe("translate(0px, 0px)"));
    expect(panel.style.transform).toMatch(/^translate\(/);
  });

  it("los manejadores del hijo y los del Tooltip se encadenan, no se pisan", () => {
    const onFocus = vi.fn();
    const onKeyDown = vi.fn();
    render(<IconButton label="Uno" icon={<span />} onFocus={onFocus} onKeyDown={onKeyDown} />);
    const boton = screen.getByRole("button", { name: "Uno" });
    act(() => boton.focus());
    fireEvent.keyDown(boton, { key: "a" });
    expect(onFocus).toHaveBeenCalledTimes(1);
    expect(onKeyDown).toHaveBeenCalledTimes(1);
  });
});
