import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { useAppStore } from "@/lib/store";
import { es } from "@/lib/i18n/es";
import { ocultoA, simularAncho } from "./anchoSimulado";

// La hoja de datos por debajo de `lg` (§8): las asas ⌃ ⌄ de la cabecera del panel recorren
// mapa → dividida → datos, y en «solo mapa» queda la tira de pestañas (`AsaPanel`) que
// devuelve el panel. Los paneles de verdad se sustituyen: aquí importan la tira y las asas.

vi.mock("@/components/panels/registry", async (original) => {
  const m = await original<typeof import("@/components/panels/registry")>();
  return {
    ...m,
    PANEL_REGISTRY: Object.fromEntries(
      Object.entries(m.PANEL_REGISTRY).map(([id, meta]) => [id, { ...meta, render: () => <p>contenido de {id}</p> }]),
    ),
  };
});

import PanelDatos from "@/components/workbench/PanelDatos";
import AsaPanel from "@/components/workbench/AsaPanel";

const T = es.lienzo.panel;
const vista = () => useAppStore.getState().wbVista;

beforeEach(() => {
  if (typeof globalThis.ResizeObserver === "undefined") {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
  }
  useAppStore.setState({ wbVista: "dividida", wbPanelTab: "inspector" });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("PanelDatos · asas de la hoja", () => {
  it("en la dividida, ⌃ amplía a «solo datos» y ⌄ pliega a «solo mapa»", () => {
    simularAncho(390);
    render(<PanelDatos />);
    expect(screen.queryByRole("button", { name: T.reducir })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: T.ampliar }));
    expect(vista()).toBe("datos");
    cleanup();
    render(<PanelDatos />);
    expect(screen.queryByRole("button", { name: T.ampliar })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: T.reducir }));
    expect(vista()).toBe("dividida");
    cleanup();
    render(<PanelDatos />);
    fireEvent.click(screen.getByRole("button", { name: T.plegar }));
    expect(vista()).toBe("mapa");
  });

  it("las asas no existen en escritorio; la tira mide 44 px en móvil", () => {
    render(<PanelDatos />);
    const asa = screen.getByRole("button", { name: T.ampliar });
    expect(ocultoA(asa, 1280)).toBe(true);
    expect(ocultoA(asa, 900)).toBe(false);
    const tira = screen.getByRole("group", { name: "Ubicación" }).parentElement!;
    expect(tira.className).toContain("max-sm:h-11");
    expect(screen.getByRole("button", { name: /Inspector/ }).className).toContain("max-sm:h-11");
  });
});

describe("AsaPanel · la tira plegada en «solo mapa»", () => {
  it("tocar una pestaña la pide y devuelve la vista dividida", () => {
    useAppStore.setState({ wbVista: "mapa" });
    render(<AsaPanel />);
    const asa = screen.getByRole("group", { name: T.pestanasPlegadas });
    expect(ocultoA(asa, 1280)).toBe(true);
    expect(ocultoA(asa, 390)).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: /Tabla/ }));
    expect(useAppStore.getState().wbPanelTab).toBe("tabla");
    expect(vista()).toBe("dividida");
  });

  it("el ⌃ del asa abre el panel en la pestaña que tenía", () => {
    useAppStore.setState({ wbVista: "mapa", wbPanelTab: "series" });
    render(<AsaPanel />);
    fireEvent.click(screen.getByRole("button", { name: T.ampliar }));
    expect(useAppStore.getState().wbPanelTab).toBe("series");
    expect(vista()).toBe("dividida");
  });
});
