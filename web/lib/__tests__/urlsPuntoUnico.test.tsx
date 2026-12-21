// URLs doradas del punto único (generalización, fase 0, paso P4): QUÉ pide a la red
// `useTerritoryData()` —sin provider, leyendo la coordenada del store— con un indicador
// activo, por nivel, ámbito y fuente de fronteras. Red de seguridad, no especificación: el
// dorado fija lo que el pipeline pide HOY, para que una fase que generalice niveles,
// fuentes o expresiones vea en el diff cada petición que cambia.
//
// Fase 2, E5: «sin métrica» ya no es la elección activa sino «sin dato». Los casos con la
// elección activa entran con la medida `{ kind: "resultado" }` y piden EXACTAMENTE lo mismo
// que antes; los de «sin dato» (el aterrizaje) son filas nuevas y no piden nada electoral.
//
// Y los ENLACES FRÍOS («enlace frío», al final): la aplicación recién abierta (sin dato, la vista
// aún sin aplicar) con el punto único, el mapa y el Inspector montados, y la URL aplicada como
// lo hace `useVistaUrl`. Lo que se pide es lo de la vista del enlace, nada del arranque: un
// enlace al resultado electoral no pide los indicadores del Inspector de «sin dato», y el
// aterrizaje sin nada seleccionado no pide los del Inspector (con `sel=` sí).
//
// Cada caso se graba dos veces:
//   · «punto único»: solo `useTerritoryData()`;
//   · «más mapa»: además `useDatoActivo({ extra })` como lo monta `MapCanvas` (sin consulta
//     resaltada, `extra` vacío). Si el mapa pidiera el dato con otra clave que el pipeline,
//     aquí saldría una URL de más.
//
// La red es un doble por URL (`_redDoble.ts`): respuestas grabadas de `fixtures/api/`
// (`scripts/nucleo/grabar-api.mjs`), el catálogo de `_catalogoPibPoblacion.ts` y respuestas
// vacías para geometría y resultados. El dato (fase 4, D6a: el punto único pide `/api/datos`, que el
// puente de `_redDoble.ts` sirve desde la respuesta de la ruta vieja) llega NO vacío (`conDato`): una
// fila, su periodo, su licencia y su resolución, para que se vean las peticiones que dependen del
// contenido (pendiente P4 de la fase 0). Se espera a que la red se calme
// (`trasCalma`: `isFetching() === 0` dos veces seguidas). Las URLs se normalizan (consulta
// ordenada, valores decodificados, sin `gv=`).
//
// Regenerar el dorado (a propósito, y revisar el diff):
//   docker run --rm --user 1001:1001 -e HOME=/tmp -v <checkout>:/repo -w /repo/web \
//     node:22-alpine node_modules/.bin/vitest run -u lib/__tests__/urlsPuntoUnico.test.tsx
// Con `CI=1` no se escribe: un dorado ausente o distinto falla.

import path from "node:path";
import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useMemo, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAppStore } from "@/lib/store";
import type { QueryMetric } from "@/lib/store/types";
import { useTerritoryData } from "@/lib/query/useTerritoryData";
import { useDatoActivo } from "@/lib/query/useDatoActivo";
import { useInspectorVista } from "@/lib/hooks/useInspectorVista";
import { metricasDeItems } from "@/lib/core/inspectorFields";
import { paramsAVista, parcheDeEnlace } from "@/lib/vista/urlVista";
import { SCHEMA_WORKSPACE } from "@/lib/store/workspaceSlice";
import { instalarRedDoble, normalizarUrl, responder, trasCalma, traducidas, type RedDoble } from "./_redDoble";
import { CASOS, ENLACES_FRIOS, ES, INICIAL, PROV_09, aplicarCaso, aterrizajes, type Caso } from "./_casosPuntoUnico";
import { CLAVE_PAIS } from "./_paisesPorClave";
import { urlDelResultado } from "@/lib/dominios/electoral/celdas";

const DORADO = path.join(__dirname, "__dorados__", "urls-punto-unico.txt");

const CABECERA = [
  "# URLs doradas del punto único (generalización, fase 0, P4): lo que pide useTerritoryData()",
  "# sin provider, con la coordenada en el store y la red doblada (lib/__tests__/_redDoble.ts).",
  "# Regenerar: docker run --rm --user 1001:1001 -e HOME=/tmp -v <checkout>:/repo -w /repo/web node:22-alpine \\",
  "#   node_modules/.bin/vitest run -u lib/__tests__/urlsPuntoUnico.test.tsx",
  "# Cada caso dos veces: [punto único] = useTerritoryData(); [más mapa] = + useDatoActivo({ extra }) de MapCanvas.",
  "# Enlaces fríos (al final): [más Inspector] = + el dato del Inspector, desde el estado inicial y con la URL aplicada después.",
  "# URLs normalizadas: consulta ordenada, valores decodificados, sin gv=. «(404)» = el doble no sabía servirla.",
];

// Los casos (coordenadas y `aplicarCaso`) viven en `_casosPuntoUnico.ts`: los comparte el
// comparador de dos builds (`vistasComparar.test.ts`).

/**
 * Lo que el aterrizaje no puede pedir: nada electoral. Desde P11 (fase 5), el resultado por `/api/datos`
 * (votos con su jurisdicción) y la lista de elecciones del catálogo electoral; las rutas viejas, borradas.
 */
const ELECTORAL = /^\/api\/(results|elections|simulador-baseline)(\?|$)|^\/api\/catalogo\?dominio=electoral|^\/api\/datos\?.*jurisdiccion/;

/**
 * La guarda de España de `territoryDataCircunscripcion.test.tsx:180-224`, con sus URLs
 * esperadas copiadas TAL CUAL: este arnés tiene que dar lo mismo (comprobación cruzada).
 * Allí la jerarquía, las comunidades y las ubicaciones están sembradas en la caché; aquí
 * se piden al doble, así que se comparan sin esas rutas. Desde la fase 3 (C6a) la jerarquía de aquí
 * (la grabada) nombra las provincias por su clave y la de allí (sintética) por su código: Burgos va
 * aquí por la suya (`ambito=id:N`) y allí por su par; lo demás, igual. Desde la fase 5 (P7b), sin la
 * baseline del simulador: sin escenario no hace falta, y con él la base son las filas de `RESULTADOS`.
 */
const PROVINCIAS = "/api/geom?ambito=id:281531&nivel=2";
// El resultado, por `/api/datos` (fase 5, P11: sin la ruta vieja), con la cartografía de la raíz grabada (allí,
// la sintética, «propia»; lo demás, igual).
const datosDe = (nivel: string, ambito: string) =>
  urlDelResultado({ jurisdiccion: "ES-CD", fecha: "2023-07-23", nivel, ambito, cartografia: "ign_es" });
const RESULTADOS = datosDe("provincia", "id:281531");
const GUARDA_ESPANA: Array<[Caso, string[]]> = [
  [
    { id: "guarda · provincias de toda España · sin métrica", nivel: "provincia", indicador: null },
    // Las comunidades, por el cargador genérico (fase 3, C5a); las provincias también (C6a).
    ["/api/geom?ambito=id:281531&nivel=1", PROVINCIAS, RESULTADOS],
  ],
  [
    { id: "guarda · comunidades · sin métrica", nivel: "ccaa", indicador: null },
    // Sin las provincias: la vista por comunidades no las dibuja (C6a).
    ["/api/geom?ambito=id:281531&nivel=1", "/api/geom?ambito=id:281531&nivel=0", RESULTADOS],
  ],
  [
    { id: "guarda · municipios de Burgos · sin métrica", nivel: "municipio", drillPath: [PROV_09], indicador: null },
    // Los municipios por el camino general y su clave, y su resultado por entidad (fase 3, C7).
    [
      `/api/geom?ambito=${PROV_09.codigo}&nivel=3`,
      PROVINCIAS,
      datosDe("municipio", PROV_09.codigo),
      RESULTADOS,
    ],
  ],
  [
    { id: "guarda · el mundo por países · sin métrica", nivel: "pais", indicador: null },
    // Los países, por el camino general (fase 3, C3); sin las subregiones (C4) ni las provincias (C6a).
    ["/api/geom?nivel=0", RESULTADOS],
  ],
];

/**
 * Rutas que `territoryDataCircunscripcion.test.tsx` siembra en la caché en vez de pedirlas. Y el catálogo
 * electoral (fase 5, P11: de él sale la lista de elecciones, que el resultado espera para preguntar a
 * `/api/datos`; en la app lo pide siempre el arranque, con la misma consulta).
 */
const SEMBRADAS_ALLI = new Set(["/api/ubicaciones", "/api/catalogo"]);

// ── Arnés ────────────────────────────────────────────────────────────────────────

/**
 * El doble con el dato NO vacío (D6a; pendiente P4): cada pregunta de valores responde una fila (la
 * entidad 1), el periodo pedido (o uno), la licencia de una edición y, con año, su resolución.
 */
function conDato(url: string): { status: number; cuerpo: unknown } | null {
  const u = new URL(url, "http://doble");
  if (u.pathname !== "/api/indicadores" || !u.searchParams.has("indicador") || u.searchParams.get("catalogo") === "1") return responder(url);
  const periodo = u.searchParams.get("periodo") ?? "2021";
  const anio = Number(/^-?\d+/.exec(periodo)?.[0] ?? 2021);
  const fuente = { sourceId: "doble", dataset: "doble", nombre: "Doble", vintage: null, servible: true };
  return {
    status: 200,
    cuerpo: {
      items: [{ clave: "id:1", ...(u.searchParams.get("entidad") === "1" ? { entidad_id: 1 } : {}), valor: 1 }],
      periodo,
      licencia: { fuente: "doble", redistribuible: true, derivable: true, comercial: true, copyleft: false, clasificacion: "evidencia" },
      ...(u.searchParams.has("periodo")
        ? { resolucion: { anio, usada: fuente, preferida: fuente, explicita: false, sustitucion: null, alternativas: [], sinDato: false } }
        : {}),
    },
  };
}

/** Lo que monta `MapCanvas` encima (sin consulta resaltada: `extra` vacío y estable). */
const SIN_EXTRA: QueryMetric[] = [];

type Variante = "punto único" | "más mapa" | "más Inspector";

/**
 * Ejecuta un caso con un `QueryClient` nuevo (caché fría, `retry: false`) y la red doblada,
 * y devuelve lo pedido.
 */
async function pedidasEn(c: Caso, variante: Variante, red?: RedDoble): Promise<{ pedidas: string[]; sinDoble: string[] }> {
  aplicarCaso(c);
  const doble = red ?? instalarRedDoble(conDato);
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  );
  const { unmount } = renderHook(
    () => {
      useTerritoryData();
      if (variante === "más mapa") useDatoActivo({ extra: SIN_EXTRA });
    },
    { wrapper },
  );
  try {
    await trasCalma(qc);
    return { pedidas: doble.pedidas(), sinDoble: doble.sinDoble() };
  } finally {
    unmount();
    qc.clear();
  }
}

function bloque(variante: Variante, r: { pedidas: string[]; sinDoble: string[] }): string[] {
  const sin = new Set(r.sinDoble);
  return [`[${variante}]`, ...r.pedidas.map((u) => `GET ${u}${sin.has(u) ? " (404)" : ""}`)];
}

function descripcion(c: Caso): string[] {
  const ind = c.indicador
    ? `${c.indicador.codigo}${c.indicador.dimensiones ? ` ${JSON.stringify(c.indicador.dimensiones)}` : ""}`
    : c.sinDato
      ? "null"
      : "resultado";
  return [
    `## ${c.id}`,
    `# nivel=${c.nivel} drill=${JSON.stringify(c.drillPath ?? [])} fronteras=${c.fuenteFronteras ?? "null"} ` +
      `asOf=${c.asOf ?? "null"} autocompletar=${c.autocompletar ?? true} eleccion=${c.eleccionId ?? ES} ` +
      `metrica=${ind}` +
      (c.recorte ? ` recorte=${JSON.stringify(c.recorte)}` : "") +
      (c.reasignaciones ? ` reasignaciones=${JSON.stringify(c.reasignaciones.map((r) => [r.hijo, r.padre]))}` : ""),
  ];
}

beforeEach(() => {
  useAppStore.setState(INICIAL, true);
});

afterEach(() => {
  vi.unstubAllGlobals();
  useAppStore.setState(INICIAL, true);
});


/**
 * La aplicación recién abierta (el estado inicial: sin dato y `vistaUrlPendiente`) con el punto
 * único, el dato del mapa (`MapCanvas`) y el del Inspector (`InspectorPanel`: sus campos como
 * `extra`, con los relacionados) montados; la URL se aplica después, como `useVistaUrl`
 * (`aplicarWorkspace`, `parcheDeEnlace` con la selección y `marcarVistaUrlAplicada`).
 */
async function pedidasEnlaceFrio(query: string): Promise<{ pedidas: string[]; sinDoble: string[] }> {
  useAppStore.setState(INICIAL, true);
  expect(useAppStore.getState().vistaUrlPendiente).toBe(true);
  const doble = instalarRedDoble(conDato);
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  );
  const { unmount } = renderHook(
    () => {
      useTerritoryData();
      useDatoActivo({ extra: SIN_EXTRA });
      const { items } = useInspectorVista();
      const extra = useMemo(() => metricasDeItems(items), [items]);
      useDatoActivo({ extra, relacionados: true });
    },
    { wrapper },
  );
  try {
    await trasCalma(qc);
    act(() => {
      const leida = paramsAVista(new URLSearchParams(query));
      useAppStore.getState().aplicarWorkspace({ schema: SCHEMA_WORKSPACE, vista: leida.vista });
      useAppStore.setState(parcheDeEnlace(leida, true));
      useAppStore.getState().marcarVistaUrlAplicada();
    });
    await trasCalma(qc);
    return { pedidas: doble.pedidas(), sinDoble: doble.sinDoble() };
  } finally {
    unmount();
    qc.clear();
  }
}

// ── Tests ────────────────────────────────────────────────────────────────────────

describe("URLs doradas del punto único", () => {
  it("coinciden con el dorado (cada caso, punto único y más mapa)", async () => {
    const lineas = [...CABECERA];
    for (const c of [...CASOS, ...GUARDA_ESPANA.map(([caso]) => caso)]) {
      lineas.push("", ...descripcion(c));
      for (const v of ["punto único", "más mapa"] as const) {
        lineas.push(...bloque(v, await pedidasEn(c, v)));
        vi.unstubAllGlobals();
      }
    }
    for (const q of ENLACES_FRIOS) {
      lineas.push("", `## enlace frío · ?${q}`, "# estado inicial (sin dato, vista pendiente) + punto único, mapa e Inspector; luego la URL");
      lineas.push(...bloque("más Inspector", await pedidasEnlaceFrio(q)));
      vi.unstubAllGlobals();
    }
    await expect(`${lineas.join("\n")}\n`).toMatchFileSnapshot(DORADO);
  }, 180_000);

  // Las del dato, por `/api/datos` desde D6a, escritas como la pregunta de hoy (`traducidas`); sin el
  // resultado electoral, que desde P11 también va por `/api/datos`.
  const deIndicadores = (pedidas: string[]) =>
    traducidas(pedidas.filter((u) => !ELECTORAL.test(u))).filter((u) => u.startsWith("/api/indicadores?") && u.includes("indicador="));

  it("un enlace frío al resultado electoral pide lo electoral y ningún indicador del arranque", async () => {
    const { pedidas } = await pedidasEnlaceFrio("d=resultado&n=provincia");
    expect(pedidas).toContain(normalizarUrl(RESULTADOS));
    expect(deIndicadores(pedidas)).toEqual([]);
  });

  it("el aterrizaje sin nada seleccionado no pide los campos del Inspector; con `sel=`, sí", async () => {
    expect(deIndicadores((await pedidasEnlaceFrio("n=pais")).pedidas)).toEqual([]);
    vi.unstubAllGlobals();
    expect(deIndicadores((await pedidasEnlaceFrio(`n=pais&sel=${CLAVE_PAIS.ESP}`)).pedidas).length).toBeGreaterThan(0);
  });

  // Fase 3, C6b (NIV-69): la raíz es la ficha por defecto de los niveles de su rama, por la jerarquía
  // (`focoInspector.test.ts`). Las subregiones son el mundo: como los países, sin nada seleccionado no
  // hay ficha (antes enseñaban España) y no se piden sus campos.
  it("por subregiones el Inspector no tiene ficha sin foco (son el mundo, como los países): no pide sus campos", async () => {
    expect(deIndicadores((await pedidasEnlaceFrio("n=subregion")).pedidas)).toEqual([]);
  });

  it.each(GUARDA_ESPANA.map(([caso, esperadas]) => [caso.id, caso, esperadas] as const))(
    "comprobación cruzada con territoryDataCircunscripcion: %s",
    async (_id, caso, esperadas) => {
      const { pedidas } = await pedidasEn(caso, "punto único");
      const sinSembradas = pedidas.filter((u) => !SEMBRADAS_ALLI.has(new URL(u, "http://x").pathname));
      expect(sinSembradas).toEqual(esperadas.map(normalizarUrl).sort());
    },
  );

  // Enmienda 8: el aterrizaje (vista «politica»: sin dato, `pais`, mapa político) no pide nada
  // electoral aunque el dominio electoral esté encendido; tampoco sin dato por provincias.
  it.each(aterrizajes().map((c) => [c.id, c] as const))("sin dato no pide nada electoral: %s", async (_id, caso) => {
    for (const v of ["punto único", "más mapa"] as const) {
      const { pedidas } = await pedidasEn(caso, v);
      vi.unstubAllGlobals();
      expect(pedidas.length, v).toBeGreaterThan(0);
      expect(pedidas.filter((u) => ELECTORAL.test(u)), v).toEqual([]);
    }
  });
});

describe("el doble de red", () => {
  it("normaliza: consulta ordenada, valores decodificados, sin gv=", () => {
    expect(normalizarUrl("/api/geom?nivel=municipio&gv=7&ambitoNivel=provincia&ambitoCodigo=09")).toBe(
      "/api/geom?ambitoCodigo=09&ambitoNivel=provincia&nivel=municipio",
    );
    expect(normalizarUrl("/api/indicadores?indicador=pib&dim=%7B%22a%22%3A%22b%22%7D")).toBe(
      '/api/indicadores?dim={"a":"b"}&indicador=pib',
    );
  });

  it("sirve las respuestas grabadas, el catálogo y vacíos; 404 en lo demás", () => {
    // La jerarquía sale de `/api/ubicaciones` (fase 3, C9b): el mundo con sus países, grabado.
    expect((responder("/api/ubicaciones?nivel=0&campos=padre&propios=2")?.cuerpo as { ubicaciones: unknown[] }).ubicaciones.length).toBeGreaterThan(0);
    // `/api/ccaa` (fase 3, C5b) y `/api/hierarchy` (C9b) se fueron: ni grabadas ni pedidas.
    expect(responder("/api/ccaa")).toBeNull();
    expect(responder("/api/hierarchy")).toBeNull();
    expect(responder("/api/indicadores")?.cuerpo).toMatchObject({ indicadores: [{ codigo: "pib" }, { codigo: "poblacion" }] });
    expect(responder("/api/indicadores?indicador=pib&nivel=pais")?.cuerpo).toEqual({ items: [], periodo: null });
    expect(responder("/api/geom/efectiva?ubicacion=id:283088&con=id:283101")?.cuerpo).toEqual({
      type: "FeatureCollection", features: [],
    });
    expect(responder("/api/inventada")).toBeNull();
  });

  // Sensibilidad barata, sin tocar producción: si la URL del dato perdiera un parámetro
  // (aquí se quita la expresión de la medida al vuelo, entre `useIndicadorData` y el doble), lo
  // grabado cambia.
  // La prueba fuerte se hizo a mano mutando `urlDe` en una copia (ver el commit del P4).
  it("una URL del dato distinta cambia lo grabado", async () => {
    const caso = CASOS.find((c) => c.id === "pais · null · pib per cápita")!;
    const real = await pedidasEn(caso, "punto único");
    vi.unstubAllGlobals();
    const red = instalarRedDoble(conDato);
    const alDoble = globalThis.fetch;
    const sinDim = (u: string) => {
      const x = new URL(u, "http://x");
      const m = x.searchParams.get("m");
      if (!m) return u;
      const { dimensiones: _fuera, ...resto } = JSON.parse(m) as Record<string, unknown>;
      void _fuera;
      x.searchParams.set("m", JSON.stringify(resto));
      return `${x.pathname}${x.search}`;
    };
    vi.stubGlobal("fetch", vi.fn((u: RequestInfo | URL) => alDoble(sinDim(String(u)))));
    const mutada = await pedidasEn(caso, "punto único", red);
    expect(real.pedidas.some((u) => u.includes('"dimensiones":{"conversion":"mercado"'))).toBe(true);
    expect(mutada.pedidas.some((u) => u.includes('"dimensiones"'))).toBe(false);
    expect(mutada.pedidas).not.toEqual(real.pedidas);
  });
});
