import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor, within } from "@testing-library/react";

// Guardar, cargar o borrar un escenario puede fallar (sesión caducada, red). El panel
// tiene que DECIRLO: antes el rechazo se quedaba sin atender —Vitest lo cuenta como
// error de la prueba, así que estas pruebas fijan también eso— y el botón volvía a su
// sitio como si hubiera guardado. Lo dice con un aviso de error (toast, `role="alert"`)
// que no caduca y ofrece «Reintentar».

const setEscenarioActivo = vi.fn();
const mutacion = () => ({ mutateAsync: vi.fn(), isPending: false });
const create = mutacion();
const saveVersion = mutacion();
const rename = mutacion();
const remove = mutacion();
const cargar = vi.fn();

const ESCENARIO = { id: "e1", nombre: "Base 2023", version_actual: 2 };
const STATE = {
  simVersions: [],
  activeVersionId: "real",
  activeGlobalVersionId: null,
  escenarioActivo: { id: "e1", nombre: "Base 2023", version: 2 },
  setEscenarioActivo,
  capturarWorkspace: () => ({}),
  aplicarWorkspace: vi.fn(),
};

vi.mock("@/lib/store", () => ({ useAppStore: (sel: (s: typeof STATE) => unknown) => sel(STATE) }));
vi.mock("@/lib/query/useTerritoryData", () => ({ useTerritoryData: () => ({ extensiones: {} }) }));
// Mirando una elección: el dominio electoral rellena el hueco de Escenarios.
vi.mock("@/lib/hooks/useDominioActivo", async () => {
  const { dominioElectoral } = await vi.importActual<typeof import("@/lib/dominios/electoral")>("@/lib/dominios/electoral");
  return { useDominioActivo: () => dominioElectoral };
});
vi.mock("@/lib/query/useIndicadores", () => ({ useIndicadores: () => ({ indicadores: [], vocabulario: [], loading: false }) }));
vi.mock("@/lib/query/useEscenarios", () => ({
  useEscenarios: () => ({ escenarios: [ESCENARIO], loading: false, error: null, create, saveVersion, rename, remove, cargar }),
}));

import EscenariosPanel from "@/components/panels/EscenariosPanel";
import { ToastViewport } from "@/components/ui/Toast";
import { useToastStore } from "@/lib/store/toastSlice";
import { es } from "@/lib/i18n/es";
import { t } from "@/lib/i18n";

const renderPanel = () =>
  render(
    <>
      <EscenariosPanel />
      <ToastViewport />
    </>,
  );

const SIN_SESION = "Sin sesión: entra en /acceso para guardar";

beforeEach(() => {
  for (const m of [create, saveVersion, rename, remove]) m.mutateAsync.mockReset();
  cargar.mockReset();
  setEscenarioActivo.mockClear();
  STATE.aplicarWorkspace.mockReset();
});
afterEach(() => {
  cleanup();
  useToastStore.getState().limpiarAvisos();
});

describe("EscenariosPanel: fallos de la BD", () => {
  it("un guardado fallido se avisa y no toca el escenario activo", async () => {
    create.mutateAsync.mockRejectedValue(new Error(SIN_SESION));
    renderPanel();
    fireEvent.change(screen.getByPlaceholderText("Nombre del nuevo escenario…"), { target: { value: "Nuevo" } });
    fireEvent.click(screen.getByTitle("Guardar el análisis actual como escenario nuevo (v1)"));
    expect((await screen.findByRole("alert")).textContent).toContain(SIN_SESION);
    expect(setEscenarioActivo).not.toHaveBeenCalled();
  });

  it("una versión que no se guarda avisa, y el aviso se va al reintentar con éxito", async () => {
    saveVersion.mutateAsync.mockRejectedValueOnce(new Error("HTTP 500 en /api/escenarios/e1/versiones"));
    saveVersion.mutateAsync.mockResolvedValueOnce({ numero: 3 });
    renderPanel();
    const guardar = screen.getByTitle("Guardar el análisis actual como v3");
    fireEvent.click(guardar);
    expect((await screen.findByRole("alert")).textContent).toContain("HTTP 500");
    fireEvent.click(guardar);
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    expect(setEscenarioActivo).toHaveBeenCalledWith({ id: "e1", nombre: "Base 2023", version: 3 });
    expect(screen.getByText(t("escenarios.guardadoComoVersion", { version: 3 }))).toBeTruthy();
  });

  it("«Reintentar» en el aviso repite la operación sin volver a preguntar", async () => {
    remove.mutateAsync.mockRejectedValueOnce(new Error(SIN_SESION));
    remove.mutateAsync.mockResolvedValueOnce({ ok: true });
    renderPanel();
    fireEvent.click(screen.getByTitle("Borrar de la BD"));
    const dialogo = await screen.findByRole("dialog");
    fireEvent.click(within(dialogo).getByRole("button", { name: es.escenarios.borrarConfirmar }));
    const alerta = await screen.findByRole("alert");
    fireEvent.click(within(alerta).getByRole("button", { name: es.toast.reintentar }));
    await waitFor(() => expect(setEscenarioActivo).toHaveBeenCalledWith(null));
    expect(remove.mutateAsync).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("una carga fallida avisa y devuelve los botones", async () => {
    cargar.mockRejectedValue(new TypeError("Failed to fetch"));
    renderPanel();
    const fila = screen.getByTitle("Cargar este escenario (reemplaza el análisis actual)") as HTMLButtonElement;
    fireEvent.click(fila);
    expect((await screen.findByRole("alert")).textContent).toContain("Failed to fetch");
    expect(fila.disabled).toBe(false);
  });

  it("cargar uno que se aplica lo deja activo; uno que se rechaza (otro schema) no", async () => {
    const fila = { ...ESCENARIO, numero: 2, payload: { schema: 20 } };
    cargar.mockResolvedValue(fila);
    STATE.aplicarWorkspace.mockReturnValueOnce(true).mockReturnValueOnce(false);
    renderPanel();
    const boton = screen.getByTitle("Cargar este escenario (reemplaza el análisis actual)") as HTMLButtonElement;
    fireEvent.click(boton);
    await waitFor(() => expect(setEscenarioActivo).toHaveBeenCalledWith({ id: "e1", nombre: "Base 2023", version: 2 }));
    setEscenarioActivo.mockClear();
    fireEvent.click(boton);
    await waitFor(() => expect(STATE.aplicarWorkspace).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(boton.disabled).toBe(false));
    expect(setEscenarioActivo).not.toHaveBeenCalled();
  });

  it("un borrado fallido avisa y no suelta el escenario activo", async () => {
    remove.mutateAsync.mockRejectedValue(new Error(SIN_SESION));
    renderPanel();
    fireEvent.click(screen.getByTitle("Borrar de la BD"));
    // Se confirma con el botón: Enter, con el foco inicial en «Cancelar», cancela.
    const dialogo = await screen.findByRole("dialog");
    fireEvent.click(within(dialogo).getByRole("button", { name: "Borrar" }));
    expect((await screen.findByRole("alert")).textContent).toContain(SIN_SESION);
    expect(setEscenarioActivo).not.toHaveBeenCalled();
  });
});
