// Un enlace con el ámbito por la clave de una comunidad, del enlace leído al store (fase 3, C5a,
// ronda 1): `ResolverAmbitoEnlace` traduce `a=id:283077` a su paso por el dato (su fila en el
// listado de la raíz: una comunidad) y `ConfirmarNivel` lee `n=2` y `n=3` bajo ella como sus
// provincias y sus municipios, aunque la jerarquía conozca esas profundidades por los niveles del
// mundo. Un token que no existe se quita, se avisa y la vista no se queda en un nivel bajo el país
// sin país (el «Cargando datos del mapa…» eterno). Las respuestas de `/api/ubicaciones`, grabadas
// contra prod; la jerarquía, la de las respuestas grabadas de `/api/ubicaciones` con los niveles del
// mundo colgados.

import { act, render, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAppStore } from "@/lib/store";
import { useToastStore } from "@/lib/store/toastSlice";
import { SCHEMA_WORKSPACE } from "@/lib/store/workspaceSlice";
import { buildHierarchy, type Hierarchy } from "@/lib/core/hierarchy";
import { clavesDeNivel } from "@/lib/core/clave";
import type { HierarchyData } from "@/lib/types";
import { APLICAR_ENLACE, paramsAVista } from "@/lib/vista/urlVista";
import ResolverAmbitoEnlace from "@/lib/vista/ResolverAmbitoEnlace";
import ConfirmarNivel from "@/lib/vista/ConfirmarNivel";
import { conDivisiones } from "./_nivelesServidos";
import { CLAVE_COMUNIDAD, CLAVE_MUNICIPIO, CLAVE_PAIS, CLAVE_PROVINCIA } from "./_paisesPorClave";
import { JERARQUIA_GRABADA } from "./_jerarquia";

const leer = (f: string) => readFileSync(path.join(__dirname, "fixtures", "api", f), "utf8");
/** La jerarquía de las respuestas grabadas de `/api/ubicaciones` (fase 3, C9b). */
const GRABADA: HierarchyData = JERARQUIA_GRABADA;
const RAIZ = leer("ubicaciones__ambito=id_281531.json");
const CYL = leer("ubicaciones__ambito=id_283077.json");
const BURGOS_M = leer("ubicaciones__ambito=id_283955.json");
/** Francia, Île-de-France y París (el departamento), grabadas contra prod (fase 3, C12a, ronda 1). */
const FRANCIA = leer("ubicaciones__ambito=id_281571.json");
const IDF = leer("ubicaciones__ambito=id_564274.json");
const PARIS = leer("ubicaciones__ambito=id_583939.json");
/** Treviño (de Burgos en la BD), grabado contra prod. */
const TREVINO = leer("ubicaciones__ambito=id_283977.json");

/** Respuestas 503 (la BD ocupada) que da `/api/ubicaciones` a un ámbito antes de contestar bien. */
const fallos = vi.hoisted(() => ({ porAmbito: {} as Record<string, number> }));

const jerarquia = vi.hoisted(() => ({
  hierarchy: null as unknown as Hierarchy,
  clavesNivel: null as ReadonlySet<string> | null,
  errorJerarquia: false,
}));
vi.mock("@/lib/query/useHierarchy", () => ({ useHierarchy: () => jerarquia }));

const INICIAL = useAppStore.getState();
let qc: QueryClient;
let pedidas: string[];

beforeEach(() => {
  // Como en el mapa sin país: la jerarquía con los niveles servidos del mundo (conoce «2» y «3»).
  jerarquia.hierarchy = buildHierarchy(conDivisiones(GRABADA));
  jerarquia.clavesNivel = clavesDeNivel(GRABADA, jerarquia.hierarchy);
  pedidas = [];
  fallos.porAmbito = {};
  vi.stubGlobal("fetch", vi.fn(async (u: string) => {
    pedidas.push(u);
    const url = new URL(u, "http://x");
    if (url.pathname === "/api/ubicaciones") {
      const ambito = url.searchParams.get("ambito");
      if (ambito && (fallos.porAmbito[ambito] ?? 0) > 0) {
        fallos.porAmbito[ambito]--;
        return new Response(JSON.stringify({ error: "bd_no_disponible" }), { status: 503, headers: { "Retry-After": "1" } });
      }
      if (ambito === "id:281531") return new Response(RAIZ, { status: 200 });
      if (ambito === CLAVE_COMUNIDAD["07"]) return new Response(CYL, { status: 200 });
      if (ambito === CLAVE_MUNICIPIO["09059"]) return new Response(BURGOS_M, { status: 200 });
      if (ambito === CLAVE_PAIS.FRA || ambito === "iso_3166_1_alpha3:FRA") return new Response(FRANCIA, { status: 200 });
      if (ambito === "id:564274") return new Response(IDF, { status: 200 });
      if (ambito === "id:583939") return new Response(PARIS, { status: 200 });
      if (ambito === CLAVE_MUNICIPIO["09109"]) return new Response(TREVINO, { status: 200 });
      return new Response(JSON.stringify({ error: "not_found", message: `ámbito no encontrado: ${ambito}` }), { status: 404 });
    }
    throw new Error(`sin red en el test: ${u}`);
  }));
  qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  useToastStore.getState().limpiarAvisos();
});
afterEach(() => {
  qc.clear();
  vi.unstubAllGlobals();
  useAppStore.setState(INICIAL, true);
  useToastStore.getState().limpiarAvisos();
});

const s = () => useAppStore.getState();

/** Abre el enlace como la aplicación (`APLICAR_ENLACE`) y monta los dos que lo confirman. */
function abrir(consulta: string) {
  const leida = paramsAVista(new URLSearchParams(consulta));
  act(() => s().aplicarWorkspace({ schema: SCHEMA_WORKSPACE, vista: leida.vista }, APLICAR_ENLACE));
  render(
    <QueryClientProvider client={qc}>
      <ResolverAmbitoEnlace />
      <ConfirmarNivel />
    </QueryClientProvider>,
  );
}

describe("un enlace con el ámbito por la clave de un municipio (fase 3, C7)", () => {
  it("`n=seccion&a=id:<Burgos>`: sus secciones, con su provincia delante (su padre servido); sin bajar a municipios mientras se resuelve", async () => {
    abrir(`n=seccion&a=${CLAVE_MUNICIPIO["09059"]}`);
    expect(s().nivel).toBe("seccion");
    await waitFor(() => expect(s().nivelPorConfirmar).toBeNull());
    expect(s().drillPath).toEqual([
      { nivel: "provincia", codigo: CLAVE_PROVINCIA["09"] },
      { nivel: "municipio", codigo: CLAVE_MUNICIPIO["09059"] },
    ]);
    expect(s().nivel).toBe("seccion");
    expect(useToastStore.getState().avisos).toEqual([]);
  });
});

describe("un fallo pasajero de /api/ubicaciones no tira el enlace (fase 3, C12c)", () => {
  // De 22 aperturas de `a=id:<sección>&n=seccion` con la BD cargada, alguna acababa en «España»: un 503
  // de `/api/ubicaciones` (la BD ocupada) se tomaba por «no existe», y el paso se quitaba.
  it("un 503 del municipio: se reintenta y se abre igual, sin aviso", async () => {
    fallos.porAmbito[CLAVE_MUNICIPIO["09059"]] = 1;
    abrir(`n=seccion&a=${CLAVE_MUNICIPIO["09059"]}`);
    await waitFor(() => expect(s().nivelPorConfirmar).toBeNull(), { timeout: 5000 });
    expect(s().drillPath).toEqual([
      { nivel: "provincia", codigo: CLAVE_PROVINCIA["09"] },
      { nivel: "municipio", codigo: CLAVE_MUNICIPIO["09059"] },
    ]);
    expect(useToastStore.getState().avisos).toEqual([]);
    expect(pedidas.filter((u) => u.includes(encodeURIComponent(CLAVE_MUNICIPIO["09059"])) || u.includes(CLAVE_MUNICIPIO["09059"]))).toHaveLength(2);
  });

  it("un 503 de la comunidad: se reintenta y Castilla y León abre con sus provincias", async () => {
    fallos.porAmbito[CLAVE_COMUNIDAD["07"]] = 1;
    abrir("a=id:283077&n=2");
    await waitFor(() => expect(s().nivelPorConfirmar).toBeNull(), { timeout: 5000 });
    expect(s().drillPath).toEqual([{ nivel: "ccaa", codigo: CLAVE_COMUNIDAD["07"] }]);
    expect(useToastStore.getState().avisos).toEqual([]);
  });

  it("un 404 es una respuesta: no se reintenta, se quita y se avisa", async () => {
    abrir("a=id:999999999&n=2");
    await waitFor(() => expect(useToastStore.getState().avisos).toHaveLength(1));
    expect(pedidas.filter((u) => u.includes("999999999"))).toHaveLength(1);
  });
});

describe("un enlace con el ámbito por la clave de una comunidad", () => {
  it("`a=id:283077&n=2`: Castilla y León por su clave y sus provincias (no el nivel 2 del mundo, sin ámbito)", async () => {
    abrir("a=id:283077&n=2");
    await waitFor(() => expect(s().nivelPorConfirmar).toBeNull());
    expect(s().drillPath).toEqual([{ nivel: "ccaa", codigo: CLAVE_COMUNIDAD["07"] }]);
    expect(s().nivel).toBe("provincia");
    expect(useToastStore.getState().avisos).toEqual([]);
    // La comunidad y la raíz, una vez cada una.
    expect(pedidas.map((u) => new URL(u, "http://x").searchParams.get("ambito")).sort()).toEqual(
      ["id:281531", CLAVE_COMUNIDAD["07"]].sort(),
    );
  });

  it("`a=id:283077&n=3`: sus municipios", async () => {
    abrir("a=id:283077&n=3");
    await waitFor(() => expect(s().nivelPorConfirmar).toBeNull());
    expect(s().drillPath).toEqual([{ nivel: "ccaa", codigo: CLAVE_COMUNIDAD["07"] }]);
    expect(s().nivel).toBe("municipio");
  });

  it("un token que no existe: se quita, se avisa y la vista abre en el nivel de un enlace sin `n=`", async () => {
    abrir("a=id:999999999&n=2");
    await waitFor(() => expect(useToastStore.getState().avisos).toHaveLength(1));
    expect(s().drillPath).toEqual([]);
    expect(s().nivel).toBe("provincia");
    expect(s().nivelPorConfirmar).toBeNull();
    const [aviso] = useToastStore.getState().avisos;
    expect(aviso.mensaje).toMatch(/no se encuentra/);
    // El aviso no repite la clave.
    expect(aviso.mensaje).not.toMatch(/id:/);
  });
});

describe("un enlace por la clave de una división de otro país (fase 3, C12a, ronda 1)", () => {
  // Un departamento por su clave: su región no la enumera la jerarquía y va por su token hasta que se
  // resuelve (con Francia delante). Del nivel de la vista, se abre en su región y seleccionado (C8); antes
  // la región entraba dos veces en el camino (`a=pais:…/1:…/1:…`): el token de la región no se reconocía
  // como su padre y se añadía otro.
  it("`a=id:<París>&n=2`: en Île-de-France, con Francia delante y París seleccionado; la región una vez", async () => {
    abrir("a=id:583939&n=2");
    await waitFor(() => expect(s().nivelPorConfirmar).toBeNull(), { timeout: 5000 });
    await waitFor(() => expect(s().drillPath.every((d) => d.nivel === "pais" || d.nivel === "1")).toBe(true), { timeout: 5000 });
    expect(s().drillPath).toEqual([
      { nivel: "pais", codigo: CLAVE_PAIS.FRA },
      { nivel: "1", codigo: "id:564274" },
    ]);
    expect(s().nivel).toBe("2");
    expect(s().seleccion).toEqual({ nivel: "2", codigo: "id:583939" });
    expect(useToastStore.getState().avisos).toEqual([]);
  });

  it("`a=id:<París>`: dentro de París, con Francia y su región delante", async () => {
    abrir("a=id:583939");
    await waitFor(() => expect(s().nivelPorConfirmar).toBeNull(), { timeout: 5000 });
    await waitFor(() => expect(s().drillPath.some((d) => d.codigo === "id:583939")).toBe(true), { timeout: 5000 });
    expect(s().drillPath).toEqual([
      { nivel: "pais", codigo: CLAVE_PAIS.FRA },
      { nivel: "1", codigo: "id:564274" },
      { nivel: "2", codigo: "id:583939" },
    ]);
    expect(useToastStore.getState().avisos).toEqual([]);
  });
});

describe("…con la jerarquía de una vista sin país (la escalera de la raíz, sin las divisiones del mundo)", () => {
  // La de un enlace sin ámbito ni `n=` del mundo (fase 3, C9c: la raíz implícita): solo la escalera de
  // España tiene un nivel de profundidad 1. Una región de Francia se tomaba por una comunidad autónoma
  // (`a=ccaa:id:564274`, «Ver por: Provincias»).
  beforeEach(() => {
    jerarquia.hierarchy = buildHierarchy(GRABADA);
    jerarquia.clavesNivel = clavesDeNivel(GRABADA, jerarquia.hierarchy);
  });

  it("`a=id:<Île-de-France>&n=2`: sus departamentos, con Francia y la región por su nivel servido, no una comunidad", async () => {
    abrir("a=id:564274&n=2");
    await waitFor(() => expect(s().nivelPorConfirmar).toBeNull(), { timeout: 5000 });
    await waitFor(() => expect(s().drillPath.length).toBe(2), { timeout: 5000 });
    expect(s().drillPath).toEqual([
      { nivel: "pais", codigo: CLAVE_PAIS.FRA },
      { nivel: "1", codigo: "id:564274" },
    ]);
    expect(useToastStore.getState().avisos).toEqual([]);
  });

  it("`a=id:<París>&n=2`: en su región, con Francia delante, seleccionado", async () => {
    abrir("a=id:583939&n=2");
    await waitFor(() => expect(s().nivelPorConfirmar).toBeNull(), { timeout: 5000 });
    await waitFor(() => expect(s().drillPath.length).toBe(2), { timeout: 5000 });
    expect(s().drillPath).toEqual([
      { nivel: "pais", codigo: CLAVE_PAIS.FRA },
      { nivel: "1", codigo: "id:564274" },
    ]);
    // Su nivel lo confirma la jerarquía con Francia ya en el camino (aquí, fija: sin sus niveles).
    expect(s().seleccion?.codigo).toBe("id:583939");
    expect(useToastStore.getState().avisos).toEqual([]);
  });
});

describe("un municipio que el escenario ha movido, por su clave (fase 3, C12a, ronda 1)", () => {
  // Treviño, de Burgos en la BD, reasignado a Álava: la jerarquía efectiva le conoce el padre nuevo.
  beforeEach(() => {
    jerarquia.hierarchy = buildHierarchy(
      conDivisiones({
        ...GRABADA,
        edges: [...GRABADA.edges, { hijoCodigo: CLAVE_MUNICIPIO["09109"], hijoNivel: "municipio", padreCodigo: CLAVE_PROVINCIA["01"], padreNivel: "provincia" }],
        nivelesEnumerados: [...new Set(GRABADA.edges.map((e) => e.hijoNivel))],
      }),
    );
    jerarquia.clavesNivel = clavesDeNivel(GRABADA, jerarquia.hierarchy);
  });

  it("`a=id:<Treviño>&n=municipio`: dentro de Álava (su padre efectivo) y seleccionado; no en Burgos", async () => {
    abrir(`a=${CLAVE_MUNICIPIO["09109"]}&n=municipio`);
    await waitFor(() => expect(s().nivelPorConfirmar).toBeNull(), { timeout: 5000 });
    await waitFor(() => expect(s().seleccion).not.toBeNull(), { timeout: 5000 });
    expect(s().drillPath).toEqual([{ nivel: "provincia", codigo: CLAVE_PROVINCIA["01"] }]);
    expect(s().nivel).toBe("municipio");
    expect(s().seleccion).toEqual({ nivel: "municipio", codigo: CLAVE_MUNICIPIO["09109"] });
  });
});

