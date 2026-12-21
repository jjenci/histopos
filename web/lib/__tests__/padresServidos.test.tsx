// LOS PADRES SERVIDOS (fase 3, C7, NIV-11): el padre de una unidad suelta (un municipio que nombra el
// espacio de trabajo sin tenerlo cargado) ya no sale de cortar su código: lo dice el servidor (el
// `padre` de su ámbito en `/api/ubicaciones?ambito=<su clave>`), y la jerarquía gana una arista SUELTA
// que no enumera su nivel. Se fija lo puro (qué se pregunta, qué aristas salen, cómo entran en el
// payload) y el hook (dos vueltas: una sección suelta pregunta por su municipio y éste por su
// provincia; mientras tanto, «esperando»), sobre una jerarquía SINTÉTICA de tres niveles con nombre
// («region» enumerada; «pueblo» y «barrio» sueltos) en la que nada sabe de España.

import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildHierarchy } from "@/lib/core/hierarchy";
import {
  SIN_ARISTAS_SUELTAS,
  aristasSueltas,
  conAristasSueltas,
  sinPadreConocido,
  unidadesSinPadre,
  useAristasSueltas,
} from "@/lib/query/territorio/padresServidos";
import { nivelPedido } from "@/lib/query/consultasAmbito";
import { esNivelPorPadre } from "@/lib/query/useMovidos";
import { unidadesNombradas, useHierarchy } from "@/lib/query/useHierarchy";
import { useAppStore } from "@/lib/store";
import type { HierarchyData, Miembro } from "@/lib/types";
import { sembrarJerarquia } from "./_jerarquia";

const DATA: HierarchyData = {
  niveles: [
    { key: "region", depth: 0, entityType: "region", labelSing: "Región", labelPlur: "Regiones", porEntidad: true },
    { key: "pueblo", depth: 1, entityType: "pueblo", labelSing: "Pueblo", labelPlur: "Pueblos", porEntidad: true },
    { key: "barrio", depth: 2, entityType: "barrio", labelSing: "Barrio", labelPlur: "Barrios" },
  ],
  // Solo las regiones viajan enteras (sin padre: la raíz del catálogo).
  edges: [],
};
// Con una región enumerada por debajo de algo (para que «pueblo» tenga padre y «region» aristas).
const CON_REGIONES: HierarchyData = {
  niveles: [{ key: "pais", depth: -1, entityType: "pais", labelSing: "País", labelPlur: "Países" }, ...DATA.niveles],
  edges: [
    { hijoCodigo: "id:10", hijoNivel: "region", padreCodigo: "P", padreNivel: "pais" },
    { hijoCodigo: "id:20", hijoNivel: "region", padreCodigo: "P", padreNivel: "pais" },
  ],
};
const H = buildHierarchy(CON_REGIONES);
const PUEBLO: Miembro = { nivel: "pueblo", codigo: "id:101" };
const BARRIO: Miembro = { nivel: "barrio", codigo: "id:1001" };

describe("qué se pregunta (puro)", () => {
  it("una unidad suelta por su clave, de un nivel con padre que la jerarquía no enumera", () => {
    expect(sinPadreConocido(PUEBLO, H)).toBe(true);
    // Un nivel enumerado (sus aristas viajan), una virtual, un código que no es una clave o un nivel
    // servido (su clave es su profundidad: la cartografía del mapa) no se preguntan.
    expect(sinPadreConocido({ nivel: "region", codigo: "id:10" }, H)).toBe(false);
    expect(sinPadreConocido({ nivel: "pueblo", codigo: "VIR:x" }, H)).toBe(false);
    expect(sinPadreConocido({ nivel: "pueblo", codigo: "09059" }, H)).toBe(false);
    expect(sinPadreConocido({ nivel: "3", codigo: "id:7" }, H)).toBe(false);
    // Ni una que ya tiene padre (una arista suelta ya sabida).
    const conSuya = buildHierarchy(conAristasSueltas(CON_REGIONES, aristasSueltas([PUEBLO], new Map([["pueblo:id:101", { nivel: "region", codigo: "id:10" }]]))));
    expect(sinPadreConocido(PUEBLO, conSuya)).toBe(false);
  });

  it("sin repetir, en orden, y subiendo por los padres ya sabidos que también son sueltos", () => {
    const padres = new Map([["barrio:id:1001", PUEBLO]]);
    expect(unidadesSinPadre([BARRIO, BARRIO, { nivel: "region", codigo: "id:10" }], H, new Map())).toEqual([BARRIO]);
    expect(unidadesSinPadre([BARRIO], H, padres)).toEqual([BARRIO, PUEBLO]);
  });

  it("las aristas sueltas entran detrás de las del servidor sin enumerar su nivel; sin ninguna, el mismo objeto", () => {
    expect(conAristasSueltas(CON_REGIONES, SIN_ARISTAS_SUELTAS)).toBe(CON_REGIONES);
    const padres = new Map([["pueblo:id:101", { nivel: "region", codigo: "id:10" }]]);
    const data = conAristasSueltas(CON_REGIONES, aristasSueltas([PUEBLO, BARRIO], padres))!;
    expect(data.edges.slice(2)).toEqual([{ hijoCodigo: "id:101", hijoNivel: "pueblo", padreCodigo: "id:10", padreNivel: "region" }]);
    expect(data.nivelesEnumerados).toEqual(["region"]);
    const h = buildHierarchy(data);
    expect(h.parentOf("id:101", "pueblo")).toBe("id:10");
    expect(h.ancestros("id:101", "pueblo").map((a) => a.codigo)).toEqual(["id:10", "P"]);
    // No enumera los pueblos: el nivel sigue pidiéndose por padre.
    expect(h.unidadesDe("pueblo")).toEqual([]);
    expect(esNivelPorPadre("pueblo", h)).toBe(true);
    expect(esNivelPorPadre("region", h)).toBe(false);
  });

  it("las nombradas: el hijo, el destino y el origen de cada reasignación, los miembros de grupos y fusiones y el drill", () => {
    const nombradas = unidadesNombradas(
      [{ id: "r", hijo: PUEBLO, padre: { nivel: "region", codigo: "id:20" }, origen: { nivel: "region", codigo: "id:10" } }],
      [{ id: "g", nombre: "g", color: "#000", miembros: [BARRIO] } as never],
      [{ id: "f", nivel: "pueblo", codigos: ["id:102"] } as never],
      [{ nivel: "region", codigo: "id:10" }],
    );
    expect(nombradas.map((m) => `${m.nivel}:${m.codigo}`)).toEqual([
      "pueblo:id:101", "region:id:20", "region:id:10", "barrio:id:1001", "pueblo:id:102", "region:id:10",
    ]);
  });
});

describe("cómo se pide un nivel (puro)", () => {
  it("uno con nombre que se nombra por su clave, por su profundidad; los demás, por su nombre", () => {
    // La profundidad la declara la jerarquía (la que pone `jerarquiaDeUbicaciones` bajo la raíz).
    const h = buildHierarchy({ ...CON_REGIONES, niveles: CON_REGIONES.niveles.map((n) => ({ ...n, profundidad: n.depth + 1 })) });
    expect(nivelPedido("pueblo", h)).toEqual({ nivel: "pueblo", profundidad: 2 });
    expect(nivelPedido("barrio", h)).toEqual({ nivel: "barrio", profundidad: null });
    // Un nivel servido (su clave es su profundidad) lo pide su cargador: aquí, por su nombre.
    expect(nivelPedido("3", h)).toEqual({ nivel: "3", profundidad: null });
    expect(nivelPedido(null, h)).toBeNull();
  });
});

describe("useAristasSueltas: el padre lo dice el servidor", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("dos vueltas (el barrio y luego su pueblo); mientras tanto, esperando", async () => {
    const PADRE: Record<string, string> = { "id:1001": "id:101", "id:101": "id:10" };
    const pedidas: string[] = [];
    let soltar: () => void = () => {};
    const retenida = new Promise<void>((r) => (soltar = r));
    vi.stubGlobal("fetch", async (url: string) => {
      const u = new URL(url, "http://x");
      const ambito = u.searchParams.get("ambito") ?? "";
      pedidas.push(`${u.pathname}?ambito=${ambito}`);
      if (ambito === "id:1001") await retenida;
      return new Response(JSON.stringify({ ambito: { clave: ambito, nombre: ambito, padre: PADRE[ambito] ?? null }, niveles: [], ubicaciones: [] }), { status: 200 });
    });
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
    const nombradas: Miembro[] = [BARRIO];
    const { result } = renderHook(() => useAristasSueltas(nombradas, H, "es"), { wrapper });
    // El barrio aún no ha respondido: espera, sin aristas.
    expect(result.current.esperando.has("barrio:id:1001")).toBe(true);
    expect(result.current.pendientes).toBe(true);
    expect(result.current.aristas).toBe(SIN_ARISTAS_SUELTAS);
    soltar();
    await waitFor(() => expect(result.current.pendientes).toBe(false));
    expect(pedidas).toEqual(["/api/ubicaciones?ambito=id:1001", "/api/ubicaciones?ambito=id:101"]);
    expect(result.current.aristas).toEqual([
      { hijoCodigo: "id:1001", hijoNivel: "barrio", padreCodigo: "id:101", padreNivel: "pueblo" },
      { hijoCodigo: "id:101", hijoNivel: "pueblo", padreCodigo: "id:10", padreNivel: "region" },
    ]);
    expect(result.current.esperando.size).toBe(0);
    qc.clear();
  });
});

describe("useHierarchy: una reasignación espera el padre servido de su hijo", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    useAppStore.setState({ reasignaciones: [], selectionGroups: [], fusiones: [], drillPath: [] });
  });

  it("sin origen declarado no rige hasta saberlo (si no, entraría en todos los ancestros de su destino)", async () => {
    let soltar: () => void = () => {};
    const retenida = new Promise<void>((r) => (soltar = r));
    vi.stubGlobal("fetch", async (url: string) => {
      const ambito = new URL(url, "http://x").searchParams.get("ambito");
      if (ambito === "id:101") {
        await retenida;
        return new Response(JSON.stringify({ ambito: { clave: ambito, nombre: "Pueblo", padre: "id:10" }, niveles: [], ubicaciones: [] }), { status: 200 });
      }
      return new Response(JSON.stringify({ ambito: null, niveles: [], ubicaciones: [] }), { status: 200 });
    });
    useAppStore.setState({
      reasignaciones: [{ id: "r", hijo: PUEBLO, padre: { nivel: "region", codigo: "id:20" } }],
      selectionGroups: [], fusiones: [], drillPath: [],
    });
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    // El país «P» es la raíz: un ámbito con cartografía propia cuya escalera son las regiones, los
    // pueblos y los barrios (la jerarquía sale de `/api/ubicaciones`, fase 3, C9b).
    sembrarJerarquia(qc, { ...CON_REGIONES, raiz: { codigo: "P", nombre: "P", nivel: "pais" } });
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
    const { result } = renderHook(() => useHierarchy(), { wrapper });
    await waitFor(() => expect(result.current.padresPendientes).toBe(true));
    expect(result.current.afectados.movimientos).toEqual([]);
    soltar();
    await waitFor(() => expect(result.current.padresPendientes).toBe(false));
    const [mov] = result.current.afectados.movimientos;
    expect([mov.origen?.codigo, mov.destino.codigo]).toEqual(["id:10", "id:20"]);
    // Las dos regiones cambian; el país que las contiene a las dos, no.
    expect([...(result.current.afectados.porNivel.get("region") ?? [])].sort()).toEqual(["id:10", "id:20"]);
    expect(result.current.afectados.porNivel.has("pais")).toBe(false);
    qc.clear();
  });
});
