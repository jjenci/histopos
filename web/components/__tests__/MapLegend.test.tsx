import { describe, it, expect, vi, afterEach } from "vitest";
import { conColumnas } from "@/lib/__tests__/_columnas";
import { render, screen, cleanup } from "@testing-library/react";

// El mapa ya no raya lo reconstruido (se retiró a petición del usuario): la leyenda ya no
// tiene la línea «Rayado = valor reconstruido…» ni su muestra diagonal, aunque lo que se
// pinta traiga valores reconstruidos, repartidos o aproximados. Lo dicen el «≈» y el
// BadgeProcedencia de la ficha, el Inspector, la Tabla y la lista de ubicaciones.
//
// `MapLegend` es un overlay conectado: se cortan sus hooks para montarla suelta.

const STATE = {
  // Un indicador (lo que da `useDatoActivo`, abajo): la lente no pinta.
  dato: { metrica: { kind: "indicador", codigo: "pib" } },
  lens: { kind: "politico" },
  nivel: "provincia",
  savedQueries: [],
  fuenteFronteras: null,
  leyendaMovilAbierta: false,
  setLeyendaMovilAbierta: vi.fn(),
};
const PROCEDENCIAS = [
  { tipo: "reconstruido", desde: "municipio", n: 3 },
  { tipo: "repartido" },
  { tipo: "aproximado" },
];
const items = PROCEDENCIAS.map(
  (p, i) =>
    conColumnas({
      clave: `0${i + 1}`,
      nombre: `U${i + 1}`,
      ganador: null,
      indicadores: { pib: 100 + i },
      indicadoresProcedencia: { pib: p },
    }) as unknown as ResultadoAmbito,
);

vi.mock("@/lib/store", () => ({ useAppStore: (sel: (s: typeof STATE) => unknown) => sel(STATE) }));
vi.mock("@/lib/query/useTerritoryData", () => ({ useTerritoryData: () => ({ items }) }));
vi.mock("@/lib/query/useDatoActivo", () => ({
  useDatoActivo: () => ({ metrica: { kind: "indicador", codigo: "pib" }, reqProcedencia: null, periodoDe: () => null }),
}));
vi.mock("@/lib/query/useIndicadores", () => ({ useIndicadores: () => ({ indicadores: [] }) }));
vi.mock("@/lib/hooks/useClasesDelDato", () => ({ useClasesDelDato: () => null }));
vi.mock("@/lib/query/useCreditos", () => ({ useCreditos: () => ({}) }));
let historicoActivo = false;
let creditosHist: unknown[] = [];
vi.mock("@/lib/query/useHistorico", () => ({ useHistorico: () => ({ activo: historicoActivo, cobertura: null }) }));
vi.mock("@/lib/query/useFronterasHist", () => ({
  useFronterasHist: () => ({ creditos: creditosHist, interpretacion: creditosHist.length > 0, estado: "ok", principal: null, anio: null, segundaVacia: false }),
}));
vi.mock("@/components/procedencia/CreditosFuentes", () => ({
  CreditosFuentes: ({ className }: { className?: string }) => <span data-testid="creditos-boton" className={className} />,
}));
vi.mock("@/components/procedencia/LinajePopover", () => ({ BotonFuenteDato: () => null }));
vi.mock("@/components/map/LeyendaFuente", () => ({ LeyendaFuenteActiva: () => null }));
vi.mock("@/components/map/LeyendaGobierno", () => ({ default: () => null }));

import MapLegend from "@/components/map/MapLegend";
import { fireEvent } from "@testing-library/react";
import { ocultoA, simularAncho } from "./anchoSimulado";
import type { ResultadoAmbito } from "@/lib/dominios/electoral/tipos";

afterEach(() => {
  cleanup();
  historicoActivo = false;
  creditosHist = [];
});

describe("MapLegend · sin rayado de reconstruido", () => {
  it("con valores reconstruidos, repartidos y aproximados en el mapa, ni «Rayado» ni muestra diagonal", () => {
    render(<MapLegend />);
    const leyenda = screen.getByTestId("leyenda");
    // La leyenda del dato sigue ahí (su rampa)…
    expect(screen.getByTestId("leyenda-rampa")).toBeTruthy();
    // …pero sin la línea de la trama de reconstruido ni sus variantes.
    expect(leyenda.textContent).not.toMatch(/rayado/i);
    expect(leyenda.textContent).not.toMatch(/reconstruido desde ubicaciones inferiores/);
    expect(leyenda.textContent).not.toMatch(/marca suave/);
    expect(leyenda.innerHTML).not.toMatch(/repeating-linear-gradient\(45deg/);
  });
});

describe("MapLegend · el bloque de licencia de las fuentes históricas", () => {
  const CLIOPATRIA = { sourceId: "cliopatria", nombre: "Cliopatria", rol: "principal", atribucion: "x", licencia: "CC-BY-4.0", instantanea: null };

  it("con un mapa moderno, como siempre: deja pasar el cursor y el crédito se lee entero", () => {
    render(<MapLegend />);
    expect(screen.getByTestId("leyenda").className).toContain("pointer-events-none");
    expect(screen.getByTestId("creditos-boton").className).toContain("block");
  });

  it("con OHM sola, igual: no trae el bloque que lo justifica", () => {
    historicoActivo = true;
    render(<MapLegend />);
    const leyenda = screen.getByTestId("leyenda");
    expect(leyenda.className).toContain("pointer-events-none");
    expect(leyenda.className).not.toContain("overflow-y-auto");
    expect(screen.getByTestId("creditos-boton").className).toContain("block");
  });

  it("con una interpretación se desplaza por dentro y el crédito se corta a dos líneas", () => {
    historicoActivo = true;
    creditosHist = [CLIOPATRIA];
    render(<MapLegend />);
    const leyenda = screen.getByTestId("leyenda");
    expect(leyenda.className).toContain("pointer-events-auto");
    expect(leyenda.className).toContain("overflow-y-auto");
    expect(screen.getByTestId("creditos-boton").className.split(" ")).not.toContain("block");
  });
});

describe("MapLegend · en móvil (§8)", () => {
  afterEach(() => {
    STATE.leyendaMovilAbierta = false;
    STATE.setLeyendaMovilAbierta.mockClear();
    vi.unstubAllGlobals();
  });

  it("el overlay de la esquina no se pinta por debajo de sm", () => {
    render(<MapLegend />);
    const overlay = screen.getByTestId("leyenda");
    expect(ocultoA(overlay, 390)).toBe(true);
    expect(ocultoA(overlay, 640)).toBe(false);
    expect(screen.queryByRole("region", { name: "Leyenda del mapa" })).toBeNull();
  });

  it("abierta desde la BottomBar, la hoja lleva el mismo contenido (sin créditos) y Esc la cierra", () => {
    simularAncho(390);
    STATE.leyendaMovilAbierta = true;
    render(<MapLegend />);
    const hoja = screen.getByRole("region", { name: "Leyenda del mapa" });
    expect(hoja.id).toBe("hoja-leyenda");
    expect(hoja.querySelector('[data-testid="leyenda-rampa"]')).toBeTruthy();
    expect(ocultoA(hoja, 640)).toBe(true);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(STATE.setLeyendaMovilAbierta).toHaveBeenCalledWith(false);
  });

  it("tocar fuera de la hoja la cierra; tocar dentro, no", () => {
    simularAncho(390);
    STATE.leyendaMovilAbierta = true;
    render(<MapLegend />);
    const hoja = screen.getByRole("region", { name: "Leyenda del mapa" });
    fireEvent.pointerDown(hoja);
    expect(STATE.setLeyendaMovilAbierta).not.toHaveBeenCalled();
    fireEvent.pointerDown(document.body);
    expect(STATE.setLeyendaMovilAbierta).toHaveBeenCalledWith(false);
  });
});

describe("MapLegend · la hoja se cierra sola al crecer la ventana", () => {
  it("abierta y con la ventana en sm o más, se pliega (el overlay ya la enseña)", () => {
    simularAncho(1024);
    STATE.leyendaMovilAbierta = true;
    render(<MapLegend />);
    expect(STATE.setLeyendaMovilAbierta).toHaveBeenCalledWith(false);
    STATE.leyendaMovilAbierta = false;
    STATE.setLeyendaMovilAbierta.mockClear();
    vi.unstubAllGlobals();
  });
});
