import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { conColumnas } from "@/lib/__tests__/_columnas";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

// La pestaña JSON vuelca lo que ya resuelven los demás hooks: estas pruebas fijan
// qué sección enseña qué, que el agente se resuelve con el MISMO par (nivel, código)
// que «Ver en el explorador» y que las facetas no se piden hasta desplegarlas.

const resolverAgente = vi.fn();
const getFicha = vi.fn();
const getFaceta = vi.fn();

const ITEM: ResultadoAmbito = conColumnas({
  id: 1, clave: "28", nombre: "Madrid", ganador: null, partidos: [], participacion: null,
  indicadores: { pib: 300 },
}) as ResultadoAmbito;

const STATE = {
  hierarchy: { raiz: { nivel: "pais", nombre: "España" } },
  eleccionId: "e",
  nivel: "provincia",
  drillPath: [],
  activeVersionId: "real",
  dato: { metrica: { kind: "indicador", codigo: "pib" } },
  lens: "ganador",
  representacion: "areas",
  fronterasVisibles: true,
  comparacion: null,
  activeGlobalVersionId: null,
  seleccion: null as { nivel: string; codigo: string } | null,
  selectedCodigo: null as string | null,
  activeGroupId: null,
  wbVista: "dividida",
  wbPanelTab: "json",
  fuenteFronteras: null,
  asOf: null,
};

vi.mock("@/lib/store", () => ({ useAppStore: (sel: (s: typeof STATE) => unknown) => sel(STATE) }));
vi.mock("@/lib/vista/useVistaUrl", () => ({ estadoVistaDe: (s: typeof STATE) => ({ nivel: s.nivel }) }));
vi.mock("@/lib/vista/urlVista", () => ({ vistaAParams: () => new URLSearchParams("n=provincia") }));
vi.mock("@/lib/store/selectors", () => ({
  selectContextoActivo: (s: typeof STATE) => ({ eleccionId: s.eleccionId, nivel: s.nivel, ambito: null }),
}));
// El dominio de lo que se mira: el panel enseña su id (fase 2, E16: antes, el binario de la interfaz).
vi.mock("@/lib/hooks/useDominioActivo", () => ({ useDominioActivo: () => ({ id: "electoral" }) }));
vi.mock("@/lib/query/useTerritoryData", () => ({
  useCoordenadaActiva: () => ({ nivel: "provincia", drillPath: [] }),
  useTerritoryData: () => ({
    geom: { type: "FeatureCollection", features: [{ type: "Feature", geometry: {}, properties: {} }] },
    items: [ITEM],
    itemsBase: [ITEM],
    error: null,
    fusionesAplicadas: [],
    extensiones: {},
    loading: false,
    // Las filas por nivel del punto único (fase 3, C6b: antes `provItems` y `scenProvItems`).
    filasNivel: (n: string) => (n === "provincia" ? [ITEM] : []),
    nivelesConFilas: ["provincia"],
    paisItems: [],
  }),
}));
vi.mock("@/lib/query/useDatoActivo", () => ({
  useDatoActivo: () => ({
    metrica: { kind: "indicador", codigo: "pib" },
    reqs: [],
    loading: false,
    periodoActivo: "2015",
    fuenteResuelta: "ine",
    resolucionActiva: null,
    combinacion: null,
    licenciaActiva: null,
    reqProcedencia: null,
    periodoByCodigo: new Map([["pib", "2015"]]),
    enriquecer: (x: unknown) => x,
  }),
}));
vi.mock("@/lib/agentes/cliente", () => ({
  resolverAgente: (...a: unknown[]) => resolverAgente(...a),
  getFicha: (...a: unknown[]) => getFicha(...a),
  getFaceta: (...a: unknown[]) => getFaceta(...a),
}));
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a>,
}));

import DepuracionPanel from "@/components/panels/DepuracionPanel";
import type { ResultadoAmbito } from "@/lib/dominios/electoral/tipos";

const FICHA = {
  urn: "entidad:id:7",
  tipo: {
    clave: "entidad",
    facetas: [
      { clave: "ficha", tipo: "ficha", rol: null, label: "Ficha", descripcion: "", orden: 0 },
      { clave: "hijos", tipo: "hijos", rol: null, label: "Divisiones", descripcion: "", orden: 1 },
    ],
  },
  nombre: "Madrid",
  campos: { tipo: "territorio" },
  codigos: [],
  niveles: [],
  conteos: { hijos: 2 },
  mapa: { nivel: "provincia", codigo: "28" },
  mapaHist: null,
};

function pintar() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <DepuracionPanel />
    </QueryClientProvider>,
  );
}

const volcados = () => screen.getAllByTestId("volcado-json").map((p) => p.textContent ?? "");
const desplegar = (nombre: RegExp) => fireEvent.click(screen.getByRole("button", { name: nombre }));

beforeEach(() => {
  STATE.seleccion = null;
  STATE.selectedCodigo = null;
  resolverAgente.mockReset().mockResolvedValue({ urn: "entidad:id:7" });
  getFicha.mockReset().mockResolvedValue(FICHA);
  getFaceta.mockReset().mockResolvedValue({
    faceta: FICHA.tipo.facetas[1],
    columnas: [{ clave: "nombre", label: "Nombre" }],
    filas: [{ nombre: "Alcalá" }, { nombre: "Getafe" }],
    cursor: null,
  });
});
afterEach(cleanup);

describe("DepuracionPanel", () => {
  it("abre la Vista con la URL y la coordenada, y sin selección no pide ningún agente", () => {
    pintar();
    const [vista] = volcados();
    expect(vista).toContain('"url": "/?n=provincia"');
    expect(vista).toContain('"dominio": "electoral"');
    // Las demás secciones arrancan plegadas: solo hay un volcado.
    expect(volcados()).toHaveLength(1);

    desplegar(/Ubicación seleccionada/);
    expect(screen.getAllByText("Sin ubicación seleccionada").length).toBeGreaterThan(0);
    expect(resolverAgente).not.toHaveBeenCalled();
  });

  it("el dato activo resume el pipeline sin volcar la geometría ni las listas", () => {
    pintar();
    desplegar(/Dato activo/);
    const dato = volcados()[1];
    expect(dato).toContain('"periodoActivo": "2015"');
    expect(dato).toContain('"pib": "2015"'); // el Map se vuelca como objeto
    expect(dato).toContain('"features": 1'); // la FeatureCollection, resumida
    expect(dato).toContain('"items": 1');
    expect(dato).not.toContain("Madrid"); // ningún item entero
    expect(dato).not.toContain("enriquecer"); // ninguna función
  });

  it("con una ubicación seleccionada vuelca su item y resuelve su agente como «Ver en el explorador»", async () => {
    STATE.seleccion = { nivel: "provincia", codigo: "28" };
    STATE.selectedCodigo = "28";
    pintar();

    desplegar(/Ubicación seleccionada/);
    expect(volcados()[1]).toContain('"clave": "28"');
    // Fase 4 (D6c): el item se vuelca tal cual, con sus medidas en celdas (`valores`).
    expect(volcados()[1]).toContain('"ind:pib": {');
    expect(volcados()[1]).toContain('"v": 300');

    await waitFor(() => expect(resolverAgente).toHaveBeenCalledWith("provincia", "28"));
    await waitFor(() => expect(getFicha).toHaveBeenCalled());
    expect(getFicha.mock.calls[0][0]).toBe("entidad:id:7");

    desplegar(/Agente \(explorador\)/);
    await waitFor(() => expect(screen.getByText("Ficha")).toBeTruthy());
    expect(volcados().some((v) => v.includes('"urn": "entidad:id:7"'))).toBe(true);
    // El enlace al explorador apunta al mismo agente (`urnAPath` codifica los dos puntos).
    expect(screen.getByRole("link", { name: /Explorador/ }).getAttribute("href")).toBe(
      "/explorador/entidad%3Aid%3A7",
    );

    // Las facetas se piden solo al desplegarlas, de 50 en 50.
    expect(getFaceta).not.toHaveBeenCalled();
    desplegar(/Divisiones/);
    await waitFor(() => expect(getFaceta).toHaveBeenCalled());
    expect(getFaceta.mock.calls[0].slice(0, 2)).toEqual(["entidad:id:7", "hijos"]);
    expect(getFaceta.mock.calls[0][3]).toMatchObject({ limite: 50 });
    await waitFor(() => expect(volcados().some((v) => v.includes("Getafe"))).toBe(true));
  });

  it("una fusión seleccionada no tiene agente y no se intenta resolver", () => {
    STATE.seleccion = { nivel: "provincia", codigo: "FUS:abc" };
    STATE.selectedCodigo = "FUS:abc";
    pintar();
    desplegar(/Agente \(explorador\)/);
    expect(screen.getByText("Las fusiones y agregados no tienen agente")).toBeTruthy();
    expect(resolverAgente).not.toHaveBeenCalled();
  });

  it("«Copiar» lleva al portapapeles el mismo JSON que se ve", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    pintar();
    fireEvent.click(screen.getAllByRole("button", { name: "Copiar JSON" })[0]);
    await waitFor(() => expect(writeText).toHaveBeenCalled());
    expect(writeText.mock.calls[0][0]).toBe(volcados()[0]);
  });
});
