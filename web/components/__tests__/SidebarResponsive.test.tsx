import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { act, render, screen, cleanup, fireEvent } from "@testing-library/react";
import { useAppStore } from "@/lib/store";
import { simularAncho } from "./anchoSimulado";

// El sidebar en el responsive (§8): por debajo de `md` no se monta; por debajo de `lg`
// abrir una sección pliega el panel de datos (vista «mapa») y cerrarla lo devuelve; en
// `lg` y por encima caben las dos cosas y no se toca la vista. Los paneles de verdad se
// sustituyen: aquí importa el rail.

// El registro de verdad (nombres, iconos, dominios) con el contenido de cada sección
// sustituido por una marca: lo que se prueba es el rail.
vi.mock("@/components/panels/registry", async (original) => {
  const m = await original<typeof import("@/components/panels/registry")>();
  return {
    ...m,
    PANEL_REGISTRY: Object.fromEntries(
      Object.entries(m.PANEL_REGISTRY).map(([id, meta]) => [id, { ...meta, render: () => <p>contenido de {id}</p> }]),
    ),
  };
});

import Sidebar from "@/components/workbench/Sidebar";
import { abrirSeccion } from "@/components/workbench/seccionYPanel";

const DATOS = "Datos activos";
const rail = (nombre: string) => screen.getByRole("button", { name: nombre });
const estado = () => {
  const s = useAppStore.getState();
  return { seccion: s.wbSeccion, vista: s.wbVista };
};

beforeEach(() => {
  // Lo que pudiera recordar el pliegue de otra prueba se olvida al cerrar.
  abrirSeccion(null);
  useAppStore.setState({ wbSeccion: null, wbVista: "dividida" });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Sidebar: por debajo de lg, abrir una sección pliega el panel", () => {
  it("a 900 px (tablet) abre la sección en «solo mapa» y al cerrarla vuelve la vista que había", () => {
    simularAncho(900);
    render(<Sidebar />);
    fireEvent.click(rail(DATOS));
    expect(estado()).toEqual({ seccion: "datos", vista: "mapa" });
    expect(screen.getByText("contenido de datos")).toBeTruthy();

    // Cambiar de sección no despliega nada.
    fireEvent.click(rail("Consultas"));
    expect(estado()).toEqual({ seccion: "query", vista: "mapa" });

    // ⟨ (plegar) la cierra y el panel vuelve.
    fireEvent.click(screen.getByRole("button", { name: "Plegar sidebar" }));
    expect(estado()).toEqual({ seccion: null, vista: "dividida" });
  });

  it("también desde «solo datos»: vuelve a «solo datos»", () => {
    simularAncho(900);
    useAppStore.setState({ wbVista: "datos" });
    render(<Sidebar />);
    fireEvent.click(rail(DATOS));
    expect(estado().vista).toBe("mapa");
    fireEvent.click(rail(DATOS));
    expect(estado()).toEqual({ seccion: null, vista: "datos" });
  });

  it("si el usuario pide el panel con la sección abierta, cerrarla no le cambia la vista", () => {
    simularAncho(900);
    render(<Sidebar />);
    fireEvent.click(rail(DATOS));
    act(() => useAppStore.getState().setWbVista("datos"));
    fireEvent.click(rail(DATOS));
    expect(estado()).toEqual({ seccion: null, vista: "datos" });
  });

  it("en «solo mapa» no hay nada que plegar ni que devolver", () => {
    simularAncho(900);
    useAppStore.setState({ wbVista: "mapa" });
    render(<Sidebar />);
    fireEvent.click(rail(DATOS));
    fireEvent.click(rail(DATOS));
    expect(estado()).toEqual({ seccion: null, vista: "mapa" });
  });

  it("a 1024 px y más caben sección, mapa y panel: la vista no se toca", () => {
    for (const ancho of [1024, 1440]) {
      simularAncho(ancho);
      const { unmount } = render(<Sidebar />);
      fireEvent.click(rail(DATOS));
      expect(estado()).toEqual({ seccion: "datos", vista: "dividida" });
      fireEvent.click(rail(DATOS));
      expect(estado()).toEqual({ seccion: null, vista: "dividida" });
      unmount();
    }
  });

  it("la sección abierta en escritorio no pliega nada al encoger; la siguiente que se abre, sí", () => {
    simularAncho(1440);
    render(<Sidebar />);
    fireEvent.click(rail(DATOS));
    expect(estado().vista).toBe("dividida");
    simularAncho(900);
    fireEvent.click(rail("Consultas"));
    expect(estado()).toEqual({ seccion: "query", vista: "mapa" });
    fireEvent.click(rail("Consultas"));
    expect(estado()).toEqual({ seccion: null, vista: "dividida" });
  });
});

describe("Sidebar: por debajo de md no se monta", () => {
  it("a 390 px no hay rail ni sección, aunque hubiera una abierta", () => {
    simularAncho(390);
    useAppStore.setState({ wbSeccion: "datos" });
    const { container } = render(<Sidebar />);
    expect(container.innerHTML).toBe("");
    expect(screen.queryByRole("navigation")).toBeNull();
  });

  it("a 768 px sí", () => {
    simularAncho(768);
    render(<Sidebar />);
    expect(screen.getByRole("navigation", { name: "Secciones de análisis" })).toBeTruthy();
  });
});
