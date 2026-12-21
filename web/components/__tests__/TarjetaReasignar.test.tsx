import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { buildHierarchy } from "@/lib/core/hierarchy";
import type { Miembro, SelectionGroup, UbicacionReasignada, UbicacionVirtual } from "@/lib/types";

// La tarjeta «Reasignar ubicaciones» crea unidades virtuales con la selección y las
// gestiona en sus chips. Estas pruebas fijan lo que sale hacia el store: una sola
// escritura (`crearVirtualConHijos`) con el nivel y el padre que da el núcleo, el borrado
// EN CASCADA explicado antes de hacerse y la selección de la virtual al pulsar su chip.

const selectMiembro = vi.fn();
const crearVirtualConHijos = vi.fn<(v: unknown) => string | null>(() => "nueva");
const borrarVirtual = vi.fn();
const renombrarVirtual = vi.fn();
const abrirMoverVirtual = vi.fn();

// España: Castilla y León (07) = {24 León, 49 Zamora, 09 Burgos}.
const H = buildHierarchy(
  comoServida({
    niveles: [
      { key: "nacion", depth: -1, entityType: "nacion", labelSing: "País", labelPlur: "Países" },
      { key: "ccaa", depth: 0, entityType: "ca", labelSing: "Comunidad autónoma", labelPlur: "Comunidades autónomas" },
      { key: "provincia", depth: 1, entityType: "provincia", labelSing: "Provincia", labelPlur: "Provincias" },
    ],
    edges: [
      { hijoCodigo: "24", hijoNivel: "provincia", padreCodigo: "07", padreNivel: "ccaa" },
      { hijoCodigo: "49", hijoNivel: "provincia", padreCodigo: "07", padreNivel: "ccaa" },
      { hijoCodigo: "09", hijoNivel: "provincia", padreCodigo: "07", padreNivel: "ccaa" },
      { hijoCodigo: "07", hijoNivel: "ccaa", padreCodigo: "ES", padreNivel: "nacion" },
    ],
    raiz: { codigo: "ES", nombre: "España", nivel: "nacion" },
  }),
);

const NOMBRES: Record<string, string> = { "24": "León", "49": "Zamora", "09": "Burgos", "07": "Castilla y León" };

const VIVA: UbicacionVirtual = { id: "v", nivel: "ccaa", label: "Región Leonesa", color: "#6366f1", padre: { nivel: "pais", codigo: "ES" } };
const MUERTA: UbicacionVirtual = { id: "m", nivel: "ccaa", label: "Burgos libre", color: "#d946ef", padre: { nivel: "pais", codigo: "ES" } };

const grupo = (miembros: Miembro[]): SelectionGroup => ({ id: "g1", label: "Grupo 1", color: "#3b82f6", miembros });

let STATE: Record<string, unknown>;
function estado(over: Record<string, unknown> = {}) {
  STATE = {
    reasignaciones: [] as UbicacionReasignada[],
    virtuales: [] as UbicacionVirtual[],
    fusiones: [],
    fusionesVisibles: true,
    selectionGroups: [] as SelectionGroup[],
    activeGroupId: "g1",
    nivel: "provincia",
    selectedCodigo: null,
    anioVigente: null,
    borrarReasignacion: vi.fn(),
    borrarVirtual,
    renombrarVirtual,
    crearVirtualConHijos,
    setWbPanelTab: vi.fn(),
    crearFusion: vi.fn(),
    borrarFusion: vi.fn(),
    renombrarFusion: vi.fn(),
    quitarDeFusion: vi.fn(),
    setFusionesVisibles: vi.fn(),
    ...over,
  };
}
estado();

let VIVAS: UbicacionVirtual[] = [];
// Lo que la jerarquía del escenario acepta (vigentes y válidas) y lo que la vista ha
// podido aplicar de verdad (`useTerritoryData().reasignacionesAplicadas`).
let MOVIMIENTOS: Array<{ r: UbicacionReasignada }> = [];
let APLICADAS: string[] = [];
// Por qué no se aplica cada vigente de nivel por padre sin aplicar (`reasignacionesPendientes`).
let PENDIENTES = new Map<string, "cargando" | "error" | "dependiente" | "sin_cartografia">();

vi.mock("@/lib/store", () => ({ useAppStore: (sel: (s: Record<string, unknown>) => unknown) => sel(STATE) }));
// Mirando datos: ningún dominio añade columnas a la lista de la fusión.
vi.mock("@/lib/hooks/useColumnasLista", () => ({ useColumnasLista: () => [] }));
vi.mock("@/lib/query/useHierarchy", () => ({
  useHierarchy: () => ({ hierarchy: H, base: H, afectados: { virtualesVivas: VIVAS, movimientos: MOVIMIENTOS } }),
}));
vi.mock("@/lib/query/useTerritoryData", () => ({
  useTerritoryData: () => ({ items: [], itemsBase: [], fusionesAplicadas: [], reasignacionesAplicadas: APLICADAS, reasignacionesPendientes: PENDIENTES }),
}));
vi.mock("@/lib/query/useDatoActivo", () => ({
  useDatoActivo: () => ({ metrica: null, enriquecer: <T,>(items: T[]) => items }),
}));
vi.mock("@/lib/query/useReasignacion", () => ({
  // «Mover…» de una virtual abre el diálogo del hook; aquí solo importa que se le pida.
  useReasignacion: () => ({ abrirMoverVirtual, abrir: vi.fn(), dialog: null }),
  useNombreDeMiembro: () => (m: Miembro) =>
    m.codigo.startsWith("VIR:") ? "virtual" : (NOMBRES[m.codigo] ?? m.codigo),
}));
vi.mock("@/lib/store/useTerritoryInteraction", () => ({
  useTerritoryInteraction: () => ({ selectTerritory: vi.fn(), selectMiembro }),
}));

import FuncionalidadesPanel from "@/components/panels/FuncionalidadesPanel";
import { comoServida } from "@/lib/__tests__/_jerarquia";

beforeEach(() => {
  selectMiembro.mockClear();
  crearVirtualConHijos.mockClear();
  borrarVirtual.mockClear();
  renombrarVirtual.mockClear();
  abrirMoverVirtual.mockClear();
  VIVAS = [];
  MOVIMIENTOS = [];
  APLICADAS = [];
  PENDIENTES = new Map();
  estado();
});
afterEach(cleanup);

// En la vista por provincias, la unidad nueva es de un nivel por encima: una comunidad.
const botonNueva = () => screen.getByRole("button", { name: /Crear comunidad autónoma a partir de la selección/ });

describe("TarjetaReasignar · + Nueva … a partir de la selección", () => {
  it("con provincias seleccionadas crea la comunidad virtual de una vez, con el nombre elegido", async () => {
    estado({
      nivel: "ccaa",
      selectionGroups: [grupo([{ nivel: "provincia", codigo: "24" }, { nivel: "provincia", codigo: "49" }])],
    });
    render(<FuncionalidadesPanel />);
    const b = botonNueva();
    expect(b).toHaveProperty("disabled", false);
    expect(b.textContent).toContain("(2 ubicaciones)");

    fireEvent.click(b);
    const campo = await screen.findByLabelText("Nombre");
    // Por defecto, el nombre de las ubicaciones (como las fusiones).
    expect((campo as HTMLInputElement).value).toBe("León + Zamora");
    expect(screen.getByText(/Se crea una unidad superior \(comunidad autónoma\) con León y Zamora/)).toBeTruthy();
    fireEvent.change(campo, { target: { value: "Región Leonesa" } });
    fireEvent.click(screen.getByRole("button", { name: "Crear" }));

    await waitFor(() => expect(crearVirtualConHijos).toHaveBeenCalledTimes(1));
    expect(crearVirtualConHijos).toHaveBeenCalledWith({
      nivel: "ccaa",
      label: "Región Leonesa",
      padre: { nivel: "pais", codigo: "ES" },
      hijos: [{ nivel: "provincia", codigo: "24" }, { nivel: "provincia", codigo: "49" }],
      desde: null,
    });
    // La vista es por comunidades: se enseña la unidad nueva.
    expect(selectMiembro).toHaveBeenCalledWith({ nivel: "ccaa", codigo: "VIR:nueva" });
  });

  it("si el slice rechaza la creación, lo dice en vez de callarse", async () => {
    crearVirtualConHijos.mockReturnValueOnce(null);
    estado({ selectionGroups: [grupo([{ nivel: "provincia", codigo: "24" }, { nivel: "provincia", codigo: "49" }])] });
    render(<FuncionalidadesPanel />);
    fireEvent.click(botonNueva());
    fireEvent.click(await screen.findByRole("button", { name: "Crear" }));
    expect(await screen.findByText(/alguna ubicación ya tiene una reasignación en este escenario/)).toBeTruthy();
    expect(selectMiembro).not.toHaveBeenCalled();
  });

  it("con año en la vista ofrece «solo desde el año actual» y lo guarda como `desde`", async () => {
    estado({ anioVigente: 2015, selectionGroups: [grupo([{ nivel: "provincia", codigo: "24" }])] });
    render(<FuncionalidadesPanel />);
    fireEvent.click(botonNueva());
    // Con un solo hijo es «Independizar».
    expect(await screen.findByText("Independizar León")).toBeTruthy();
    fireEvent.click(screen.getByLabelText(/Solo desde el año actual \(2015\)/));
    fireEvent.click(screen.getByRole("button", { name: "Independizar" }));
    await waitFor(() => expect(crearVirtualConHijos).toHaveBeenCalledTimes(1));
    expect(crearVirtualConHijos.mock.calls[0][0]).toMatchObject({ label: "León", desde: 2015 });
  });

  it("niveles mezclados: apagado y con el motivo escrito", () => {
    estado({ selectionGroups: [grupo([{ nivel: "provincia", codigo: "24" }, { nivel: "ccaa", codigo: "07" }])] });
    render(<FuncionalidadesPanel />);
    expect(botonNueva()).toHaveProperty("disabled", true);
    // El motivo es un aviso: lleva icono, no solo el color (§4.1).
    const motivo = screen.getByText(/niveles distintos/);
    expect(motivo.parentElement?.querySelector("svg")).toBeTruthy();
  });

  it("el texto del botón sigue al nivel de la selección, no a «comunidad» fijo", () => {
    // Una comunidad seleccionada: la unidad nueva es de un nivel por encima (un país).
    estado({ selectionGroups: [grupo([{ nivel: "ccaa", codigo: "07" }])] });
    render(<FuncionalidadesPanel />);
    expect(screen.getByRole("button", { name: /Crear país a partir de la selección/ })).toBeTruthy();
    cleanup();
    // Sin selección, el de arriba del nivel de la vista (aquí, por comunidades).
    estado({ nivel: "ccaa" });
    render(<FuncionalidadesPanel />);
    expect(screen.getByRole("button", { name: /Crear país a partir de la selección/ })).toBeTruthy();
  });

  it("el texto de la tarjeta habla de unidades superiores, no solo de comunidades", () => {
    render(<FuncionalidadesPanel />);
    expect(screen.getByText(/una unidad superior nueva hecha de las ubicaciones/)).toBeTruthy();
    expect(screen.getByText(/Clic derecho sobre cualquier ubicación/)).toBeTruthy();
    // Y ya no hay tarjeta que escriba la base de datos.
    expect(screen.queryByText(/Gestionar territorios/)).toBeNull();
    expect(screen.queryByText(/contraseña/i)).toBeNull();
  });

  it("sin selección: apagado, sin motivo en rojo (es el estado normal)", () => {
    render(<FuncionalidadesPanel />);
    expect(botonNueva()).toHaveProperty("disabled", true);
    expect(screen.queryByText(/Selecciona antes/)).toBeNull();
  });
});

describe("TarjetaReasignar · chips de las virtuales", () => {
  const REAS: UbicacionReasignada[] = [
    { id: "r1", hijo: { nivel: "provincia", codigo: "24" }, padre: { nivel: "ccaa", codigo: "VIR:v" } },
    { id: "r2", hijo: { nivel: "provincia", codigo: "49" }, padre: { nivel: "ccaa", codigo: "VIR:v" } },
    { id: "r3", hijo: { nivel: "provincia", codigo: "09" }, padre: { nivel: "ccaa", codigo: "VIR:m" }, desde: 2030 },
  ];

  beforeEach(() => {
    estado({ virtuales: [VIVA, MUERTA], reasignaciones: REAS, anioVigente: 2020 });
    VIVAS = [VIVA];
  });

  it("la viva se lee normal; la que no tiene hijos vigentes, tachada y con el porqué", () => {
    render(<FuncionalidadesPanel />);
    const viva = screen.getByRole("button", { name: "Región Leonesa" });
    expect(viva.className).not.toContain("line-through");
    const muerta = screen.getByRole("button", { name: "Burgos libre" });
    expect(muerta.className).toContain("line-through");
    expect(muerta.getAttribute("title")).toMatch(/sin hijos vigentes en este año \(2020\)/);
  });

  it("el chip dice el nivel de la virtual y «Mover…» pide moverla de padre", () => {
    render(<FuncionalidadesPanel />);
    expect(screen.getAllByText("comunidad autónoma").length).toBe(2);
    fireEvent.click(screen.getByRole("button", { name: "Cambiar de unidad superior la unidad virtual Región Leonesa" }));
    expect(abrirMoverVirtual).toHaveBeenCalledWith("v");
  });

  it("una virtual del nivel más alto no tiene a dónde moverse: sin «Mover…»", () => {
    const CIMA: UbicacionVirtual = { id: "c", nivel: "pais", label: "Iberia", color: "#10b981", padre: null };
    estado({ virtuales: [CIMA], reasignaciones: [], anioVigente: 2020 });
    VIVAS = [CIMA];
    render(<FuncionalidadesPanel />);
    expect(screen.getByRole("button", { name: "Iberia" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Cambiar de unidad superior la unidad virtual Iberia/ })).toBeNull();
  });

  it("clic: selecciona la virtual (nivel + VIR:) y abre el Inspector", () => {
    render(<FuncionalidadesPanel />);
    fireEvent.click(screen.getByRole("button", { name: "Región Leonesa" }));
    expect(selectMiembro).toHaveBeenCalledWith({ nivel: "ccaa", codigo: "VIR:v" });
    expect(STATE.setWbPanelTab).toHaveBeenCalledWith("inspector");
  });

  it("×: explica la cascada antes de borrar", async () => {
    render(<FuncionalidadesPanel />);
    fireEvent.click(screen.getByRole("button", { name: "Borrar la unidad virtual Región Leonesa" }));
    expect(await screen.findByText("Sus 2 ubicaciones vuelven a su unidad de origen. No afecta a los datos.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Borrar" }));
    await waitFor(() => expect(borrarVirtual).toHaveBeenCalledWith("v"));
  });

  it("doble clic renombra", () => {
    render(<FuncionalidadesPanel />);
    fireEvent.doubleClick(screen.getByRole("button", { name: "Región Leonesa" }));
    const campo = screen.getByLabelText("Nombre de Región Leonesa");
    fireEvent.change(campo, { target: { value: "Reino de León" } });
    fireEvent.keyDown(campo, { key: "Enter" });
    expect(renombrarVirtual).toHaveBeenCalledWith("v", "Reino de León");
  });
});

describe("TarjetaReasignar · chips de las reasignaciones", () => {
  const TREVINO: UbicacionReasignada = { id: "t", hijo: { nivel: "municipio", codigo: "09001" }, padre: { nivel: "provincia", codigo: "01" } };
  const LEON: UbicacionReasignada = { id: "l", hijo: { nivel: "provincia", codigo: "24" }, padre: { nivel: "ccaa", codigo: "16" } };
  const ROTA: UbicacionReasignada = { id: "x", hijo: { nivel: "provincia", codigo: "49" }, padre: { nivel: "ccaa", codigo: "99" } };

  it("vigente y aplicada se lee normal; vigente sin aplicar dice que su origen carga; inválida, que no se aplica", () => {
    estado({ reasignaciones: [TREVINO, LEON, ROTA] });
    MOVIMIENTOS = [{ r: TREVINO }, { r: LEON }];
    APLICADAS = ["l"]; // el origen de Treviño (Burgos) aún no ha respondido
    render(<FuncionalidadesPanel />);
    expect(screen.getAllByTitle("Vigente, pero su origen aún se está cargando")).toHaveLength(1);
    expect(screen.getAllByTitle(/^No se aplica en esta vista/)).toHaveLength(1);
    expect(screen.getAllByTitle(/^Ver la ficha de/)).toHaveLength(1);
  });

  it("distingue por qué no se aplica: carga, origen fallido, espera a otra unidad, cartografía histórica", () => {
    const sec: UbicacionReasignada = { id: "s", hijo: { nivel: "seccion", codigo: "0900101001" }, padre: { nivel: "municipio", codigo: "01001" } };
    const adm: UbicacionReasignada = { id: "a", hijo: { nivel: "adm1", codigo: "ADM:1" }, padre: { nivel: "pais", codigo: "PRT" } };
    const otra: UbicacionReasignada = { id: "o", hijo: { nivel: "municipio", codigo: "09002" }, padre: { nivel: "provincia", codigo: "01" } };
    estado({ reasignaciones: [TREVINO, sec, adm, otra] });
    MOVIMIENTOS = [{ r: TREVINO }, { r: sec }, { r: adm }, { r: otra }];
    APLICADAS = [];
    PENDIENTES = new Map([["t", "cargando"], ["s", "dependiente"], ["a", "sin_cartografia"], ["o", "error"]]);
    render(<FuncionalidadesPanel />);
    expect(screen.getAllByTitle("Vigente, pero su origen aún se está cargando")).toHaveLength(1);
    expect(screen.getAllByTitle("Vigente, pero no se pudo cargar su unidad de origen")).toHaveLength(1);
    expect(screen.getAllByTitle("Vigente, pero espera a otra unidad movida de su cadena")).toHaveLength(1);
    expect(screen.getAllByTitle("Vigente, pero no disponible con la cartografía histórica")).toHaveLength(1);
  });
});
