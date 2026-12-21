import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import MenuVistas from "@/components/workbench/MenuVistas";
import { useAppStore } from "@/lib/store";
import { DATO_INICIAL } from "@/lib/core/datoActivo";
import { itemsDePreset } from "@/lib/core/inspectorFields";
import { vistaSistema } from "@/lib/core/vistasSistema";
import { SCHEMA_WORKSPACE } from "@/lib/store/workspaceSlice";

// El catálogo entero no es el asunto de este test: sin él la reconciliación espera.
vi.mock("@/lib/query/useIndicadores", () => ({
  useIndicadores: () => ({ indicadores: [], vocabulario: [], loading: false, completo: false }),
}));

const UUID = "3f0c5a52-4f6c-4c1e-9c43-0d2f6f6b1a11";
const FILA = { id: UUID, nombre: "Mi mapa", tipo: "vista", descripcion: null as string | null, version_actual: 1, created_at: "", updated_at: "" };
/** El schema con que se guardó la vista que se abre (`?schema` del doble de la API). */
let schemaGuardada: number = SCHEMA_WORKSPACE;

type Llamada = { url: string; init?: RequestInit };
let llamadas: Llamada[] = [];
let guardadas: typeof FILA[] = [];

function fetchSimulado(url: string, init?: RequestInit) {
  llamadas.push({ url, init });
  const json = (cuerpo: unknown, status = 200) =>
    Promise.resolve({ ok: status < 400, status, json: async () => cuerpo } as Response);
  if (url === "/api/escenarios?tipo=vista") return json(guardadas);
  if (url === "/api/escenarios" && init?.method === "POST") return json(FILA, 201);
  if (url === `/api/escenarios/${UUID}` && init?.method === "DELETE") return json({ ok: true });
  if (url === `/api/escenarios/${UUID}` && init?.method === "PATCH") return json({ ...FILA, nombre: "Renombrada" });
  if (url === `/api/escenarios/${UUID}/versiones`) return json({ numero: 2 });
  if (url === `/api/escenarios/${UUID}`) {
    return json({
      ...FILA, numero: 1,
      payload: { schema: schemaGuardada, vistaGuardada: { ...vistaSistema("economica"), id: "x", nombre: "x" } },
    });
  }
  return json({}, 404);
}

function montar() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <MenuVistas />
    </QueryClientProvider>,
  );
}

const abrir = () => fireEvent.click(screen.getByTestId("menu-vistas"));

beforeEach(() => {
  llamadas = [];
  guardadas = [];
  schemaGuardada = SCHEMA_WORKSPACE;
  vi.stubGlobal("fetch", vi.fn(fetchSimulado));
  useAppStore.setState({
    dato: DATO_INICIAL, datosSeleccion: [], datoEnMapa: null, nivel: "provincia", drillPath: [],
    lens: { kind: "ganador" }, asOf: null, fuenteFronteras: null, representacion: "areas", comparacion: null,
    fusiones: [], reasignaciones: [], virtuales: [], anioEje: null, expandidas: [], colapsadas: [],
    inspectorPresetId: "elecciones", inspectorPresetManual: false, inspectorItems: itemsDePreset("elecciones"),
    wbPanelTab: "inspector", wbVista: "dividida", vistaActiva: null, vistaAnterior: null, avisosVista: [],
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("MenuVistas", () => {
  it("lista las seis vistas por defecto y avisa de las que tienen datos sin fuente", () => {
    montar();
    abrir();
    for (const n of ["Política", "Militar", "Económica", "Demografía y cultura", "Otros", "General"]) {
      expect(screen.getByRole("button", { name: new RegExp(n) })).toBeDefined();
    }
    // Militar (2) y Demografía (religión, lengua) lo dicen; Política, solo el régimen
    // (el partido del gobernante ya tiene fuente, tarea 08).
    expect(screen.getAllByText("2 sin fuente")).toHaveLength(2);
    expect(screen.getAllByText("1 sin fuente")).toHaveLength(1);
  });

  it("un clic en «Política» deja el mapa político por países con el Inspector de la vista", () => {
    montar();
    abrir();
    fireEvent.click(screen.getByRole("button", { name: /Política/ }));
    const s = useAppStore.getState();
    expect([s.nivel, s.lens, s.inspectorPresetId, s.wbPanelTab]).toEqual(["pais", { kind: "politico" }, "politica", "inspector"]);
    expect(s.vistaActiva?.id).toBe("politica");
    // El menú se cierra y la cabecera recuerda cuál es.
    expect(screen.queryByTestId("menu-vistas-contenido")).toBeNull();
    expect(screen.getByTestId("menu-vistas").textContent).toContain("Política");
  });

  it("ofrece Deshacer tras aplicar, y lo apaga al cerrarlo", () => {
    useAppStore.setState({ nivel: "ccaa" });
    montar();
    abrir();
    fireEvent.click(screen.getByRole("button", { name: /Militar/ }));
    expect(useAppStore.getState().nivel).toBe("pais");
    fireEvent.click(screen.getByLabelText("Deshacer la vista aplicada"));
    expect(useAppStore.getState().nivel).toBe("ccaa");
    expect(screen.queryByLabelText("Deshacer la vista aplicada")).toBeNull();
  });

  it("marca la vista como «modificada» cuando se toca la pregunta", () => {
    montar();
    abrir();
    fireEvent.click(screen.getByRole("button", { name: /Económica/ }));
    expect(screen.getByTestId("menu-vistas").textContent).not.toContain("modificada");
    act(() => useAppStore.setState({ nivel: "ccaa" }));
    return waitFor(() => expect(screen.getByTestId("menu-vistas").textContent).toContain("(modificada)"));
  });

  it("lista las guardadas, las abre por su fila y las borra tras confirmar en línea", async () => {
    guardadas = [FILA];
    montar();
    abrir();
    const abrirLa = await screen.findByRole("button", { name: "Mi mapa" });
    fireEvent.click(abrirLa);
    await waitFor(() => expect(useAppStore.getState().vistaActiva).toMatchObject({ origen: "guardada", id: UUID }));
    expect(useAppStore.getState().dato.metrica).toEqual({ kind: "indicador", codigo: "pib" });

    abrir();
    fireEvent.click(await screen.findByLabelText("Borrar la vista Mi mapa"));
    expect(llamadas.some((l) => l.init?.method === "DELETE")).toBe(false);
    fireEvent.click(screen.getByLabelText("Confirmar el borrado de la vista Mi mapa"));
    await waitFor(() => expect(llamadas.some((l) => l.url === `/api/escenarios/${UUID}` && l.init?.method === "DELETE")).toBe(true));
  });

  it("una vista guardada con una versión anterior (otro schema) no se abre y dice por qué", async () => {
    guardadas = [FILA];
    schemaGuardada = 19;
    montar();
    abrir();
    fireEvent.click(await screen.findByRole("button", { name: "Mi mapa" }));
    expect((await screen.findByRole("alert")).textContent).toContain("versión anterior");
    expect(useAppStore.getState().vistaActiva).toBeNull();
    expect(useAppStore.getState().nivel).toBe("provincia");
  });

  it("la descripción de una fila de vista no se enseña (las de antes de la 165 llevan una marca)", async () => {
    guardadas = [{ ...FILA, descripcion: "datamaps:vista" }];
    montar();
    abrir();
    await screen.findByRole("button", { name: "Mi mapa" });
    expect(screen.getByTestId("menu-vistas-contenido").textContent).not.toContain("datamaps:vista");
  });

  it("«Guardar como vista» hace POST con tipo vista y el schema actual, y la deja activa", async () => {
    useAppStore.setState({
      nivel: "pais", dato: { ...DATO_INICIAL, metrica: { kind: "indicador", codigo: "poblacion" } },
      inspectorPresetId: "economia", inspectorPresetManual: false, inspectorItems: itemsDePreset("economia"),
    });
    montar();
    abrir();
    fireEvent.change(screen.getByLabelText("Nombre con el que guardar la vista actual"), { target: { value: "Mi mapa" } });
    fireEvent.click(screen.getByRole("button", { name: /Guardar como vista/ }));

    await waitFor(() => expect(useAppStore.getState().vistaActiva?.id).toBe(UUID));
    const post = llamadas.find((l) => l.url === "/api/escenarios" && l.init?.method === "POST")!;
    const cuerpo = JSON.parse(post.init!.body as string);
    expect(cuerpo).toMatchObject({
      nombre: "Mi mapa",
      tipo: "vista",
      payload: { schema: SCHEMA_WORKSPACE, vistaGuardada: { nombre: "Mi mapa", nivel: "pais", inspector: { presetId: "economia" } } },
    });
    // Ni marca en la descripción ni descripción: lo que la distingue es la columna.
    expect(cuerpo).not.toHaveProperty("descripcion");
    expect(SCHEMA_WORKSPACE).toBe(22);
    expect(cuerpo.payload.vistaGuardada.dato.metrica).toEqual({ kind: "indicador", codigo: "poblacion" });
    // Recién guardada no está «modificada».
    expect(screen.getByTestId("menu-vistas").textContent).toBe("Mi mapa");
  });

  it("sin nombre no se puede guardar; un 401 se cuenta en vez de callarse", async () => {
    vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) =>
      url === "/api/escenarios" && init?.method === "POST"
        ? Promise.resolve({ ok: false, status: 401, json: async () => ({}) } as Response)
        : fetchSimulado(url, init),
    ));
    montar();
    abrir();
    const boton = screen.getByRole("button", { name: /Guardar como vista/ }) as HTMLButtonElement;
    expect(boton.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Nombre con el que guardar la vista actual"), { target: { value: "x" } });
    fireEvent.click(boton);
    expect((await screen.findByRole("alert")).textContent).toContain("Sin sesión");
    expect(useAppStore.getState().vistaActiva).toBeNull();
  });
});
