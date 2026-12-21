// @vitest-environment node
//
// El autocompletado por la escalera con la BD doblada: sube por las aristas de `geo.ubicacion_nivel`,
// por entidad, sin tablas por nivel ni raíz sintética, con el orden fijo de las sumas; y si la lectura
// de la escalera falla (un `statement_timeout`), falla entera. Movido en la fase 4 (D3) de
// `getObservacionesRollup` (`lib/queries.ts`, fuera) a lo que lo sustituye: `consultaRollup`
// (`lib/datos/rollup.ts`) y la escalera de hoy de la herencia (`enEscaleraDeHoy`). Fuera de aquí:
// la entidad canónica de la fila (la ruta general sirve la de la observación, siempre canónica:
// `entidadFilasRutas.test.ts`) y el 57014 del autocompletado entero, que necesita la ruta general
// entera doblada (`datosRuta.test.ts`, por `/api/datos` y por `/api/indicadores`). Los valores de
// verdad los fijan `rollupEscaleraBd.test.ts` y `datosBd.test.ts`.

import { beforeEach, describe, expect, it, vi } from "vitest";

interface Consulta {
  texto: string;
  valores: unknown[];
}

const bd = vi.hoisted(() => ({
  consultas: [] as { texto: string; valores: unknown[] }[],
  /** Qué contesta (o con qué falla) cada consulta, por un trozo de su texto. */
  falla: null as null | { trozo: string; code: string },
}));

// Un `sql` de juguete con lo que usa el camino del autocompletado: plantillas anidadas, listas,
// identificadores y `sql.json`. Una plantilla es un fragmento hasta que se espera; al esperarla
// se «ejecuta».
vi.mock("@/lib/db", () => {
  const FRAG = Symbol("fragmento");
  type Frag = Consulta & { [FRAG]: true; then: Promise<unknown[]>["then"] };
  const esFrag = (v: unknown): v is Frag => typeof v === "object" && v !== null && FRAG in v;
  const responder = (q: Consulta): Promise<unknown[]> => {
    bd.consultas.push(q);
    if (bd.falla && q.texto.includes(bd.falla.trozo)) {
      return Promise.reject(Object.assign(new Error("canceling statement due to statement timeout"), { code: bd.falla.code }));
    }
    const t = q.texto;
    if (t.includes("FROM geo.ambito_cartografia a")) {
      return Promise.resolve([{
        ambito: 7, cartografia: "carto", profundidad: 0, rel: [1, 2], niveles: ["nv_a", "nv_b"], propios: ["nv_raiz"],
      }]);
    }
    if (t.includes("WITH pref AS")) return Promise.resolve([{ source_id: "fuente_x" }]);
    if (t.includes("SELECT fs.metadata, count(*)")) return Promise.resolve([{ metadata: {}, n: 3 }]);
    if (t.includes("SELECT o.periodo")) return Promise.resolve([{ periodo: "2024" }]);
    if (t.includes("SELECT DISTINCT o.nivel")) return Promise.resolve([{ nivel: "nv_b" }]);
    if (t.includes("obs_ind AS")) {
      return Promise.resolve([{ clave: "X1", wnum: 0, wden: 0, snum: 5, scnt: 2, nivel_origen: "nv_b", n_hijos: 2, n_hijos_total: 2, cobertura_peso: null }]);
    }
    return Promise.resolve([]);
  };
  const frag = (texto: string, valores: unknown[]): Frag => {
    const q = { texto, valores };
    return Object.assign(q, {
      [FRAG]: true as const,
      then: ((res, rej) => responder(q).then(res, rej)) as Promise<unknown[]>["then"],
    });
  };
  const sql = (strings: TemplateStringsArray | string | unknown[], ...vals: unknown[]) => {
    if (typeof strings === "string") return frag(`"${strings}"`, []);
    if (!("raw" in strings)) return frag(`(${strings.map(() => "?").join(", ")})`, [...strings]);
    let texto = strings[0];
    const valores: unknown[] = [];
    vals.forEach((v, i) => {
      if (esFrag(v)) {
        texto += v.texto;
        valores.push(...v.valores);
      } else {
        texto += "?";
        valores.push(v);
      }
      texto += strings[i + 1];
    });
    return frag(texto.replace(/--.*$/gm, ""), valores);
  };
  return { sql: Object.assign(sql, { json: (x: unknown) => ({ json: x }) }) };
});

import { enEscaleraDeHoy } from "@/lib/datos/herencia";
import { consultaLectura } from "@/lib/datos/leer";
import { consultaRollup } from "@/lib/datos/rollup";
import type { PlanLectura } from "@/lib/datos/resolver";
import { olvidarEscaleras } from "@/lib/territorios/escaleraDato";

beforeEach(() => {
  olvidarEscaleras();
  bd.consultas.length = 0;
  bd.falla = null;
});

const PLAN: PlanLectura = {
  sourceId: "fuente_x", nivelObs: "nv_raiz", variante: {}, frecuencia: "anual", periodos: ["2024"], completar: true,
  anios: [2024], flags: null, unidad: null,
};

/** La consulta de la reconstrucción de `nv_raiz` (profundidad 0) desde `nv_b` (la 2), por `nv_a`. */
function texto(): { texto: string; valores: unknown[] } {
  const q = consultaRollup({
    indicador: "ind_x", dimensiones: { normalizacion: "total" }, plan: PLAN,
    nivel: { nivel: "nv_raiz", profundidad: 0, esquema: "esq_raiz" },
    escalera: [
      { nivel: "nv_a", profundidad: 1, esquema: "esq_a", conMiembros: true },
      { nivel: "nv_b", profundidad: 2, esquema: "esq_b", conMiembros: false },
    ],
    conDato: new Set(["nv_b"]),
    cartografia: "carto", canonicas: false,
    filtro: { tipo: "anclas", cartografia: "carto", anclas: [7], entidades: [7], porPais: true },
    salida: null, peso: null,
  });
  return q as unknown as { texto: string; valores: unknown[] };
}

describe("consultaRollup · por la escalera de la BD", () => {
  it("sube por las aristas de geo.ubicacion_nivel y por entidad, sin tablas por nivel ni código sintético", () => {
    const q = texto();
    expect(q.texto).toMatch(/FROM geo\.ubicacion_nivel/);
    expect(q.texto).toMatch(/DISTINCT ON \(o\.nivel, o\.entidad_id, o\.periodo\)/);
    // El dato directo gana, sin cruzar CTE fila a fila.
    expect(q.texto).toMatch(/\(y\.entidad, y\.periodo\) NOT IN \(SELECT d\.entidad, d\.periodo FROM directo d WHERE d\.nivel = \?\)/);
    // El código de lo reconstruido: el de su entidad en el esquema de su nivel.
    expect(q.texto).toMatch(/FROM geo\.entidad_codigo c\s+WHERE c\.entidad_id = g\.entidad AND c\.esquema = \?/);
    // Orden fijo: las sumas, por (observada/reconstruida, código); la salida, igual (el de hoy).
    expect(q.texto).toMatch(/sum\(s\.wnum ORDER BY s\.reconstruida, s\.codigo, s\.hijo\)/);
    expect(q.texto).toMatch(/ORDER BY s\.reconstruida, s\.codigo, s\.entidad, s\.periodo\s*$/);
    expect(q.texto).not.toMatch(/geo\.(seccion_censal|municipio|provincia|comunidad_autonoma)\b/);
    expect(q.texto).not.toMatch(/'ES'/);
    // Solo las observaciones de los niveles que se recorren, de la edición y la frecuencia del plan.
    expect(q.valores).toEqual(expect.arrayContaining(["ind_x", "fuente_x", "anual", "carto"]));
  });

  it("la escalera de hoy (la de `completar` de hoy, herencia): un nivel fuera de toda escalera no está", async () => {
    expect(await enEscaleraDeHoy("pais")).toBe(false);
    expect(await enEscaleraDeHoy("nv_a")).toBe(true);
    expect(await enEscaleraDeHoy("nv_raiz")).toBe(true);
    expect(bd.consultas.map((q) => q.texto).filter((t) => t.includes("indicadores.observacion"))).toEqual([]);
  });

  it("la lectura de /api/indicadores (su adaptador) va por código, como hoy; la de /api/datos, por entidad", () => {
    const leer = (porCodigo: boolean) => (consultaLectura({
      indicador: "ind_x", dimensiones: {}, plan: { ...PLAN, completar: false }, filtro: { tipo: "todo" }, vigente: false, porCodigo,
    }) as unknown as { texto: string }).texto;
    expect(leer(true)).toMatch(/^\s*SELECT \* FROM \(\s*SELECT DISTINCT ON \(o\.entidad_id, o\.periodo\)[\s\S]*ORDER BY o\.entidad_id, o\.periodo, fs\.id\s*\) x ORDER BY x\.codigo, x\.entidad, x\.periodo$/);
    expect(leer(false)).not.toMatch(/ORDER BY x\.codigo/);
  });

  it("si falla la lectura de la escalera, falla también la pregunta de si se autocompleta", async () => {
    bd.falla = { trozo: "FROM geo.ambito_cartografia a", code: "57014" };
    await expect(enEscaleraDeHoy("nv_a")).rejects.toMatchObject({ code: "57014" });
  });
});
