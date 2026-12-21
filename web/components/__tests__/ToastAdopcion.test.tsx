import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, cleanup, fireEvent, within, waitFor } from "@testing-library/react";
import { ToastViewport } from "@/components/ui/Toast";
import { useToastStore } from "@/lib/store/toastSlice";
import { es } from "@/lib/i18n/es";
import { t } from "@/lib/i18n";

// Donde la app ya avisaba a su manera (la etiqueta «Copiado» del botón, nada al
// guardar una versión desde la cabecera), ahora avisa con un toast.

const setEscenarioActivo = vi.fn();
const saveVersion = { mutateAsync: vi.fn(), isPending: false };
const create = { mutateAsync: vi.fn(), isPending: false };

const STATE = {
  setTheme: vi.fn(),
  showOnboarding: vi.fn(),
  setWbSeccion: vi.fn(),
  escenarioActivo: { id: "e1", nombre: "Base 2023", version: 2 },
  setEscenarioActivo,
  capturarWorkspace: () => ({}),
  // Lo que lee BotonCompartir para juzgar si la URL corta lo dice todo.
  dato: {},
  lens: {},
  selectionGroups: [],
  fusiones: [],
  reasignaciones: [],
  activeVersionId: "real",
  comparacion: null,
  activeGlobalVersionId: null,
};

vi.mock("@/lib/store", () => ({ useAppStore: (sel: (s: typeof STATE) => unknown) => sel(STATE) }));
vi.mock("@/lib/store/resetear", () => ({ resetearTodo: vi.fn() }));
vi.mock("@/lib/query/useEscenarios", () => ({ useEscenarios: () => ({ saveVersion, create }) }));
vi.mock("@/lib/vista/urlVista", () => ({ expresableEnUrl: () => ({ ok: true, motivos: [] }) }));
// La cabecera, sin sus vecinos: aquí solo importa el botón de guardar versión.
vi.mock("@/components/workbench/FichasVista", () => ({ default: () => null }));
vi.mock("@/components/workbench/BuscadorUniversal", () => ({ default: () => null }));
vi.mock("@/components/workbench/ChipEnlaceCompartido", () => ({ default: () => null }));
vi.mock("@/components/workbench/BotonExportar", () => ({ default: () => null }));
vi.mock("@/components/workbench/SelectorVista", () => ({ default: () => null }));
vi.mock("@/components/workbench/MenuVistas", () => ({ default: () => null }));
vi.mock("@/components/shell/AppNav", () => ({ AppNav: () => null }));

import BotonCompartir from "@/components/workbench/BotonCompartir";
import WorkbenchHeader from "@/components/workbench/WorkbenchHeader";

const writeText = vi.fn();

beforeEach(() => {
  // La cabecera mide sus bloques (dos filas por medida) y jsdom no trae ResizeObserver.
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  writeText.mockReset();
  Object.assign(navigator, { clipboard: { writeText } });
  saveVersion.mutateAsync.mockReset();
  setEscenarioActivo.mockClear();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  useToastStore.getState().limpiarAvisos();
});

const region = () => screen.getByRole("region", { name: es.toast.region });

describe("BotonCompartir", () => {
  it("copiar el enlace se avisa con un toast, no cambiando la etiqueta del botón", async () => {
    writeText.mockResolvedValue(undefined);
    render(
      <>
        <BotonCompartir />
        <ToastViewport />
      </>,
    );
    fireEvent.click(screen.getByRole("button", { name: es.compartir.boton }));
    const copiar = await screen.findByRole("button", { name: es.compartir.copiar });
    fireEvent.click(copiar);
    expect(await within(region()).findByText(es.compartir.copiado)).toBeTruthy();
    expect(writeText).toHaveBeenCalledWith(window.location.href);
    // El botón no se convierte en «Copiado»: lo dice el aviso.
    expect(screen.getByRole("button", { name: es.compartir.copiar })).toBeTruthy();
    // Copiar otra vez no apila un segundo aviso.
    fireEvent.click(copiar);
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(2));
    expect(within(region()).getAllByText(es.compartir.copiado)).toHaveLength(1);
  });

  it("sin portapapeles, el fallo se queda junto al campo y no hay toast", async () => {
    writeText.mockRejectedValue(new Error("denegado"));
    render(
      <>
        <BotonCompartir />
        <ToastViewport />
      </>,
    );
    fireEvent.click(screen.getByRole("button", { name: es.compartir.boton }));
    fireEvent.click(await screen.findByRole("button", { name: es.compartir.copiar }));
    expect(await screen.findByText(es.compartir.falloCopiar)).toBeTruthy();
    expect(region().children).toHaveLength(0);
  });
});

describe("WorkbenchHeader: guardar versión", () => {
  const renderCabecera = () => {
    render(
      <>
        <WorkbenchHeader />
        <ToastViewport />
      </>,
    );
    return screen.getByTitle(t("cabecera.workbench.guardarVersion", { version: 3 }));
  };

  it("guardar avisa «Guardado como vN»", async () => {
    saveVersion.mutateAsync.mockResolvedValue({ numero: 3 });
    fireEvent.click(renderCabecera());
    expect(await within(region()).findByText(t("escenarios.guardadoComoVersion", { version: 3 }))).toBeTruthy();
    expect(setEscenarioActivo).toHaveBeenCalledWith({ id: "e1", nombre: "Base 2023", version: 3 });
  });

  it("un fallo es un aviso de error (alert) con Reintentar, y reintentar guarda", async () => {
    saveVersion.mutateAsync.mockRejectedValueOnce(new Error("HTTP 500"));
    saveVersion.mutateAsync.mockResolvedValueOnce({ numero: 3 });
    fireEvent.click(renderCabecera());
    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toContain("HTTP 500");
    expect(setEscenarioActivo).not.toHaveBeenCalled();
    fireEvent.click(within(alerta).getByRole("button", { name: es.toast.reintentar }));
    expect(await within(region()).findByText(t("escenarios.guardadoComoVersion", { version: 3 }))).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(saveVersion.mutateAsync).toHaveBeenCalledTimes(2);
  });
});
