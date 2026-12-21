/**
 * Con el dominio electoral APAGADO, el lienzo no cuenta nada electoral (fase 2, E15): ni la ficha
 * de hover ni la leyenda, aunque las filas traigan el bloque electoral y la vista guardada sea la
 * de una elección (rancia: el resultado y la lente del ganador). Tampoco hay créditos, periodo
 * de los avisos ni piezas de leyenda suyas que pedir.
 *
 * Se apaga como en producción: con `NEXT_PUBLIC_DOMINIOS_APAGADOS` y los módulos recién cargados
 * (el registro lee la variable al cargarse). Lo único doblado es lo que pide datos.
 */
import { cleanup, render } from "@testing-library/react";
import type { ComponentType } from "react";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { ResultadoAmbito } from "@/lib/dominios/electoral/tipos";
import { conBloque } from "@/lib/__tests__/_bloque";

const PP = { sigla: "PP", color: "#1d4ed8", votos: 400, pct: 0.4, escanos: 3 };
const PSOE = { sigla: "PSOE", color: "#dc2626", votos: 320, pct: 0.32, escanos: 2 };
const ITEMS: ResultadoAmbito[] = [
  conBloque({
    id: 1, clave: "08", nombre: "Barcelona", ganador: PP, partidos: [PP, PSOE], escanos_circunscripcion: 32,
    participacion: { censo: 2000, votantes: 1200, validos: 1000, blancos: 10, nulos: 5, pct: 0.6 },
  }),
];

vi.mock("@/lib/query/useTerritoryData", () => ({ useTerritoryData: () => ({ items: ITEMS }) }));
vi.mock("@/lib/query/useDatoActivo", () => ({
  useDatoActivo: () => ({ metrica: null, reqProcedencia: null, periodoDe: () => null }),
}));
vi.mock("@/lib/query/useIndicadores", () => ({ useIndicadores: () => ({ indicadores: [] }) }));
vi.mock("@/lib/hooks/useClasesDelDato", () => ({ useClasesDelDato: () => null }));
vi.mock("@/lib/query/useCreditos", () => ({ useCreditos: () => ({}) }));
vi.mock("@/lib/query/useHistorico", () => ({ useHistorico: () => ({ activo: false, cobertura: null }) }));
vi.mock("@/lib/query/useFronterasHist", () => ({ useFronterasHist: () => ({ creditos: [] }) }));
vi.mock("@/components/procedencia/CreditosFuentes", () => ({ CreditosFuentes: () => null }));
vi.mock("@/components/procedencia/LinajePopover", () => ({ BotonFuenteDato: () => null }));
vi.mock("@/components/map/LeyendaFuente", () => ({ LeyendaFuenteActiva: () => null }));

let m: {
  useAppStore: typeof import("@/lib/store").useAppStore;
  ContenidoLeyenda: ComponentType;
  INTERFAZ: typeof import("@/lib/dominios/interfaz").INTERFAZ;
  REGISTRO: typeof import("@/lib/dominios/registro").REGISTRO;
  construirFicha: typeof import("@/lib/core/tooltip").construirFicha;
  t: typeof import("@/lib/i18n").t;
};

beforeAll(async () => {
  vi.stubEnv("NEXT_PUBLIC_DOMINIOS_APAGADOS", "electoral");
  vi.resetModules();
  m = {
    useAppStore: (await import("@/lib/store")).useAppStore,
    ContenidoLeyenda: (await import("@/components/map/MapLegend")).ContenidoLeyenda,
    INTERFAZ: (await import("@/lib/dominios/interfaz")).INTERFAZ,
    REGISTRO: (await import("@/lib/dominios/registro")).REGISTRO,
    construirFicha: (await import("@/lib/core/tooltip")).construirFicha,
    t: (await import("@/lib/i18n")).t,
  };
  // La vista de una elección guardada antes de apagar el dominio, tal cual (sin sanear).
  m.useAppStore.setState({
    dato: { ...m.useAppStore.getState().dato, metrica: { kind: "resultado" } as never },
    lens: { kind: "ganador" } as never,
  });
}, 60_000);

afterEach(cleanup);
afterAll(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

/** Lo que dice el lienzo de lo electoral: los rótulos de sus bloques y las siglas. */
const ELECTORAL = () => [
  m.t("nucleo.tooltip.ganador", undefined, "es"),
  m.t("nucleo.tooltip.participacion", undefined, "es"),
  m.t("nucleo.tooltip.censo", undefined, "es"),
  m.t("nucleo.tooltip.escanosEnJuego", undefined, "es"),
  "PP",
  "PSOE",
];

describe("el lienzo con el dominio electoral apagado", () => {
  it("el registro no lo tiene: ningún dominio activo con la vista rancia", () => {
    expect(m.REGISTRO.encendido("electoral")).toBe(false);
    const s = m.useAppStore.getState();
    expect(m.REGISTRO.dominioActivo(s.dato.metrica, s.lens)).toBeNull();
  });

  it("la ficha de hover no cuenta el resultado aunque la fila lo traiga", () => {
    const [fila] = ITEMS;
    const s = m.useAppStore.getState();
    const activo = m.REGISTRO.dominioActivo(s.dato.metrica, s.lens)?.id ?? null;
    const ctx = { dato: null, comparacion: null, locale: "es" as const };
    // Ni con el dominio activo (ninguno) ni pidiéndoselo por su id.
    expect(m.INTERFAZ.ficha("electoral", fila, ctx)).toBeNull();
    const ficha = m.construirFicha(fila, { nivelLabel: "Provincia", aportacion: m.INTERFAZ.ficha(activo, fila, ctx) });
    const rotulos = [...ficha.filas, ...ficha.extra].map((f) => f.label);
    for (const r of ELECTORAL()) expect(rotulos).not.toContain(r);
  });

  it("la leyenda no pinta partidos: con la lente del ganador rancia, el mapa político", () => {
    const { container } = render(<m.ContenidoLeyenda />);
    const texto = container.textContent ?? "";
    expect(texto).not.toContain(m.t("mapa.leyendaMapa.partidoGanador", undefined, "es"));
    expect(texto).not.toContain("PP");
    expect(container.querySelector('[data-testid="leyenda-politico"]')).not.toBeNull();
    expect(m.INTERFAZ.leyendaLente("ganador")).toBeNull();
  });

  it("ni créditos ni marcas en la cinta (ni periodo de los avisos, que lo da su cursor)", () => {
    expect(m.INTERFAZ.creditos("electoral")).toBeNull();
    expect(m.REGISTRO.dominios.some((d) => d.marcasTiempo)).toBe(false);
  });
});
