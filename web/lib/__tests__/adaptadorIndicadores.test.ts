// @vitest-environment node
//
// El adaptador de `/api/indicadores` sobre la ruta general (fase 4, D3; desde D6a, solo traducción de
// forma) y las piezas de lo que declaraba hoy la ruta vieja (`lib/datos/hoy.ts`), sin BD. Lo que fija:
//   · dónde se sirve cada `nivel=` (sin un solo nombre en el código: un mundo con otros nombres da lo
//     mismo); el nombre de la raíz como una unidad va tal cual (lo traduce `servirDatos`, herencia
//     `nivelDeLaRaizComoUnidad`: `nivelDelDatoDeHoy`);
//   · la petición que hace (la de `peticionDeIndicadores`, la misma del cliente) y la forma que pide
//     (`detalleSeries`, `ordenPorCodigo`); la respuesta es la de `aRespuestaIndicadores` con `serieId`;
//   · lo que no cabe en el contrato (una etiqueta sin año, el año 0): vacío con la licencia y la
//     resolución de hoy, sin pedir nada;
//   · los errores: el 451 y la BD suben; un 404 o un 400 de la petición, vacío como hoy;
//   · `procedencia=1`: las fuentes de hoy (`getFuentesDeConsulta`) con la edición y el periodo servidos;
//   · las piezas de hoy: la licencia de una edición, la edición de hoy sin año, la referencia de la
//     época, la frecuencia de un día y el nivel del dato de la raíz como una unidad.
// La herencia que aplica `servirDatos` (la etiqueta, la edición fijada sin año, el dataset que no
// aplica, `completar` en la escalera de hoy, la licencia declarada) la fija `datosRuta.test.ts`; la
// equivalencia con la ruta vieja sobre la BD de verdad, la sonda de D6a.

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RespuestaDatos, MedidaEnNivel } from "@/lib/core/datos";
import type { FlagsLicencia } from "@/lib/core/licencias";
import { intervaloDePeriodo, type Frecuencia } from "@/lib/core/tiempo";
import type { GeoCatalogo } from "@/lib/datos/contexto";
import type { FichaIndicador } from "@/lib/datos/resolver";
import type { EscaleraDato } from "@/lib/territorios/escaleraDato";

// ─── Un mundo como el de la BD del PC (con sus nombres) y otro con otros ─────

const MUNDO = 1516670;
const ESPANA = 281531;
const FRANCIA = 281473;

function geoDe(n: Record<string, string>): GeoCatalogo {
  const nivel = (nivel: string, esquema: string, aliasDe: string | null, prioridad: number) =>
    [nivel, { nivel, esquema, aliasDe, prioridad, entidadFija: null }] as const;
  return {
    niveles: new Map([
      nivel(n.nacion!, "alpha2", null, 10),
      nivel(n.ccaa!, "ine_ccaa", null, 20),
      nivel(n.provincia!, "ine_provincia", null, 30),
      nivel(n.pais!, "alpha3", null, 70),
      nivel(n.adm1!, "world_admin_area", null, 71),
      nivel(n.mundo!, "agregado_bm", null, 80),
      nivel(n.region!, "un_m49", null, 85),
      nivel(n.subregion!, "un_m49", null, 86),
      nivel(n.nacional!, "alpha2", n.pais!, 90),
    ]),
    locales: [
      { ambito: MUNDO, cartografia: "un_m49", rel: 1, profundidad: -2, nivel: n.region! },
      { ambito: MUNDO, cartografia: "un_m49", rel: 2, profundidad: -1, nivel: n.subregion! },
      { ambito: MUNDO, cartografia: "un_m49", rel: 3, profundidad: 0, nivel: n.pais! },
      { ambito: MUNDO, cartografia: "natural_earth", rel: 4, profundidad: 1, nivel: n.adm1! },
      { ambito: FRANCIA, cartografia: "geoboundaries_cgaz", rel: 1, profundidad: 1, nivel: n.adm1! },
      { ambito: MUNDO, cartografia: "geoboundaries_cgaz", rel: 4, profundidad: 1, nivel: n.adm1! },
      { ambito: ESPANA, cartografia: "ign_es", rel: 1, profundidad: 1, nivel: n.ccaa! },
      { ambito: ESPANA, cartografia: "ign_es", rel: 2, profundidad: 2, nivel: n.provincia! },
    ],
    raiz: MUNDO,
  };
}
const escalerasDe = (n: Record<string, string>): EscaleraDato[] => [
  { ambito: ESPANA, cartografia: "ign_es", profundidad: 0, propios: [n.nacion!, n.nacional!].sort(), niveles: [n.ccaa!, n.provincia!] },
];
const NOMBRES = {
  nacion: "nacion", nacional: "nacional", ccaa: "ccaa", provincia: "provincia", pais: "pais", adm1: "adm1",
  mundo: "mundo", region: "region", subregion: "subregion",
};
const OTROS = {
  nacion: "raiz_unidad", nacional: "serie_raiz", ccaa: "piso1", provincia: "piso2", pais: "estado", adm1: "division1",
  mundo: "planeta", region: "macro", subregion: "meso",
};
const GEO = geoDe(NOMBRES);
const ESCALERAS = escalerasDe(NOMBRES);

const FLAGS: FlagsLicencia = { redistribuible: true, derivable: true, comercial: true, copyleft: false, clasificacion: "evidencia" };
const CERRADA: FlagsLicencia = { redistribuible: null, derivable: null, comercial: null, copyleft: null, clasificacion: null };

function ficha(indicador: string, celdas: { s: string; n: string; p: string[]; d?: Record<string, string>; m?: Record<string, string>; f?: string; flags?: FlagsLicencia; ds?: string }[]): FichaIndicador {
  return {
    indicador,
    catalogo: celdas.map((c) => ({
      metadata: c.m ?? {}, dimensiones: c.d ?? {}, nivel: c.n, sourceId: c.s, periodos: c.p,
      // Las columnas tipadas de la 177: la frecuencia de la celda y el primer día de cada periodo.
      frecuencia: (c.f ?? "anual") as Frecuencia, fechas: c.p.map((p) => intervaloDePeriodo(p, (c.f ?? "anual") as Frecuencia)?.inicio ?? null),
      nObs: c.p.length, ordenMetadata: 0,
    })),
    grupos: celdas.map((c) => ({
      sourceId: c.s, metadata: c.m ?? {}, dimensiones: c.d ?? {}, frecuencia: (c.f ?? "anual") as never, nSeries: 1, unidades: [],
      flags: c.flags ?? FLAGS,
    })),
    ediciones: new Map(celdas.map((c) => [c.s, { sourceId: c.s, dataset: c.ds ?? `ds_${c.s}`, nombre: `Dataset ${c.s}`, vintage: null, estado: "vigente" as const }])),
  };
}

// ─── Los dobles de la ruta general ───────────────────────────────────────────

const doble = vi.hoisted(() => ({
  respuestas: [] as unknown[],
  peticiones: [] as unknown[],
  opciones: [] as unknown[],
  fichas: new Map<string, unknown>(),
  ordenHoy: new Map<string, string[]>(),
  escaleraHoy: new Set<string>(),
  error: null as unknown,
  fuentes: [] as unknown[][],
}));

vi.mock("@/lib/queries", () => ({
  getFuentesDeConsulta: async (...a: unknown[]) => {
    doble.fuentes.push(a);
    return [{ sourceId: "de_hoy" }];
  },
  getIndicadoresDisponibles: async () => [],
  getNivelesTerritoriales: async () => [],
  getVocabularioDimensiones: async () => [],
}));
// Para pasar por la ruta: los metadatos del dato, los que registra `vitest.setup.ts`.
vi.mock("@/lib/catalogo/metaDatoServidor", () => ({
  asegurarMetaDato: async () => (await import("@/lib/core/metaDato")).metaDatoActual(),
}));

vi.mock("@/lib/datos/contexto", async (orig) => ({ ...(await orig<object>()), leerGeoCatalogo: async () => GEO }));
vi.mock("@/lib/territorios/escaleraDato", async (orig) => ({ ...(await orig<object>()), leerEscaleras: async () => ESCALERAS }));
vi.mock("@/lib/datos/herencia", async (orig) => ({
  ...(await orig<object>()),
  ordenDeHoy: async (indicador: string, _d: unknown, _f: unknown, nivel: string | null) =>
    doble.ordenHoy.get(`${indicador} ${nivel ?? "*"}`) ?? doble.ordenHoy.get(indicador) ?? [],
  enEscaleraDeHoy: async (nivel: string) => doble.escaleraHoy.has(nivel),
}));
vi.mock("@/lib/datos/resolver", async (orig) => ({
  ...(await orig<object>()),
  fichaIndicador: async (indicador: string) => doble.fichas.get(indicador) ?? ficha(indicador, []),
}));
vi.mock("@/lib/datos/servir", async (orig) => ({
  ...(await orig<object>()),
  servirDatos: async (p: unknown, o: unknown) => {
    doble.peticiones.push(p);
    doble.opciones.push(o);
    if (doble.error) throw doble.error;
    const r = doble.respuestas.shift();
    if (!r) throw new Error("sin respuesta preparada");
    return r;
  },
}));

import { dondeDeLaRaiz, dondeDeNivel, servirIndicadores, type ConsultaIndicadores } from "@/lib/datos/adaptadorIndicadores";
import { edicionDeHoy, frecuenciaDeDia, licenciaDeEdicion, nivelDelDatoDeHoy, referenciaDeHoy } from "@/lib/datos/hoy";
import { ErrorDatos } from "@/lib/datos/servir";
import { LicenciaDenegada } from "@/lib/datos/licencia";
import { HERENCIA, herenciaCon } from "@/lib/datos/herencia";

beforeEach(() => {
  doble.respuestas = [];
  doble.peticiones = [];
  doble.opciones = [];
  doble.fichas = new Map();
  doble.ordenHoy = new Map();
  doble.escaleraHoy = new Set();
  doble.error = null;
  doble.fuentes = [];
});

// ─── Una respuesta del contrato a mano ───────────────────────────────────────

interface Fila { u: number; s: number; v: number; o?: unknown }
function respuesta(p: {
  ubicaciones: { entidad: number; codigo: string; nivel: string }[];
  series: { serie: number | null; sourceId: string; medida?: number; unidad?: string | null }[];
  filas: Fila[];
  enNivel?: Partial<MedidaEnNivel>;
  nivel?: string;
}): RespuestaDatos {
  const nivel = p.nivel ?? "provincia";
  const o: Record<number, unknown> = {};
  p.filas.forEach((f, i) => { if (f.o) o[i] = f.o; });
  return {
    v: 1,
    periodos: [{ periodo: "2021", fecha: "2021-01-01", anio: 2021, frecuencia: "anual" }],
    ubicaciones: p.ubicaciones,
    series: p.series.map((s) => ({
      medida: s.medida ?? 0, serie: s.serie, sourceId: s.sourceId, dataset: `ds_${s.sourceId}`, nombre: null, vintage: null,
      unidad: s.unidad ?? null, licencia: FLAGS, atribucion: null,
    })),
    medidas: [{
      clave: "ind:x", pedida: { indicador: "x" }, indicador: "poblacion", dimensiones: {}, estado: "ok",
      porNivel: {
        [nivel]: {
          estado: "ok", frecuencia: "anual", anioServido: 2021, periodoServido: "2021", resolucion: {}, cobertura: [], ...p.enNivel,
        } as MedidaEnNivel,
      },
    }],
    filas: { s: p.filas.map((f) => f.s), u: p.filas.map((f) => f.u), p: p.filas.map(() => 0), v: p.filas.map((f) => f.v), ...(Object.keys(o).length ? { o: o as never } : {}) },
  };
}

/** La expresión por defecto de la población en los metadatos de los tests (sin ella, la celda no casa). */
const TOTAL = { normalizacion: "total" };
const C = (extra: Partial<ConsultaIndicadores> = {}): ConsultaIndicadores => ({
  indicador: "poblacion", nivel: "provincia", completar: false, procedencia: false, entidad: false, ...extra,
});
const TRES = [
  { entidad: 101, codigo: "01", nivel: "provincia" },
  { entidad: 102, codigo: "02", nivel: "provincia" },
  { entidad: 103, codigo: "03", nivel: "provincia" },
];

// ─── Dónde se sirve un nivel ─────────────────────────────────────────────────

describe("dondeDeNivel", () => {
  it("los niveles de una escalera y sus propios, en su ámbito y su cartografía, con el nombre tal cual", () => {
    expect(dondeDeNivel("ccaa", GEO, ESCALERAS)).toEqual({ ambito: ESPANA, cartografia: "ign_es", nivel: "ccaa" });
    expect(dondeDeNivel("provincia", GEO, ESCALERAS)).toEqual({ ambito: ESPANA, cartografia: "ign_es", nivel: "provincia" });
    expect(dondeDeNivel("nacion", GEO, ESCALERAS)).toEqual({ ambito: ESPANA, cartografia: "ign_es", nivel: "nacion" });
    expect(dondeDeNivel("nacional", GEO, ESCALERAS)).toEqual({ ambito: ESPANA, cartografia: "ign_es", nivel: "nacional" });
  });

  it("los demás, en el ámbito más alto que los declara (la raíz) y, a igualdad, la primera cartografía", () => {
    expect(dondeDeNivel("pais", GEO, ESCALERAS)).toEqual({ ambito: MUNDO, cartografia: "un_m49", nivel: "pais" });
    expect(dondeDeNivel("subregion", GEO, ESCALERAS)).toEqual({ ambito: MUNDO, cartografia: "un_m49", nivel: "subregion" });
    expect(dondeDeNivel("adm1", GEO, ESCALERAS)).toEqual({ ambito: MUNDO, cartografia: "geoboundaries_cgaz", nivel: "adm1" });
    // Sin `nivel_local` (el del Mundo): en la raíz, con la cartografía de su primer nivel.
    expect(dondeDeNivel("mundo", GEO, ESCALERAS)).toEqual({ ambito: MUNDO, cartografia: "un_m49", nivel: "mundo" });
    expect(dondeDeLaRaiz(GEO)).toEqual({ ambito: MUNDO, cartografia: "un_m49" });
    expect(dondeDeLaRaiz({ ...GEO, raiz: null })).toBeNull();
  });

  it("un nivel en dos escaleras: la del ámbito de menor id (un orden fijo, no el de llegada)", () => {
    const dos: EscaleraDato[] = [
      { ambito: 900, cartografia: "otra", profundidad: 0, propios: [], niveles: ["ccaa"] },
      { ambito: 100, cartografia: "ign_es", profundidad: 0, propios: [], niveles: ["ccaa"] },
    ];
    expect(dondeDeNivel("ccaa", GEO, dos)).toEqual({ ambito: 100, cartografia: "ign_es", nivel: "ccaa" });
    expect(dondeDeNivel("ccaa", GEO, [...dos].reverse())).toEqual({ ambito: 100, cartografia: "ign_es", nivel: "ccaa" });
  });

  it("un nivel que no es del dato: null (lo sirve la raíz con la herencia `nivelSinDatoComoHoy`)", () => {
    expect(dondeDeNivel("circunscripcion", GEO, ESCALERAS)).toBeNull();
  });

  it("no nombra ningún nivel: con otros nombres, lo mismo", () => {
    const geo = geoDe(OTROS);
    const esc = escalerasDe(OTROS);
    for (const k of Object.keys(NOMBRES) as (keyof typeof NOMBRES)[]) {
      const a = dondeDeNivel(NOMBRES[k], GEO, ESCALERAS)!;
      const b = dondeDeNivel(OTROS[k], geo, esc)!;
      expect(b, k).toEqual({ ...a, nivel: OTROS[k] });
    }
  });
});

// ─── Lo que declaraba hoy la ruta vieja (`hoy.ts`) ───────────────────────────

describe("nivelDelDatoDeHoy (herencia `nivelDeLaRaizComoUnidad`)", () => {
  it("la raíz como unidad: el propio que es otro nombre de un nivel Y del mismo esquema; los demás, tal cual", async () => {
    expect(await nivelDelDatoDeHoy("nacion")).toBe("nacional");
    for (const n of ["nacional", "ccaa", "pais", "mundo", "circunscripcion"]) expect(await nivelDelDatoDeHoy(n)).toBe(n);
  });

  it("del MISMO esquema: otro propio que es otro nombre de un nivel, pero de otro esquema, no vale", async () => {
    const niveles = GEO.niveles as Map<string, unknown>;
    niveles.set("aaa_otro", { nivel: "aaa_otro", esquema: "ine_ccaa", aliasDe: "ccaa", prioridad: 95, entidadFija: null });
    const escalera = ESCALERAS[0] as { propios: readonly string[] };
    const propios = escalera.propios;
    escalera.propios = ["aaa_otro", "nacion", "nacional"];
    try {
      expect(await nivelDelDatoDeHoy("nacion")).toBe("nacional");
    } finally {
      niveles.delete("aaa_otro");
      escalera.propios = propios;
    }
  });
});

describe("frecuenciaDeDia", () => {
  it("la de la serie que tiene la etiqueta, en el nivel si la hay ahí", () => {
    const f = ficha("tipo_interes", [
      { s: "bde", n: "nacional", p: ["2024-M06", "2014-06-30"], f: "diaria" },
      { s: "ecb", n: "pais", p: ["2014-06-30", "2014-07-07"], f: "semanal" },
    ]);
    expect(frecuenciaDeDia(f, "2014-06-30", "nacional")).toBe("diaria");
    expect(frecuenciaDeDia(f, "2014-06-30", "pais")).toBe("semanal");
    expect(frecuenciaDeDia(f, "2014-07-07", "nacional")).toBe("semanal");
    expect(frecuenciaDeDia(f, "1999-01-01", "nacional")).toBeNull();
    // Solo la de un día (diaria o semanal): una celda de otra frecuencia con esa etiqueta no cuenta.
    const g = ficha("x", [{ s: "a", n: "pais", p: ["2014-06-30"], f: "mensual" }, { s: "b", n: "ccaa", p: ["2014-06-30"], f: "diaria" }]);
    expect(frecuenciaDeDia(g, "2014-06-30", "pais")).toBe("diaria");
  });
});

describe("la licencia que hoy se declaraba", () => {
  const f = ficha("x", [
    { s: "a", n: "pais", p: ["2020"], flags: { ...FLAGS, comercial: false } },
    { s: "a", n: "ccaa", p: ["2020"], d: { normalizacion: "per_capita" }, flags: { ...FLAGS, comercial: false } },
    { s: "b", n: "pais", p: ["2020"], flags: { ...FLAGS, clasificacion: null } },
    { s: "c", n: "pais", p: ["2020"], flags: { ...FLAGS, clasificacion: "inferida" } },
  ]);
  it("la de una edición: todas sus series del indicador", () => {
    expect(licenciaDeEdicion(f, "a")).toEqual({ fuente: "a", ...FLAGS, comercial: false });
    expect(licenciaDeEdicion(f, "no_existe")).toBeNull();
  });
  it("sin edición: las de la clasificación que no consta (la más cerrada), sin fuente", () => {
    expect(licenciaDeEdicion(f, null)).toEqual({ fuente: null, ...FLAGS, clasificacion: null });
    expect(licenciaDeEdicion(ficha("y", []), null)).toBeNull();
  });
  it("la edición de hoy: la fijada; la primera de su dataset con dato; o la primera del orden con dato en el nivel", async () => {
    const g = ficha("x", [
      { s: "a1", n: "pais", p: ["2020"], ds: "A" },
      { s: "a2", n: "ccaa", p: ["2020"], ds: "A" },
      { s: "b1", n: "ccaa", p: ["2020"], ds: "B" },
    ]);
    doble.ordenHoy.set("x ccaa", ["a1", "a2", "b1"]);
    doble.ordenHoy.set("x *", ["b1", "a1", "a2"]);
    expect(await edicionDeHoy(g, undefined, { fuente: "zz" }, "ccaa")).toBe("zz");
    expect(await edicionDeHoy(g, undefined, { dataset: "A" }, "ccaa")).toBe("a1");
    expect(await edicionDeHoy(g, undefined, {}, "ccaa")).toBe("a2");
    expect(await edicionDeHoy(g, undefined, {}, null)).toBe("b1");
    expect(await edicionDeHoy(g, undefined, { dataset: "C" }, "ccaa")).toBeNull();
  });
});

describe("referenciaDeHoy", () => {
  const EPOCA = { ...TOTAL, referencia: "epoca" };
  const f = ficha("poblacion", [
    { s: "mpd", n: "provincia", p: ["1900"], d: EPOCA, m: { fuente: "maddison" } },
    { s: "mpd", n: "ccaa", p: ["1900"], d: TOTAL },
  ]);
  const c = (variante?: Record<string, string>) => ({ indicador: "poblacion", dimensiones: EPOCA, ...(variante ? { variante } : {}) });

  it("sin ninguna serie de la época en el nivel: las fronteras actuales (la expresión sin el eje) y se dice", async () => {
    expect(await referenciaDeHoy(f, c(), "ccaa", false)).toEqual({ dimensiones: TOTAL, referencia: { pedida: "epoca", servida: "actual" } });
  });

  it("con `completar` en la escalera de hoy cuentan los niveles de debajo (hoy, `nivelYDebajo`)", async () => {
    expect(await referenciaDeHoy(f, c(), "ccaa", true)).toEqual({ dimensiones: EPOCA, referencia: null });
  });

  it("la variante pedida también: una serie de la época de otra variante no cuenta", async () => {
    expect((await referenciaDeHoy(f, c({ fuente: "maddison" }), "ccaa", true)).referencia).toBeNull();
    expect((await referenciaDeHoy(f, c({ fuente: "otra" }), "ccaa", true)).referencia).toEqual({ pedida: "epoca", servida: "actual" });
  });

  it("sin `referencia=epoca`, nada; sin ficha (un indicador que no existe), la sustitución", async () => {
    expect(await referenciaDeHoy(f, { indicador: "poblacion", dimensiones: TOTAL }, "ccaa", true)).toEqual({ dimensiones: TOTAL, referencia: null });
    expect((await referenciaDeHoy(null, { indicador: "no_existe", dimensiones: { referencia: "epoca" } }, "pais", false)).referencia)
      .toEqual({ pedida: "epoca", servida: "actual" });
  });
});

// ─── La orquestación ─────────────────────────────────────────────────────────

describe("servirIndicadores", () => {
  const una = (sourceId = "ine", periodo = "2021", extra: Partial<MedidaEnNivel> = {}, nivel = "provincia") => respuesta({
    nivel, ubicaciones: TRES.map((u) => ({ ...u, nivel })), series: [{ serie: 7, sourceId }], filas: [{ u: 0, s: 0, v: 1 }],
    enNivel: { periodoServido: periodo, ...extra },
  });

  it("la petición es la del cliente (`peticionDeIndicadores`) en el ámbito y la cartografía de la escalera, con la forma vieja", async () => {
    doble.respuestas.push(una("ine", "2021", {}, "nacional"));
    const b = await servirIndicadores(C({ nivel: "nacion", entidad: true, periodo: "2024-M06", completar: true, procedencia: false }));
    expect(doble.peticiones[0]).toEqual({
      medidas: [{ indicador: "poblacion", frecuencia: "mensual" }],
      ambito: `id:${ESPANA}`, cartografia: "ign_es", nivel: "nacion",
      eje: { tipo: "corte", tiempo: { anio: 2024, instante: "2024-06-01" } },
      completar: true,
    });
    // Con el `serieId` de cada fila y en el orden de hoy (por código), con la herencia de defecto.
    expect(doble.opciones[0]).toEqual({ herencia: HERENCIA, detalleSeries: true, ordenPorCodigo: true });
    expect(b.nivel).toBe("nacion");
    expect(b.items).toEqual([{ clave: "01", entidad_id: 101, valor: 1 }]);
  });

  it("la herencia que se le pase llega a `servirDatos` (apagar un interruptor cambia las dos rutas)", async () => {
    doble.respuestas.push(una());
    const h = herenciaCon({ datasetQueNoAplicaSinFiltro: false });
    await servirIndicadores(C(), h);
    expect(doble.opciones[0]).toMatchObject({ herencia: h });
  });

  it("un nivel que no es del dato se pide en la raíz (lo contesta `nivelSinDatoComoHoy`)", async () => {
    doble.respuestas.push(una("ine", "2021", {}, "circunscripcion"));
    await servirIndicadores(C({ nivel: "circunscripcion", periodo: "2021" }));
    expect(doble.peticiones[0]).toMatchObject({ ambito: `id:${MUNDO}`, cartografia: "un_m49", nivel: "circunscripcion" });
  });

  it("un año que la coordenada no admite (el 0): sin pedir nada, la resolución sin dato y la licencia de la preferida, como hoy", async () => {
    doble.fichas.set("poblacion", ficha("poblacion", [{ s: "imf", n: "pais", p: ["2021"], d: TOTAL, flags: { ...FLAGS, comercial: false } }, { s: "wpp", n: "pais", p: ["1950"], d: TOTAL }]));
    doble.ordenHoy.set("poblacion pais", ["imf", "wpp"]);
    for (const periodo of ["0", "0000-M06", "-0"]) {
      const b = await servirIndicadores(C({ nivel: "pais", periodo }));
      expect(JSON.stringify(b)).toBe(JSON.stringify({
        indicador: "poblacion", nivel: "pais", periodo, fuente: null, dataset: null, items: [],
        licencia: { fuente: "imf", ...FLAGS, comercial: false },
        resolucion: {
          anio: 0, usada: null, preferida: { sourceId: "imf", dataset: "ds_imf", nombre: "Dataset imf", vintage: null, servible: true },
          explicita: false, sustitucion: null, alternativas: [], sinDato: true,
        },
      }));
    }
    expect(doble.peticiones).toHaveLength(0);
  });

  it("una etiqueta sin año: vacía, con el periodo tal cual y la licencia de hoy, sin pedir nada", async () => {
    doble.fichas.set("poblacion", ficha("poblacion", [{ s: "ine", n: "provincia", p: ["2021"], d: TOTAL }]));
    doble.ordenHoy.set("poblacion provincia", ["ine"]);
    const b = await servirIndicadores(C({ periodo: "abc" }));
    expect(b).toEqual({ indicador: "poblacion", nivel: "provincia", periodo: "abc", fuente: null, dataset: null, items: [], licencia: { fuente: "ine", ...FLAGS } });
    expect(doble.peticiones).toHaveLength(0);
    // Un indicador que no existe, tampoco: vacío y sin licencia.
    expect(await servirIndicadores(C({ indicador: "no_existe_d6a", periodo: "abc" })))
      .toEqual({ indicador: "no_existe_d6a", nivel: "provincia", periodo: "abc", fuente: null, dataset: null, items: [] });
  });

  it("un indicador que no existe (el 404 de la ruta general): vacío, sin licencia; con `referencia=epoca`, la sustitución", async () => {
    doble.error = new ErrorDatos(404, { error: "not_found", message: "indicador desconocido" });
    const b = await servirIndicadores(C({ indicador: "no_existe_d3", periodo: "2020", procedencia: true }));
    expect(b).toEqual({ indicador: "no_existe_d3", nivel: "provincia", periodo: "2020", fuente: null, dataset: null, items: [], fuentes: [] });
    const conEpoca = await servirIndicadores(C({ indicador: "no_existe_d3", procedencia: true, dimensiones: { referencia: "epoca" } }));
    expect(JSON.stringify(conEpoca)).toBe(JSON.stringify({
      indicador: "no_existe_d3", nivel: "provincia", periodo: null, fuente: null, dataset: null, items: [], fuentes: [],
      referencia: { pedida: "epoca", servida: "actual" },
    }));
  });

  it("`procedencia=1`: las fuentes de hoy, con la edición y el periodo servidos (o la fijada y el dataset, sin año)", async () => {
    doble.respuestas.push(una("ine", "2021-M12", { resolucion: { 2021: { anio: 2021, usada: { sourceId: "ine" } } as never }, referencia: { pedida: "epoca", servida: "actual" } }));
    const b = await servirIndicadores(C({ procedencia: true, periodo: "2021", dimensiones: { normalizacion: "total", referencia: "epoca" } }));
    // La procedencia no viaja a la ruta general: las fuentes de hoy son de la forma vieja.
    expect(doble.peticiones[0]).not.toHaveProperty("procedencia");
    expect(doble.fuentes[0]).toEqual(["poblacion", "provincia", { dimensiones: { normalizacion: "total" }, fuente: "ine", periodo: "2021-M12" }]);
    expect(b.fuentes).toEqual([{ sourceId: "de_hoy" }]);
    doble.respuestas.push(una("ine"));
    await servirIndicadores(C({ procedencia: true, fuente: "ine", dataset: "ds" }));
    expect(doble.fuentes[1]).toEqual(["poblacion", "provincia", { fuente: "ine", dataset: "ds" }]);
    doble.respuestas.push(una("ine"));
    expect(await servirIndicadores(C())).not.toHaveProperty("fuentes");
  });

  it("`serieId` fuera de lo reconstruido (lo dice `completado`)", async () => {
    const dos = (hecho: boolean) => respuesta({
      ubicaciones: TRES, series: [{ serie: 7, sourceId: "ine" }, { serie: 8, sourceId: "ine" }],
      filas: [{ u: 0, s: 0, v: 1 }, { u: 1, s: 1, v: 2 }], enNivel: hecho ? { completado: { hecho: true } } : {},
    });
    doble.respuestas.push(dos(true), dos(false));
    expect((await servirIndicadores(C({ completar: true }))).items.map((x) => x.serieId)).toEqual([undefined, undefined]);
    expect((await servirIndicadores(C({ completar: true }))).items.map((x) => x.serieId)).toEqual([7, 8]);
  });

  it("el 451 sube tal cual; un 404 o un 400 de la petición, vacío; la BD, tal cual", async () => {
    doble.error = new LicenciaDenegada([{ medida: "ind:x", nivel: "pais", anio: 2019, sourceId: "w", flags: CERRADA, bloqueo: "redistribuible" }]);
    await expect(servirIndicadores(C())).rejects.toBeInstanceOf(LicenciaDenegada);
    doble.error = new ErrorDatos(400, { error: "bad_request" });
    expect(await servirIndicadores(C({ dimensiones: { referencia: "epoca" } })))
      .toEqual({ indicador: "poblacion", nivel: "provincia", periodo: null, fuente: null, dataset: null, items: [] });
    doble.error = Object.assign(new Error("57014"), { code: "57014" });
    await expect(servirIndicadores(C())).rejects.toMatchObject({ code: "57014" });
    // Un 503 de la ruta general (sin metadatos, la BD) sube: un 200 vacío se cachearía un día.
    doble.error = new ErrorDatos(503, { error: "meta_no_disponible" }, true);
    await expect(servirIndicadores(C())).rejects.toMatchObject({ estado: 503 });
  });
});

// ─── Por la ruta ─────────────────────────────────────────────────────────────

describe("/api/indicadores por su adaptador", () => {
  async function get(qs: string) {
    const { GET } = await import("@/app/api/indicadores/route");
    const { NextRequest } = await import("next/server");
    return GET(new NextRequest(`http://x/api/indicadores?${qs}`));
  }
  const una = () => respuesta({ ubicaciones: TRES, series: [{ serie: 7, sourceId: "ine" }], filas: [{ u: 0, s: 0, v: 1 }] });

  it("un 503 de la ruta general es un 503 con Retry-After y sin caché, nunca un 200 vacío (que se cachearía un día)", async () => {
    doble.error = new ErrorDatos(503, { error: "meta_no_disponible" }, true);
    const r = await get("indicador=poblacion&nivel=provincia");
    expect(r.status).toBe(503);
    expect(r.headers.get("retry-after")).not.toBeNull();
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(await r.json()).toEqual({ error: "meta_no_disponible" });
    // Un 400 de la petición sí es el 200 vacío de hoy (con caché).
    doble.error = new ErrorDatos(400, { error: "bad_request" });
    const vacia = await get("indicador=poblacion&nivel=provincia");
    expect(vacia.status).toBe(200);
    expect((await vacia.json()).items).toEqual([]);
  });

  it("`procedencia=1` da las fuentes de hoy; sin él, nada", async () => {
    doble.respuestas.push(una(), una());
    const con = await (await get("indicador=poblacion&nivel=provincia&procedencia=1")).json();
    expect(con.fuentes).toEqual([{ sourceId: "de_hoy" }]);
    const sin = await (await get("indicador=poblacion&nivel=provincia")).json();
    expect(sin).not.toHaveProperty("fuentes");
  });

  it("el 451 de la ruta general: el cuerpo de hoy (sin `bloqueados`), sin caché; sin fuente con un dataset que no aplica", async () => {
    doble.error = new LicenciaDenegada([{ medida: "ind:x", nivel: "pais", anio: 2019, sourceId: null, flags: CERRADA, bloqueo: "redistribuible" }]);
    const r = await get("indicador=poblacion&nivel=provincia&dataset=xyz");
    expect(r.status).toBe(451);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(await r.text()).toBe(JSON.stringify({ error: "licencia", flag: "redistribuible", fuente: null, licencia: { fuente: null, ...CERRADA } }));
  });
});
