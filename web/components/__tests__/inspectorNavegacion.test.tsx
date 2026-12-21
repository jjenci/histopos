// El Inspector por la jerarquía servida (generalización, fase 3, C12b): monta `InspectorPanel` entero
// sobre el `TerritoryDataProvider` real y la red doblada del «mismo valor» (`_mismoValor.ts`,
// `_redDoble.ts`), como `mismoValor.test.tsx`, y mira lo que el paso cambia:
//
//  · «volver» y «ver …» rotulados con la etiqueta del nivel al que llevan, sin ningún nivel por su
//    nombre (UI-27): una provincia «ver municipios» y «volver a comunidades autónomas»; Francia en el
//    mapa mundial «ver regiones», con la etiqueta de SU cartografía (el nivel 1 del mundo es genérico);
//  · se entra en una unidad si tiene niveles por debajo, no si trae partidos (UI-28): Francia, con un
//    indicador;
//  · el ámbito sin fila propia recupera su código para mostrar (C4 ronda 1: el M49 de una subregión;
//    aquí, el INE de una comunidad, de su `/api/ubicaciones`);
//  · en la vista de las secciones de un municipio, el Inspector enseña el MUNICIPIO, con su dato y su
//    ruta (C6b y C8: enseñaba la provincia).
//
// Lo que se dobla de más, solo aquí: las ubicaciones de las provincias de los casos (`/api/ubicaciones?
// ambito=<provincia>`, sus municipios) y los países del mundo (`/api/geom?nivel=0`, Francia y España).
// La ruta de la cabecera pide por su clave, con la vista ya cargada, el nombre que ni la caché ni las
// filas de la vista tienen (fase 3, C12a, NIV-64): la subregión de Francia, grabada en `fixtures/api/`
// (`grabar-api.mjs`).
// Sin el mapa, la jerarquía llega al store a mano antes de pulsar (`alStore`): con ella bajan y suben
// `drillDown` y `drillUp`.

import { useEffect } from "react";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAppStore } from "@/lib/store";
import { TerritoryDataProvider } from "@/lib/query/TerritoryDataProvider";
import InspectorPanel from "@/components/panels/InspectorPanel";
import { useHierarchy } from "@/lib/query/useHierarchy";
import type { Hierarchy } from "@/lib/core/hierarchy";
import { formatearNumero } from "@/lib/i18n/formato";
import { instalarRedDoble, trasCalma, traducidas } from "@/lib/__tests__/_redDoble";
import { CLAVE_COMUNIDAD, CLAVE_MUNICIPIO, CLAVE_PAIS } from "@/lib/__tests__/_paisesPorClave";
import {
  aplicar, claveProvincia, INICIAL, PERIODO, POBLACION_TOTAL, VALORES, pob, responderMismoValor, type Coordenada,
} from "@/lib/__tests__/_mismoValor";

const BURGOS = claveProvincia("09");
const MADRID = claveProvincia("28");
const MADRID_M = CLAVE_MUNICIPIO["28079"];
const CYL = CLAVE_COMUNIDAD["07"];
const FRANCIA = CLAVE_PAIS.FRA;
const ESPANA = CLAVE_PAIS.ESP;

vi.mock("@/lib/query/useGobierno", () => ({
  useGobierno: () => ({ porClave: new Map(), disponible: false, aviso: null, cargando: false, error: null }),
}));
vi.mock("@/lib/query/useFronterasHist", () => ({
  useFronterasHist: () => ({ principal: null, segunda: null, creditos: [], estado: "ok" }),
}));

const pais = (clave: string, nombre: string, codigo: string, x: number) => ({
  type: "Feature", id: Number(clave.slice(3)),
  properties: { clave, nombre, codigo, esquema: "iso_3166_1_alpha3", padre: null, nHijos: 13, profundidad: 0 },
  geometry: { type: "Polygon", coordinates: [[[x, 45], [x + 1, 45], [x + 1, 46], [x, 46], [x, 45]]] },
});

function responderNavegacion(url: string): { status: number; cuerpo: unknown } | null {
  const u = new URL(url, "http://doble");
  const p = u.searchParams;
  const ambito = p.get("ambito");
  if (u.pathname === "/api/ubicaciones" && (ambito === MADRID || ambito === BURGOS) && [...p].length === 1) {
    const municipios =
      ambito === MADRID
        ? [{ clave: MADRID_M, nombre: "Madrid", codigo: "28079", esquema: "ine_municipio", padre: MADRID, nHijos: 2450, profundidad: 3 }]
        : [];
    return {
      status: 200,
      cuerpo: {
        ambito: { clave: ambito, nombre: ambito === MADRID ? "Madrid" : "Burgos", codigo: ambito === MADRID ? "28" : "09", esquema: "ine_provincia", clase: "division", profundidad: 2, padre: null, bbox: null },
        cartografia: { id: "ign_es", conFecha: false },
        niveles: [{ clave: "3", etiqueta: "Municipio", etiquetaPlural: "Municipios", nUnidades: municipios.length, conFrontera: true, nivelDato: "municipio" }],
        ubicaciones: municipios,
      },
    };
  }
  if (u.pathname === "/api/ubicaciones" && ambito === ESPANA && p.get("cartografia") === "openhistoricalmap") {
    // España solo admite su cartografía (la del IGN, de hoy): es la que el servidor da con cualquier otra.
    return {
      status: 200,
      cuerpo: {
        ambito: { clave: ESPANA, nombre: "España", codigo: "ESP", esquema: "iso_3166_1_alpha3", clase: "pais", profundidad: 0, padre: null, bbox: null },
        cartografia: { id: "ign_es", conFecha: false },
        niveles: [{ clave: "1", etiqueta: "Comunidad autónoma", etiquetaPlural: "Comunidades autónomas", nUnidades: 19, conFrontera: true, nivelDato: "ccaa" }],
        ubicaciones: [{ clave: "id:283077", nombre: "Castilla y León", codigo: "07", esquema: "ine_ccaa", padre: ESPANA, nHijos: 9, profundidad: 1 }],
      },
    };
  }
  if (u.pathname === "/api/geom" && p.get("nivel") === "0" && p.get("cartografia") === "openhistoricalmap") {
    return { status: 200, cuerpo: { type: "FeatureCollection", features: [pais(ESPANA, "España", "ESP", -4)] } };
  }
  if (u.pathname === "/api/geom" && p.get("nivel") === "0" && [...p].length === 1) {
    return { status: 200, cuerpo: { type: "FeatureCollection", features: [pais(FRANCIA, "Francia", "FRA", 2), pais(ESPANA, "España", "ESP", -4)] } };
  }
  return responderMismoValor(url);
}

type Estado = ReturnType<typeof useAppStore.getState>;

/**
 * La jerarquía efectiva de la vista, la que el mapa (`MapCanvas`) pone en el store y con la que bajan y
 * suben `drillDown`/`drillUp`. Se pone a mano antes de pulsar (`alStore`): `setHierarchy` rehace la
 * selección desde la estructurada, que estos casos no fijan.
 */
let jerarquiaVista: Hierarchy | null = null;
function JerarquiaDeLaVista() {
  const { hierarchy } = useHierarchy();
  useEffect(() => {
    jerarquiaVista = hierarchy;
  }, [hierarchy]);
  return null;
}
const alStore = () => act(async () => useAppStore.setState({ hierarchy: jerarquiaVista! }));

async function montar(c: Coordenada, extra: Partial<Estado> = {}, tarde: string | null = null) {
  aplicar(c);
  useAppStore.setState(extra);
  const red = instalarRedDoble(responderNavegacion);
  // Una respuesta que llega tarde (`tarde`, el principio de su URL): lo que la vista hace mientras.
  if (tarde) {
    const doble = globalThis.fetch;
    vi.stubGlobal("fetch", vi.fn(async (u: RequestInfo | URL) => {
      if (String(u).startsWith(tarde)) await new Promise((r) => setTimeout(r, 150));
      return doble(u);
    }));
  }
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <TerritoryDataProvider>
        <JerarquiaDeLaVista />
        <InspectorPanel />
      </TerritoryDataProvider>
    </QueryClientProvider>,
  );
  await trasCalma(qc);
  return { qc, red };
}

/** El botón del Inspector cuyo texto es `texto` (con su flecha), o `null`. */
const boton = (texto: string) => screen.queryByRole("button", { name: texto });

beforeEach(() => {
  useAppStore.setState(INICIAL, true);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  useAppStore.setState(INICIAL, true);
});

describe("el Inspector por la jerarquía servida (fase 3, C12b)", () => {
  it("una provincia: «ver municipios» y «volver a comunidades autónomas», por las etiquetas de sus niveles; «ver» entra en ella", async () => {
    const m = await montar({ nivel: "provincia", indicador: POBLACION_TOTAL, selectedCodigo: BURGOS });
    expect(m.red.sinDoble()).toEqual([]);
    expect(boton("ver municipios →")).not.toBeNull();
    expect(boton("← volver a comunidades autónomas")).not.toBeNull();
    // Antes: «ver municipios» y ningún «volver» por provincias sin ámbito; ninguna etiqueta de España.
    expect(screen.queryByText(/volver a España|volver al municipio|volver al nivel superior/)).toBeNull();
    await alStore();
    await act(async () => {
      fireEvent.click(boton("ver municipios →")!);
    });
    const s = useAppStore.getState();
    expect(s.nivel).toBe("municipio");
    expect(s.drillPath).toEqual([{ nivel: "provincia", codigo: BURGOS }]);
  }, 30_000);

  it("el mapa mundial: Francia se ofrece por sus regiones (la etiqueta de su cartografía), con un indicador; sin «volver»", async () => {
    const m = await montar({ nivel: "pais", indicador: POBLACION_TOTAL, selectedCodigo: FRANCIA });
    expect(m.red.sinDoble()).toEqual([]);
    expect(screen.getByRole("heading", { name: "Francia" })).toBeDefined();
    // El nivel 1 del mundo es genérico («Divisiones»); el de Francia en su cartografía, «Regiones».
    expect(boton("ver regiones →")).not.toBeNull();
    expect(m.red.pedidas()).toContain(`/api/ubicaciones?ambito=${FRANCIA}`);
    // Desde los países no se vuelve a ningún sitio.
    expect(screen.queryByText(/^← /)).toBeNull();
    // Antes: «ver» solo con partidos (España mirando una elección).
    await alStore();
    await act(async () => {
      fireEvent.click(boton("ver regiones →")!);
    });
    expect(useAppStore.getState().drillPath).toEqual([{ nivel: "pais", codigo: FRANCIA }]);
    // Dentro de Francia, por sus regiones, el Inspector no tiene ficha por defecto, pero se vuelve igual
    // que desde España (ronda 1: sin ficha no había «volver»).
    await trasCalma(m.qc);
    expect(boton("← volver a países")).not.toBeNull();
  }, 30_000);

  it("el mapa de 1900: España no ofrece «ver …» ni desglose, porque sus comunidades (las de hoy) no existían ese año", async () => {
    const m = await montar(
      { nivel: "pais", indicador: POBLACION_TOTAL, selectedCodigo: ESPANA },
      { fuenteFronteras: "openhistoricalmap", asOf: "1900" },
    );
    // Lo del dominio histórico (`/api/hist/*`: los años; y, desde la fase 6, H8, la ficha de la entidad en
    // sus tres facetas, `/api/agentes/<urn>/{ficha,cronologia,relaciones}`) no tiene doble ni toca al
    // desglose. Cualquier otra petición a `/api/agentes` sí cuenta.
    const fichaEntidad = /^\/api\/agentes\/[^/]+\/(ficha|cronologia|relaciones)\?asOf=/;
    expect(m.red.sinDoble().filter((u) => !u.startsWith("/api/hist/") && !fichaEntidad.test(u))).toEqual([]);
    expect(screen.getByRole("heading", { name: "España" })).toBeDefined();
    // El servidor, preguntado por esa cartografía y esa fecha, da los niveles de una cartografía de hoy.
    expect(m.red.pedidas()).toContain(`/api/ubicaciones?ambito=${ESPANA}&asOf=1900&cartografia=openhistoricalmap`);
    expect(screen.queryByText(/^ver .*→$/)).toBeNull();
    expect(screen.getByText("España no tiene ubicaciones por debajo.")).toBeDefined();
  }, 30_000);

  it("el ámbito que se agrega desde abajo (una comunidad) recupera su código para mostrar de `/api/ubicaciones`", async () => {
    const m = await montar(
      { nivel: "provincia", indicador: POBLACION_TOTAL },
      { drillPath: [{ nivel: "ccaa", codigo: CYL }] },
    );
    expect(m.red.sinDoble()).toEqual([]);
    expect(screen.getByRole("heading", { name: "Castilla y León" })).toBeDefined();
    expect(screen.getByTestId("inspector-copiar-codigo").getAttribute("aria-label")).toContain("07");
    // El ámbito no es una unidad en la que entrar (ya se está dentro); sí se vuelve a las comunidades.
    expect(screen.queryByText(/→$/)).toBeNull();
    expect(boton("← volver a comunidades autónomas")).not.toBeNull();
  }, 30_000);

  it("las secciones de un municipio: el Inspector enseña el municipio, con su dato y su ruta, no su provincia", async () => {
    // La identidad del municipio llega tarde: mientras, el ámbito no cae en su provincia (cuyo desglose
    // pediría los municipios de toda España).
    const m = await montar(
      { nivel: "seccion", indicador: POBLACION_TOTAL },
      { drillPath: [{ nivel: "provincia", codigo: MADRID }, { nivel: "municipio", codigo: MADRID_M }] },
      `/api/ubicaciones?ambito=${MADRID_M}`,
    );
    expect(m.red.sinDoble()).toEqual([]);
    const municipio = VALORES.poblacion.municipio[PERIODO]["28079"];
    const franja = screen.getByTestId("inspector-franja");
    expect(within(franja).getByTestId("franja-cifra").firstChild?.textContent).toBe(formatearNumero(municipio, undefined, "es"));
    expect(within(franja).getByTestId("franja-cifra").firstChild?.textContent).not.toBe(formatearNumero(pob["28"], undefined, "es"));
    // Su ruta acaba en su nivel, con su provincia delante; su código, el del municipio.
    expect(screen.getByTestId("inspector-ruta").textContent).toMatch(/Madrid › Municipio$/);
    expect(screen.getByTestId("inspector-copiar-codigo").getAttribute("aria-label")).toContain("28079");
    // «Volver» sale del municipio a los municipios.
    expect(boton("← volver a municipios")).not.toBeNull();
    // Su identidad, de su propia `/api/ubicaciones` (la de los padres servidos): nada de su provincia.
    // Su dato, en las peticiones del punto único del nivel de la vista (las secciones), como ubicación
    // suelta (`u=`, fase 4, D6b): ninguna petición de los municipios enteros (antes, la del dato de cada
    // campo a ese nivel: 70 KB de la renta de todos los municipios para enseñar uno).
    const pedidas = traducidas(m.red.pedidas()).filter((u) => u.startsWith("/api/indicadores?"));
    expect(pedidas.filter((u) => u.includes("nivel=municipio"))).toEqual([]);
    expect(pedidas).toContain(
      `/api/indicadores?completar=1&dim={"normalizacion":"total"}&entidad=1&indicador=poblacion&nivel=seccion&periodo=${PERIODO}&u=${MADRID_M}`,
    );
    expect(m.red.pedidas()).not.toContain(`/api/ubicaciones?ambito=${MADRID}`);
  }, 30_000);

  it("las secciones de un municipio con una sección seleccionada: el dato del municipio viaja igual con el de las secciones", async () => {
    const m = await montar(
      { nivel: "seccion", indicador: POBLACION_TOTAL, selectedCodigo: "id:308832" },
      { drillPath: [{ nivel: "provincia", codigo: MADRID }, { nivel: "municipio", codigo: MADRID_M }] },
    );
    expect(m.red.sinDoble()).toEqual([]);
    // Ninguna petición propia del municipio: va como ubicación suelta en la de las secciones (D6b), la
    // MISMA con y sin selección (seleccionar no cambia la petición ni la vuelve a pedir).
    const pedidas = traducidas(m.red.pedidas()).filter((u) => u.startsWith("/api/indicadores?"));
    expect(pedidas.filter((u) => u.includes("nivel=municipio"))).toEqual([]);
    expect(pedidas.every((u) => !u.includes("nivel=seccion") || u.endsWith(`&u=${MADRID_M}`))).toBe(true);
  }, 30_000);
});
