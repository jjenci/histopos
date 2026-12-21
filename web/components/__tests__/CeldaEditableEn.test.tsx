import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import "@/lib/i18n/en/registro";
import { LocaleProvider } from "@/lib/i18n/navegacion";
import { CeldaEditable } from "@/components/ui/CeldaEditable";

afterEach(cleanup);

function abrir(valor: number, onCommit: (v: number) => void, porcentaje = false) {
  render(
    <LocaleProvider locale="en">
      <CeldaEditable valor={valor} onCommit={onCommit} campo="GDP" porcentaje={porcentaje}>
        {String(valor)}
      </CeldaEditable>
    </LocaleProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Edit GDP" }));
  return screen.getByRole("textbox", { name: "New value for GDP" }) as HTMLInputElement;
}

describe("CeldaEditable en inglés", () => {
  it("abre con el punto decimal y sin miles", () => {
    expect(abrir(1234.5, vi.fn()).value).toBe("1234.5");
  });

  it("lee «1,234» como miles, al revés que en español", () => {
    const onCommit = vi.fn();
    const input = abrir(5, onCommit);
    fireEvent.change(input, { target: { value: "1,234" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onCommit).toHaveBeenCalledWith(1234);
  });

  it("un porcentaje se abre con su punto y salir sin tocarlo no guarda nada", () => {
    const onCommit = vi.fn();
    const input = abrir(0.66234, onCommit, true);
    expect(input.value).toBe("66.2");
    fireEvent.blur(input);
    expect(onCommit).not.toHaveBeenCalled();
  });
});
