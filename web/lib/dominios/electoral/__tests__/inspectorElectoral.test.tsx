/**
 * Lo que el dominio electoral aporta al Inspector (generalización, fase 2, E12; ELL-77, IND-24,
 * UI-23, UI-29, UI-30): su selección «Elecciones», la de cuando se mira una elección; sus campos
 * de participación; el bloqueo de sus cifras en un agregado; la nota de los votos no sumables del
 * Senado; la columna de participación de las listas y las mesas de la sección seleccionada, que
 * pide la propia sección. Partido de `lib/__tests__/inspectorFields.test.ts`.
 */
import type { ResultadoPlano } from "@/lib/dominios/electoral/tipos";
import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { anotarUnidadesDeLaBase } from "../baseConocida";
import { cleanup, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { getPreset, itemKey, itemsDePreset } from "@/lib/core/inspectorFields";
import { catalogo } from "@/lib/core/medida";
import { getMetricValue } from "@/lib/query/evaluateQuery";
import { REGISTRO } from "@/lib/dominios/registro";
import { INTERFAZ } from "@/lib/dominios/interfaz";
import { manifiestoElectoral } from "@/lib/dominios/electoral/manifiesto";
import { manifiestoHistorico } from "@/lib/dominios/historico/manifiesto";
import { MesasSeccion } from "@/lib/dominios/electoral/ui/SeccionesInspector";
import { urlDelResultado } from "@/lib/dominios/electoral/celdas";
import { celdasDeResultados } from "./_celdasDeResultados";
import { cuerpoCatalogoDeElecciones } from "./_catalogoDeElecciones";
import type { ContextoInspector } from "@/lib/dominios/tipos";
import { claveCampo } from "@/lib/core/relaciones";
import { useAppStore } from "@/lib/store";
import { t } from "@/lib/i18n";
import type { Eleccion, HierarchyData } from "@/lib/types";
import { trasCalma } from "@/lib/__tests__/_redDoble";
import type { ResultadoAmbito } from "@/lib/dominios/electoral/tipos";
import { conBloque } from "@/lib/__tests__/_bloque";

const ELECTORAL = manifiestoElectoral.id;
const electoral = REGISTRO.dominios.find((d) => d.id === ELECTORAL)!;

describe("dominio electoral · su selección del Inspector", () => {
  it("«Elecciones» es suya, la de cuando se mira una elección, y reproduce el Inspector histórico", () => {
    expect(electoral.presetInspector).toBe("elecciones");
    expect(catalogo().presetInspector(ELECTORAL)).toBe("elecciones");
    // El histórico no aporta selección: mirando la lente Gobierno, la del núcleo.
    expect(catalogo().presetInspector(manifiestoHistorico.id)).toBeNull();
    expect(catalogo().presetInspector(null)).toBeNull();
    expect(getPreset("elecciones").deVista).toBeUndefined();
    // Los mismos datos que pintaba el panel fijo: participación desglosada, tira de
    // escaños, lista de partidos, el desglose por inferiores y mesas de la sección.
    expect(itemsDePreset("elecciones").map(itemKey)).toEqual([
      "campo:censo",
      "campo:votantes",
      "campo:participacion",
      "campo:validos",
      "campo:blancos",
      "campo:nulos",
      "rel:escanos",
      "rel:partidos",
      "rel:inferiores",
      "rel:mesas",
    ]);
  });
});

describe("dominio electoral · campos de participación del Inspector", () => {
  const item: ResultadoAmbito = conBloque({
    clave: "08",
    nombre: "Barcelona",
    partidos: [],
    participacion: { censo: 1000, votantes: 700, validos: 690, blancos: 5, nulos: 10, pct: 0.7 },
  } as unknown as ResultadoPlano) as ResultadoAmbito;

  it("resuelven el desglose de participación de la ubicación", () => {
    expect(getMetricValue(item, { kind: "censo" })).toBe(1000);
    expect(getMetricValue(item, { kind: "votantes" })).toBe(700);
    expect(getMetricValue(item, { kind: "validos" })).toBe(690);
    expect(getMetricValue(item, { kind: "blancos" })).toBe(5);
    expect(getMetricValue(item, { kind: "nulos" })).toBe(10);
    expect(getMetricValue(item, { kind: "participacion" })).toBe(0.7);
  });

  it("sin participación (p. ej. un país sin datos electorales) devuelven null", () => {
    const vacio = conBloque({ clave: "ESP", nombre: "España", partidos: [] } as unknown as ResultadoPlano) as ResultadoAmbito;
    expect(getMetricValue(vacio, { kind: "votantes" })).toBeNull();
    expect(getMetricValue(vacio, { kind: "nulos" })).toBeNull();
  });
});

describe("dominio electoral · bloqueo, notas y columnas", () => {
  it("sus cifras no se editan en un agregado (la suma de sus circunscripciones); en una provincia, sí", () => {
    const censo = claveCampo({ kind: "censo" })!;
    expect(electoral.bloqueoEdicion?.("AGG:ccaa:09", censo)).toBe("dominios.electoral.edicionAgregado");
    expect(electoral.bloqueoEdicion?.("09", censo)).toBeNull();
    // Un agregado sin ubicación propia (un grupo, una fusión, el total del ámbito): tampoco (ELL-27).
    expect(electoral.bloqueoEdicion?.(null, censo)).toBe("dominios.electoral.edicionAgregado");
    // Un indicador de un agregado tiene override propio: no es suyo bloquearlo.
    const pob = claveCampo({ kind: "indicador", codigo: "poblacion" })!;
    expect(electoral.bloqueoEdicion?.("AGG:ccaa:09", pob)).toBeNull();
  });

  it("por su clave (C6a): una provincia de la base se edita; una comunidad o un país, no", () => {
    const censo = claveCampo({ kind: "censo" })!;
    // Antes de llegar la base, una clave cualquiera es un agregado (una comunidad, un país).
    expect(electoral.bloqueoEdicion?.("id:883101", censo)).toBe("dominios.electoral.edicionAgregado");
    // Las filas de la base, re-claveadas por el adaptador: sus claves son de circunscripciones.
    anotarUnidadesDeLaBase([
      { clave: "id:883101", entidad_id: 883101 },
      // Una fila sin entidad se quedó con su código: no se anota.
      { clave: "51" },
    ]);
    expect(electoral.bloqueoEdicion?.("id:883101", censo)).toBeNull();
    expect(electoral.bloqueoEdicion?.("id:883077", censo)).toBe("dominios.electoral.edicionAgregado");
    expect(electoral.bloqueoEdicion?.("51", censo)).toBeNull();
  });

  it("un agregado del Senado lleva la nota de los votos no sumables; uno del Congreso, no", () => {
    const base = { id: 9, clave: "AGG:ccaa:09", nombre: "Cataluña", ganador: null, partidos: [], participacion: null };
    expect(INTERFAZ.notas(conBloque({ ...base, votos_sin_sumar: true } as unknown as ResultadoPlano) as ResultadoAmbito)).toEqual([
      { claveRotulo: "panelesDatos.inspector.votosNoSumables", claveTexto: "panelesDatos.inspector.votosNoSumablesNota" },
    ]);
    expect(INTERFAZ.notas(base as ResultadoAmbito)).toEqual([]);
    // Una fila sin bloque electoral no lleva nota.
    expect(INTERFAZ.notas({ clave: "FRA", nombre: "Francia" } as never)).toEqual([]);
  });

  it("mirando una elección las listas de ubicaciones llevan su participación; mirando otra cosa, nada", () => {
    expect(INTERFAZ.columnasLista(ELECTORAL)).toEqual([{ kind: "participacion" }]);
    expect(INTERFAZ.columnasLista(manifiestoHistorico.id)).toEqual([]);
    expect(INTERFAZ.columnasLista(null)).toEqual([]);
  });
});

// ─── Las mesas de la sección seleccionada ────────────────────────────────────

/** La escalera española del mapa: la mesa no es un nivel suyo (no tiene geometría). */
const JERARQUIA: HierarchyData = {
  niveles: [
    { key: "provincia", depth: 1, entityType: "provincia", labelSing: "Provincia", labelPlur: "Provincias", tieneGeom: true },
    { key: "municipio", depth: 2, entityType: "municipio", labelSing: "Municipio", labelPlur: "Municipios", tieneGeom: true },
    { key: "seccion", depth: 3, entityType: "seccion", labelSing: "Sección", labelPlur: "Secciones", tieneGeom: true },
  ],
  edges: [],
};
const jerarquia = vi.hoisted(() => ({ datos: undefined as HierarchyData | undefined }));
vi.mock("@/lib/query/useHierarchy", async () => {
  const { buildHierarchy: construir } = await import("@/lib/core/hierarchy");
  return { useHierarchy: () => ({ hierarchy: construir(jerarquia.datos) }) };
});

const CUSEC = "2807901001";
const ctx = (o: Partial<ContextoInspector>): ContextoInspector => ({
  fila: { id: 1, clave: CUSEC, nombre: "Sección 1" },
  foco: "ubicacion",
  nivel: "seccion",
  nivelVista: "seccion",
  codigoMapa: CUSEC,
  seleccionado: CUSEC,
  geom: null,
  codigoPais: null,
  interpretacion: false,
  ...o,
});

/** La elección de las mesas: una general de la raíz que se simula (la de las fixtures de P6a1). */
const ELECCION = (JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "celdas", "provincias-generales-2023-07-23.json"), "utf8")) as {
  a: { eleccion: Eleccion };
}).a.eleccion;
const PAIS = ELECCION.pais_clave!;

/** Las mesas de la sección como las servía la ruta vieja: una con cifras y otra (de otra elección) sin ellas. */
const MESAS: ResultadoAmbito[] = [
  conBloque({
    id: 11,
    entidad_id: 501,
    clave: `${CUSEC}A`,
    nombre: `${CUSEC}A`,
    ganador: { sigla: "PP", color: "#00f", votos: 10, pct: 0.142857, escanos: 0 },
    partidos: [{ sigla: "PP", color: "#00f", votos: 10, pct: 0.142857, escanos: 0 }],
    participacion: { censo: 100, votantes: 71, validos: 70, blancos: 0, nulos: 1, pct: 0.71 },
  }),
  conBloque({ id: 12, entidad_id: 502, clave: `${CUSEC}U`, nombre: `${CUSEC}U`, ganador: null, partidos: [], participacion: null }),
];

function responder(url: string) {
  const u = new URL(url, "http://doble");
  if (u.pathname === "/api/catalogo") return { status: 200, cuerpo: cuerpoCatalogoDeElecciones([ELECCION]) };
  if (u.pathname === "/api/ubicaciones" && u.searchParams.get("ambito") === PAIS) {
    return { status: 200, cuerpo: { ambito: null, cartografia: { id: "ign_es", conFecha: false }, niveles: [], ubicaciones: [] } };
  }
  if (u.pathname === "/api/datos" && u.searchParams.get("nivel") === "mesa") return { status: 200, cuerpo: celdasDeResultados(MESAS, "mesa") };
  return null;
}

/**
 * La red de estas pruebas: `responder` tal cual (sin el puente de `/api/datos` a la ruta de indicadores de
 * la red doble común) y lo pedido, ordenado.
 */
function instalarRed(): { pedidas: () => string[] } {
  const pedidas: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (entrada: RequestInfo | URL) => {
    const url = String(entrada instanceof Request ? entrada.url : entrada);
    pedidas.push(url);
    const r = responder(url) ?? { status: 404, cuerpo: { error: "sin doble" } };
    return new Response(JSON.stringify(r.cuerpo), { status: r.status, headers: { "content-type": "application/json" } });
  }));
  return { pedidas: () => [...new Set(pedidas)].sort() };
}

async function montarMesas(c: ContextoInspector) {
  const red = instalarRed();
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <MesasSeccion ctx={c} />
    </QueryClientProvider>,
  );
  await trasCalma(qc);
  return red;
}

describe("dominio electoral · las mesas de la sección seleccionada (UI-23)", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    jerarquia.datos = undefined;
  });

  it("de una sección seleccionada pide sus mesas, acotadas a ella, y las rotula con lo que añaden a su código", async () => {
    jerarquia.datos = JERARQUIA;
    useAppStore.setState({ eleccionId: ELECCION.id });
    const red = await montarMesas(ctx({}));
    // Por `/api/datos` (fase 5, P6a4): el resultado entero de la elección con las mesas bajo la sección.
    // La lista de elecciones y la raíz, que la app ya tiene, se esperan si aún no están.
    const pedidas = red.pedidas();
    expect(pedidas.map((p) => p.split("?")[0])).toEqual(["/api/catalogo", "/api/datos", "/api/ubicaciones"]);
    const datos = new URL(pedidas.find((p) => p.startsWith("/api/datos"))!, "http://x").searchParams;
    const esperada = new URL(
      urlDelResultado({ jurisdiccion: ELECCION.jurisdiccion_id!, fecha: ELECCION.fecha, nivel: "mesa", ambito: `seccion:${CUSEC}`, cartografia: "ign_es" }),
      "http://x",
    ).searchParams;
    expect([...datos].sort()).toEqual([...esperada].sort());
    // La que tiene cifras y la de otra elección, sin ellas (como hoy: su rótulo y «—»).
    expect(screen.getByText("A")).toBeDefined();
    expect(screen.getByText("PP")).toBeDefined();
    expect(screen.getByText("71%")).toBeDefined();
    expect(screen.getByText("U")).toBeDefined();
  });

  it("de un municipio no pide nada (lo de debajo se mira bajando) y dice cómo ver las mesas", async () => {
    jerarquia.datos = JERARQUIA;
    const red = await montarMesas(ctx({ nivelVista: "municipio", seleccionado: "28079", nivel: "municipio" }));
    expect(red.pedidas()).toEqual([]);
    expect(screen.getByText(t("panelesDatos.inspector.mesas.seleccionar"))).toBeDefined();
  });

  it("sin selección, con un grupo o con la jerarquía sin cargar, no pide nada", async () => {
    jerarquia.datos = JERARQUIA;
    let red = await montarMesas(ctx({ seleccionado: null }));
    expect(red.pedidas()).toEqual([]);
    cleanup();
    red = await montarMesas(ctx({ foco: "grupo" }));
    expect(red.pedidas()).toEqual([]);
    expect(screen.getByText(t("panelesDatos.inspector.mesas.grupo"))).toBeDefined();
    cleanup();
    jerarquia.datos = undefined;
    red = await montarMesas(ctx({}));
    expect(red.pedidas()).toEqual([]);
  });
});
