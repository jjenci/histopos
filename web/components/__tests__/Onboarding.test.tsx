import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { construirEje, lecturaDeMarcas, type CoberturaFuente } from "@/lib/core/ejeTiempo";
import { useAppStore } from "@/lib/store";
import { t } from "@/lib/i18n";
import { es } from "@/lib/i18n/es";

// El onboarding en tres pasos (§6.3): cada paso es un diálogo NO modal anclado a la interfaz
// de verdad (la ficha Dato, el asa de la cinta, la ⓘ de la cifra), con una acción que se hace
// de verdad, «Ya sé usarlo» siempre a la vista y Esc para cerrarlo. Si el ancla no se ve, el
// paso la saca o se degrada a un panel centrado. Se monta fuera del lienzo y lo reabre
// ⋯ › Ayuda.
//
// Los primeros casos montan el onboarding solo, sobre un shell de mentira con sus anclas. El
// último monta el Workbench con la cabecera de verdad (sus vecinos, sustituidos) y la cinta de
// verdad, como `WorkbenchSaltos.test.tsx`.

// ── Lo pesado del Workbench, sustituido (solo lo usa el último bloque) ──────────────────────
const COBERTURA: CoberturaFuente[] = [
  { sourceId: "ine_v", dataset: "ine", estado: "vigente", rangos: [[2015, 2024]], orden: 0 },
];
let montado: Record<string, unknown>;
vi.mock("@/lib/query/useEjeTiempo", () => ({
  useEjeTiempo: () => montado,
  useLineaTemporalUnica: () => {},
}));
vi.mock("@/lib/query/useEscenarios", () => ({
  useEscenarios: () => ({ saveVersion: { mutateAsync: vi.fn(), isPending: false } }),
}));
vi.mock("@/lib/store/resetear", () => ({ resetearTodo: vi.fn() }));
vi.mock("@/components/workbench/FichasVista", () => ({
  default: () => (
    <button type="button" data-ficha="dato">
      Dato
    </button>
  ),
}));
vi.mock("@/components/workbench/BuscadorUniversal", () => ({ default: () => null }));
vi.mock("@/components/workbench/ChipEnlaceCompartido", () => ({ default: () => null }));
vi.mock("@/components/workbench/BotonCompartir", () => ({ default: () => null, ContenidoCompartir: () => null }));
vi.mock("@/components/workbench/BotonExportar", () => ({ default: () => null, ContenidoExportar: () => null }));
vi.mock("@/components/workbench/MenuVistas", () => ({ default: () => null }));
vi.mock("@/components/shell/AppNav", () => ({ AppNav: () => null }));
vi.mock("@/components/workbench/Sidebar", () => ({ default: () => <nav aria-label="rail" /> }));
vi.mock("@/components/workbench/PanelDatos", () => ({
  default: () => (
    <aside aria-label="Panel de datos">
      <section data-testid="inspector-franja">
        <button type="button" data-disparador-procedencia="">
          ⓘ
        </button>
      </section>
    </aside>
  ),
}));
vi.mock("@/components/workbench/BottomBar", () => ({ default: () => <footer /> }));
vi.mock("@/components/workbench/AvisosVista", () => ({ ID_RESUMEN_LIENZO: "lienzo-resumen", default: () => null }));
vi.mock("@/components/map/MapCanvas", () => ({ default: () => <div data-mapa="principal" /> }));
vi.mock("@/components/map/LeyendaFuente", () => ({ AvisoSinDato: () => null }));
vi.mock("@/lib/vista/ConfirmarNivel", () => ({ default: () => null }));
vi.mock("@/lib/vista/ResolverAmbitoEnlace", () => ({ default: () => null }));
vi.mock("@/lib/vista/VistaUrlProvider", () => ({
  VistaUrlProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock("@/lib/query/TerritoryDataProvider", () => ({
  TerritoryDataProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock("@/lib/query/useSyncSistemaClasificacion", () => ({ useSyncSistemaClasificacion: () => {} }));
vi.mock("@/lib/query/versionGeo", () => ({ useVersionGeo: () => {} }));
vi.mock("@/lib/query/useAnioVigente", () => ({ useSincronizarAnioVigente: () => {} }));
vi.mock("@/lib/dominios/electoral/useElecciones", () => ({ useCoherenciaEleccion: () => {} }));

import Onboarding from "@/components/workbench/Onboarding";
import Workbench, { ID_LIENZO } from "@/components/workbench/Workbench";

const INICIAL = useAppStore.getState();
const P = es.onboarding.pasos;

// ── El shell de mentira: las tres anclas, con lo que oculta cada vista ──────────────────────
const alPulsarFicha = vi.fn();
const alPulsarProcedencia = vi.fn();

function Escena({
  cabecera = true,
  cinta = true,
  franja = "procedencia",
}: {
  cabecera?: boolean;
  cinta?: boolean;
  franja?: "procedencia" | "sinProcedencia" | null;
}) {
  const vista = useAppStore((s) => s.wbVista);
  return (
    <div>
      {cabecera && (
        <header>
          <button type="button" data-ficha="dato" onClick={alPulsarFicha}>
            Dato
          </button>
        </header>
      )}
      <main className={vista === "datos" ? "hidden" : ""}>
        {cinta && (
          <div id="cinta">
            <div role="slider" tabIndex={0} aria-valuenow={2022} aria-label="año" />
          </div>
        )}
      </main>
      {vista !== "mapa" && (
        <aside aria-label="Panel de datos">
          {franja && (
            <section data-testid="inspector-franja">
              {franja === "procedencia" && (
                <button type="button" data-disparador-procedencia="" onClick={alPulsarProcedencia}>
                  ⓘ
                </button>
              )}
            </section>
          )}
        </aside>
      )}
      <Onboarding />
    </div>
  );
}

/** Una caja de mentira para `getBoundingClientRect`. */
const caja = (x: number, y: number, w: number, h: number) =>
  ({ x, y, left: x, top: y, width: w, height: h, right: x + w, bottom: y + h, toJSON: () => ({}) }) as DOMRect;

const dialogo = () => screen.getByTestId("onboarding");
const capa = () => screen.getByTestId("onboarding-ancla");
/** Dónde está la capa muda de la que cuelga el popover. */
const posicionCapa = () => {
  const { left, top, width, height } = capa().style;
  return { left, top, width, height };
};
const boton = (nombre: string) => within(dialogo()).getByRole("button", { name: nombre });
const siguiente = () => fireEvent.click(boton(es.onboarding.siguiente));

beforeEach(() => {
  useAppStore.setState(INICIAL, true);
  useAppStore.setState({ onboardingDismissed: false, wbVista: "dividida", wbPanelTab: "tabla" });
  montado = {
    eje: construirEje({ cobertura: COBERTURA, aniosHist: [], historicoActivo: false, anioActual: 2026 }),
    anio: 2022,
    irAAnio: vi.fn(),
    irAMarca: vi.fn(),
    lectura: lecturaDeMarcas(null, false),
    cursor: null,
    ejeDeDatos: true,
    historicoActivo: false,
    mapaConTiempo: false,
    cobertura: COBERTURA,
    datasets: { codigos: ["ine"], nombre: (d: string) => d, color: () => "red" },
    resolucion: null,
  };
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => setTimeout(() => cb(0), 0));
  vi.stubGlobal("cancelAnimationFrame", (id: number) => clearTimeout(id));
  // jsdom no maqueta: todo «se ve» salvo lo que va dentro de un `hidden` de Tailwind.
  vi.spyOn(Element.prototype, "getClientRects").mockImplementation(function (this: Element) {
    return (this.closest(".hidden") ? [] : [{}]) as unknown as DOMRectList;
  });
  // Cada ancla, en un sitio distinto de la pantalla.
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    if (this.matches('[data-ficha="dato"]')) return caja(120, 10, 90, 22);
    if (this.matches('[role="slider"]')) return caja(600, 700, 12, 28);
    if (this.matches("[data-disparador-procedencia]")) return caja(1100, 140, 16, 16);
    if (this.matches("aside")) return caja(1000, 48, 440, 800);
    return caja(0, 0, 0, 0);
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  alPulsarFicha.mockReset();
  alPulsarProcedencia.mockReset();
});

describe("Onboarding: tres pasos anclados", () => {
  it("cerrado no pinta nada", () => {
    useAppStore.setState({ onboardingDismissed: true });
    render(<Escena />);
    expect(screen.queryByTestId("onboarding")).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("paso 1: diálogo no modal anclado a la ficha Dato, con tres vistas de fábrica y «Otro dato…»", () => {
    render(<Escena />);
    const d = screen.getByRole("dialog", {
      name: t("onboarding.etiqueta", { paso: 1, total: 3, titulo: P.dato.titulo }),
    });
    expect(d.hasAttribute("aria-modal")).toBe(false);
    expect(d.contains(dialogo())).toBe(true);
    expect(dialogo().dataset.paso).toBe("dato");
    expect(dialogo().dataset.ancla).toBe("ficha");
    // La capa muda de la que cuelga el popover copia la caja de la ficha.
    expect(posicionCapa()).toEqual({ left: "120px", top: "10px", width: "90px", height: "22px" });
    expect(within(d).getByRole("heading", { name: P.dato.titulo })).toBeTruthy();
    const vistas = within(within(d).getByRole("list", { name: P.dato.vistas })).getAllByRole("button");
    expect(vistas.map((b) => b.querySelector("span")?.textContent)).toEqual([
      "Política",
      "Económica",
      "Demografía y cultura",
      P.dato.otroDato,
    ]);
    // En el paso 1 no hay «Anterior».
    expect(within(d).queryByRole("button", { name: es.onboarding.anterior })).toBeNull();
  });

  it("una vista de fábrica se aplica de verdad y lleva al paso 2", () => {
    render(<Escena />);
    fireEvent.click(within(dialogo()).getByRole("button", { name: /^Económica/ }));
    expect(useAppStore.getState().vistaActiva?.id).toBe("economica");
    expect(dialogo().dataset.paso).toBe("cinta");
  });

  it("«Otro dato…» deja sitio (paso 2) y abre la ficha Dato", async () => {
    render(<Escena />);
    fireEvent.click(within(dialogo()).getByRole("button", { name: new RegExp(`^${P.dato.otroDato}`) }));
    expect(dialogo().dataset.paso).toBe("cinta");
    await waitFor(() => expect(alPulsarFicha).toHaveBeenCalledTimes(1));
  });

  it("paso 2: anclado al asa de la cinta; «Probar en la cinta» le da el foco para usar ← →", () => {
    render(<Escena />);
    siguiente();
    expect(dialogo().dataset.paso).toBe("cinta");
    expect(dialogo().dataset.ancla).toBe("asa");
    expect(posicionCapa()).toMatchObject({ left: "600px", top: "700px" });
    expect(screen.getByRole("dialog", { name: t("onboarding.etiqueta", { paso: 2, total: 3, titulo: P.cinta.titulo }) })).toBeTruthy();
    fireEvent.click(boton(P.cinta.probar));
    expect(document.activeElement).toBe(screen.getByRole("slider"));
  });

  it("paso 3: pide el Inspector y se ancla a la ⓘ; «Abrir la ⓘ» termina y la abre", async () => {
    render(<Escena />);
    siguiente();
    siguiente();
    expect(useAppStore.getState().wbPanelTab).toBe("inspector");
    expect(dialogo().dataset.paso).toBe("cifra");
    expect(dialogo().dataset.ancla).toBe("procedencia");
    expect(posicionCapa()).toMatchObject({ left: "1100px", top: "140px" });
    // El último paso termina en vez de seguir.
    expect(boton(es.onboarding.terminar)).toBeTruthy();
    fireEvent.click(boton(P.cifra.abrir));
    expect(useAppStore.getState().onboardingDismissed).toBe(true);
    expect(screen.queryByTestId("onboarding")).toBeNull();
    await waitFor(() => expect(alPulsarProcedencia).toHaveBeenCalledTimes(1));
  });

  it("«Anterior» vuelve al paso de antes", () => {
    render(<Escena />);
    siguiente();
    fireEvent.click(boton(es.onboarding.anterior));
    expect(dialogo().dataset.paso).toBe("dato");
    expect(dialogo().dataset.ancla).toBe("ficha");
  });

  it("«Ya sé usarlo» está en los tres pasos y lo cierra para siempre", () => {
    render(<Escena />);
    for (let i = 0; i < 3; i++) {
      expect(boton(es.onboarding.yaSe)).toBeTruthy();
      if (i < 2) siguiente();
    }
    fireEvent.click(boton(es.onboarding.yaSe));
    expect(useAppStore.getState().onboardingDismissed).toBe(true);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("Esc con el foco dentro lo cierra; pulsar fuera, no", () => {
    render(<Escena />);
    // Pulsar la interfaz (lo que piden los pasos) no lo cierra: no se cierra solo.
    fireEvent.pointerDown(screen.getByRole("slider"));
    fireEvent.mouseDown(screen.getByRole("slider"));
    fireEvent.click(screen.getByRole("slider"));
    expect(screen.queryByTestId("onboarding")).not.toBeNull();
    fireEvent.keyDown(boton(es.onboarding.siguiente), { key: "Escape" });
    expect(useAppStore.getState().onboardingDismissed).toBe(true);
    expect(screen.queryByTestId("onboarding")).toBeNull();
  });

  it("al cerrarlo, el foco vuelve a quien lo tenía al abrirse", async () => {
    useAppStore.setState({ onboardingDismissed: true });
    render(
      <>
        <button type="button">abridor</button>
        <Escena />
      </>,
    );
    const abridor = screen.getByRole("button", { name: "abridor" });
    abridor.focus();
    act(() => useAppStore.getState().showOnboarding());
    // Al abrirse, el foco entra en el diálogo (su primera tarjeta).
    await waitFor(() => expect(dialogo().contains(document.activeElement)).toBe(true));
    fireEvent.click(boton(es.onboarding.yaSe));
    await waitFor(() => expect(document.activeElement).toBe(abridor));
  });

  it("se reabre siempre en el paso 1", () => {
    render(<Escena />);
    siguiente();
    siguiente();
    fireEvent.click(boton(es.onboarding.terminar));
    expect(screen.queryByTestId("onboarding")).toBeNull();
    act(() => useAppStore.getState().showOnboarding());
    expect(dialogo().dataset.paso).toBe("dato");
  });
});

describe("Onboarding: si el ancla no se ve", () => {
  it("en «solo datos», el paso 2 saca la cinta (vista dividida) y se ancla a ella", () => {
    useAppStore.setState({ wbVista: "datos" });
    render(<Escena />);
    siguiente();
    expect(useAppStore.getState().wbVista).toBe("dividida");
    expect(dialogo().dataset.ancla).toBe("asa");
  });

  it("en «solo mapa», el paso 3 pide el Inspector; sin ⓘ se ancla a la cifra y dice qué hacer", () => {
    useAppStore.setState({ wbVista: "mapa" });
    render(<Escena franja="sinProcedencia" />);
    siguiente();
    siguiente();
    expect(useAppStore.getState().wbVista).toBe("dividida");
    expect(useAppStore.getState().wbPanelTab).toBe("inspector");
    expect(dialogo().dataset.ancla).toBe("franja");
    // Dicho a la vista (y, además, como motivo del botón deshabilitado).
    expect(within(dialogo()).getAllByText(P.cifra.sinCifra).some((el) => el.tagName === "P")).toBe(true);
    expect(boton(P.cifra.abrir).getAttribute("aria-disabled")).toBe("true");
  });

  it("sin cifra, el paso 3 se ancla al panel, y a la ⓘ en cuanto aparece", async () => {
    const { rerender } = render(<Escena franja={null} />);
    siguiente();
    siguiente();
    expect(dialogo().dataset.ancla).toBe("panel");
    rerender(<Escena franja="procedencia" />);
    await waitFor(() => expect(dialogo().dataset.ancla).toBe("procedencia"));
    expect(boton(P.cifra.abrir).getAttribute("aria-disabled")).toBeNull();
  });

  it("un dato sin cinta: el paso 2 va centrado y su acción dice por qué no se puede", () => {
    render(<Escena cinta={false} />);
    siguiente();
    expect(dialogo().dataset.paso).toBe("cinta");
    expect(dialogo().dataset.ancla).toBe("centrado");
    // Un punto en el centro de la pantalla, del que cuelga el panel.
    expect(posicionCapa()).toMatchObject({ left: "50%", top: "33%" });
    expect(within(dialogo()).getAllByText(P.cinta.sinCinta).some((el) => el.tagName === "P")).toBe(true);
    expect(boton(P.cinta.probar).getAttribute("aria-disabled")).toBe("true");
  });

  it("sin ficha Dato a la vista, el paso 1 va centrado y no ofrece «Otro dato…»", () => {
    render(<Escena cabecera={false} />);
    expect(dialogo().dataset.ancla).toBe("centrado");
    expect(within(dialogo()).getAllByRole("button", { name: /Política|Económica|Demografía/ })).toHaveLength(3);
    expect(within(dialogo()).queryByRole("button", { name: new RegExp(`^${P.dato.otroDato}`) })).toBeNull();
  });
});

// ── En el Workbench, con la cabecera y la cinta de verdad ────────────────────────────────────
class RO {
  observe() {}
  unobserve() {}
  disconnect() {}
}

describe("Onboarding en el Workbench", () => {
  it("⋯ › Ayuda lo abre fuera del lienzo, también en «solo datos», y al cerrarlo el foco vuelve al ⋯", async () => {
    vi.stubGlobal("ResizeObserver", RO);
    useAppStore.setState({ onboardingDismissed: true, wbVista: "datos" });
    const { container } = render(<Workbench />);
    const lienzo = container.querySelector(`#${ID_LIENZO}`)!;
    expect(lienzo.classList.contains("hidden")).toBe(true);

    const mas = screen.getByRole("button", { name: es.cabecera.workbench.mas });
    fireEvent.click(mas);
    const menu = await screen.findByRole("menu");
    // El gestor de foco del menú lo mueve dentro en diferido; al cerrarse, lo devuelve al ⋯.
    await waitFor(() => expect(menu.contains(document.activeElement)).toBe(true));
    fireEvent.click(within(menu).getByRole("menuitem", { name: es.cabecera.workbench.ayuda }));

    // Se abre en la tarea siguiente, con el foco ya devuelto al ⋯.
    const d = await screen.findByTestId("onboarding");
    expect(d.dataset.paso).toBe("dato");
    expect(d.dataset.ancla).toBe("ficha");
    expect(lienzo.contains(d)).toBe(false);
    expect(lienzo.contains(capa())).toBe(false);
    expect(container.firstElementChild!.contains(capa())).toBe(true);

    // Paso 2: la cinta de verdad (su asa), que sale de «solo datos».
    siguiente();
    expect(useAppStore.getState().wbVista).toBe("dividida");
    expect(dialogo().dataset.ancla).toBe("asa");
    expect(lienzo.contains(dialogo())).toBe(false);

    // Paso 3: la ⓘ del panel.
    siguiente();
    expect(dialogo().dataset.ancla).toBe("procedencia");

    fireEvent.click(boton(es.onboarding.yaSe));
    expect(screen.queryByTestId("onboarding")).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(mas));
  });
});
