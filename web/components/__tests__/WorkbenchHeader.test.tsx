import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { es } from "@/lib/i18n/es";
import { ocultoA, simularAncho } from "./anchoSimulado";

// La cabecera del workbench (§5.3, §6.1): Ayuda, Resetear, Tema y GitHub viven en el
// menú ⋯ (con su teclado de menú), Resetear sigue pidiendo confirmación, y la cabecera
// pasa a dos filas POR MEDIDA cuando las fichas no caben junto a los controles.

const resetear = vi.hoisted(() => ({ resetearTodo: vi.fn() }));
const guardarVersion = vi.hoisted(() => vi.fn());
const STATE = {
  setTheme: vi.fn(),
  showOnboarding: vi.fn(),
  setWbSeccion: vi.fn(),
  wbVista: "dividida",
  setWbVista: vi.fn(),
  escenarioActivo: null as { id: string; nombre: string; version: number } | null,
  setEscenarioActivo: vi.fn(),
  capturarWorkspace: () => ({}),
  onboardingDismissed: true,
};

vi.mock("@/lib/store", () => ({
  useAppStore: Object.assign((sel: (s: typeof STATE) => unknown) => sel(STATE), { getState: () => STATE }),
}));
vi.mock("@/lib/store/resetear", () => resetear);
vi.mock("@/lib/query/useEscenarios", () => ({
  useEscenarios: () => ({ saveVersion: { mutateAsync: guardarVersion, isPending: false } }),
}));
// La cabecera sin sus vecinos: aquí importan el ⋯ y el reparto en filas.
vi.mock("@/components/workbench/FichasVista", () => ({ default: () => <button type="button">ficha</button> }));
vi.mock("@/components/workbench/BuscadorUniversal", () => ({ default: () => null }));
vi.mock("@/components/workbench/ChipEnlaceCompartido", () => ({ default: () => null }));
// Compartir y Exportar: el botón no importa aquí; su contenido, el que el ⋯ abre en móvil.
vi.mock("@/components/workbench/BotonCompartir", () => ({
  default: () => <div data-testid="boton-compartir" />,
  ContenidoCompartir: () => <input aria-label="enlace de prueba" readOnly />,
}));
vi.mock("@/components/workbench/BotonExportar", () => ({
  default: () => <div data-testid="boton-exportar" />,
  ContenidoExportar: ({ cerrar }: { cerrar: () => void }) => (
    <button type="button" onClick={cerrar}>
      exportar csv
    </button>
  ),
}));
// Las opciones de vista, las de verdad (el ⋯ las reutiliza en móvil); el selector, mudo.
vi.mock("@/components/workbench/SelectorVista", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/workbench/SelectorVista")>()),
  default: () => <div data-testid="selector-vista" />,
}));
vi.mock("@/components/workbench/MenuVistas", () => ({ default: () => null }));
vi.mock("@/components/shell/AppNav", () => ({ AppNav: () => null }));

import WorkbenchHeader, { cabeceraEnDosFilas } from "@/components/workbench/WorkbenchHeader";

// ── ResizeObserver de mentira: cada bloque mide lo que diga `medidas` ────────────
const medidas = { cabecera: 1200, izquierda: 400, derecha: 300, fichas: 400 };
const observadores = new Set<RO>();

function anchoDe(el: Element): number {
  if (el.tagName === "HEADER") return medidas.cabecera;
  const zona = (el as HTMLElement).dataset.zona ?? (el.parentElement as HTMLElement | null)?.dataset.zona;
  return zona === "izquierda" || zona === "derecha" || zona === "fichas" ? medidas[zona] : 0;
}

class RO {
  private els: Element[] = [];
  constructor(private cb: ResizeObserverCallback) {
    observadores.add(this);
  }
  observe(el: Element) {
    this.els.push(el);
    this.avisar(el);
  }
  emitir() {
    for (const el of this.els) this.avisar(el);
  }
  private avisar(el: Element) {
    this.cb(
      [{ target: el, contentRect: { width: anchoDe(el), height: 40 } } as unknown as ResizeObserverEntry],
      this as unknown as ResizeObserver,
    );
  }
  // `autoUpdate` de floating-ui (los popovers) también observa, y deja de observar.
  unobserve(el: Element) {
    this.els = this.els.filter((x) => x !== el);
  }
  disconnect() {
    this.els = [];
    observadores.delete(this);
  }
}

/** Cambia lo que miden los bloques y avisa, como haría el navegador al redimensionar. */
function remedir(cambios: Partial<typeof medidas>) {
  Object.assign(medidas, cambios);
  act(() => observadores.forEach((o) => o.emitir()));
}

beforeEach(() => {
  Object.assign(medidas, { cabecera: 1200, izquierda: 400, derecha: 300, fichas: 400 });
  vi.stubGlobal("ResizeObserver", RO);
  STATE.setTheme.mockReset();
  STATE.showOnboarding.mockReset();
  STATE.setWbVista.mockReset();
  STATE.setEscenarioActivo.mockReset();
  STATE.escenarioActivo = null;
  guardarVersion.mockReset();
  resetear.resetearTodo.mockReset();
  document.documentElement.classList.add("dark");
});
afterEach(() => {
  cleanup();
  observadores.clear();
  vi.unstubAllGlobals();
});

const botonMas = () => screen.getByRole("button", { name: es.cabecera.workbench.mas });
const opcionesDe = (menu: HTMLElement) => [...menu.querySelectorAll<HTMLElement>('[role^="menuitem"]')];

/** Abre el ⋯ y espera a que el foco entre en él (el gestor de foco lo mueve en diferido). */
async function abrirMenu() {
  fireEvent.click(botonMas());
  const menu = await screen.findByRole("menu");
  await waitFor(() => expect(menu.contains(document.activeElement)).toBe(true));
  return menu;
}

describe("WorkbenchHeader: el menú ⋯", () => {
  it("Ayuda, Resetear, Tema y GitHub ya no están sueltos en la cabecera", () => {
    render(<WorkbenchHeader />);
    const cabecera = screen.getByRole("banner");
    expect(within(cabecera).getAllByRole("button").map((b) => b.getAttribute("aria-label") ?? b.textContent)).toEqual([
      es.cabecera.workbench.sinEscenario,
      "ficha",
      es.cabecera.workbench.mas,
    ]);
    expect(within(cabecera).queryByRole("link")).toBeNull();
    // El h1 para lectores sigue.
    expect(screen.getByRole("heading", { level: 1, name: es.cabecera.workbench.titulo })).toBeTruthy();
  });

  it("es un botón de menú, cerrado al empezar, y abre un menú rotulado por él", async () => {
    render(<WorkbenchHeader />);
    expect(botonMas().getAttribute("aria-haspopup")).toBe("menu");
    expect(botonMas().getAttribute("aria-expanded")).toBe("false");
    const menu = await abrirMenu();
    expect(botonMas().getAttribute("aria-expanded")).toBe("true");
    expect(menu.getAttribute("aria-labelledby")).toBe(botonMas().id);
    within(menu).getByRole("menuitem", { name: es.cabecera.workbench.ayuda });
    within(menu).getByRole("menuitem", { name: es.cabecera.workbench.resetear });
    within(menu).getByRole("menuitemradio", { name: es.appNav.temaOscuro });
    within(menu).getByRole("menuitemradio", { name: es.appNav.temaClaro });
    const github = within(menu).getByRole("menuitem", { name: es.cabecera.workbench.github });
    expect(github.getAttribute("href")).toBe("https://github.com/jjenci/histopos");
    expect(github.getAttribute("target")).toBe("_blank");
    expect(github.getAttribute("rel")).toContain("noopener");
  });

  it("las flechas, Inicio y Fin lo recorren dando la vuelta; Esc lo cierra y devuelve el foco al ⋯", async () => {
    render(<WorkbenchHeader />);
    const menu = await abrirMenu();
    const opciones = opcionesDe(menu);
    expect(opciones).toHaveLength(5);
    // Al abrir, el foco va a la primera opción.
    expect(document.activeElement).toBe(opciones[0]);
    fireEvent.keyDown(opciones[0], { key: "ArrowDown" });
    expect(document.activeElement).toBe(opciones[1]);
    fireEvent.keyDown(opciones[1], { key: "End" });
    expect(document.activeElement).toBe(opciones[4]);
    fireEvent.keyDown(opciones[4], { key: "ArrowDown" });
    expect(document.activeElement).toBe(opciones[0]);
    fireEvent.keyDown(opciones[0], { key: "ArrowUp" });
    expect(document.activeElement).toBe(opciones[4]);
    fireEvent.keyDown(opciones[4], { key: "Home" });
    expect(document.activeElement).toBe(opciones[0]);

    fireEvent.keyDown(opciones[0], { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(botonMas()));
    expect(botonMas().getAttribute("aria-expanded")).toBe("false");
  });

  it("Ayuda cierra el menú y abre el onboarding con el foco ya devuelto a ⋯", async () => {
    // El onboarding devuelve el foco, al cerrarse, a quien lo tenía al abrirse: tiene que
    // ser el ⋯, no la opción de un menú que ya no existe.
    let focoAlAbrir: Element | null = null;
    STATE.showOnboarding.mockImplementation(() => {
      focoAlAbrir = document.activeElement;
    });
    render(<WorkbenchHeader />);
    const menu = await abrirMenu();
    fireEvent.click(within(menu).getByRole("menuitem", { name: es.cabecera.workbench.ayuda }));
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    await waitFor(() => expect(STATE.showOnboarding).toHaveBeenCalledTimes(1));
    expect(focoAlAbrir).toBe(botonMas());
  });

  it("Resetear sigue pidiendo confirmación: cancelar no toca nada, confirmar resetea", async () => {
    render(<WorkbenchHeader />);
    let menu = await abrirMenu();
    fireEvent.click(within(menu).getByRole("menuitem", { name: es.cabecera.workbench.resetear }));
    let dialogo = await screen.findByRole("dialog", { name: es.cabecera.workbench.resetearTitulo });
    expect(screen.queryByRole("menu")).toBeNull();
    // El diálogo se queda con el foco (el menú, al cerrarse, no se lo quita).
    await waitFor(() => expect(dialogo.contains(document.activeElement)).toBe(true));
    fireEvent.click(within(dialogo).getByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(resetear.resetearTodo).not.toHaveBeenCalled();

    menu = await abrirMenu();
    fireEvent.click(within(menu).getByRole("menuitem", { name: es.cabecera.workbench.resetear }));
    dialogo = await screen.findByRole("dialog", { name: es.cabecera.workbench.resetearTitulo });
    fireEvent.click(within(dialogo).getByRole("button", { name: es.cabecera.workbench.resetearConfirmar }));
    await waitFor(() => expect(resetear.resetearTodo).toHaveBeenCalledWith(true));
  });

  it("el tema dice el de <html> y se cambia por el store, sin cerrar el menú", async () => {
    render(<WorkbenchHeader />);
    const menu = await abrirMenu();
    const oscuro = within(menu).getByRole("menuitemradio", { name: es.appNav.temaOscuro });
    const claro = within(menu).getByRole("menuitemradio", { name: es.appNav.temaClaro });
    expect(oscuro.getAttribute("aria-checked")).toBe("true");
    expect(claro.getAttribute("aria-checked")).toBe("false");
    fireEvent.click(claro);
    expect(STATE.setTheme).toHaveBeenCalledWith("light");
    expect(screen.getByRole("menu")).toBeTruthy();
    // Lo que pinte `<html>` es lo que dice el menú.
    act(() => document.documentElement.classList.remove("dark"));
    await waitFor(() => expect(claro.getAttribute("aria-checked")).toBe("true"));
  });
});

describe("WorkbenchHeader: una fila o dos, por medida", () => {
  const zonas = () =>
    [...screen.getByRole("banner").children].map((el) => (el as HTMLElement).dataset.zona).filter(Boolean);

  it("si las fichas caben entre los controles, una fila: marca, fichas, controles", () => {
    render(<WorkbenchHeader />);
    const cabecera = screen.getByRole("banner");
    expect(cabecera.dataset.filas).toBe("1");
    expect(cabecera.className).toContain("h-12");
    expect(zonas()).toEqual(["izquierda", "fichas", "derecha"]);
  });

  it("si no caben, bajan a una segunda fila entera, y el orden del documento sigue al visual", () => {
    render(<WorkbenchHeader />);
    // 1200 − 400 − 300 − 2 × 12 = 476 de hueco: 600 de fichas no caben.
    remedir({ fichas: 600 });
    const cabecera = screen.getByRole("banner");
    expect(cabecera.dataset.filas).toBe("2");
    expect(cabecera.className).not.toContain("h-12");
    expect(zonas()).toEqual(["izquierda", "derecha", "fichas"]);
    const fichas = cabecera.querySelector<HTMLElement>('[data-zona="fichas"]')!;
    expect(fichas.className).toContain("basis-full");
  });

  it("al ensancharse la ventana vuelve a una fila, sin volver a montar las fichas", () => {
    render(<WorkbenchHeader />);
    const ficha = screen.getByRole("button", { name: "ficha" });
    remedir({ fichas: 600 });
    expect(screen.getByRole("banner").dataset.filas).toBe("2");
    remedir({ cabecera: 1400 });
    expect(screen.getByRole("banner").dataset.filas).toBe("1");
    expect(screen.getByRole("button", { name: "ficha" })).toBe(ficha);
  });
});

describe("cabeceraEnDosFilas", () => {
  const base = { ancho: 1200, izquierda: 400, derecha: 300 };

  it("sin medir todavía, una fila", () => {
    expect(cabeceraEnDosFilas({ ancho: 0, izquierda: 0, derecha: 0, fichas: 0 })).toBe(false);
    expect(cabeceraEnDosFilas({ ...base, fichas: 0 })).toBe(false);
  });

  it("cuenta los dos huecos entre bloques y tolera medio píxel", () => {
    expect(cabeceraEnDosFilas({ ...base, fichas: 476 })).toBe(false);
    expect(cabeceraEnDosFilas({ ...base, fichas: 476.4 })).toBe(false);
    expect(cabeceraEnDosFilas({ ...base, fichas: 477 })).toBe(true);
  });
});

describe("WorkbenchHeader en móvil y tablet (§8)", () => {
  const ESCENARIO = { id: "e1", nombre: "Mi análisis", version: 3 };
  const zona = (nombre: string) => screen.getByRole("banner").querySelector<HTMLElement>(`[data-zona="${nombre}"]`)!;

  it("a 390 px la primera fila es marca · vista activa · ⌕ ⋯: el resto sale de ella", () => {
    STATE.escenarioActivo = ESCENARIO;
    render(<WorkbenchHeader />);
    const chip = screen.getByText(ESCENARIO.nombre);
    for (const fuera of [screen.getByTestId("selector-vista"), screen.getByTestId("boton-exportar"), chip]) {
      expect(ocultoA(fuera, 390)).toBe(true);
      expect(ocultoA(fuera, 640)).toBe(false);
    }
    expect(ocultoA(botonMas(), 390)).toBe(false);
  });

  it("por debajo de lg la izquierda cede el sitio en vez de mandar la derecha a otra línea", () => {
    render(<WorkbenchHeader />);
    expect(zona("izquierda").className).toContain("max-lg:flex-1");
    expect(zona("izquierda").className).toContain("max-lg:basis-0");
    expect(zona("derecha").className).toContain("shrink-0");
  });

  it("a 390 px el ⋯ ofrece la vista del lienzo, Exportar y guardar el escenario (Compartir no)", async () => {
    simularAncho(390);
    STATE.escenarioActivo = ESCENARIO;
    render(<WorkbenchHeader />);
    const menu = await abrirMenu();
    const vistas = within(menu).getByRole("group", { name: es.lienzo.vista.grupo });
    expect(within(vistas).getAllByRole("menuitemradio").map((o) => [o.textContent, o.getAttribute("aria-checked")])).toEqual([
      [es.lienzo.vista.mapa, "false"],
      [es.lienzo.vista.dividida, "true"],
      [es.lienzo.vista.datos, "false"],
    ]);
    expect(within(menu).queryByRole("menuitem", { name: es.compartir.boton })).toBeNull();
    within(menu).getByRole("menuitem", { name: es.exportar.boton });
    within(menu).getByRole("menuitem", { name: "Guardar «Mi análisis» como v4" });
    // Lo de siempre sigue al final, y las flechas lo recorren todo.
    const opciones = opcionesDe(menu);
    expect(opciones).toHaveLength(10);
    expect(document.activeElement).toBe(opciones[0]);
    fireEvent.keyDown(opciones[0], { key: "End" });
    expect(document.activeElement?.textContent).toBe(es.cabecera.workbench.github);
  });

  it("a 900 px el ⋯ es el de escritorio: la fila tiene sitio para todo", async () => {
    simularAncho(900);
    render(<WorkbenchHeader />);
    const menu = await abrirMenu();
    expect(opcionesDe(menu)).toHaveLength(5);
    expect(within(menu).queryByRole("group", { name: es.lienzo.vista.grupo })).toBeNull();
  });

  it("elegir la vista desde el ⋯ la cambia y cierra el menú", async () => {
    simularAncho(390);
    render(<WorkbenchHeader />);
    const menu = await abrirMenu();
    fireEvent.click(within(menu).getByRole("menuitemradio", { name: es.lienzo.vista.datos }));
    expect(STATE.setWbVista).toHaveBeenCalledWith("datos");
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
  });

  it("Exportar abre el suyo, que se cierra con su propio «cerrar»", async () => {
    simularAncho(390);
    render(<WorkbenchHeader />);
    const menu = await abrirMenu();
    fireEvent.click(within(menu).getByRole("menuitem", { name: es.exportar.boton }));
    fireEvent.click(await screen.findByRole("button", { name: "exportar csv" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "exportar csv" })).toBeNull());
    // Se puede volver a abrir: el estado de la hoja se ha soltado.
    fireEvent.click(within(await abrirMenu()).getByRole("menuitem", { name: es.exportar.boton }));
    await screen.findByRole("button", { name: "exportar csv" });
  });

  it("guardar desde el ⋯ guarda la versión siguiente del escenario activo", async () => {
    simularAncho(390);
    STATE.escenarioActivo = ESCENARIO;
    guardarVersion.mockResolvedValue({ numero: 4 });
    render(<WorkbenchHeader />);
    const menu = await abrirMenu();
    fireEvent.click(within(menu).getByRole("menuitem", { name: "Guardar «Mi análisis» como v4" }));
    await waitFor(() => expect(guardarVersion).toHaveBeenCalledWith({ id: "e1", payload: {} }));
    await waitFor(() => expect(STATE.setEscenarioActivo).toHaveBeenCalledWith({ ...ESCENARIO, version: 4 }));
  });
});
