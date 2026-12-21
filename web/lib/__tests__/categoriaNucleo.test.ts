/**
 * MEDIDAS CATEGÓRICAS EN EL NÚCLEO (fase 6, H5). Una medida SINTÉTICA, registrada aquí en un
 * catálogo propio (ninguna medida de la app es categórica todavía), recorre el camino general:
 * las celdas de una respuesta con diccionario (`celdasDe`), la regla `heredar`, el color del mapa
 * y la marca de lo heredado, la leyenda, el filtro `en` (y `es`/`no es`), la comparación
 * cambió/igual, la Tabla (proyección y CSV) y la exportación de la vista.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  catalogo,
  crearCatalogo,
  instalarCatalogo,
  type DescriptorLente,
  type DescriptorMedida,
  type Lens,
  type QueryMetric,
} from "@/lib/core/medida";
import { MEDIDAS_NUCLEO } from "@/lib/core/medidasNucleo";
import { LENTES_NUCLEO } from "@/lib/core/lentesNucleo";
import {
  bordeDeHeredado,
  categoriaDe,
  categoriaEn,
  COLOR_SIN_CATEGORIA,
  coloresCategoricos,
  compararCategorias,
  esMedidaCategorica,
  leyendaCategorica,
  marcaHeredados,
  rellenoDeHeredado,
  type Categoria,
} from "@/lib/core/categoria";
import { celdasDe, claveDePedida, type MedidaPedida, type RespuestaDatos } from "@/lib/core/datos";
import { heredado, OBSERVADO, esHeredado } from "@/lib/core/procedencia";
import { agregaHaciaArriba, heredarHaciaAbajo } from "@/lib/core/agregacion";
import type { Celda, Fila } from "@/lib/core/fila";
import { evaluateQuery } from "@/lib/query/evaluateQuery";
import type { QueryDef, QueryNode } from "@/lib/store/types";
import { comparar, formatCompareResult } from "@/lib/core/compare";
import { proyectarAmbito } from "@/lib/core/projection";
import { filasACsv } from "@/lib/core/tabla";
import { filas as filasExport, construirGeoJsonVista } from "@/lib/export/vista";
import { claveClases } from "@/lib/core/clasesDato";
import { coloresDeLente, medidaCategoricaDeLente, pintaColoresDeLente } from "@/lib/core/lens";
import { reglaDeAgregacion } from "@/lib/core/metrics";
import { TOKENS_POR_DEFECTO } from "@/lib/map/tokensMapa";

// ─── La medida sintética ─────────────────────────────────────────────────────

const KIND = "categoria_sintetica";
const RANURA = "sint:cat";
const M = { kind: KIND } as unknown as QueryMetric;

const ROJO: Categoria = { valor: "r", etiqueta: "Rojos", sigla: "R", color: "#c0392b" };
const AZUL: Categoria = { valor: "a", etiqueta: "Azules", color: "#2471a3", grupo: "frio" };
const VERDE: Categoria = { valor: "v", etiqueta: "Verdes", sigla: "V", color: "#1e8449", grupo: "frio" };
const DICC = [ROJO, AZUL, VERDE] as const;

const DESCRIPTOR = {
  kind: KIND,
  dominio: null,
  tipo: "categoria",
  agregacion: "heredar",
  pintado: "coropleta",
  ofrecidaEn: new Set(["dato", "tabla", "consulta"]),
  param: "none",
  label: () => "Categoría sintética",
  optionLabel: () => "Categoría sintética",
  aTexto: () => KIND,
  deTexto: (resto: string | null) => (resto === null ? M : undefined),
  validar: () => M,
  crear: () => M,
  leer: (f: Fila) => f.valores?.[RANURA]?.v ?? null,
  ranura: () => RANURA,
  categorias: () => DICC,
} as unknown as DescriptorMedida;

// Una lente que pinta la medida sin `colores` ni `clases`: la pinta el camino general.
const LENTE_KIND = "lente_categoria_sintetica";
const LENTE = { kind: LENTE_KIND } as unknown as Lens;
const DESCRIPTOR_LENTE = {
  kind: LENTE_KIND,
  dominio: null,
  codifica: KIND,
  claveRotulo: "nucleo.lens.politico.label",
  opciones: [LENTE],
  aTexto: () => LENTE_KIND,
  deTexto: () => LENTE,
  validar: () => LENTE,
  modoMapa: () => ({ kind: "simulado" }),
  valor: () => M,
  admiteCartografia: () => true,
} as unknown as DescriptorLente;

let previo: ReturnType<typeof catalogo>;
beforeAll(() => {
  previo = catalogo();
  instalarCatalogo(crearCatalogo([...MEDIDAS_NUCLEO, DESCRIPTOR], { lentes: [...LENTES_NUCLEO, DESCRIPTOR_LENTE] }));
});
afterAll(() => instalarCatalogo(previo));

const celda = (c: Categoria | null, valor?: string, origen = OBSERVADO): Celda => ({
  v: c?.valor ?? valor ?? null,
  ...(c ? { categoria: c } : {}),
  origen,
});
const fila = (clave: string, c: Celda | null): Fila => ({
  id: 0,
  clave,
  nombre: `U ${clave}`,
  ...(c ? { valores: { [RANURA]: c } } : {}),
});

// Una comunidad roja con dos provincias: una azul propia y otra que hereda el rojo; otra
// comunidad sin valor y su provincia sin valor; y una provincia con un valor fuera del diccionario.
const FILAS: Fila[] = [
  fila("p1", celda(AZUL)),
  fila("p2", celda(ROJO, undefined, heredado("c1"))),
  fila("p3", celda(null, "x")),
  fila("p4", celda(ROJO)),
  fila("p5", null),
];

// ─── Contrato de datos ───────────────────────────────────────────────────────

const PEDIDA: MedidaPedida = { indicador: "sintetica" };
const PERMISIVA = { redistribuible: true, derivable: true, comercial: true, copyleft: false, clasificacion: "evidencia" } as const;
const respuesta = (v: number[]): RespuestaDatos => ({
  v: 1,
  periodos: [{ periodo: "2020", fecha: "2020-01-01", anio: 2020, frecuencia: "anual" }],
  ubicaciones: [
    { clave: "id:1", entidad: 1, codigo: "C1", nivel: "comunidad" },
    { clave: "id:2", entidad: 2, codigo: "P1", nivel: "provincia" },
    { clave: "id:3", entidad: 3, codigo: "P2", nivel: "provincia" },
  ],
  series: [
    {
      medida: 0, serie: 1, sourceId: "sint_v1", dataset: "sint", nombre: null, vintage: null, unidad: null,
      licencia: PERMISIVA, atribucion: null, categorias: DICC,
    },
  ],
  medidas: [{ clave: claveDePedida(PEDIDA), pedida: PEDIDA, indicador: "sintetica", dimensiones: {}, estado: "ok", porNivel: {} }],
  filas: { s: [0, 0, 0], p: [0, 0, 0], v, o: { 2: heredado("id:1") } },
});

describe("medida categórica: el contrato de datos", () => {
  it("celdasDe entrega el valor de la categoría (no el índice), la categoría y lo heredado con `de`", () => {
    // Por la red: las claves de `o` llegan como texto.
    const c = celdasDe(JSON.parse(JSON.stringify(respuesta([0, 1, 0]))) as RespuestaDatos).get(claveDePedida(PEDIDA))!;
    expect(c.get("id:1")?.get("2020")).toMatchObject({ v: "r", categoria: ROJO, origen: OBSERVADO });
    expect(c.get("id:2")?.get("2020")).toMatchObject({ v: "a", categoria: AZUL });
    const h = c.get("id:3")?.get("2020");
    expect(h).toMatchObject({ v: "r", categoria: ROJO, origen: { tipo: "heredado", de: "id:1" } });
    expect(categoriaDe(DICC, 2)).toBeNull();
  });

  it("un índice fuera del diccionario, o no entero, es una respuesta mal formada", () => {
    expect(() => celdasDe(respuesta([0, 3, 0]))).toThrow(/categoría/);
    expect(() => celdasDe(respuesta([0, 0.5, 0]))).toThrow(/categoría/);
  });

  it("la medida es categórica; no se clasifica en tramos y su regla es heredar", () => {
    expect(esMedidaCategorica(M)).toBe(true);
    expect(esMedidaCategorica({ kind: "indicador", codigo: "pib" } as QueryMetric)).toBe(false);
    expect(claveClases(M)).toBeNull();
    expect(agregaHaciaArriba("heredar")).toBe(false);
    expect(agregaHaciaArriba("no_agregable")).toBe(false);
    expect(agregaHaciaArriba("suma")).toBe(true);
    expect(reglaDeAgregacion(M, "es")).toMatch(/toma el de la que la contiene/);
  });
});

describe("medida categórica: la regla heredar hacia abajo", () => {
  const padres: Record<string, string> = { m1: "p1", m2: "p1", p1: "c1", m3: "p9", c1: "pais" };
  const propias = new Map<string, Celda>([
    ["c1", celda(ROJO)],
    ["m1", celda(AZUL)],
  ]);
  const r = heredarHaciaAbajo(["c1", "p1", "m1", "m2", "m3"], (k) => propias.get(k), (k) => padres[k]);

  it("lo propio se queda tal cual; lo que falta toma el del más cercano que lo tiene, con su clave", () => {
    expect(r.get("c1")).toBe(propias.get("c1"));
    expect(r.get("m1")).toBe(propias.get("m1"));
    expect(r.get("p1")).toMatchObject({ v: "r", categoria: ROJO, origen: { tipo: "heredado", de: "c1" } });
    // m2 sube dos escalones: hereda de c1 (quien lo tiene propio), no de p1.
    expect(r.get("m2")).toMatchObject({ v: "r", origen: { tipo: "heredado", de: "c1" } });
    expect(r.has("m3")).toBe(false);
  });

  it("un ciclo en la jerarquía no cuelga", () => {
    const ciclo = heredarHaciaAbajo(["a"], () => null, (k) => (k === "a" ? "b" : "a"));
    expect(ciclo.size).toBe(0);
  });
});

// ─── El mapa y la leyenda ────────────────────────────────────────────────────

describe("medida categórica: color, marca de lo heredado y leyenda", () => {
  it("cada unidad con el color de su categoría, el tinte si la hereda, gris si no la hay; sin valor no entra", () => {
    expect(coloresCategoricos(FILAS, M)).toEqual([
      { clave: "p1", color: AZUL.color },
      { clave: "p2", color: rellenoDeHeredado(ROJO.color) },
      { clave: "p3", color: COLOR_SIN_CATEGORIA },
      { clave: "p4", color: ROJO.color },
    ]);
    expect(rellenoDeHeredado(ROJO.color)).not.toBe(ROJO.color);
  });

  it("la marca de lo heredado es la neutra que pinta el mapa (contorno oscurecido)", () => {
    expect(marcaHeredados(FILAS, M)).toEqual({
      tipo: "heredado",
      codigos: ["p2"],
      bordes: [{ clave: "p2", color: bordeDeHeredado(ROJO.color) }],
    });
  });

  it("la leyenda: recuento, orden estable (más unidades; a igualdad, el del diccionario), sin categoría, sin dato y heredadas", () => {
    const l = leyendaCategorica(FILAS, M);
    expect(l.entradas.map((e) => [e.valor, e.rotulo, e.n, e.heredadas])).toEqual([
      ["r", "R", 2, 1],
      ["a", "Azules", 1, 0],
    ]);
    expect(l).toMatchObject({ sinCategoria: 1, sinDato: 1, heredadas: 1 });
    // Empate: manda el orden del diccionario, no el de llegada.
    const empate = leyendaCategorica([fila("x", celda(VERDE)), fila("y", celda(AZUL))], M);
    expect(empate.entradas.map((e) => e.valor)).toEqual(["a", "v"]);
  });

  it("una lente que pinta la medida categórica va por el camino general de color", () => {
    expect(medidaCategoricaDeLente(LENTE)).toEqual(M);
    expect(pintaColoresDeLente(LENTE)).toBe(true);
    const tema = TOKENS_POR_DEFECTO.claro;
    expect(coloresDeLente(LENTE, FILAS, { fuera: tema.fuera, seq: tema.seq })).toEqual(
      coloresCategoricos(FILAS, M),
    );
    expect(medidaCategoricaDeLente({ kind: "politico" } as Lens)).toBeNull();
  });

  it("sin celda con categoría, la del diccionario del descriptor", () => {
    const sinCat = fila("q", { v: "v", origen: OBSERVADO });
    expect(categoriaEn(sinCat, M)).toEqual({ valor: "v", categoria: VERDE, heredadoDe: null });
    expect(categoriaEn(FILAS[1]!, M)?.heredadoDe).toBe("c1");
    expect(esHeredado(FILAS[1]!.valores![RANURA]!.origen)).toBe(true);
  });
});

// ─── Filtro y comparación ────────────────────────────────────────────────────

describe("medida categórica: filtro y comparación", () => {
  const consulta = (root: QueryNode): QueryDef =>
    ({ id: "q", label: "q", highlightColor: "#000", mode: "match", gradientMetric: null, root }) as unknown as QueryDef;
  const hoja = (operator: "eq" | "neq" | "en", value: string | readonly string[]): QueryNode => ({
    kind: "leaf",
    condition: { metric: M, operator, value },
  });
  const claves = (q: QueryDef) => evaluateQuery(FILAS, q).map((f) => f.clave);

  it("`en`: pertenece al conjunto, por el valor (no la etiqueta); sin valor no cumple", () => {
    expect(claves(consulta(hoja("en", ["r", "a"])))).toEqual(["p1", "p2", "p4"]);
    expect(claves(consulta(hoja("en", ["Rojos"])))).toEqual([]);
    expect(claves(consulta(hoja("en", [])))).toEqual([]);
    expect(claves(consulta(hoja("en", "x")))).toEqual(["p3"]);
  });

  it("`es` / `no es` valen para una celda categórica; un conjunto solo casa con `en`", () => {
    expect(claves(consulta(hoja("eq", "r")))).toEqual(["p2", "p4"]);
    expect(claves(consulta(hoja("neq", "r")))).toEqual(["p1", "p3"]);
    expect(claves(consulta(hoja("eq", ["r"])))).toEqual([]);
    expect(claves(consulta({ kind: "not", child: hoja("en", ["r"]) }))).toEqual(["p1", "p3", "p5"]);
  });

  it("comparación: cambió / igual, nunca una resta; con etiquetas para decirlo", () => {
    expect(comparar("r", "a", "categoria")).toMatchObject({ modo: "flip", flip: true, diff: null });
    expect(comparar("r", "r", "categoria", "delta")).toMatchObject({ modo: "flip", flip: false });
    expect(comparar(null, "r", "categoria").flip).toBeNull();
    const r = compararCategorias(categoriaEn(FILAS[0]!, M), categoriaEn(FILAS[3]!, M));
    expect(formatCompareResult(r, "categoria", undefined, "es")).toBe("Azules → Rojos");
    // Lo heredado y lo propio con la misma categoría son iguales.
    expect(compararCategorias(categoriaEn(FILAS[1]!, M), categoriaEn(FILAS[3]!, M)).flip).toBe(false);
    expect(compararCategorias(categoriaEn(FILAS[0]!, M), null).flip).toBeNull();
  });
});

// ─── Tabla y exportación ─────────────────────────────────────────────────────

describe("medida categórica: Tabla y exportación con la etiqueta", () => {
  const pib = { kind: "indicador", codigo: "pib" } as QueryMetric;

  it("la proyección lleva la categoría de cada valor, alineada; sin categóricas, no lleva nada", () => {
    const rows = proyectarAmbito(FILAS, [pib, M], { registry: new Map() });
    expect(rows[0]!.valores).toEqual([null, "a"]);
    expect(rows[0]!.categorias).toEqual([null, AZUL]);
    expect(rows[2]!.categorias).toEqual([null, null]);
    expect(proyectarAmbito(FILAS, [pib], { registry: new Map() })[0]).not.toHaveProperty("categorias");
  });

  it("el CSV de la Tabla sale con la etiqueta, nunca con el valor interno", () => {
    const rows = proyectarAmbito(FILAS, [M], { registry: new Map() });
    const csv = filasACsv(["Categoría"], rows, "es");
    expect(csv.rows).toEqual([["U p1", "Azules"], ["U p2", "Rojos"], ["U p3", "x"], ["U p4", "Rojos"], ["U p5", ""]]);
  });

  it("la exportación de la vista (CSV y GeoJSON) lleva la etiqueta; la comparación, las etiquetas", () => {
    const vista = { items: FILAS, metrica: M, etiquetaValor: "valor", nivel: "provincia", creditos: [] };
    expect(filasExport(vista).map((f) => f.valor)).toEqual(["Azules", "Rojos", "x", "Rojos", null]);
    const geo = construirGeoJsonVista({
      ...vista,
      geom: { type: "FeatureCollection", features: [{ type: "Feature", properties: { clave: "p1" }, geometry: null }] },
    });
    expect(geo!.features[0]!.properties).toMatchObject({ valor: "Azules" });
    const conB = filasExport({
      ...vista,
      comparacion: { eje: "tiempo", itemsB: [fila("p1", celda(ROJO)), fila("p4", celda(ROJO))], etiquetaA: "A", etiquetaB: "B", tipo: "categoria" },
    });
    expect(conB.slice(0, 1).map((f) => [f.valor, f.valorB, f.delta])).toEqual([["Azules", "Rojos", "Azules → Rojos"]]);
    expect(conB[3]!.delta).toBe("igual");
  });
});
