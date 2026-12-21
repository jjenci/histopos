// Dorado de la AGREGACIÓN ELECTORAL y de la MATRIZ (generalización, fase 3, C6b: el paso de riesgo alto
// en el que la base provincial pasa del punto único al resolvedor del módulo electoral).
//
// Con los resultados REALES de las generales de 2023 y de noviembre de 2019 (las respuestas de
// `/api/results?…&nivel=provincia&entidad=1` y de `/api/simulador-baseline?…&entidad=1` grabadas
// contra producción en `fixtures/electoral/`) y la jerarquía grabada (`fixtures/api/ubicaciones__*.json`,
// las comunidades de `ubicaciones__ambito=id_281531.json`), fija lo que el punto único
// (`useTerritoryDataDe`) da, escenario a escenario:
//   · la MATRIZ: cada circunscripción con sus escaños, su participación y los votos y escaños de cada
//     partido (la vista por provincias);
//   · la agregación provincia → comunidad (la vista por comunidades), → España (la vista de la nación)
//     y España en el mapa mundial (su fila entre los países);
//   · con y sin escenario: el real, Burgos en La Rioja, León independiente, una comunidad virtual de
//     tres provincias, un país virtual de tres comunidades, la fusión de dos provincias y dos
//     simulaciones (D'Hondt con barrera del 5 % y un trasvase, Sainte-Laguë).
//
// Una línea por hecho, sin nada del orden de llegada: un cambio de una cifra (un voto, un escaño, una
// provincia de menos en la matriz, una provincia en la comunidad equivocada) cambia el fichero. Se generó
// con el código de `main` antes de C6b (`ee3e919`, el de producción) y C6b lo reproduce byte a byte.
//
// Regenerar (y revisar el diff: cada línea que cambie es una cifra electoral que ha cambiado):
//   vitest run -u lib/__tests__/agregacionElectoralDorada.test.tsx

import { readFileSync } from "node:fs";
import path from "node:path";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { useAppStore } from "@/lib/store";
import { DATO_INICIAL } from "@/lib/core/datoActivo";
import { useTerritoryDataDe, type CoordenadaVista } from "@/lib/query/useTerritoryData";
import { esResultado } from "@/lib/dominios/electoral/tipos";
import { versionDePrueba } from "@/lib/dominios/electoral/__tests__/_version";
import type { Fila } from "@/lib/core/fila";
import type { UbicacionFusionada, UbicacionReasignada, UbicacionVirtual } from "@/lib/types";
import type { VersionEscenario } from "@/lib/core/escenario";
import { JERARQUIA_GRABADA, UBICACIONES_GRABADAS } from "./_jerarquia";
import { puenteResultados } from "@/lib/dominios/electoral/__tests__/_celdasDeResultados";
import { plana } from "@/lib/__tests__/_bloque";

const DIR = path.join(__dirname, "fixtures");
const leer = (fichero: string) => JSON.parse(readFileSync(path.join(DIR, fichero), "utf8"));
const DORADO = path.join(__dirname, "__dorados__", "agregacion-electoral.tsv");

const ELECCIONES = ["generales-2023-07-23", "generales-2019-11-10"] as const;
/** La jerarquía, la de las respuestas grabadas de `/api/ubicaciones` (fase 3, C9b: sale solo de ahí). */
const RAIZ = JERARQUIA_GRABADA.raiz as { codigo: string };
const UBICACIONES_RAIZ = UBICACIONES_GRABADAS.raiz;

/** La subregión de la que cuelga la raíz en las aristas (Europa meridional). */
const SUBREGION_RAIZ = JERARQUIA_GRABADA.edges.find((e) => e.hijoCodigo === RAIZ.codigo)!.padreCodigo;
/** La clave de una provincia por su código INE (la de su entidad en los resultados grabados). */
const RESULTADOS_2023 = leer(`electoral/results__eleccion=${ELECCIONES[0]}__nivel=provincia__entidad=1.json`);
const provincia = (ine: string): string => {
  const it = (RESULTADOS_2023.items as { clave: string; entidad_id: number }[]).find((x) => x.clave === ine);
  if (!it) throw new Error(`sin provincia ${ine}`);
  return `id:${it.entidad_id}`;
};
/** La clave de una comunidad por su código INE (la de `/api/ubicaciones` de la raíz). */
const comunidad = (ine: string): string => {
  const u = (UBICACIONES_RAIZ.ubicaciones as { clave: string; codigo: string }[]).find((x) => x.codigo === ine);
  if (!u) throw new Error(`sin comunidad ${ine}`);
  return u.clave;
};
/** Su código para enseñar (el INE), de la fila o de las ubicaciones de la raíz. */
const INE_COMUNIDAD = new Map(
  (UBICACIONES_RAIZ.ubicaciones as { clave: string; codigo: string }[]).map((u) => [u.clave, u.codigo]),
);
const INE_PROVINCIA = new Map(
  (RESULTADOS_2023.items as { clave: string; entidad_id: number }[]).map((x) => [`id:${x.entidad_id}`, x.clave]),
);

/** La red: lo grabado; el resto, vacío (la geometría no hace falta para las cifras). */
function responder(u: URL): unknown {
  const p = u.searchParams;
  const e = p.get("eleccion");
  if (u.pathname === "/api/results" && p.get("nivel") === "provincia" && e) {
    return leer(`electoral/results__eleccion=${e}__nivel=provincia__entidad=1.json`);
  }
  if (u.pathname === "/api/simulador-baseline" && e) return leer(`electoral/simulador-baseline__eleccion=${e}__entidad=1.json`);
  if (u.pathname === "/api/results") return { items: [] };
  // La jerarquía: el mundo con sus países, las subregiones, la raíz y sus provincias.
  if (u.pathname === "/api/ubicaciones" && !p.get("ambito") && p.get("nivel") === "0") return UBICACIONES_GRABADAS.mundo;
  if (u.pathname === "/api/ubicaciones" && !p.get("ambito") && p.get("nivel") === "-1") return UBICACIONES_GRABADAS.encima;
  if (u.pathname === "/api/ubicaciones" && p.get("ambito") === RAIZ.codigo && p.get("nivel") === "2") return UBICACIONES_GRABADAS.segundo;
  if (u.pathname === "/api/ubicaciones" && p.get("ambito") === RAIZ.codigo && !p.get("nivel")) return UBICACIONES_RAIZ;
  if (u.pathname === "/api/ubicaciones") return { ambito: null, cartografia: null, niveles: [], ubicaciones: [] };
  // Los países del mundo por el camino general (`/api/geom?nivel=0`): España, por la clave de la raíz.
  if (u.pathname === "/api/geom" && p.get("nivel") === "0") return PAISES;
  // Las provincias, con su identidad (P11: el resultado por `/api/datos` nombra cada fila con la de la
  // geometría del nivel que el mapa ya pidió); la forma no hace falta para las cifras.
  if (u.pathname === "/api/geom" && p.get("ambito") === RAIZ.codigo && p.get("nivel") === "2") {
    return {
      type: "FeatureCollection",
      features: UBICACIONES_GRABADAS.segundo.ubicaciones.map((x, i) => ({
        type: "Feature", id: Number(x.clave.slice(3)), properties: x,
        geometry: { type: "Polygon", coordinates: [[[i, 0], [i + 1, 0], [i + 1, 1], [i, 1], [i, 0]]] },
      })),
    };
  }
  if (u.pathname === "/api/geom" || u.pathname === "/api/geom/efectiva") return { type: "FeatureCollection", features: [] };
  if (u.pathname === "/api/indicadores" && !p.get("indicador")) return { indicadores: [], vocabulario: [] };
  if (u.pathname === "/api/indicadores") return { items: [], periodo: null };
  return { items: [] };
}

/** España en el mapa mundial: su feature, por su clave (la de la raíz). */
const PAISES = {
  type: "FeatureCollection",
  features: [
    {
      type: "Feature", id: Number(RAIZ.codigo.slice(3)),
      properties: { clave: RAIZ.codigo, nombre: "España", codigo: "ESP", esquema: "iso_3166_1_alpha3", padre: null, nHijos: 0, profundidad: 0 },
      geometry: { type: "Polygon", coordinates: [[[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]]] },
    },
  ],
};

interface Escenario {
  id: string;
  reasignaciones?: UbicacionReasignada[];
  virtuales?: UbicacionVirtual[];
  fusiones?: UbicacionFusionada[];
  version?: (eleccionId: string) => VersionEscenario;
}

const ESCENARIOS: Escenario[] = [
  { id: "real" },
  {
    id: "Burgos a La Rioja",
    reasignaciones: [{ id: "r1", hijo: { nivel: "provincia", codigo: provincia("09") }, padre: { nivel: "ccaa", codigo: comunidad("17") } }],
  },
  {
    id: "León independiente",
    reasignaciones: [{ id: "r1", hijo: { nivel: "provincia", codigo: provincia("24") }, padre: { nivel: "ccaa", codigo: "VIR:leon" } }],
    virtuales: [{ id: "leon", nivel: "ccaa", label: "León", color: "#7a5195", padre: { nivel: "pais", codigo: RAIZ.codigo } }],
  },
  {
    id: "comunidad virtual de tres provincias",
    reasignaciones: ["09", "26", "42"].map((ine, i) => ({
      id: `e${i}`, hijo: { nivel: "provincia", codigo: provincia(ine) }, padre: { nivel: "ccaa", codigo: "VIR:ebro" },
    })),
    virtuales: [{ id: "ebro", nivel: "ccaa", label: "Alto Ebro", color: "#2f4b7c", padre: { nivel: "pais", codigo: RAIZ.codigo } }],
  },
  {
    id: "país virtual de tres comunidades",
    reasignaciones: ["09", "10", "04"].map((ine, i) => ({
      id: `p${i}`, hijo: { nivel: "ccaa", codigo: comunidad(ine) }, padre: { nivel: "pais", codigo: "VIR:pc" },
    })),
    // Colgado de la subregión de España (Europa meridional), como lo crea la interfaz.
    virtuales: [{ id: "pc", nivel: "pais", label: "Països Catalans", color: "#ef5675", padre: { nivel: "subregion", codigo: SUBREGION_RAIZ } }],
  },
  {
    id: "fusión de dos provincias",
    fusiones: [{ id: "fus", label: "Burgos y Palencia", color: "#d45087", nivel: "provincia", codigos: [provincia("09"), provincia("34")] }],
  },
  {
    id: "simulación D'Hondt, barrera del 5 % y trasvase",
    version: (eleccionId) =>
      versionDePrueba({ id: "sim1", eleccionId, method: "dhondt", umbralPct: 0.05, deltas: { PP: 2, PSOE: -2 } }),
  },
  {
    id: "simulación Sainte-Laguë",
    version: (eleccionId) => versionDePrueba({ id: "sim2", eleccionId, method: "sainte_lague", umbralPct: 0.03 }),
  },
];

let qc: QueryClient;
const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;

beforeAll(() => {
  vi.stubGlobal("fetch", vi.fn(async (entrada: string) => {
    const url = new URL(entrada, "http://x");
    url.searchParams.delete("gv");
    // Desde P11 el resultado va por `/api/datos` (y la lista de elecciones sale del catálogo): el puente
    // las sirve desde lo grabado de la ruta vieja.
    return new Response(JSON.stringify(puenteResultados(url, responder) ?? responder(url)), { status: 200 });
  }));
});
afterAll(() => {
  vi.unstubAllGlobals();
  useAppStore.setState({ dato: DATO_INICIAL, reasignaciones: [], virtuales: [], fusiones: [], simVersions: [], activeVersionId: "real" });
});

const coord = (eleccionId: string, over: Partial<CoordenadaVista>): CoordenadaVista => ({
  eleccionId, nivel: "provincia", drillPath: [], expandidas: [], colapsadas: [],
  viewportBbox: null, modoLibre: false, fuenteFronteras: null, asOf: null, selectionGroups: [], autocompletar: true,
  fusiones: useAppStore.getState().fusiones, fusionesVisibles: true, vistaUrlPendiente: false, ...over,
});

/** Una cifra sin ruido de coma flotante. */
const n = (v: number | null | undefined) => (v == null ? "-" : Number(v.toPrecision(12)).toString());

/** Las líneas de una fila electoral: su cabecera y una por partido (con votos o escaños). */
function lineas(prefijo: string, f: Fila): string[] {
  if (!esResultado(f)) return [`${prefijo}\tsin resultado`];
  const p = plana(f).participacion;
  const cab = [
    prefijo,
    `escanos_circ=${n(plana(f).escanos_circunscripcion)}`,
    `ganador=${plana(f).ganador?.sigla ?? "-"}`,
    `censo=${n(p?.censo)}`,
    `votantes=${n(p?.votantes)}`,
    `validos=${n(p?.validos)}`,
    `blancos=${n(p?.blancos)}`,
    `nulos=${n(p?.nulos)}`,
    `pct=${n(p?.pct)}`,
  ].join("\t");
  const partidos = [...plana(f).partidos]
    .filter((x) => x.votos > 0 || x.escanos > 0)
    .sort((a, b) => a.sigla.localeCompare(b.sigla))
    .map((x) => `${prefijo}\t${x.sigla}\tvotos=${n(x.votos)}\tescanos=${n(x.escanos)}\tpct=${n(x.pct)}`);
  return [cab, ...partidos];
}

/** El código con el que se enseña una fila (el INE de su comunidad o provincia; si no, su clave virtual). */
function mostrar(f: Fila): string {
  const c = f.clave.replace(/^AGG:[^:]+:/, "");
  return f.codigoMostrar?.codigo ?? INE_COMUNIDAD.get(c) ?? INE_PROVINCIA.get(c) ?? c;
}

async function vista(eleccionId: string, nivel: string): Promise<readonly Fila[]> {
  const { result, unmount } = renderHook(() => useTerritoryDataDe(coord(eleccionId, { nivel })), { wrapper });
  await waitFor(() => {
    expect(result.current.loading).toBe(false);
    expect(result.current.items.some(esResultado)).toBe(true);
  });
  // Que se asiente: la baseline y lo que el escenario recompone llegan después de los resultados.
  await waitFor(() => expect(qc.isFetching()).toBe(0));
  await new Promise((r) => setTimeout(r, 30));
  await waitFor(() => expect(qc.isFetching()).toBe(0));
  const items = result.current.items;
  unmount();
  return items;
}

describe("dorado de la agregación electoral y de la matriz (2023 y 2019-11, grabados contra producción)", () => {
  it("coincide con el dorado", async () => {
    const out: string[] = [
      "# Agregación electoral y matriz. NO editar a mano: la genera lib/__tests__/agregacionElectoralDorada.test.tsx.",
      "# Regenerar: vitest run -u lib/__tests__/agregacionElectoralDorada.test.tsx (y revisar el diff).",
      "# eleccion\tescenario\tvista\tcodigo\tnombre\t…",
    ];
    for (const eleccionId of ELECCIONES) {
      for (const esc of ESCENARIOS) {
        qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        const version = esc.version?.(eleccionId) ?? null;
        useAppStore.setState({
          eleccionId, nivel: "provincia", drillPath: [], autocompletar: true, anioVigente: null, vistaUrlPendiente: false,
          dato: { ...DATO_INICIAL, metrica: { kind: "resultado" } },
          reasignaciones: esc.reasignaciones ?? [], virtuales: esc.virtuales ?? [], fusiones: esc.fusiones ?? [],
          fusionesVisibles: true, simVersions: version ? [version] : [], activeVersionId: version ? version.id : "real",
        });
        const pre = `${eleccionId}\t${esc.id}`;
        // La matriz: cada circunscripción (y una fusión, si la hay), por su código INE.
        const provincias = [...(await vista(eleccionId, "provincia"))].sort((a, b) => mostrar(a).localeCompare(mostrar(b)));
        out.push(`${pre}\tprovincias\tn=${provincias.length}`);
        for (const f of provincias) out.push(...lineas(`${pre}\tprovincia\t${mostrar(f)}\t${f.nombre}`, f));
        // Las comunidades, compuestas de sus circunscripciones por la jerarquía efectiva.
        const comunidades = [...(await vista(eleccionId, "ccaa"))].sort((a, b) => mostrar(a).localeCompare(mostrar(b)));
        out.push(`${pre}\tcomunidades\tn=${comunidades.length}`);
        for (const f of comunidades) out.push(...lineas(`${pre}\tcomunidad\t${mostrar(f)}\t${f.nombre}`, f));
        // La raíz (las que siguen colgando de ella) y España en el mapa mundial.
        const [nacion] = await vista(eleccionId, "nacion");
        out.push(...lineas(`${pre}\tnacion\t-\t${nacion?.nombre ?? "-"}`, nacion!));
        const paises = (await vista(eleccionId, "pais")).filter(esResultado);
        for (const f of [...paises].sort((a, b) => a.nombre.localeCompare(b.nombre))) {
          out.push(...lineas(`${pre}\tpais\t${f.clave.startsWith("VIR:") ? "virtual" : "raiz"}\t${f.nombre}`, f));
        }
        qc.clear();
      }
    }
    await expect(`${out.join("\n")}\n`).toMatchFileSnapshot(DORADO);
  // 6 minutos: con la máquina cargada (otros pasos y el comparador a la vez) caducaba a los 3 (fase 5, P0).
  }, 360_000);
});
