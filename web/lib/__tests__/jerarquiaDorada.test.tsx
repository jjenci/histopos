// Jerarquía dorada (generalización, fase 0, paso P2): lo que `useHierarchy` responde sobre
// las respuestas REALES de `/api/ubicaciones` (desde la fase 3, C9b, la jerarquía sale solo de ahí:
// el mundo con sus países, las subregiones y la raíz con sus comunidades y sus provincias), grabadas
// en `fixtures/api/` con `scripts/nucleo/grabar-api.mjs` (`./_jerarquia`).
// Desde C4 (fase 3) no hay lista de subregiones ni, desde C5b, de comunidades (`/api/ccaa`): los
// hijos de cada una son los de las aristas. Red de
// seguridad, no especificación: el dorado fija lo que el núcleo hace HOY, para que una fase que
// generalice la jerarquía vea en el diff cada hecho que cambia.
//
// Sin red y sin provider de i18n: la caché de React Query se siembra con las fixtures y el
// hook se ejecuta tal cual (sin exportar nada nuevo de producción). Solo salidas
// semánticas (claves, códigos, números): ningún rótulo traducido.
//
// Regenerar el dorado (tras regenerar las fixtures o a propósito):
//   docker run --rm --user 1001:1001 -e HOME=/tmp -v <checkout>:/repo -w /repo/web \
//     node:22-alpine node_modules/.bin/vitest run -u lib/__tests__/jerarquiaDorada.test.tsx
// Con `CI=1` no se escribe: un dorado ausente o distinto falla.

import path from "node:path";
import { renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAppStore } from "@/lib/store";
import { useHierarchy, type HierarchyEfectiva } from "@/lib/query/useHierarchy";
import { jerarquiaDeUbicaciones, nivelesPorDebajo, type Hierarchy } from "@/lib/core/hierarchy";
import { peldanosAmbito } from "@/lib/core/pasosAmbito";
import { TOLERANCIA_NIVEL, tolerancia } from "@/lib/core/tolerancias";
import { bandaPorZoom, nivelDeBanda, planZoom, type PlanZoom } from "@/lib/core/zoomNav";
import { padreAgrupable } from "@/lib/core/frontera";
import { nivelBaseDeLaRaiz } from "@/lib/core/raiz";
import type { RespuestaUbicaciones } from "@/lib/territorios/ubicaciones";
import { CLAVE_PAIS, CLAVE_PROVINCIA, CLAVE_SUBREGION } from "./_paisesPorClave";
import { UBICACIONES_GRABADAS, sembrarJerarquia, type RespuestasJerarquia } from "./_jerarquia";

/** Burgos por su clave (fase 3, C6a: las provincias se nombran por su entidad). */
const BURGOS = CLAVE_PROVINCIA["09"];

const DORADO = path.join(__dirname, "__dorados__", "jerarquia.txt");

const CABECERA = [
  "# Jerarquía dorada (generalización, fase 0, P2): useHierarchy sobre la API grabada.",
  "# Fixtures: lib/__tests__/fixtures/api/ubicaciones__{nivel=0,nivel=-1,ambito=id_281531,ambito=id_281531__nivel=2}.json (scripts/nucleo/grabar-api.mjs).",
  "# Regenerar: docker run --rm --user 1001:1001 -e HOME=/tmp -v <checkout>:/repo -w /repo/web node:22-alpine \\",
  "#   node_modules/.bin/vitest run -u lib/__tests__/jerarquiaDorada.test.tsx",
  "# Una línea por hecho. [base] = sin elección de fuera; [DEU] = paisEleccion DEU (circunscripciones).",
];

/** Códigos desde los que se baja por una bifurcación (`childLevel(nivel, codigo)`). */
// Los países por su clave (fase 3, C3); `ESP`, el ISO-3 de antes, como sonda: ya no es la raíz.
const CODIGOS_RAMA = ["ES", "ESP", CLAVE_PAIS.ESP, CLAVE_PAIS.FRA, CLAVE_PAIS.DEU] as const;
/** La clave de la raíz como una sola unidad (`nivelComoUnidad`): no es un nivel de la jerarquía. */
const NIVELES_SONDA = ["nacion"] as const;

/** Unidades que no traen arista: se resuelven por prefijo o no se resuelven. */
const UNIDADES_SONDA: ReadonlyArray<{ nivel: string; codigo: string }> = [
  { nivel: "municipio", codigo: "09059" },
  { nivel: "municipio", codigo: "28079" },
  { nivel: "seccion", codigo: "0905901001" },
  { nivel: "provincia", codigo: "99" },
  { nivel: "ccaa", codigo: "99" },
  { nivel: "pais", codigo: "XXX" },
  { nivel: "1", codigo: "id:566721" },
  { nivel: "pais", codigo: "FUS:x" },
  { nivel: "ccaa", codigo: "VIR:x" },
  { nivel: "provincia", codigo: "CA:07" },
  { nivel: "municipio", codigo: "AGG:provincia:09" },
];
const PADRES_SONDA: ReadonlyArray<{ nivel: string; codigo: string }> = [
  { nivel: "pais", codigo: CLAVE_PAIS.ESP },
  { nivel: "pais", codigo: CLAVE_PAIS.FRA },
  { nivel: "ccaa", codigo: "99" },
  { nivel: "provincia", codigo: BURGOS },
];

/** Caminos de drill para `nivelesPorDebajo` y `pasosAmbito`. */
const CAMINOS: ReadonlyArray<ReadonlyArray<{ nivel: string; codigo: string }>> = [
  [],
  [{ nivel: "pais", codigo: CLAVE_PAIS.ESP }],
  [{ nivel: "ccaa", codigo: "id:283077" }],
  [{ nivel: "ccaa", codigo: "id:283077" }, { nivel: "provincia", codigo: BURGOS }],
  [{ nivel: "ccaa", codigo: "id:283077" }, { nivel: "provincia", codigo: BURGOS }, { nivel: "municipio", codigo: "09059" }],
  [{ nivel: "subregion", codigo: CLAVE_SUBREGION["155"] }, { nivel: "pais", codigo: CLAVE_PAIS.FRA }],
  [{ nivel: "pais", codigo: CLAVE_PAIS.FRA }, { nivel: "1", codigo: "id:566721" }],
  [{ nivel: "pais", codigo: CLAVE_PAIS.DEU }],
];

/**
 * La navegación por zoom de la vista de la BASE de la raíz (las provincias de España) con los zooms que
 * sirve su `/api/ubicaciones` (fase 3, C11: antes, cuatro bandas con nombre de nivel y sus umbrales
 * escritos en `zoomNav.ts`). El dorado no cambia: «toda España por provincias» es lo de siempre.
 */
function planDeLaBase(h: Hierarchy, raiz: RespuestaUbicaciones): PlanZoom {
  const porProfundidad = new Map(raiz.niveles.map((n) => [n.clave, n] as const));
  const datos = (clave: string) => {
    const p = h.level(clave)?.profundidad;
    return p == null ? null : (porProfundidad.get(String(p)) ?? null);
  };
  const nivel = nivelBaseDeLaRaiz(h)!;
  const hijas = h.childLevel(nivel);
  return planZoom({ nivel, padre: padreAgrupable(nivel, null, h), hijas, nietas: hijas ? h.childLevel(hijas) : null, datos })!;
}

/** Los zooms enteros y, a cada lado, los umbrales del plan. */
const zoomsDe = (plan: PlanZoom) =>
  [
    ...Array.from({ length: 17 }, (_, z) => z),
    plan.agrupar! - 0.01, plan.desplegar! - 0.01, plan.desplegar!, plan.nietasDesde! - 0.01,
  ].sort((a, b) => a - b);

const v = (x: unknown): string => {
  if (x == null) return "null";
  if (Array.isArray(x)) return x.length === 0 ? "[]" : x.map(v).join(",");
  if (typeof x === "object") return JSON.stringify(x);
  return String(x);
};
const camino = (c: ReadonlyArray<{ nivel: string; codigo: string }>) =>
  c.length === 0 ? "∅" : c.map((d) => `${d.nivel}:${d.codigo}`).join(">");

let qc: QueryClient;
function wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

function sembrar(r: RespuestasJerarquia) {
  // Las respuestas de `/api/ubicaciones` de las que `useHierarchy` compone la jerarquía. El store está
  // en el mapa mundial (el de aterrizaje): la jerarquía cuelga los niveles servidos del mundo en la
  // cartografía de defecto, los de la misma respuesta del mundo con sus países.
  sembrarJerarquia(qc, r);
}

function hierarchyCon(paisEleccion: string[] | null): HierarchyEfectiva {
  useAppStore.setState({ paisEleccion });
  const { result, unmount } = renderHook(() => useHierarchy(), { wrapper });
  const h = result.current;
  unmount();
  return h;
}

/** Hechos del álgebra de niveles y de los caminos de drill (cambian con la variante). */
function hechosNiveles(pre: string, ef: HierarchyEfectiva): string[] {
  const h = ef.hierarchy;
  const out: string[] = [];
  out.push(`${pre} efectiva=base ${ef.hierarchy === ef.base}`);
  out.push(`${pre} raiz ${v(h.raiz && { codigo: h.raiz.codigo, nivel: h.raiz.nivel })}`);
  out.push(`${pre} baseLevel ${v(h.baseLevel)}`);
  out.push(`${pre} leafLevel ${v(h.leafLevel)}`);
  for (const l of h.levels) {
    out.push(
      `${pre} nivel ${l.key} depth=${l.depth} entityType=${l.entityType} padre=${v(l.padre)} ` +
        `soloRaiz=${v(l.soloRaiz)} soloPais=${v(l.soloPais)} tieneGeom=${v(l.tieneGeom)}`,
    );
  }
  const niveles = [...h.levels.map((l) => l.key), ...NIVELES_SONDA];
  for (const n of niveles) {
    out.push(`${pre} level(${n}) ${h.level(n) ? "sí" : "no"}`);
    out.push(`${pre} childLevel(${n}) = ${v(h.childLevel(n))}`);
    for (const c of CODIGOS_RAMA) out.push(`${pre} childLevel(${n}, ${c}) = ${v(h.childLevel(n, c))}`);
    out.push(`${pre} childLevels(${n}) = ${v(h.childLevels(n))}`);
    out.push(`${pre} parentLevel(${n}) = ${v(h.parentLevel(n))}`);
  }
  for (const n of niveles) {
    for (const a of niveles) out.push(`${pre} esDescendiente(${n}, ${a}) = ${h.esDescendiente(n, a)}`);
  }

  // Los peldaños de la ficha «Ámbito» (fase 3, C12a): de la jerarquía y del camino del ámbito; sus
  // unidades las sirve `/api/ubicaciones` bajo cada padre (no se graban: aquí, de quién cuelgan).
  for (const c of CAMINOS) {
    const drill = c.map((d) => ({ ...d }));
    out.push(`${pre} nivelesPorDebajo(${camino(c)}) = ${v(nivelesPorDebajo(h, drill))}`);
    const ult = c.at(-1);
    const nivel = ult ? (h.childLevel(ult.nivel, ult.codigo) ?? ult.nivel) : "pais";
    for (const p of peldanosAmbito(h, drill, nivel)) {
      out.push(
        `${pre} peldanosAmbito(${camino(c)}; nivel=${nivel}) nivel=${v(p.nivel)} ` +
          `padre=${v(p.padre ? `${p.padre.nivel}:${p.padre.codigo}` : null)} valor=${v(p.valor)}`,
      );
    }
  }
  return out;
}

/** Hechos por unidad: padre, agregado del padre, ancestros, esquema; e hijos por padre. */
function hechosUnidades(pre: string, ef: HierarchyEfectiva, r: RespuestasJerarquia): string[] {
  const h = ef.hierarchy;
  const orden = new Map(h.levels.map((l, i) => [l.key, i]));
  const porNivelYCodigo = (a: { nivel: string; codigo: string }, b: { nivel: string; codigo: string }) =>
    (orden.get(a.nivel) ?? 99) - (orden.get(b.nivel) ?? 99) || (a.codigo < b.codigo ? -1 : a.codigo > b.codigo ? 1 : 0);
  const unicas = (xs: Array<{ nivel: string; codigo: string }>) =>
    [...new Map(xs.map((x) => [`${x.nivel}:${x.codigo}`, x])).values()].sort(porNivelYCodigo);

  // Las aristas como las ve el cliente (las de la jerarquía de `/api/ubicaciones`).
  const edges = jerarquiaDeUbicaciones(r).edges;
  const hijos = unicas([...edges.map((e) => ({ nivel: e.hijoNivel, codigo: e.hijoCodigo })), ...UNIDADES_SONDA]);
  const padres = unicas([...edges.map((e) => ({ nivel: e.padreNivel, codigo: e.padreCodigo })), ...PADRES_SONDA]);

  const out: string[] = [];
  for (const { nivel, codigo } of hijos) {
    const u = `${nivel}:${codigo}`;
    out.push(`${pre} parentOf(${u}) = ${v(h.parentOf(codigo, nivel))}`);
    out.push(`${pre} parentAggCode(${u}) = ${v(h.parentAggCode(codigo, nivel))}`);
    out.push(`${pre} ancestros(${u}) = ${v(h.ancestros(codigo, nivel).map((a) => `${a.nivel}:${a.codigo}`))}`);
  }
  for (const { nivel, codigo } of padres) {
    out.push(`${pre} childrenOf(${nivel}:${codigo}) = ${v(h.childrenOf(codigo, nivel))}`);
  }
  return out;
}

/** Constantes de nivel que dependen de la clave del nivel y no de la jerarquía (y la banda del zoom). */
function hechosConstantes(niveles: readonly string[], plan: PlanZoom): string[] {
  const pre = "[constantes]";
  const out: string[] = [];
  for (const k of Object.keys(TOLERANCIA_NIVEL).sort()) {
    out.push(`${pre} TOLERANCIA_NIVEL.${k} = ${TOLERANCIA_NIVEL[k as keyof typeof TOLERANCIA_NIVEL]}`);
  }
  for (const n of niveles) {
    out.push(`${pre} tolerancia(${n}) = ${v(tolerancia(n))}`);
  }
  for (const z of zoomsDe(plan)) out.push(`${pre} bandaPorZoom(${z}) = ${nivelDeBanda(plan, bandaPorZoom(z, plan))}`);
  return out;
}

function generar(r: RespuestasJerarquia): string {
  sembrar(r);
  const base = hierarchyCon(null);
  const deu = hierarchyCon(["DEU", "DE", CLAVE_PAIS.DEU]);
  const unidades = hechosUnidades("[base]", base, r);
  // Las circunscripciones abren un NIVEL, no cambian ninguna unidad: se comprueba aquí y
  // en el dorado se escriben una sola vez.
  expect(hechosUnidades("[base]", deu, r)).toEqual(unidades);
  const niveles = [...new Set([...deu.hierarchy.levels.map((l) => l.key), ...NIVELES_SONDA])];
  return [
    ...CABECERA,
    ...hechosNiveles("[base]", base),
    ...unidades,
    ...hechosNiveles("[DEU]", deu),
    ...hechosConstantes(niveles, planDeLaBase(base.hierarchy, r.raiz)),
    "",
  ].join("\n");
}

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new Error("sin red en el test"))));
  qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  useAppStore.setState({
    reasignaciones: [],
    virtuales: [],
    anioVigente: null,
    paisEleccion: null,
    fuenteFronteras: null,
  });
});

afterEach(() => {
  qc.clear();
  useAppStore.setState({ paisEleccion: null });
  vi.unstubAllGlobals();
});

describe("jerarquía dorada", () => {
  it("la salida de useHierarchy sobre la API grabada coincide con el dorado", async () => {
    const texto = generar(UBICACIONES_GRABADAS);
    // Comprobaciones de cordura de la grabación: si fallan, la fixture no es la esperada.
    // Las comunidades, por su clave (fase 3, C5a): Burgos cuelga de Castilla y León. Y las provincias
    // también (C6a). Un municipio ya no cuelga de su provincia por el prefijo de su código (C7): sin su
    // padre servido, la jerarquía no lo sabe; y los tres niveles bajo la raíz se nombran por su clave.
    expect(texto).toContain(`[base] parentOf(provincia:${BURGOS}) = id:283077`);
    expect(texto).toContain("[base] parentOf(municipio:09059) = null");
    expect(texto).toContain(`[base] childLevel(pais, ${CLAVE_PAIS.ESP}) = ccaa`);
    expect(texto).toContain(`[DEU] childLevel(pais, ${CLAVE_PAIS.DEU}) = circunscripcion`);
    await expect(texto).toMatchFileSnapshot(DORADO);
  });

  it("sensibilidad: mover la provincia 09 a otra comunidad cambia la salida", () => {
    // Copia en memoria: la fixture del disco no se toca.
    const copia: RespuestasJerarquia = structuredClone(UBICACIONES_GRABADAS);
    const burgos = copia.segundo.ubicaciones.find((u) => u.clave === BURGOS);
    expect(burgos?.padre).toBe("id:283077");
    // A La Rioja, por su clave.
    burgos!.padre = "id:283088";
    const mutado = generar(copia).split("\n");
    // `generar(UBICACIONES_GRABADAS)` es lo que el primer test compara con el dorado (el fichero no
    // se lee aquí: con `-u` se escribe al acabar la ejecución).
    const original = new Set(generar(UBICACIONES_GRABADAS).split("\n"));
    const distintas = mutado.filter((l) => !original.has(l));
    expect(distintas).toEqual(
      expect.arrayContaining([
        `[base] parentOf(provincia:${BURGOS}) = id:283088`,
        `[base] parentAggCode(provincia:${BURGOS}) = AGG:ccaa:id:283088`,
        // La raíz por su clave (fase 3, C9a): la de España como país.
        `[base] ancestros(provincia:${BURGOS}) = ccaa:id:283088,pais:${CLAVE_PAIS.ESP},subregion:${CLAVE_SUBREGION["039"]}`,
      ]),
    );
  });
});
