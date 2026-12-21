import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useConfirm } from "@/components/ui/ConfirmDialog";

// El diálogo de confirmación pone el foco inicial en «Cancelar» (la acción segura), y
// aun así Enter confirmaba: el `keydown` global resolvía `true` antes de que el
// navegador activara el botón enfocado. Con un borrado detrás, eso es perder datos.

type Opciones = Parameters<ReturnType<typeof useConfirm>["confirm"]>[0];

const BORRAR: Opciones = { title: "¿Borrar el escenario?", danger: true, confirmLabel: "Borrar" };

/** Abre el diálogo con un botón, como lo hacen los paneles; `encadenar` abre un segundo
 *  diálogo en cuanto el primero se confirma (borrar y luego «¿también sus derivados?»). */
function Banco({
  onResuelto,
  encadenar,
}: {
  onResuelto: (ok: boolean) => void;
  encadenar?: (ok: boolean) => void;
}) {
  const { confirm, dialog } = useConfirm();
  const abrir = async () => {
    const ok = await confirm(BORRAR);
    onResuelto(ok);
    if (ok && encadenar) encadenar(await confirm({ title: "¿Borrar también los derivados?" }));
  };
  return (
    <>
      <button type="button" onClick={() => void abrir()}>
        Abrir
      </button>
      {dialog}
    </>
  );
}

async function abrir(props: Parameters<typeof Banco>[0]) {
  render(<Banco {...props} />);
  fireEvent.click(screen.getByRole("button", { name: "Abrir" }));
  const dialogo = await screen.findByRole("dialog");
  const cancelar = within(dialogo).getByRole("button", { name: "Cancelar" });
  await waitFor(() => expect(document.activeElement).toBe(cancelar));
  return { dialogo, cancelar, confirmar: within(dialogo).getByRole("button", { name: "Borrar" }) };
}

/** Enter como lo pulsa alguien en el navegador: `keydown` sobre el elemento con el foco
 *  y, si nadie lo cancela, la activación nativa (`click`) del botón que tenga el foco
 *  cuando llega la pulsación, ya vaciadas las microtareas en las que React pinta. jsdom
 *  no hace esa segunda mitad, y es justo la que destapa el doble disparo. Devuelve si
 *  el `keydown` siguió su curso (`false`: alguien llamó a `preventDefault`). */
async function pulsarEnter() {
  let sigue = true;
  await act(async () => {
    sigue = fireEvent.keyDown(document.activeElement ?? document.body, { key: "Enter" });
  });
  const activo = document.activeElement;
  if (sigue && activo instanceof HTMLButtonElement) {
    await act(async () => {
      fireEvent.click(activo);
    });
  }
  return sigue;
}

afterEach(cleanup);

describe("ConfirmDialog", () => {
  it("abre con el foco en Cancelar, la acción segura", async () => {
    const { cancelar } = await abrir({ onResuelto: vi.fn() });
    expect(document.activeElement).toBe(cancelar);
  });

  it("Enter con el foco en Cancelar cancela, y una sola vez", async () => {
    const onResuelto = vi.fn();
    await abrir({ onResuelto });

    await pulsarEnter();

    expect(onResuelto).toHaveBeenCalledTimes(1);
    expect(onResuelto).toHaveBeenCalledWith(false);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("Enter con el foco en Confirmar confirma, y el navegador no lo vuelve a activar", async () => {
    const onResuelto = vi.fn();
    const { confirmar } = await abrir({ onResuelto });
    act(() => confirmar.focus());

    // El `keydown` resuelve y se cancela: sin `preventDefault`, el navegador
    // dispararía además el `click` del botón y resolvería por segunda vez.
    expect(await pulsarEnter()).toBe(false);

    expect(onResuelto).toHaveBeenCalledTimes(1);
    expect(onResuelto).toHaveBeenCalledWith(true);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("Enter con el foco fuera de los botones confirma", async () => {
    const onResuelto = vi.fn();
    const { cancelar } = await abrir({ onResuelto });
    act(() => cancelar.blur());

    expect(await pulsarEnter()).toBe(false);

    expect(onResuelto).toHaveBeenCalledTimes(1);
    expect(onResuelto).toHaveBeenCalledWith(true);
  });

  it("Esc cancela", async () => {
    const onResuelto = vi.fn();
    const { confirmar } = await abrir({ onResuelto });
    act(() => confirmar.focus());

    await act(async () => {
      fireEvent.keyDown(confirmar, { key: "Escape" });
    });

    expect(onResuelto).toHaveBeenCalledTimes(1);
    expect(onResuelto).toHaveBeenCalledWith(false);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("el Enter que confirma no llega al diálogo siguiente", async () => {
    // Confirmar abre otro diálogo, con el foco en SU «Cancelar». Si el Enter que
    // confirmó el primero siguiera su curso, lo activaría y lo cerraría sin que nadie
    // lo hubiera leído.
    const onResuelto = vi.fn();
    const encadenar = vi.fn();
    const { confirmar } = await abrir({ onResuelto, encadenar });
    act(() => confirmar.focus());

    await pulsarEnter();

    expect(onResuelto).toHaveBeenCalledWith(true);
    expect(await screen.findByRole("dialog", { name: "¿Borrar también los derivados?" })).toBeTruthy();
    expect(encadenar).not.toHaveBeenCalled();
  });
});
