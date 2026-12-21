// EL RESULTADO DEL PUNTO ÚNICO POR `/api/datos` (fase 5, P6a2): `useTerritoryData` mirando una elección
// pide el resultado de las secciones de un municipio a `/api/datos` (una petición con todas sus medidas)
// y no a `/api/results`; las filas que entrega son las de antes (las de la ruta vieja re-claveadas,
// `porSuClave`; la ruta y su interruptor se borraron en P11), con la identidad de la
// geometría que el mapa ya ha pedido; y la identidad de lo que entrega no cambia en un re-render sin
// datos nuevos (lección de C9d: un memo roto recalcula el mapa entero en cada pintura).

import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAppStore } from "@/lib/store";
import { DATO_INICIAL } from "@/lib/core/datoActivo";
import { useTerritoryDataDe, type CoordenadaVista } from "@/lib/query/useTerritoryData";
import { esResultado } from "@/lib/dominios/electoral/tipos";
import type { HierarchyData } from "@/lib/types";
import { celdasDeResultados } from "@/lib/dominios/electoral/__tests__/_celdasDeResultados";
import { CONSULTA_ELECCIONES } from "@/lib/dominios/electoral/tiempo";
import { porSuClave } from "@/lib/query/territorio/porClave";
import { cambiosDeIdentidad } from "./_identidad";
import { sembrarUbicaciones } from "./_nivelesServidos";
import { CLAVE_COMUNIDAD, CLAVE_MUNICIPIO, CLAVE_PAIS, CLAVE_PROVINCIA, CLAVE_SECCION } from "./_paisesPorClave";
import { sembrarJerarquia, sembrarRaiz } from "./_jerarquia";
import { plana } from "./_bloque";


const { ESP } = CLAVE_PAIS;
const CYL = CLAVE_COMUNIDAD["07"];
const BURGOS_P = CLAVE_PROVINCIA["09"];
const BURGOS_M = CLAVE_MUNICIPIO["09059"];
const ELECCION = "generales-2023-07-23";
const SECCIONES = [
  { clave: CLAVE_SECCION["0905901001"], cusec: "0905901001" },
  { clave: CLAVE_SECCION["0905901002"], cusec: "0905901002" },
  { clave: CLAVE_SECCION["0905902001"], cusec: "0905902001" },
];
const entidad = (clave: string) => Number(clave.slice(3));

const JERARQUIA: HierarchyData = {
  niveles: [
    { key: "subregion", depth: -2, entityType: "subregion", labelSing: "Subregión", labelPlur: "Subregiones" },
    { key: "nacion", depth: -1, entityType: "nacion", labelSing: "País", labelPlur: "Países" },
    { key: "ccaa", depth: 0, entityType: "ca", labelSing: "Comunidad autónoma", labelPlur: "Comunidades autónomas", porEntidad: true },
    { key: "provincia", depth: 1, entityType: "provincia", labelSing: "Provincia", labelPlur: "Provincias", porEntidad: true },
    { key: "municipio", depth: 2, entityType: "municipio", labelSing: "Municipio", labelPlur: "Municipios", porEntidad: true },
    { key: "seccion", depth: 3, entityType: "seccion", labelSing: "Sección censal", labelPlur: "Secciones censales", porEntidad: true },
  ],
  edges: [
    { hijoCodigo: CYL, hijoNivel: "ccaa", padreCodigo: ESP, padreNivel: "nacion" },
    { hijoCodigo: BURGOS_P, hijoNivel: "provincia", padreCodigo: CYL, padreNivel: "ccaa" },
  ],
  raiz: { codigo: ESP, nombre: "España", nivel: "nacion", codigoPais: "ESP" },
  codigos: [
    { nivel: "ccaa", clave: CYL, codigo: "07" },
    { nivel: "provincia", clave: BURGOS_P, codigo: "09" },
  ],
};

let x = 0;
const cuadrado = () => ({ type: "Polygon" as const, coordinates: [[[x, 0], [x + 1, 0], [x + 1, 1], [x, 1], [x++, 0]]] });
const seccion = (s: (typeof SECCIONES)[number]) => ({
  type: "Feature",
  id: entidad(s.clave),
  properties: { clave: s.clave, nombre: `Burgos — ${s.cusec}`, codigo: s.cusec, esquema: "ine_seccion", padre: BURGOS_M, nHijos: 0, profundidad: 4 },
  geometry: cuadrado(),
});
/** El resultado de cada sección, como lo sirve `/api/results` con `entidad=1` (un empate en la segunda). */
const voto = (sigla: string, color: string, votos: number) => ({ sigla, color, votos, pct: 0, escanos: 0 });
const filas = SECCIONES.map((s, i) => {
  const partidos = [voto("A", "#111111", 30 + (i === 1 ? 0 : i)), voto("B", "#222222", 10), voto("C", "#333333", 5)];
  const validos = 50;
  for (const p of partidos) p.pct = Math.round((p.votos / validos) * 1e6) / 1e6;
  return {
    id: 100 + i, entidad_id: entidad(s.clave), clave: s.cusec, nombre: `Burgos — ${s.cusec}`,
    partidos, ganador: { ...partidos[0]! },
    participacion: { censo: 80, votantes: 52, validos, blancos: 1, nulos: 1, pct: 52 / 80 },
  };
});
const ELECCION_FILA = {
  id: ELECCION, tipo: "generales", fecha: "2023-07-23", denominacion: "Generales 2023", jurisdiccion_id: "ES-CD",
  pais: "ES", vueltas: 1, escanos_totales: 350, tiers: [1], pais_iso3: "ESP", pais_clave: ESP,
  // Con su regla (la del motor): se simula, y su resultado va por /api/datos (P5: sin regla, por la vieja).
  sistema: "lista_pr", regla: { metodo: "dhondt", umbral_pct: 0.03, umbral_ambito: "circunscripcion", magnitud_origen: "fichero" },
};

function responder(u: URL): [number, unknown] | undefined {
  const p = u.searchParams;
  if (u.pathname === "/api/geom" && p.get("ambito") === BURGOS_M && p.get("nivel") === "4") {
    return [200, { type: "FeatureCollection", features: SECCIONES.map(seccion) }];
  }
  if (u.pathname === "/api/geom") return [200, { type: "FeatureCollection", features: [] }];
  if (u.pathname === "/api/indicadores" && !p.get("indicador")) return [200, { indicadores: [], vocabulario: [] }];
  if (u.pathname === "/api/indicadores") return [200, { items: [], periodo: "2020" }];
  if (u.pathname === "/api/datos" && p.get("nivel") === "seccion" && p.get("ambito") === BURGOS_M) {
    return [200, celdasDeResultados(filas, "seccion")];
  }
  if (u.pathname === "/api/datos" && p.get("nivel") === "provincia") return [200, celdasDeResultados([], "provincia")];
  if (u.pathname === "/api/ubicaciones" && p.get("ambito") === BURGOS_M && p.get("nivel") === "4") {
    return [200, { ambito: null, cartografia: { id: "ign_es", conFecha: false }, niveles: [], ubicaciones: SECCIONES.map((s) => seccion(s).properties) }];
  }
  return undefined;
}

let qc: QueryClient;
let pedidas: string[];
const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;

beforeEach(() => {
  x = 0;
  pedidas = [];
  vi.stubGlobal("fetch", vi.fn(async (entrada: string) => {
    const url = new URL(entrada, "http://x");
    url.searchParams.delete("gv");
    pedidas.push(`${url.pathname}${url.search}`);
    const r = responder(url);
    if (r === undefined) throw new Error(`sin red en el test: ${url.pathname}${url.search}`);
    return new Response(JSON.stringify(r[1]), { status: r[0] });
  }));
  qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  sembrar();
});

/** Lo que la app ya tiene cuando pide el resultado: la jerarquía, la raíz con sus niveles y la lista de elecciones. */
function sembrar() {
  sembrarJerarquia(qc, JERARQUIA);
  qc.setQueryData(CONSULTA_ELECCIONES.queryKey, [ELECCION_FILA]);
  // La raíz con sus niveles (el de las secciones: su nivel del dato y el esquema de su código) y su cartografía.
  sembrarRaiz(qc, ESP, {
    ambito: { clave: ESP, nombre: "España" },
    cartografia: { id: "ign_es", conFecha: false },
    niveles: [
      { clave: "2", nivelDato: "provincia", esquema: "ine_provincia", nUnidades: 1 },
      { clave: "4", nivelDato: "seccion", esquema: "ine_seccion", nUnidades: 3 },
    ],
    ubicaciones: [{ clave: CYL, nombre: "Castilla y León", codigo: "07", esquema: "ine_ccaa", padre: ESP, nHijos: 9, profundidad: 1 }],
  });
  const secciones = { clave: "4", etiqueta: null, etiquetaPlural: null, nUnidades: 3, conFrontera: true, areaKm2: null, zoomMin: null, nivelDato: "seccion", esquema: "ine_seccion" };
  sembrarUbicaciones(qc, BURGOS_M, { ambito: { clave: BURGOS_M, padre: BURGOS_P, profundidad: 3 }, niveles: [secciones], ubicaciones: [] });
  sembrarUbicaciones(qc, null, { ambito: null, cartografia: null, niveles: [], ubicaciones: [] });
}

beforeEach(() => {
  useAppStore.setState({
    nivel: "seccion", drillPath: DRILL, reasignaciones: [], virtuales: [], anioVigente: null, autocompletar: true,
    eleccionId: ELECCION, fronterasSuperiores: false, activeVersionId: "real", simVersions: [], vistaUrlPendiente: false,
    dato: { ...DATO_INICIAL, metrica: { kind: "resultado" } },
  });
});

afterEach(() => {
  qc.clear();
  vi.unstubAllGlobals();
  useAppStore.setState({ dato: DATO_INICIAL });
});

const DRILL = [{ nivel: "provincia", codigo: BURGOS_P }, { nivel: "municipio", codigo: BURGOS_M }];
const coord: CoordenadaVista = {
  eleccionId: ELECCION, nivel: "seccion", drillPath: DRILL, expandidas: [], colapsadas: [],
  viewportBbox: null, modoLibre: false, fuenteFronteras: null, asOf: null, selectionGroups: [], autocompletar: true,
  fusiones: [], fusionesVisibles: true, vistaUrlPendiente: false,
};

/** Las filas de la vista cargada, y lo pedido. */
async function vistaPor() {
  const { result, rerender } = renderHook(() => useTerritoryDataDe(coord), { wrapper });
  await waitFor(() => {
    expect(result.current.loading).toBe(false);
    expect(result.current.items.filter(esResultado)).toHaveLength(3);
  });
  return { result, rerender, pedidas: [...pedidas] };
}


describe("el resultado del punto único por /api/datos (fase 5, P6a2)", () => {
  it("por /api/datos, con las mismas filas que las de antes", async () => {
    const nueva = await vistaPor();
    const deDatos = nueva.pedidas.filter((p) => p.startsWith("/api/datos") && p.includes("nivel=seccion"));
    expect(deDatos).toHaveLength(1);
    // La identidad, de la geometría que el mapa ya pidió: ni una petición de `/api/ubicaciones` del nivel.
    expect(nueva.pedidas.some((p) => p.startsWith("/api/ubicaciones") && p.includes(`ambito=${encodeURIComponent(BURGOS_M)}`) && p.includes("nivel=4"))).toBe(false);
    const filasNueva = nueva.result.current.items.filter(esResultado);
    // Lo de antes: las filas de la ruta vieja, re-claveadas como hacía su consulta (P11: la ruta se borró).
    const deAntes = porSuClave(filas, "ine_seccion");
    const lo = (f: object) => {
      const { clave, nombre, partidos, ganador, participacion } = f as Record<string, unknown>;
      return { clave, nombre, partidos, ganador, participacion };
    };
    expect(filasNueva.map((f) => lo(plana(f)))).toEqual(deAntes.map(lo));
    expect(filasNueva.map((f) => f.id)).toEqual(SECCIONES.map((s) => entidad(s.clave)));
    expect(filasNueva[0]!.codigoMostrar).toEqual({ esquema: "ine_seccion", codigo: "0905901001" });
  });

  it("dos lecturas seguidas con los mismos datos devuelven los mismos objetos", async () => {
    const { result, rerender } = await vistaPor();
    const antes = result.current;
    rerender();
    rerender();
    expect(result.current.items).toBe(antes.items);
    result.current.items.forEach((f, i) => expect(f).toBe(antes.items[i]));
    expect(result.current.geom).toBe(antes.geom);
  });

  it("cambiar de dato con la vista cargada no cambia la identidad de lo que se pinta", async () => {
    useAppStore.setState({ drillPath: DRILL });
    const r = await cambiosDeIdentidad(() => useTerritoryDataDe(coord), { wrapper, qc });
    expect(r.vista.geom?.features.length).toBe(3);
    expect({ geom: r.geom, padres: r.padres }).toEqual({ geom: 0, padres: 0 });
  }, 20_000);
});
