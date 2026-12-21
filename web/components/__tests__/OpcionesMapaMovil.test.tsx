import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { es } from "@/lib/i18n/es";
import { ocultoA } from "./anchoSimulado";

// El ⚙ del mapa en móvil (§8): reúne los chips de escritorio escribiendo en el mismo estado.

const STATE = {
  navegacionZoom: true,
  setNavegacionZoom: vi.fn(),
  resetFrontera: vi.fn(),
  representacion: "areas" as "areas" | "puntos",
  setRepresentacion: vi.fn(),
  fronterasSuperiores: true,
  setFronterasSuperiores: vi.fn(),
  fronterasVisibles: true,
  setFronterasVisibles: vi.fn(),
  selectionGroups: [] as Array<{ miembros: unknown[] }>,
  gruposVisibles: true,
  setGruposVisibles: vi.fn(),
  gruposEstilo: "relleno",
  setGruposEstilo: vi.fn(),
  fusiones: [] as unknown[],
  fusionesVisibles: true,
  setFusionesVisibles: vi.fn(),
  setFuenteFronteras: vi.fn(),
  fuenteFronteras: null,
  mapaBase: { fronteras: true, ciudades: true, carreteras: true },
  mapaBaseHist: { fronteras: false, ciudades: false, carreteras: false },
  setCapasBase: vi.fn(),
};
const FUENTES = {
  fuentes: [] as Array<{ sourceId: string; nombre: string }>,
  activa: null as string | null,
  porDefecto: null as string | null,
  hayEleccion: false,
};

vi.mock("@/lib/store", () => ({ useAppStore: (sel: (s: typeof STATE) => unknown) => sel(STATE) }));
vi.mock("@/lib/query/useFuentesFronteras", () => ({ useFuentesFronteras: () => FUENTES }));

import OpcionesMapaMovil from "@/components/map/OpcionesMapaMovil";

const T = es.lienzo.opcionesMapa;
const abrir = () => fireEvent.click(screen.getByRole("button", { name: T.boton }));

beforeEach(() => {
  for (const v of Object.values(STATE)) if (typeof v === "function") (v as ReturnType<typeof vi.fn>).mockClear();
  STATE.representacion = "areas";
  STATE.selectionGroups = [];
  STATE.fusiones = [];
  FUENTES.fuentes = [];
  FUENTES.hayEleccion = false;
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("OpcionesMapaMovil", () => {
  it("el mapa base: dos modos y cada grupo de capas", () => {
    render(<OpcionesMapaMovil />);
    abrir();
    const actual = screen.getByRole("menuitemradio", { name: es.lienzo.mapaBase.actual });
    expect(actual.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(screen.getByRole("menuitemradio", { name: es.lienzo.mapaBase.geografico }));
    expect(STATE.setCapasBase).toHaveBeenCalledWith({ fronteras: false, ciudades: false, carreteras: false });
    fireEvent.click(screen.getByRole("menuitemcheckbox", { name: es.lienzo.mapaBase.carreteras }));
    expect(STATE.setCapasBase).toHaveBeenCalledWith({ carreteras: false });
  });

  it("solo existe por debajo de sm", () => {
    render(<OpcionesMapaMovil />);
    const boton = screen.getByRole("button", { name: T.boton });
    expect(ocultoA(boton, 390)).toBe(false);
    expect(ocultoA(boton, 640)).toBe(true);
  });

  it("abre un menú con la navegación por zoom; apagarla limpia la frontera", () => {
    render(<OpcionesMapaMovil />);
    abrir();
    const zoom = screen.getByRole("menuitemcheckbox", { name: new RegExp(T.navegacionZoom) });
    expect(zoom.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(zoom);
    expect(STATE.setNavegacionZoom).toHaveBeenCalledWith(false);
    expect(STATE.resetFrontera).toHaveBeenCalled();
  });

  it("Áreas / Asentamientos como radio; «Líneas de frontera» solo con puntos", () => {
    render(<OpcionesMapaMovil />);
    abrir();
    expect(screen.queryByRole("menuitemcheckbox", { name: T.fronteras })).toBeNull();
    fireEvent.click(screen.getByRole("menuitemradio", { name: T.asentamientos }));
    expect(STATE.setRepresentacion).toHaveBeenCalledWith("puntos");
  });

  it("con puntos aparece «Líneas de frontera»", () => {
    STATE.representacion = "puntos";
    render(<OpcionesMapaMovil />);
    abrir();
    fireEvent.click(screen.getByRole("menuitemcheckbox", { name: T.fronteras }));
    expect(STATE.setFronterasVisibles).toHaveBeenCalledWith(false);
  });

  it("grupos, fusiones y fuente de fronteras solo cuando hay algo que decidir", () => {
    render(<OpcionesMapaMovil />);
    abrir();
    expect(screen.queryByRole("menuitemcheckbox", { name: T.grupos })).toBeNull();
    expect(screen.queryByRole("menuitemcheckbox", { name: T.fusiones })).toBeNull();
    expect(screen.queryByRole("group", { name: T.fuenteFronteras })).toBeNull();
    cleanup();

    STATE.selectionGroups = [{ miembros: [1] }];
    STATE.fusiones = [{}];
    FUENTES.fuentes = [{ sourceId: "ne", nombre: "Natural Earth" }, { sourceId: "gb", nombre: "geoBoundaries" }];
    FUENTES.activa = "ne";
    FUENTES.porDefecto = "ne";
    FUENTES.hayEleccion = true;
    render(<OpcionesMapaMovil />);
    abrir();
    fireEvent.click(screen.getByRole("menuitemradio", { name: T.frontera }));
    expect(STATE.setGruposEstilo).toHaveBeenCalledWith("frontera");
    fireEvent.click(screen.getByRole("menuitemcheckbox", { name: T.fusiones }));
    expect(STATE.setFusionesVisibles).toHaveBeenCalledWith(false);
    const ne = screen.getByRole("menuitemradio", { name: "Natural Earth" });
    expect(ne.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(screen.getByRole("menuitemradio", { name: "geoBoundaries" }));
    expect(STATE.setFuenteFronteras).toHaveBeenCalledWith("gb");
    // Elegir la de defecto se guarda como null (como en el selector de escritorio).
    abrir();
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Natural Earth" }));
    expect(STATE.setFuenteFronteras).toHaveBeenCalledWith(null);
  });

  it("la cartografía histórica lleva la etiqueta beta; la moderna no", () => {
    FUENTES.fuentes = [{ sourceId: "ne", nombre: "Natural Earth" }, { sourceId: "openhistoricalmap", nombre: "OpenHistoricalMap" }];
    FUENTES.activa = "ne";
    FUENTES.porDefecto = "ne";
    FUENTES.hayEleccion = true;
    render(<OpcionesMapaMovil />);
    abrir();
    const beta = `${es.dominios.etiquetaBeta.texto} ${es.dominios.etiquetaBeta.lector}`;
    expect(screen.getByRole("menuitemradio", { name: `OpenHistoricalMap ${beta}` })).toBeTruthy();
    expect(screen.getByRole("menuitemradio", { name: "Natural Earth" }).textContent).not.toContain(es.dominios.etiquetaBeta.texto);
  });
});
