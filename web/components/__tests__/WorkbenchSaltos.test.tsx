import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { construirEje, lecturaDeMarcas, type CoberturaFuente } from "@/lib/core/ejeTiempo";
import { useAppStore } from "@/lib/store";
import { resolverLandmark } from "@/lib/hooks/useF6";
import { es } from "@/lib/i18n/es";

// Los saltos del shell (§9.1 y §9.3.1): el lienzo es el `<main>`, describe el mapa con
// su resumen, y «Saltar al mapa / al panel / a la línea temporal», «Ver como tabla» y
// F6 llevan a algo que existe. Lo pesado (mapa, paneles, cabecera) se sustituye por su
// landmark; la cinta es la de verdad, con un eje construido por el núcleo.

const COBERTURA: CoberturaFuente[] = [
  { sourceId: "ine_v", dataset: "ine", estado: "vigente", rangos: [[2015, 2024]], orden: 0 },
];
let montado: Record<string, unknown>;

vi.mock("@/lib/query/useEjeTiempo", () => ({
  useEjeTiempo: () => montado,
  useLineaTemporalUnica: () => {},
}));
vi.mock("@/components/workbench/WorkbenchHeader", () => ({
  default: () => (
    <header data-z="cabecera">
      <button>marca</button>
    </header>
  ),
}));
vi.mock("@/components/workbench/Sidebar", () => ({
  default: () => (
    <div>
      <nav data-z="rail" aria-label="rail">
        <button>Datos</button>
      </nav>
      <section data-z="seccion">
        <button>gestor</button>
      </section>
    </div>
  ),
}));
vi.mock("@/components/workbench/PanelDatos", () => ({
  default: () => (
    <aside data-z="panel" aria-label="Panel de datos">
      <header>ficha del Inspector</header>
      <button>Tabla</button>
    </aside>
  ),
}));
vi.mock("@/components/workbench/BottomBar", () => ({ default: () => <footer data-z="barra">créditos</footer> }));
vi.mock("@/components/workbench/Onboarding", () => ({ default: () => null }));
vi.mock("@/components/workbench/AvisosVista", () => ({
  ID_RESUMEN_LIENZO: "lienzo-resumen",
  default: () => (
    <p id="lienzo-resumen" hidden>
      resumen
    </p>
  ),
}));
vi.mock("@/components/map/MapCanvas", () => ({
  default: () => (
    <div data-mapa="principal">
      <canvas className="maplibregl-canvas" tabIndex={0} />
    </div>
  ),
}));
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

import Workbench, { ID_LIENZO, ZONAS_F6 } from "@/components/workbench/Workbench";
import { ID_CINTA } from "@/components/workbench/Timeline";

const zonaActiva = () => (document.activeElement as HTMLElement | null)?.dataset.z ?? null;

beforeEach(() => {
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
  useAppStore.setState({ wbVista: "dividida", wbPanelTab: "inspector" });
  // Lo que se pinta después de un cambio de vista llega en el fotograma siguiente.
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => setTimeout(() => cb(0), 0));
  // jsdom no maqueta: todo «se ve» salvo lo que va dentro de un `hidden` de Tailwind.
  vi.spyOn(Element.prototype, "getClientRects").mockImplementation(function (this: Element) {
    return (this.closest(".hidden") ? [] : [{}]) as unknown as DOMRectList;
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const saltar = (nombre: string) => fireEvent.click(screen.getByRole("button", { name: nombre }));

describe("Workbench: el lienzo y sus saltos", () => {
  it("el lienzo es el único <main>, y lo describe el resumen del mapa", () => {
    const { container } = render(<Workbench />);
    const mains = container.querySelectorAll("main");
    expect(mains).toHaveLength(1);
    expect(mains[0].id).toBe(ID_LIENZO);
    expect(mains[0].getAttribute("aria-label")).toBe(es.lienzo.mapa);
    const descrito = mains[0].getAttribute("aria-describedby");
    expect(descrito && document.getElementById(descrito)).toBeTruthy();
  });

  it("cada zona de F6 existe en el shell", () => {
    const { container } = render(<Workbench />);
    const raiz = container.firstElementChild as HTMLElement;
    for (const zona of ZONAS_F6) expect(resolverLandmark(raiz, zona), zona).not.toBeNull();
    expect(resolverLandmark(raiz, `#${ID_CINTA}`)?.getAttribute("role")).toBe("region");
  });

  it("«Saltar al mapa» deja el foco en el canvas", async () => {
    const { container } = render(<Workbench />);
    saltar(es.lienzo.saltarMapa);
    await waitFor(() => expect(document.activeElement).toBe(container.querySelector("canvas")));
  });

  it("«Saltar al panel de datos» va al panel (no a la ficha que lleva dentro), y lo saca si estaba oculto", async () => {
    useAppStore.setState({ wbVista: "mapa" });
    render(<Workbench />);
    saltar(es.lienzo.saltarPanel);
    expect(useAppStore.getState().wbVista).toBe("dividida");
    await waitFor(() => expect(zonaActiva()).toBe("panel"));
  });

  it("«Saltar a la línea temporal» va al control del año de la cinta", async () => {
    useAppStore.setState({ wbVista: "datos" });
    const { container } = render(<Workbench />);
    saltar(es.lienzo.saltarCinta);
    expect(useAppStore.getState().wbVista).toBe("dividida");
    const cinta = container.querySelector(`#${ID_CINTA}`)!;
    await waitFor(() => expect(cinta.contains(document.activeElement)).toBe(true));
    expect(document.activeElement?.getAttribute("tabindex")).toBe("0");
    // El asa de la cinta, que se mueve con las flechas sin más, y no ⏮ ni ‹,
    // que van antes en el orden de tabulación.
    expect(document.activeElement?.getAttribute("role")).toBe("slider");
    expect(document.activeElement?.getAttribute("aria-valuenow")).toBe("2022");
  });

  it("«Ver como tabla» abre la Tabla en la vista dividida y lleva el foco al panel", async () => {
    useAppStore.setState({ wbVista: "mapa" });
    render(<Workbench />);
    saltar(es.lienzo.verComoTabla);
    expect(useAppStore.getState().wbPanelTab).toBe("tabla");
    expect(useAppStore.getState().wbVista).toBe("dividida");
    await waitFor(() => expect(zonaActiva()).toBe("panel"));
  });

  it("F6 recorre cabecera → rail → sección → mapa → cinta → panel → barra", () => {
    render(<Workbench />);
    const orden: (string | null)[] = [];
    for (let i = 0; i < 7; i++) {
      fireEvent.keyDown(document.activeElement ?? document.body, { key: "F6" });
      const a = document.activeElement as HTMLElement;
      orden.push(a.id === ID_LIENZO ? "mapa" : a.id === ID_CINTA ? "cinta" : zonaActiva());
    }
    expect(orden).toEqual(["cabecera", "rail", "seccion", "mapa", "cinta", "panel", "barra"]);
  });

  it("en «solo datos», F6 se salta el mapa y la cinta ocultos", () => {
    useAppStore.setState({ wbVista: "datos" });
    render(<Workbench />);
    const orden: (string | null)[] = [];
    for (let i = 0; i < 5; i++) {
      fireEvent.keyDown(document.activeElement ?? document.body, { key: "F6" });
      orden.push(zonaActiva());
    }
    expect(orden).toEqual(["cabecera", "rail", "seccion", "panel", "barra"]);
  });
});
