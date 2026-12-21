// @vitest-environment node
//
// El catálogo (`getIndicadoresDisponibles`, `/api/indicadores` sin indicador y la ficha con
// `catalogo=1`) tras D3 (fase 4). Su CONTENIDO es el de hoy: la consulta de variantes se ordena solo
// por el código y en cada (variante, nivel) entra la PRIMERA fila que llega, la de una expresión
// cualquiera (depende del orden físico de `catalogo_variante` y del plan; la población por países da
// 63 o 208 periodos). Eso lo leen Series y el Gestor y se arregla en el paso de Series y periodos
// tipados; aquí se fija que sigue igual. Lo que D3 sí cambia, sin tocar el contenido:
//   · el orden de las ediciones de cada celda sale de `indicadores.orden_fuentes` (fuera
//     `datasetPreferido` y la copia de la prioridad), sin preferencias leídas aquí;
//   · `cobertura` y `fuentes[].expresiones` ya no dependen del orden físico de sus consultas.
// La BD se dobla: cada consulta devuelve sus filas BARAJADAS (otro orden físico en cada pasada) y
// después las ordena por SU `ORDER BY`, como Postgres; la de variantes llega en el orden que fija el
// test (el «físico»).

import { beforeEach, describe, expect, it, vi } from "vitest";

type Fila = Record<string, unknown>;

const bd = vi.hoisted(() => ({
  semilla: 1,
  /** Las filas de `catalogo_variante` en su orden «físico» (el de llegada: la consulta solo ordena por código). */
  variantes: [] as Record<string, unknown>[],
  consultas: [] as string[],
  /** El año de cada etiqueta que da la BD (`null` = el de todas las de las variantes, por su texto). */
  anios: null as { periodo: string; anio: number }[] | null,
  /** Las celdas torcidas de la cobertura. */
  torcidas: [] as Fila[],
}));

const cmpTexto = (a: unknown, b: unknown) => (String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0);
const porClaves = (...fs: ((x: Fila, y: Fila) => number)[]) => (x: Fila, y: Fila) => {
  for (const f of fs) {
    const c = f(x, y);
    if (c !== 0) return c;
  }
  return 0;
};

/** Barajado determinista por semilla (el orden físico de cada pasada). */
function barajar<T>(xs: readonly T[], semilla: number): T[] {
  const out = [...xs];
  let s = semilla * 9301 + 49297;
  for (let i = out.length - 1; i > 0; i--) {
    s = (s * 9301 + 49297) % 233280;
    const j = Math.floor((s / 233280) * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

// ── El catálogo doblado: la población con cuatro expresiones y dos variantes empatadas en «total».
const TOTAL = { normalizacion: "total" };
const KM2 = { normalizacion: "por_km2" };
const HIST = { metodo: "estimacion_historica", normalizacion: "total" };
const INE = { Sexo: "Total", "Tipo de dato": "Personas" };
const anios = (d: number, h: number) => Array.from({ length: h - d + 1 }, (_, i) => String(d + i));
const VARIANTES: Fila[] = [
  ...[TOTAL, KM2, HIST].flatMap((d) => ["pais", "ccaa"].map((nivel) => ({
    codigo: "poblacion", nombre: "Población", unidad: "personas",
    expresion_defecto: { normalizacion: "total", metodo: null }, metadata: {}, dimensiones: d, unidad_serie: "personas", nivel,
    periodos: d === TOTAL ? anios(1950, 2100) : d === KM2 ? anios(1961, 2023) : anios(1, 2023).filter((a) => Number(a) % 10 === 0),
  }))),
  { codigo: "poblacion", nombre: "Población", unidad: "personas", expresion_defecto: { normalizacion: "total", metodo: null },
    metadata: INE, dimensiones: TOTAL, unidad_serie: "personas", nivel: "provincia", periodos: anios(1998, 2025) },
  { codigo: "poblacion", nombre: "Población", unidad: "personas", expresion_defecto: { normalizacion: "total", metodo: null },
    metadata: INE, dimensiones: TOTAL, unidad_serie: "personas", nivel: "nacional", periodos: anios(1998, 2025) },
];
const FUENTES: Fila[] = ["wb_wdi_2026_07", "imf_weo_2026_10", "ine_datos_abiertos"].map((s) => ({
  codigo: "poblacion", source_id: s, nombre: s, niveles: ["pais"], unidades: ["personas"], dataset: s.replace(/_\d.*$/, ""),
  dataset_nombre: s, vintage: null, vintage_estado: "vigente", vigente_desde: null,
  redistribuible: true, derivable: true, comercial: true, copyleft: false, licencia_clasificacion: "evidencia",
}));
const EXPRESIONES: Fila[] = ["wb_wdi_2026_07", "imf_weo_2026_10"].flatMap((s) => [TOTAL, KM2].map((d) => ({
  codigo: "poblacion", source_id: s, dimensiones: d, unidades: ["personas"],
})));
// Las celdas de la cobertura con su puesto en `orden_fuentes`: el FMI titular, luego el BM.
const COBERTURA: Fila[] = [TOTAL, KM2].flatMap((d) => [
  { codigo: "poblacion", source_id: "wb_wdi_2026_07", dataset: "wb_wdi", estado: "vigente", nivel: "pais", metadata: {}, dimensiones: d, anyos: [2000, 2001], orden: 1 },
  { codigo: "poblacion", source_id: "imf_weo_2026_10", dataset: "imf_weo", estado: "vigente", nivel: "pais", metadata: {}, dimensiones: d, anyos: [2000, 2031], orden: 0 },
  { codigo: "poblacion", source_id: "un_wpp_2024", dataset: "un_wpp", estado: "vigente", nivel: "pais", metadata: {}, dimensiones: d, anyos: [1950, 2100], orden: null },
]);

function filasDe(texto: string): Fila[] {
  bd.consultas.push(texto);
  const ordenar = (filas: Fila[], cmp: (x: Fila, y: Fila) => number) => barajar(filas, bd.semilla).sort(cmp);
  if (texto.includes("FROM indicadores.catalogo_variante cv")) {
    // Un solo indicador: el ORDER BY (solo el código) no reordena nada; llegan como las pone el test.
    return [...bd.variantes];
  }
  if (texto.includes("JOIN indicadores.catalogo_serie_nivel csn") && texto.includes("array_agg(DISTINCT csn.nivel")) {
    return ordenar(FUENTES, porClaves((x, y) => cmpTexto(x.codigo, y.codigo), (x, y) => cmpTexto(x.source_id, y.source_id)));
  }
  if (texto.includes("GROUP BY fs.indicador, fs.source_id, fs.dimensiones")) {
    return ordenar(EXPRESIONES, porClaves(
      (x, y) => cmpTexto(x.codigo, y.codigo), (x, y) => cmpTexto(x.source_id, y.source_id),
      (x, y) => cmpTexto(JSON.stringify(x.dimensiones), JSON.stringify(y.dimensiones)),
    ));
  }
  if (texto.includes("WITH celdas AS")) {
    // Sin el ORDER BY: el orden de la cobertura lo pone el código (la celda y el puesto que lleva).
    return barajar(COBERTURA, bd.semilla);
  }
  if (texto.includes("unnest(c.periodos, c.fechas)")) {
    // El año del primer día de cada periodo: en el doble, el de su etiqueta (todas son años).
    return bd.anios ?? [...new Set(bd.variantes.flatMap((v) => v.periodos as string[]))].map((periodo) => ({ periodo, anio: Number(periodo) }));
  }
  if (texto.includes("IS DISTINCT FROM cardinality(c.fechas)")) return bd.torcidas;
  if (texto.includes("FROM indicadores.dimension d")) return [];
  return [];
}

vi.mock("@/lib/db", () => {
  const sql = (strings: TemplateStringsArray | string, ...vals: unknown[]) => {
    const texto = typeof strings === "string"
      ? strings
      : strings.reduce((acc, s, i) => acc + s + (i < vals.length ? textoDe(vals[i]) : ""), "");
    const q = {
      __texto: texto,
      then: (ok: (f: Fila[]) => unknown, mal?: (e: unknown) => unknown) => Promise.resolve(filasDe(texto)).then(ok, mal),
    };
    return q;
  };
  const textoDe = (v: unknown) => (v && typeof v === "object" && "__texto" in v ? (v as { __texto: string }).__texto : "?");
  sql.json = (x: unknown) => x;
  return { sql };
});

import { getIndicadoresDisponibles } from "@/lib/queries";

beforeEach(() => {
  bd.semilla = 1;
  bd.variantes = [...VARIANTES];
  bd.consultas = [];
  bd.anios = null;
  bd.torcidas = [];
});

async function ficha(semilla: number) {
  bd.semilla = semilla;
  return JSON.stringify(await getIndicadoresDisponibles({ indicador: "poblacion" }, []));
}

const DE_LA_KM2_PRIMERO = () => [...VARIANTES.filter((v) => v.dimensiones === KM2), ...VARIANTES.filter((v) => v.dimensiones !== KM2)];

describe("el catálogo de D3: el contenido de hoy, sin depender del orden físico en lo que no lo decide", () => {
  it("las consultas: la de variantes, la de hoy (solo por código); las de ediciones y expresiones, con orden total", async () => {
    await ficha(1);
    expect(bd.consultas.find((t) => t.includes("FROM indicadores.catalogo_variante cv"))).toMatch(/ORDER BY i\.codigo\s*$/);
    expect(bd.consultas.find((t) => t.includes("GROUP BY fs.indicador, fs.source_id, fs.dimensiones"))).toMatch(
      /ORDER BY fs\.indicador, fs\.source_id, fs\.dimensiones::text\s*$/,
    );
    const cobertura = bd.consultas.find((t) => t.includes("WITH celdas AS"))!;
    expect(cobertura).toMatch(/indicadores\.orden_fuentes\(x\.indicador, x\.nivel, x\.dimensiones/);
    expect(cobertura).toMatch(/ORDER BY c\.indicador, c\.nivel, c\.metadata::text, c\.dimensiones::text, o\.orden NULLS LAST, c\.source_id/);
    // Nunca todas las columnas de la cobertura (la 177 le añadió columnas que no son del catálogo).
    expect(cobertura).not.toMatch(/SELECT \*|c\.\*/);
    // Ya no se leen las preferencias para ordenar (`datasetPreferido`): lo hace la BD.
    expect(bd.consultas.some((t) => t.includes("FROM indicadores.preferencia_dato"))).toBe(false);
  });

  it("con las variantes en el mismo orden de llegada, la misma ficha con veinte órdenes físicos de lo demás", async () => {
    const primera = await ficha(1);
    for (let s = 2; s <= 20; s++) expect(await ficha(s), `semilla ${s}`).toBe(primera);
  });

  it("en cada (variante, nivel) entran los periodos de la PRIMERA fila que llega, como hoy (no los de la expresión por defecto)", async () => {
    const [a] = await getIndicadoresDisponibles({ indicador: "poblacion" }, []);
    expect(a!.variantes[0]!.niveles.find((n) => n.nivel === "pais")!.periodos).toEqual(anios(1950, 2100));
    // La de la densidad llega primero: sus 63 periodos, aunque la expresión por defecto sea la total.
    bd.variantes = DE_LA_KM2_PRIMERO();
    const [b] = await getIndicadoresDisponibles({ indicador: "poblacion" }, []);
    expect(b!.variantes[0]!.niveles.find((n) => n.nivel === "pais")!.periodos).toEqual(anios(1961, 2023));
    // Los niveles, en el orden de llegada (sin ordenar), y la expresión por defecto, primero en `expresiones`.
    expect(a!.variantes[0]!.niveles.map((n) => n.nivel)).toEqual(["pais", "ccaa"]);
    expect(b!.expresiones[0]!.dimensiones).toEqual(TOTAL);
    // Lo que sí da la lista de la expresión: `expresiones[].niveles`, con sus periodos propios.
    expect(b!.expresiones.find((e) => e.clave === JSON.stringify(KM2))!.niveles.find((n) => n.nivel === "pais")!.periodos)
      .toEqual(anios(1961, 2023));
  });

  it("la variante más «total» va primero aunque sus filas lleguen detrás", async () => {
    // Una variante de mujeres (puntúa 0) que llega antes que la de sin metadata (1): sube la total.
    const MUJERES = { Sexo: "Mujeres" };
    bd.variantes = [{ ...VARIANTES.at(-1)!, metadata: MUJERES }, ...VARIANTES];
    const [ind] = await getIndicadoresDisponibles({ indicador: "poblacion" }, []);
    expect(ind!.variantes.map((v) => v.clave)).toEqual(["{}", JSON.stringify(INE, Object.keys(INE).sort()), JSON.stringify(MUJERES)]);
    // A igualdad de «total» (la del INE: Total y Personas), el orden de llegada, como hoy.
    bd.variantes = [...VARIANTES].reverse();
    const [otra] = await getIndicadoresDisponibles({ indicador: "poblacion" }, []);
    expect(otra!.variantes.map((v) => v.clave)).toEqual([JSON.stringify(INE, Object.keys(INE).sort()), "{}"]);
    // La nación: el nivel del dato se nombra como la clave del cliente.
    expect(otra!.variantes[0]!.niveles.map((n) => n.nivel)).toEqual(["nacion", "provincia"]);
  });

  it("las ediciones de cada celda, en el orden de `orden_fuentes`; la que la BD no ordena, detrás", async () => {
    const [ind] = await getIndicadoresDisponibles({ indicador: "poblacion" }, []);
    const deTotal = ind!.cobertura!.filter((c) => c.expresion === JSON.stringify(TOTAL));
    expect(deTotal.map((c) => [c.sourceId, c.orden])).toEqual([["imf_weo_2026_10", 0], ["wb_wdi_2026_07", 1], ["un_wpp_2024", 2]]);
  });
});

describe("el año de cada periodo del catálogo (D11b): de la BD, en tramos, sin leer la etiqueta", () => {
  // Dos variantes de la misma expresión y nivel: sus periodos se FUNDEN en `expresiones[].niveles`.
  const DOS = (a: string[], b: string[]): Fila[] => [
    { ...VARIANTES[0]!, metadata: {}, dimensiones: HIST, nivel: "pais", periodos: a },
    { ...VARIANTES[0]!, metadata: INE, dimensiones: HIST, nivel: "pais", periodos: b },
  ];
  const deHist = (ind: Awaited<ReturnType<typeof getIndicadoresDisponibles>>[number]) =>
    ind.expresiones.find((e) => e.clave === JSON.stringify(HIST))!.niveles.find((n) => n.nivel === "pais")!;

  it("cada lista de periodos lleva sus años en tramos; la consulta lee `fechas`, solo de celdas sanas", async () => {
    const [ind] = await getIndicadoresDisponibles({ indicador: "poblacion" }, []);
    expect(ind!.variantes[0]!.niveles.find((n) => n.nivel === "pais")).toEqual({ nivel: "pais", periodos: anios(1950, 2100), anios: [[1950, 2100, 1]] });
    expect(deHist(ind!).anios).toEqual(anios(1, 2023).filter((a) => Number(a) % 10 === 0).map((a) => [Number(a), Number(a), 1]));
    const q = bd.consultas.find((t) => t.includes("unnest(c.periodos, c.fechas)"))!.replace(/\s+/g, " ");
    expect(q).toMatch(/extract\(year FROM u\.fecha\)::int AS anio/);
    expect(q).toMatch(/WHERE cardinality\(c\.periodos\) = cardinality\(c\.fechas\) AND c\.frecuencia = ANY\(\?::text\[\]\) AND u\.fecha IS NOT NULL/);
  });

  it("al fundir, ordena por el año que da la BD y, a igual año, por la etiqueta (el orden de siempre)", async () => {
    bd.variantes = DOS(["1000", "2000-M01", "2000"], ["999", "2000-T1", "1"]);
    bd.anios = [["1000", 1000], ["2000-M01", 2000], ["2000", 2000], ["999", 999], ["2000-T1", 2000], ["1", 1]].map(([periodo, anio]) => ({ periodo: periodo as string, anio: anio as number }));
    const [ind] = await getIndicadoresDisponibles({ indicador: "poblacion" }, []);
    expect(deHist(ind!)).toEqual({ nivel: "pais", periodos: ["1", "999", "1000", "2000", "2000-M01", "2000-T1"], anios: [[1, 1, 1], [999, 1000, 1], [2000, 2000, 3]] });
    // El año es el de la BD, no el del texto: con otro año, otro orden.
    bd.anios = bd.anios.map((x) => (x.periodo === "1" ? { ...x, anio: 3000 } : x));
    const [otro] = await getIndicadoresDisponibles({ indicador: "poblacion" }, []);
    expect(deHist(otro!).periodos).toEqual(["999", "1000", "2000", "2000-M01", "2000-T1", "1"]);
  });

  it("una celda torcida: error en el registro y sus periodos sin año (tramo nulo; a igualdad, por el texto)", async () => {
    bd.variantes = DOS(["2000"], ["1999"]);
    bd.anios = [{ periodo: "2000", anio: 2000 }];
    bd.torcidas = [{ codigo: "poblacion", nivel: "pais", source_id: "x", frecuencia: "anual", n_periodos: 2, n_fechas: 1 }];
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const [ind] = await getIndicadoresDisponibles({ indicador: "poblacion" }, []);
    expect(deHist(ind!)).toEqual({ nivel: "pais", periodos: ["1999", "2000"], anios: [[null, null, 1], [2000, 2000, 1]] });
    expect(error).toHaveBeenCalledWith(expect.stringMatching(/celda torcida en catalogo_cobertura \(poblacion, pais, x\): 2 periodos, 1 fechas/));
    error.mockRestore();
  });
});
