// ─────────────────────────────────────────────────────────────────────────────
// EL CABLEADO de los miembros de otro nivel en los componentes (fase 4, D6c; flecos de la verificación
// de D6b). Un grupo con Burgos (provincia, la vista) y Madrid ciudad (municipio, de otro nivel) vale
// Burgos + Madrid en todas las superficies. Las funciones puras y los hooks lo prueban
// `lib/__tests__/miembrosDeFuera.test.tsx` y `mismoValor.test.tsx`; aquí, que cada componente las llame
// con el dato de fuera y con lo que se ve:
//   · `BotonExportar`: la fila del grupo en el CSV (con su miembro de fuera) y ninguna con los grupos
//     ocultos;
//   · `MapCanvas`: el color de los miembros (el valor del grupo, con el de fuera) y la segunda línea de
//     la ficha de hover (el valor del grupo, no el propio).
// La Tabla (la traza de una fórmula de un grupo con su miembro de fuera) está en `TablaPanel.test.tsx`.
// ─────────────────────────────────────────────────────────────────────────────

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAppStore } from "@/lib/store";
import { TerritoryDataProvider } from "@/lib/query/TerritoryDataProvider";
import { metricaDelDato } from "@/lib/query/useDatoActivo";
import { getMetricValue } from "@/lib/query/evaluateQuery";
import { filas, type VistaExportable } from "@/lib/export/vista";
import { formatearNumero } from "@/lib/i18n/formato";
import { t } from "@/lib/i18n";
import type { Fila } from "@/lib/core/fila";
import type { SelectionGroup } from "@/lib/types";
import { instalarRedDoble, trasCalma } from "@/lib/__tests__/_redDoble";
import { CLAVE_MUNICIPIO } from "@/lib/__tests__/_paisesPorClave";
import { aplicar, claveProvincia, INICIAL, PERIODO, POBLACION_TOTAL, pob, responderMismoValor, VALORES } from "@/lib/__tests__/_mismoValor";

const BURGOS = claveProvincia("09");
const MADRID = claveProvincia("28");
const MADRID_M = CLAVE_MUNICIPIO["28079"]!;
const GRUPO: SelectionGroup = {
  id: "g-mv", label: "Burgos y Madrid ciudad", color: "#1f77b4",
  miembros: [{ nivel: "provincia", codigo: BURGOS }, { nivel: "municipio", codigo: MADRID_M }],
};
const MADRID_CIUDAD = VALORES.poblacion.municipio[PERIODO]["28079"];
const TOTAL = pob["09"] + MADRID_CIUDAD;

vi.mock("@/lib/query/useGobierno", () => ({
  useGobierno: () => ({ porClave: new Map(), disponible: false, aviso: null, cargando: false, error: null }),
}));
vi.mock("@/lib/query/useFronterasHist", async (orig) => ({
  ...(await orig<object>()),
  useFronterasHist: () => ({ principal: null, segunda: null, creditos: [], estado: "ok" }),
  useSegundaOpinionVigente: () => {},
}));

// La exportación: lo que el botón manda exportar (la vista), sin descargar nada.
const exportadas: VistaExportable[] = [];
vi.mock("@/lib/export/vista", async (orig) => ({
  ...(await orig<object>()),
  exportarCsvVista: (v: VistaExportable) => {
    exportadas.push(v);
  },
}));

// El mapa: el lienzo de MapLibre no corre en jsdom; se guardan las props con que lo monta `MapCanvas`.
let propsMapa: Record<string, unknown> | null = null;
vi.mock("@/components/ElectionMap", () => ({
  default: (p: Record<string, unknown>) => {
    if (p.principal !== false) propsMapa = p;
    return null;
  },
}));
// La ficha de hover: su contenido, tal cual.
vi.mock("@/components/map/MapTooltip", () => ({
  default: ({ contenido }: { contenido: unknown }) => <pre data-testid="ficha">{JSON.stringify(contenido)}</pre>,
}));

/** Las ubicaciones de Madrid (provincia): su municipio, para nombrar a Madrid ciudad. */
function responder(url: string): { status: number; cuerpo: unknown } | null {
  const u = new URL(url, "http://doble");
  const p = u.searchParams;
  if (u.pathname === "/api/ubicaciones" && p.get("ambito") === MADRID && [...p].length === 1) {
    return {
      status: 200,
      cuerpo: {
        ambito: { clave: MADRID, nombre: "Madrid", codigo: "28", esquema: "ine_provincia", clase: "division", profundidad: 2, padre: null, bbox: null },
        cartografia: { id: "ign_es", conFecha: false },
        niveles: [{ clave: "3", etiqueta: "Municipio", etiquetaPlural: "Municipios", nUnidades: 1, conFrontera: true, nivelDato: "municipio" }],
        ubicaciones: [{ clave: MADRID_M, nombre: "Madrid", codigo: "28079", esquema: "ine_municipio", padre: MADRID, nHijos: 2450, profundidad: 3 }],
      },
    };
  }
  return responderMismoValor(url);
}

async function montar(nodo: ReactNode, extra: Partial<ReturnType<typeof useAppStore.getState>> = {}) {
  aplicar({ nivel: "provincia", indicador: POBLACION_TOTAL, grupos: [GRUPO] });
  useAppStore.setState(extra);
  instalarRedDoble(responder);
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <TerritoryDataProvider>{nodo}</TerritoryDataProvider>
    </QueryClientProvider>,
  );
  await trasCalma(qc);
  return qc;
}

const valorDelDato = (f: Fila) => getMetricValue(f, metricaDelDato(useAppStore.getState().dato)!);

beforeEach(() => {
  useAppStore.setState(INICIAL, true);
  exportadas.length = 0;
  propsMapa = null;
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  useAppStore.setState(INICIAL, true);
});

async function exportarCsv() {
  fireEvent.click(screen.getByRole("button", { name: t("exportar.boton") }));
  const csv = await screen.findByText(t("workbench.exportarVista.csv"));
  fireEvent.click(csv.closest("button")!);
  expect(exportadas).toHaveLength(1);
  return exportadas[0]!;
}

describe("BotonExportar con un grupo con miembros de otro nivel", () => {
  it("la fila del grupo vale Burgos + Madrid ciudad (su miembro de fuera, con su dato)", async () => {
    const { default: BotonExportar } = await import("@/components/workbench/BotonExportar");
    await montar(<BotonExportar />);
    const v = await exportarCsv();
    expect(v.grupos).toHaveLength(1);
    expect(filas(v, "es").at(-1)).toEqual({ codigo: "", nombre: GRUPO.label, valor: TOTAL });
  }, 30_000);

  it("con los grupos ocultos, ninguna fila de grupo", async () => {
    const { default: BotonExportar } = await import("@/components/workbench/BotonExportar");
    await montar(<BotonExportar />, { gruposVisibles: false });
    const v = await exportarCsv();
    expect(v.grupos ?? []).toEqual([]);
    expect(filas(v, "es").some((f) => f.nombre === GRUPO.label)).toBe(false);
  }, 30_000);
});

describe("MapCanvas con un grupo con miembros de otro nivel", () => {
  it("pinta a Burgos con el valor del grupo, que cuenta a Madrid ciudad; y la ficha lo dice debajo del propio", async () => {
    const { default: MapCanvas } = await import("@/components/map/MapCanvas");
    await montar(<MapCanvas />);
    expect(propsMapa).not.toBeNull();
    const results = propsMapa!.results as Fila[];
    const burgos = results.find((f) => f.clave === BURGOS)!;
    expect(valorDelDato(burgos)).toBe(TOTAL);
    // Madrid ciudad no se pinta (no tiene geometría): solo entra en el agregado.
    expect(results.some((f) => f.clave === MADRID_M)).toBe(false);

    // Hover sobre Burgos: su dato propio y, debajo, el del grupo.
    act(() => {
      (propsMapa!.onHoverFeature as (c: string | null, p?: { x: number; y: number }) => void)(BURGOS, { x: 10, y: 10 });
    });
    const ficha = await screen.findByTestId("ficha");
    const texto = ficha.textContent ?? "";
    expect(texto).toContain(formatearNumero(pob["09"], undefined, "es"));
    expect(texto).toContain(formatearNumero(TOTAL, undefined, "es"));
  }, 30_000);
});
