import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactElement } from "react";
import { sembrarJerarquia } from "@/lib/__tests__/_jerarquia";
import { CLAVE_PAIS } from "@/lib/__tests__/_paisesPorClave";
import Topo from "@/components/marca/Topo";
import TopoMarca from "@/components/marca/TopoMarca";
import { useAppStore } from "@/lib/store";
import { elegirTema } from "@/lib/marca/topo/elegir";
import { consultaUbicaciones, tokenDeAmbito } from "@/lib/query/territorio/nivelServido";
import { registrarNivelesDe } from "@/lib/__tests__/_nivelesCatalogo";

// El isotipo (docs/marca.md): decorativo salvo que se le dé título; y en el workbench
// cambia con la cinta y con el país del ámbito, no con otra cosa. El país del ámbito lo dice la
// jerarquía (fase 3, C9b): la grabada de `/api/ubicaciones`, sembrada.

const elecciones = vi.hoisted(() => ({ activa: null as null | { id: string; fecha: string; pais: string | null; pais_iso3: string | null; jurisdiccion_id: string | null } }));
vi.mock("@/lib/dominios/electoral/useElecciones", () => ({ useElecciones: () => ({ activa: elecciones.activa }) }));

const estadoInicial = useAppStore.getState();
afterEach(() => {
  cleanup();
  useAppStore.setState(estadoInicial, true);
  elecciones.activa = null;
});

const svg = () => document.querySelector("svg")!;

let qc: QueryClient;
beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new Error("sin red en el test"))));
  qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  sembrarJerarquia(qc);
});
afterEach(() => {
  qc.clear();
  vi.unstubAllGlobals();
});
/** El topo del workbench, con la caché de la jerarquía. */
const conJerarquia = (el: ReactElement) => render(<QueryClientProvider client={qc}>{el}</QueryClientProvider>);
/**
 * Un país del mundo en el drill: su código lo trae su `/api/ubicaciones?ambito=<él>` (la consulta de
 * los niveles servidos del país, la de la jerarquía; C9c: la lista de países de la jerarquía no
 * lleva código).
 */
const sembrarPais = (clave: string, codigo: string) =>
  qc.setQueryData(consultaUbicaciones(tokenDeAmbito({ nivel: "pais", codigo: clave }), null, "es").queryKey, {
    ambito: { clave, nombre: codigo, codigo, esquema: "iso_3166_1_alpha3", clase: null, profundidad: 0, padre: null, bbox: null },
    cartografia: { id: "geoboundaries_cgaz", conFecha: false },
    niveles: [],
    ubicaciones: [],
  });

describe("Topo", () => {
  it("sin título es decorativo; con título es una imagen con nombre", () => {
    render(<Topo />);
    expect(svg().getAttribute("aria-hidden")).toBe("true");
    expect(screen.queryByRole("img")).toBeNull();
    cleanup();

    render(<Topo titulo="El topo de Histopos" tema={elegirTema({ anio: -100, iso3: "ITA" })} />);
    const img = screen.getByRole("img", { name: "El topo de Histopos" });
    expect(img.getAttribute("data-epoca")).toBe("antiguedad");
    expect(img.getAttribute("data-hallazgo")).toBe("columna-jonica");
  });

  it("toma el alto pedido y el ancho de la proporción; dos topos no comparten clipPath", () => {
    render(
      <>
        <Topo tamano={22} detalle="compacto" />
        <Topo tamano={22} detalle="compacto" />
      </>,
    );
    const [a, b] = document.querySelectorAll("svg");
    expect(a.getAttribute("height")).toBe("22");
    expect(Number(a.getAttribute("width"))).toBeCloseTo((22 * 160) / 116, 3);
    const clip = (s: SVGElement) => s.querySelector("clipPath")!.id;
    expect(clip(a)).not.toBe(clip(b));
    expect(a.querySelector("g[clip-path]")!.getAttribute("clip-path")).toBe(`url(#${clip(a)})`);
  });
});

describe("TopoMarca", () => {
  it("la cinta en el 200 a. C. e Italia en el drill: antigüedad mediterránea", () => {
    // Italia por su clave (la del mapa mundial desde C3): su ISO-3, el de su ámbito en `/api/ubicaciones`.
    sembrarPais(CLAVE_PAIS.ITA, "ITA");
    useAppStore.setState({ anioVisto: -200, nivel: "1", drillPath: [{ nivel: "pais", codigo: CLAVE_PAIS.ITA }] });
    conJerarquia(<TopoMarca />);
    expect(svg().getAttribute("data-epoca")).toBe("antiguedad");
    expect(svg().getAttribute("data-region")).toBe("mediterraneo");
    expect(svg().getAttribute("data-hallazgo")).toBe("columna-jonica");
  });

  it("la escalera española en 2023 es Iberia hoy; sin cinta, manda el mapa histórico", () => {
    // Bajo la raíz (sus comunidades, sus provincias): el país de la raíz, sin nombrar ningún nivel.
    useAppStore.setState({ anioVisto: 2023, nivel: "provincia", drillPath: [{ nivel: "ccaa", codigo: "id:283089" }] });
    conJerarquia(<TopoMarca />);
    expect(svg().getAttribute("data-epoca")).toBe("actual");
    expect(svg().getAttribute("data-region")).toBe("iberia");
    cleanup();

    useAppStore.setState({ anioVisto: null, asOf: "1500", nivel: "ccaa", drillPath: [] });
    conJerarquia(<TopoMarca />);
    expect(svg().getAttribute("data-epoca")).toBe("moderna");
    expect(svg().getAttribute("data-region")).toBe("iberia");
    cleanup();

    // El mapa mundial, sin país: el mundo. Y un país del mundo en el drill (Francia), el suyo.
    useAppStore.setState({ anioVisto: 2023, asOf: null, nivel: "pais", drillPath: [] });
    conJerarquia(<TopoMarca />);
    expect(svg().getAttribute("data-region")).toBe("mundo");
    cleanup();
    sembrarPais(CLAVE_PAIS.FRA, "FRA");
    useAppStore.setState({ anioVisto: 2023, nivel: "1", drillPath: [{ nivel: "pais", codigo: CLAVE_PAIS.FRA }] });
    conJerarquia(<TopoMarca />);
    expect(svg().getAttribute("data-region")).toBe("europa");
  });

  it("con una cartografía con fecha (OHM 1900) y Francia en el drill, el suyo: de su `?ambito=<él>`, que solo se pide ahí (C9c)", async () => {
    sembrarPais(CLAVE_PAIS.FRA, "FRA");
    useAppStore.setState({
      anioVisto: null, asOf: "1900", fuenteFronteras: "openhistoricalmap", nivel: "pais",
      drillPath: [{ nivel: "pais", codigo: CLAVE_PAIS.FRA }],
    });
    conJerarquia(<TopoMarca />);
    expect(svg().getAttribute("data-region")).toBe("europa");
    cleanup();
    // Sin fecha, ni se pide: el código llega con los niveles servidos del país (la jerarquía).
    qc.clear();
    sembrarJerarquia(qc);
    useAppStore.setState({ asOf: null, fuenteFronteras: null, nivel: "1", drillPath: [{ nivel: "pais", codigo: CLAVE_PAIS.FRA }] });
    conJerarquia(<TopoMarca />);
    const pedidas = vi.mocked(fetch).mock.calls.map(([u]) => String(u));
    expect(pedidas.filter((u) => u.includes("ambito=") && !u.includes("ambito=id%3A281531")).length).toBeLessThanOrEqual(1);
  });

  it("por circunscripciones de una elección de fuera, el país es el de la elección", () => {
    elecciones.activa = { id: "de-2021", fecha: "2021-09-26", pais: "DE", pais_iso3: "DEU", jurisdiccion_id: "DE-BT" };
    // Que se mira en su cartografía lo declara el catálogo (P9b).
    registrarNivelesDe([elecciones.activa]);
    useAppStore.setState({ anioVisto: null, asOf: null, nivel: "circunscripcion", drillPath: [] });
    conJerarquia(<TopoMarca />);
    expect(svg().getAttribute("data-region")).toBe("europa");
    expect(svg().getAttribute("data-epoca")).toBe("actual");
  });
});
