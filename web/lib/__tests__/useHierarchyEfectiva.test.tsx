// `useHierarchy` como ÚNICO punto de inyección de las reasignaciones: la jerarquía sale efectiva, y
// sin nada vigente es EL MISMO objeto de la caché (los memos del mapa comparan por referencia). Los
// países de una subregión (fase 3, C4) y las provincias de una comunidad (C5b) son los de las aristas
// efectivas: ya no hay lista de subregiones ni de comunidades (`/api/ccaa`, `useComunidades`). Las
// comunidades se listan y se nombran con `useUnidadesDeLaRaiz` (sus unidades en la jerarquía
// efectiva, su nombre de `/api/ubicaciones` de la raíz). El núcleo puro ya está probado en
// `reasignacion.test.ts`; aquí se prueba el cableado: store + React Query + `useUnidadesDeLaRaiz` +
// el recorte del valor servidor de `useIndicadorData`.

import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAppStore } from "@/lib/store";
import { JERARQUIA_FALLIDA } from "@/lib/core/hierarchy";
import { useHierarchy } from "@/lib/query/useHierarchy";
import { nivelDelDato } from "@/lib/query/useIndicadorData";
import { LocaleProvider } from "@/lib/i18n/navegacion";
import { consultaUbicaciones } from "@/lib/query/territorio/nivelServido";
import { useUnidadesDeLaRaiz } from "@/lib/query/territorio/useUnidadesDeLaRaiz";
import { codigosSuprimidos, suprimirCodigos } from "@/lib/query/useIndicadorData";
import { SIN_AFECTADOS } from "@/lib/core/reasignacion";
import type { HierarchyData, UbicacionReasignada, UbicacionVirtual } from "@/lib/types";
import type { RespuestaUbicaciones } from "@/lib/territorios/ubicaciones";
import { UBICACIONES_GRABADAS, sembrarJerarquia } from "./_jerarquia";

const RAW: HierarchyData = {
  niveles: [
    { key: "subregion", depth: -2, entityType: "subregion", labelSing: "Subregión", labelPlur: "Subregiones" },
    { key: "nacion", depth: -1, entityType: "nacion", labelSing: "País", labelPlur: "Países" },
    { key: "ccaa", depth: 0, entityType: "ca", labelSing: "CCAA", labelPlur: "CCAA" },
    { key: "provincia", depth: 1, entityType: "provincia", labelSing: "Prov", labelPlur: "Provs" },
    { key: "municipio", depth: 2, entityType: "municipio", labelSing: "Muni", labelPlur: "Munis" },
  ],
  edges: [
    { hijoCodigo: "09", hijoNivel: "provincia", padreCodigo: "08", padreNivel: "ccaa" },
    { hijoCodigo: "24", hijoNivel: "provincia", padreCodigo: "08", padreNivel: "ccaa" },
    { hijoCodigo: "26", hijoNivel: "provincia", padreCodigo: "17", padreNivel: "ccaa" },
    { hijoCodigo: "51", hijoNivel: "provincia", padreCodigo: "18", padreNivel: "ccaa" },
    // La raíz con una sola identidad (fase 3, C9a; aquí su ISO-3 como clave de prueba).
    { hijoCodigo: "08", hijoNivel: "ccaa", padreCodigo: "ESP", padreNivel: "nacion" },
    { hijoCodigo: "17", hijoNivel: "ccaa", padreCodigo: "ESP", padreNivel: "nacion" },
    { hijoCodigo: "18", hijoNivel: "ccaa", padreCodigo: "ESP", padreNivel: "nacion" },
    { hijoCodigo: "ESP", hijoNivel: "pais", padreCodigo: "039", padreNivel: "subregion" },
    { hijoCodigo: "PRT", hijoNivel: "pais", padreCodigo: "039", padreNivel: "subregion" },
    { hijoCodigo: "FRA", hijoNivel: "pais", padreCodigo: "155", padreNivel: "subregion" },
  ],
  raiz: { codigo: "ESP", nombre: "España", nivel: "nacion" },
};
/** El nombre de las comunidades en `/api/ubicaciones` de la raíz (la jerarquía sale de ahí, fase 3, C9b). */
const NOMBRES = { "08": "Castilla y León", "17": "La Rioja", "18": "Ceuta" };
/** La consulta de la raíz (su clave, la de los ámbitos con cartografía propia del mundo). */
const CONSULTA_RAIZ = consultaUbicaciones("ESP", null, "es");
/** La respuesta de la raíz sembrada: sus comunidades en el orden del servidor (por nombre), no en el de las aristas. */
let RAIZ: RespuestaUbicaciones;

const BURGOS_A_RIOJA: UbicacionReasignada = {
  id: "r-burgos",
  hijo: { nivel: "provincia", codigo: "09" },
  padre: { nivel: "ccaa", codigo: "17" },
};

let qc: QueryClient;
function wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

beforeEach(() => {
  // Sin red: la caché ya trae las respuestas, frescas (staleTime de una hora).
  vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new Error("sin red en el test"))));
  qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const r = sembrarJerarquia(qc, RAW, { nombres: NOMBRES });
  RAIZ = { ...r.raiz, ubicaciones: ["08", "18", "17"].map((c) => r.raiz.ubicaciones.find((u) => u.clave === c)!) };
  qc.setQueryData(CONSULTA_RAIZ.queryKey, RAIZ);
  useAppStore.setState({ reasignaciones: [], virtuales: [], anioVigente: null });
});

afterEach(() => {
  qc.clear();
  vi.unstubAllGlobals();
});

describe("useHierarchy efectiva", () => {
  it("sin reasignaciones devuelve la base y las ubicaciones de la raíz de la caché, sin copias", () => {
    const { result } = renderHook(() => useHierarchy(), { wrapper });
    const h = result.current;
    expect(h.hierarchy).toBe(h.base);
    expect(h.afectados).toBe(SIN_AFECTADOS);
    expect(h.ubicacionesRaiz).toBe(qc.getQueryData<RespuestaUbicaciones>(CONSULTA_RAIZ.queryKey)!.ubicaciones);
    expect(h.ubicacionesRaiz).toEqual(RAIZ.ubicaciones);
    // Ya no se pide `/api/ccaa` (las comunidades de la raíz ya están en la caché).
    expect(vi.mocked(fetch).mock.calls.map(([u]) => String(u)).filter((u) => u.includes("/api/ccaa"))).toEqual([]);
    // El mundo y la raíz salen de `/api/ubicaciones` (`jerarquiaDeUbicaciones`): el nivel de los
    // países por su nivel del dato.
    expect(h.hierarchy.level("pais")).toBeTruthy();
    expect(h.hierarchy.level("nacion")).toBeNull();
  });

  it("Burgos → La Rioja: las aristas efectivas son la única lista de las comunidades y sus provincias", () => {
    useAppStore.setState({ reasignaciones: [BURGOS_A_RIOJA] });
    const { result } = renderHook(
      () => ({ h: useHierarchy(), c: useUnidadesDeLaRaiz() }),
      { wrapper },
    );
    const { h, c } = result.current;
    expect(h.base.parentOf("09", "provincia")).toBe("08");
    expect(h.hierarchy.parentOf("09", "provincia")).toBe("17");
    // `nivelesEnumerados` sobrevive (la efectiva no se recompone desde `/api/ubicaciones`).
    expect(h.hierarchy.childrenOf("17", "ccaa").sort()).toEqual(["09", "26"]);
    expect(h.hierarchy.childrenOf("08", "ccaa")).toEqual(["24"]);
    // Las comunidades, las de su nivel en la jerarquía efectiva (en el orden de la base), con su
    // nombre de `/api/ubicaciones`.
    expect(c.nivel).toBe("ccaa");
    expect(c.unidades).toEqual([
      { codigo: "08", nombre: "Castilla y León" },
      { codigo: "17", nombre: "La Rioja" },
      { codigo: "18", nombre: "Ceuta" },
    ]);
    expect(c.nombreDe("17")).toBe("La Rioja");
    expect(c.nombreDe("AGG:ccaa:17")).toBe("La Rioja");
    // La subregión no se toca.
    expect(h.hierarchy.childrenOf("039", "subregion")).toEqual(h.base.childrenOf("039", "subregion"));
    expect([...(h.afectados.porNivel.get("ccaa") ?? [])].sort()).toEqual(["08", "17"]);
  });

  it("la jerarquía no está hasta que llega la raíz: sin ella ni su escalera ni claves (un enlace `n=provincia` espera)", async () => {
    qc.removeQueries({ queryKey: CONSULTA_RAIZ.queryKey });
    let soltar: () => void = () => {};
    vi.stubGlobal("fetch", vi.fn((url: string) => {
      const u = new URL(url, "http://x");
      if (u.pathname === "/api/ubicaciones" && u.searchParams.get("ambito") === "ESP" && !u.searchParams.get("nivel")) {
        return new Promise<Response>((r) => (soltar = () => r(new Response(JSON.stringify(RAIZ)))));
      }
      return Promise.reject(new Error("sin red en el test"));
    }));
    const { result } = renderHook(() => useHierarchy(), { wrapper });
    await waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalled());
    expect(result.current.isLoading).toBe(true);
    expect(result.current.clavesNivel).toBeNull();
    expect(result.current.hierarchy.level("pais")).toBeNull();
    expect(result.current.hierarchy.level("ccaa")).toBeNull();
    act(() => soltar());
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.clavesNivel?.has("provincia")).toBe(true);
    expect(result.current.hierarchy.raiz?.codigo).toBe("ESP");
  });

  it("si la jerarquía no llega (un 404: no es pasajero), la vacía de una carga FALLIDA, no la de mientras llega: las fichas no esperan con «…» (C9c)", async () => {
    qc.clear();
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));
    const { result } = renderHook(() => useHierarchy(), { wrapper });
    await waitFor(() => expect(result.current.errorJerarquia).toBe(true));
    expect(result.current.hierarchy).toBe(JERARQUIA_FALLIDA);
    expect(result.current.isLoading).toBe(false);
  });

  it("un 503 pasajero no es «no hay niveles»: se reintenta y la jerarquía llega (`reintentarSiTransitorio`, C9c)", async () => {
    const sembradas = UBICACIONES_GRABADAS;
    qc.clear();
    let fallos = 0;
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      const u = new URL(url, "http://x");
      if (u.searchParams.get("propios") && fallos++ === 0) return new Response("{}", { status: 503 });
      const nivel = u.searchParams.get("nivel");
      const cuerpo = u.searchParams.get("propios") ? sembradas.mundo : nivel === "-1" ? sembradas.encima : null;
      return cuerpo ? new Response(JSON.stringify(cuerpo)) : new Response("{}", { status: 404 });
    }));
    useAppStore.setState({ reasignaciones: [] });
    const { result } = renderHook(() => useHierarchy(), { wrapper });
    await waitFor(() => expect(result.current.hierarchy.raiz).not.toBeNull(), { timeout: 4000 });
    expect(fallos).toBeGreaterThan(1);
    expect(result.current.errorJerarquia).toBe(false);
  });

  it("con una cartografía con fecha (la histórica), la raíz conserva su escalera: el mapa de 1900 por comunidades o provincias tiene su nivel y su dato (C9c, ronda 1)", () => {
    // En la ronda anterior una cartografía con fecha dejaba a la raíz sin escalera: `n=ccaa` y
    // `n=provincia` en OHM 1900 se quedaban sin nivel (la clave cruda, «Sin datos.»). Que el Inspector
    // de España en 1900 no desglose sus comunidades de hoy lo decide el desglose con la respuesta de
    // España en esa cartografía y esa fecha (`nivelesValenEnLaVista`, C12b; `inspectorNavegacion`).
    const nivelPaises = (h: ReturnType<typeof useHierarchy>["hierarchy"]) =>
      h.levels.find((l) => l.profundidad === 0)!.key;
    for (const [fuente, asOf] of [[null, null], ["openhistoricalmap", "1900"], ["cliopatria", "1500"]] as const) {
      useAppStore.setState({ fuenteFronteras: fuente, asOf });
      const { result, unmount } = renderHook(() => useHierarchy(), { wrapper });
      const { hierarchy: h, clavesNivel } = result.current;
      expect(h.raiz?.codigo, String(fuente)).toBe("ESP");
      expect(h.childLevel(nivelPaises(h), "ESP"), String(fuente)).toBe("ccaa");
      for (const nivel of ["ccaa", "provincia"]) {
        expect(clavesNivel?.has(nivel), `${fuente} ${nivel}`).toBe(true);
        // Y su dato se pide por su nivel y su entidad (pinta dato).
        expect(nivelDelDato(nivel, h), `${fuente} ${nivel}`).toEqual({ nivel, porEntidad: true });
      }
      unmount();
      useAppStore.setState({ fuenteFronteras: null, asOf: null });
    }
  });

  it("todas las instancias comparten la misma jerarquía efectiva", () => {
    useAppStore.setState({ reasignaciones: [BURGOS_A_RIOJA] });
    const a = renderHook(() => useHierarchy(), { wrapper });
    const b = renderHook(() => useHierarchy(), { wrapper });
    expect(a.result.current.hierarchy).toBe(b.result.current.hierarchy);
    expect(a.result.current.afectados).toBe(b.result.current.afectados);
  });

  it("la CCAA que se queda sin provincias desaparece de las efectivas, no de las servidas", () => {
    useAppStore.setState({
      reasignaciones: [{ id: "r-ceuta", hijo: { nivel: "provincia", codigo: "51" }, padre: { nivel: "ccaa", codigo: "17" } }],
    });
    const { result } = renderHook(() => useUnidadesDeLaRaiz(), { wrapper });
    expect(result.current.unidades.map((x) => x.codigo)).toEqual(["08", "17"]);
    // Las servidas, todas: una vaciada es un destino posible (recibir una provincia la devuelve).
    expect(result.current.servidas.map((x) => x.codigo)).toEqual(["08", "18", "17"]);
    expect(result.current.nombreDe("18")).toBe("Ceuta");
  });

  it("virtuales: la viva entra con su rótulo, detrás; una que se va a un país virtual no se mueve de sitio", () => {
    const LEON: UbicacionVirtual = { id: "leon", nivel: "ccaa", label: "Región Leonesa", color: "#000", padre: { nivel: "pais", codigo: "ESP" } };
    const PAIS: UbicacionVirtual = { id: "p", nivel: "pais", label: "País nuevo", color: "#111", padre: { nivel: "subregion", codigo: "039" } };
    useAppStore.setState({
      virtuales: [LEON, PAIS],
      reasignaciones: [
        { id: "r-leon", hijo: { nivel: "provincia", codigo: "24" }, padre: { nivel: "ccaa", codigo: "VIR:leon" } },
        { id: "r-cyl", hijo: { nivel: "ccaa", codigo: "08" }, padre: { nivel: "pais", codigo: "VIR:p" } },
      ],
    });
    const { result } = renderHook(() => ({ h: useHierarchy(), c: useUnidadesDeLaRaiz() }), { wrapper });
    const { h, c } = result.current;
    // Castilla y León cuelga del país virtual (su arista va al final), pero la lista sigue en el
    // orden de la base; la virtual, detrás.
    expect(h.hierarchy.parentOf("08", "ccaa")).toBe("VIR:p");
    expect(h.hierarchy.unidadesDe("ccaa").indexOf("08")).toBeGreaterThan(h.hierarchy.unidadesDe("ccaa").indexOf("18"));
    expect(c.unidades.map((u) => u.codigo)).toEqual(["08", "17", "18", "VIR:leon"]);
    expect(c.nombreDe("VIR:leon")).toBe("Región Leonesa");
    // El país virtual no es una comunidad: no se nombra como una ni entra en su lista.
    expect(c.nombreDe("VIR:p")).toBeUndefined();
    expect(c.unidades.some((u) => u.codigo === "VIR:p")).toBe(false);
    expect(h.hierarchy.childrenOf("VIR:leon", "ccaa")).toEqual(["24"]);
  });

  it("mientras no llegan los nombres, ninguna comunidad (nunca su clave)", () => {
    qc.removeQueries({ queryKey: CONSULTA_RAIZ.queryKey });
    const { result } = renderHook(() => useUnidadesDeLaRaiz(), { wrapper });
    expect(result.current.unidades).toEqual([]);
    expect(result.current.nombreDe("08")).toBeUndefined();
  });

  it("una reasignación con fechas solo rige con el año vigente dentro de su rango", () => {
    useAppStore.setState({ reasignaciones: [{ ...BURGOS_A_RIOJA, desde: 2015 }], anioVigente: null });
    const { result, rerender } = renderHook(() => useHierarchy(), { wrapper });
    expect(result.current.hierarchy.parentOf("09", "provincia")).toBe("08");
    act(() => useAppStore.setState({ anioVigente: 2016 }));
    rerender();
    expect(result.current.hierarchy.parentOf("09", "provincia")).toBe("17");
    act(() => useAppStore.setState({ anioVigente: 2010 }));
    rerender();
    expect(result.current.hierarchy).toBe(result.current.base);
  });

  it("país → otra subregión: sus países, los de las aristas efectivas", () => {
    useAppStore.setState({
      reasignaciones: [{ id: "r-fra", hijo: { nivel: "pais", codigo: "FRA" }, padre: { nivel: "subregion", codigo: "039" } }],
    });
    const { result } = renderHook(() => useHierarchy(), { wrapper });
    const { hierarchy } = result.current;
    expect(hierarchy.parentOf("FRA", "pais")).toBe("039");
    expect(hierarchy.childrenOf("039", "subregion").sort()).toEqual(["ESP", "FRA", "PRT"]);
    // Europa occidental se queda sin países.
    expect(hierarchy.childrenOf("155", "subregion")).toEqual([]);
    expect([...(result.current.afectados.porNivel.get("subregion") ?? [])].sort()).toEqual(["039", "155"]);
  });
});

describe("el nombre de la raíz en otro idioma (fase 3, C4)", () => {
  const enIngles = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={qc}>
      <LocaleProvider locale="en">{children}</LocaleProvider>
    </QueryClientProvider>
  );

  const CON_CLAVE = { ...RAW, raiz: { ...RAW.raiz!, codigo: "id:281531", codigoPais: "ESP" } };

  it("es el de su entidad en `/api/ubicaciones` (lo traduce el servidor), no uno del cliente por su ISO-3", () => {
    // Todo en el idioma de la página (fase 3, C9b): la raíz, con el nombre que le da el servidor.
    const r = sembrarJerarquia(qc, CON_CLAVE, { locale: "en" });
    qc.setQueryData(consultaUbicaciones("id:281531", null, "en").queryKey, { ...r.raiz, ambito: { ...r.raiz.ambito!, nombre: "Spain" } });
    const { result } = renderHook(() => useHierarchy(), { wrapper: enIngles });
    expect(result.current.hierarchy.raiz?.nombre).toBe("Spain");
  });

  it("en español el nombre es el de la jerarquía, y no se pide nada que esté en la caché", () => {
    sembrarJerarquia(qc, CON_CLAVE);
    const { result } = renderHook(() => useHierarchy(), { wrapper });
    expect(result.current.hierarchy.raiz?.nombre).toBe("España");
    expect(vi.mocked(fetch).mock.calls.map(([u]) => String(u)).filter((u) => u.startsWith("/api/ubicaciones"))).toEqual([]);
  });

  it("los niveles de la raíz salen de `/api/ubicaciones`: por entidad y con la etiqueta de geo.nivel_local", () => {
    const r = sembrarJerarquia(qc, CON_CLAVE);
    qc.setQueryData(consultaUbicaciones("id:281531", null, "es").queryKey, {
      ...r.raiz,
      niveles: [
        { clave: "1", etiqueta: "Comunidad (curada)", etiquetaPlural: "Comunidades (curadas)", nUnidades: 2, conFrontera: true, nivelDato: "ccaa" },
        { clave: "2", etiqueta: "Provincia (curada)", etiquetaPlural: "Provincias (curadas)", nUnidades: 3, conFrontera: true, nivelDato: "provincia" },
      ],
    });
    const { result } = renderHook(() => useHierarchy(), { wrapper });
    const ccaa = result.current.hierarchy.level("ccaa");
    expect(ccaa).toMatchObject({ porEntidad: true, labelPlur: "Comunidades (curadas)", nUnidades: 2, padre: "pais", soloRaiz: true });
    const provincia = result.current.hierarchy.level("provincia");
    expect(provincia).toMatchObject({ porEntidad: true, labelPlur: "Provincias (curadas)", nUnidades: 3, padre: "ccaa" });
    // Los niveles que la raíz no sirve no están (aquí, los municipios de la forma de siempre).
    expect(result.current.hierarchy.level("municipio")).toBeNull();
  });
});

describe("recorte del valor servidor (useIndicadorData)", () => {
  it("solo en los niveles compuestos en cliente", () => {
    useAppStore.setState({ reasignaciones: [BURGOS_A_RIOJA] });
    const { result } = renderHook(() => useHierarchy(), { wrapper });
    const af = result.current.afectados;
    const h = result.current.hierarchy;
    // Qué niveles se componen en el cliente lo dice la jerarquía (fase 3, C6b; IND-65, NIV-62): el de
    // las comunidades (sus provincias, enumeradas) sí; el de las provincias (sus municipios se piden por
    // padre) no, ni el de la raíz.
    expect(codigosSuprimidos(af, "ccaa", h)).toEqual(["08", "17"]);
    // La provincia publica dato propio (su ajuste es por delta, F2): no se quita.
    expect(codigosSuprimidos(af, "provincia", h)).toEqual([]);
    expect(codigosSuprimidos(SIN_AFECTADOS, "ccaa", h)).toEqual([]);
  });

  it("quita los códigos de valores y procedencias, y es la identidad si no hay nada", () => {
    const datos = {
      byCodigo: new Map([["pib", new Map([["08", 1], ["17", 2], ["16", 3]])]]),
      procedenciaByCodigo: new Map([["pib", new Map([["16", { tipo: "reconstruido" } as never]])]]),
      licenciasByCodigo: new Map(),
      periodoByCodigo: new Map(),
      resolucionByCodigo: new Map(),
    };
    expect(suprimirCodigos(datos, new Set())).toBe(datos);
    expect(suprimirCodigos(datos, new Set(["99"]))).toBe(datos);
    const out = suprimirCodigos(datos, new Set(["08", "17"]));
    expect([...out.byCodigo.get("pib")!.keys()]).toEqual(["16"]);
    // Lo que no tocaba nada conserva su identidad.
    expect(out.procedenciaByCodigo).toBe(datos.procedenciaByCodigo);
    expect(datos.byCodigo.get("pib")!.size).toBe(3);
  });
});
