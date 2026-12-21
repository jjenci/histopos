import { describe, expect, it } from "vitest";
import {
  anadirFuente,
  combinarFuentes,
  conEdicion,
  conFuentes,
  estadoFuente,
  etiquetaFuentes,
  expresionesDeFilas,
  fuenteDeSourceId,
  fuentesCombinables,
  fuentesDe,
  fuentesActivas,
  idFuente,
  MAX_FUENTES,
  moverFuente,
  normalizarFuentes,
  patronDe,
  quitarFuente,
  tramasDeItems,
  FUENTE_MIXTA,
  type EntradaFuente,
} from "@/lib/core/fuentes";
import { reconstruido } from "@/lib/core/procedencia";
import { claveEfectiva } from "@/lib/core/claveIndicador";
import type { DatoActivo } from "@/lib/store/types";
import { DATO_INICIAL } from "@/lib/core/datoActivo";
import type { IndicadorCobertura, IndicadorDisponible, IndicadorFuente } from "@/lib/types";
import {
  agruparRespuestas,
  enriquecerConIndicadores,
  ErrorHttp,
  reintentarIndicador,
} from "@/lib/query/useIndicadorData";
import { combinarDatos, primariaEfectiva } from "@/lib/query/useDatoCombinado";
import { motivoSinDato, sustituidaPorOtra } from "@/lib/core/fuentes";
import type { ResolucionFuente } from "@/lib/core/resolucionFuente";
import { entradaDeRespuesta, reqsDeFuentes, type ResultadoFuente } from "@/lib/query/useFuentesExtra";
import { sinIndicadores } from "@/lib/query/useItemsB";
import type { FlagsLicencia } from "@/lib/core/licencias";
import type { ResultadoAmbito } from "@/lib/dominios/electoral/tipos";
import { columnas, conColumnas } from "@/lib/__tests__/_columnas";
import { conBloque } from "@/lib/__tests__/_bloque";

const ind = (codigo: string): DatoActivo => ({ ...DATO_INICIAL, metrica: { kind: "indicador", codigo } });

const entrada = (id: string, valores: Record<string, number>, rec: string[] = []): EntradaFuente => ({
  id,
  valores: new Map(Object.entries(valores)),
  procedencia: new Map(
    rec.map((c) => [c, reconstruido({ nivelOrigen: "municipio", nHijos: 1, nHijosTotal: 2 })]),
  ),
});

describe("core/fuentes · lista", () => {
  it("sin extras, la lista es la primaria explícita o nada", () => {
    expect(fuentesDe(ind("poblacion"))).toEqual([]);
    expect(fuentesDe({ ...ind("poblacion"), dataset: "eurostat" })).toEqual([{ dataset: "eurostat" }]);
    expect(
      fuentesDe({ ...ind("poblacion"), dataset: "weo", vintage: { modo: "fijado", sourceId: "weo_2025_10" } }),
    ).toEqual([{ dataset: "weo", sourceId: "weo_2025_10" }]);
  });

  it("idFuente: la edición si está fijada, si no el dataset", () => {
    expect(idFuente({ dataset: "weo" })).toBe("weo");
    expect(idFuente({ dataset: "weo", sourceId: "weo_2025_10" })).toBe("weo_2025_10");
    expect(idFuente({ dataset: null, sourceId: "suelta" })).toBe("suelta");
  });

  it("conFuentes: la cabeza va a dataset/vintage y el resto a fuentesExtra", () => {
    const d = conFuentes(ind("poblacion"), [{ dataset: "eurostat" }, { dataset: "ine" }]);
    expect(d.dataset).toBe("eurostat");
    expect(d.vintage).toEqual({ modo: "vigente" });
    expect(d.fuentesExtra).toEqual([{ dataset: "ine" }]);
    // Reordenar a la posición 0 intercambia con la primaria.
    const r = moverFuente(d, "ine", -1);
    expect(r.dataset).toBe("ine");
    expect(r.fuentesExtra).toEqual([{ dataset: "eurostat" }]);
  });

  it("con una sola fuente no queda clave fuentesExtra (serializa como hoy)", () => {
    const d = quitarFuente(conFuentes(ind("poblacion"), [{ dataset: "eurostat" }, { dataset: "ine" }]), "ine");
    expect(d.dataset).toBe("eurostat");
    expect("fuentesExtra" in d).toBe(false);
  });

  it("quitar la primaria asciende a la siguiente", () => {
    const d = quitarFuente(conFuentes(ind("poblacion"), [{ dataset: "eurostat" }, { dataset: "ine" }]), "eurostat");
    expect(d.dataset).toBe("ine");
    expect("fuentesExtra" in d).toBe(false);
  });

  it("añadir con la primaria automática la materializa con la resuelta", () => {
    const base = ind("poblacion");
    expect(anadirFuente(base, { dataset: "ine" }, null)).toBe(base);
    const d = anadirFuente(base, { dataset: "ine" }, { dataset: "eurostat" });
    expect(fuentesDe(d)).toEqual([{ dataset: "eurostat" }, { dataset: "ine" }]);
  });

  it("deduplica y recorta al tope", () => {
    const lista = ["a", "b", "a", "c", "d", "e"].map((x) => ({ dataset: x }));
    const n = normalizarFuentes([...lista, { dataset: null }, "basura", null]);
    expect(n.map(idFuente)).toEqual(["a", "b", "c", "d"]);
    expect(n).toHaveLength(MAX_FUENTES);
    const lleno = conFuentes(ind("x"), n);
    expect(anadirFuente(lleno, { dataset: "z" }, null)).toBe(lleno);
  });

  it("conEdicion fija o suelta la edición de una fuente", () => {
    const d = conFuentes(ind("pib"), [{ dataset: "eurostat" }, { dataset: "weo" }]);
    const f = conEdicion(d, "weo", "weo_2025_10");
    expect(f.fuentesExtra).toEqual([{ dataset: "weo", sourceId: "weo_2025_10" }]);
    expect(conEdicion(f, "weo_2025_10", null).fuentesExtra).toEqual([{ dataset: "weo" }]);
  });

  it("tramas por posición: la primaria lisa, nunca la diagonal", () => {
    expect([0, 1, 2, 3, 4].map(patronDe)).toEqual([null, "puntos", "horizontal", "cruz", null]);
  });

  it("etiqueta legible", () => {
    expect(etiquetaFuentes(["Eurostat", "INE"])).toBe("Eurostat + INE");
  });
});

describe("core/fuentes · combinarFuentes", () => {
  it("cada territorio toma la primera fuente que lo cubre", () => {
    const c = combinarFuentes([entrada("eurostat", { "28": 7, "08": 5 }), entrada("ine", { "28": 7.1, "51": 0.08 })]);
    expect(Object.fromEntries(c.valores)).toEqual({ "28": 7, "08": 5, "51": 0.08 });
    expect(Object.fromEntries(c.fuente)).toEqual({ "28": "eurostat", "08": "eurostat", "51": "ine" });
    expect(c.recuento).toEqual({ eurostat: 2, ine: 1 });
  });

  it("una observación de otra fuente gana a una reconstrucción de la primera", () => {
    const c = combinarFuentes([
      entrada("eurostat", { "28": 7, "51": 0.09 }, ["51"]),
      entrada("ine", { "51": 0.08 }),
    ]);
    expect(c.valores.get("51")).toBe(0.08);
    expect(c.fuente.get("51")).toBe("ine");
    expect(c.procedencia.has("51")).toBe(false);
  });

  it("si solo hay reconstrucciones, manda la prioridad y se conserva la procedencia", () => {
    const c = combinarFuentes([entrada("a", { x: 1 }, ["x"]), entrada("b", { x: 2 }, ["x"])]);
    expect(c.fuente.get("x")).toBe("a");
    expect(c.procedencia.get("x")?.tipo).toBe("reconstruido");
  });

  it("una fuente bloqueada o vacía no aporta y cuenta 0", () => {
    const c = combinarFuentes([entrada("a", {}), entrada("b", { x: 2 })]);
    expect(c.recuento).toEqual({ a: 0, b: 1 });
    expect(c.fuente.get("x")).toBe("b");
  });

  it("alternativas solo donde publican dos o más", () => {
    const c = combinarFuentes([entrada("a", { x: 1, y: 3 }), entrada("b", { x: 2 })]);
    expect(Object.fromEntries(c.alternativas)).toEqual({ x: { a: 1, b: 2 } });
  });
});

describe("core/fuentes · estado", () => {
  it("451 es bloqueada; vacía con variante es «no publica este recorte»", () => {
    expect(estadoFuente({ cargando: false, status: 451, error: true })).toBe("bloqueada");
    expect(estadoFuente({ cargando: false, error: true, status: 500 })).toBe("error");
    expect(estadoFuente({ cargando: true })).toBe("cargando");
    expect(estadoFuente({ cargando: false, n: 0 })).toBe("sin_dato");
    expect(estadoFuente({ cargando: false, n: 0, conVariante: true })).toBe("sin_recorte");
    expect(estadoFuente({ cargando: false, n: 3 })).toBe("ok");
  });
});

// ── Catálogo ─────────────────────────────────────────────────────────────────

const fuente = (p: Partial<IndicadorFuente> & { sourceId: string }): IndicadorFuente => ({
  nombre: p.sourceId, niveles: ["provincia"], unidad: "personas", dataset: null, datasetNombre: null,
  vintage: null, vintageEstado: "vigente", vigenteDesde: null, licencia: null, ...p,
});

const TOTAL = { normalizacion: "total" };
const URBANA = { normalizacion: "pct_de_poblacion", zona: "urbana" };
const cJSON = (d: Record<string, string>) => JSON.stringify(d, Object.keys(d).sort());
const celda = (
  sourceId: string, dataset: string, nivel: string, dims: Record<string, string>, rangos: [number, number][],
): IndicadorCobertura => ({
  sourceId, dataset, estado: "vigente", nivel, variante: "{}", expresion: cJSON(dims), rangos, orden: 0,
});

// Expresión, nivel y años: la cobertura (migración 106). Unidad: `expresiones`.
const poblacion: IndicadorDisponible = {
  codigo: "poblacion", nombre: "Población", unidad: "personas", variantes: [],
  expresiones: [
    { clave: cJSON(TOTAL), label: "Total", dimensiones: TOTAL, unidad: "personas", niveles: [] },
    { clave: cJSON(URBANA), label: "% urbana", dimensiones: URBANA, unidad: "%", niveles: [] },
  ],
  expresionDefecto: { normalizacion: "total", grupo_edad: null, zona: null },
  fuentes: [
    fuente({
      sourceId: "eurostat_demo", dataset: "eurostat", datasetNombre: "Eurostat",
      expresiones: [{ clave: "poblacion", unidad: "personas" }], niveles: ["provincia", "pais"],
    }),
    fuente({
      sourceId: "ine_padron", dataset: "ine", datasetNombre: "INE",
      expresiones: [{ clave: "poblacion", unidad: "personas" }],
    }),
    fuente({
      sourceId: "weo_2026_04", dataset: "weo", datasetNombre: "FMI WEO", niveles: ["pais"],
      expresiones: [{ clave: "poblacion", unidad: "millones de personas" }],
    }),
    fuente({
      sourceId: "wdi", dataset: "wdi", datasetNombre: "Banco Mundial", niveles: ["pais"],
      expresiones: [{ clave: claveEfectiva("poblacion", URBANA), unidad: "%" }],
    }),
    // Sin unidad declarada en ninguna parte, misma expresión que la primaria.
    fuente({ sourceId: "maddison", dataset: "maddison", datasetNombre: "Maddison", niveles: ["pais"], unidad: null }),
  ],
  cobertura: [
    celda("eurostat_demo", "eurostat", "provincia", TOTAL, [[2000, 2025]]),
    celda("eurostat_demo", "eurostat", "pais", TOTAL, [[1960, 2025]]),
    celda("ine_padron", "ine", "provincia", TOTAL, [[1996, 2021]]),
    celda("weo_2026_04", "weo", "pais", TOTAL, [[1980, 2030]]),
    celda("wdi", "wdi", "pais", URBANA, [[1960, 2024]]),
    celda("maddison", "maddison", "pais", TOTAL, [[1, 2022]]),
  ],
};

describe("core/fuentes · fuentesCombinables (cobertura del catálogo)", () => {
  const motivos = (ops: { nombre: string; motivo?: string }[]) =>
    Object.fromEntries(ops.map((o) => [o.nombre, o.motivo ?? "ok"]));

  it("misma expresión y nivel: combinable; otro nivel: con motivo", () => {
    expect(motivos(fuentesCombinables(poblacion, null, "provincia", { dataset: "eurostat" }))).toEqual({
      INE: "ok",
      "FMI WEO": "no cubre el nivel «provincia»",
      "Banco Mundial": "no cubre el nivel «provincia»",
      Maddison: "no cubre el nivel «provincia»",
    });
  });

  it("una fuente sin dato en el año que se mira no se ofrece, y se dice", () => {
    const ops = fuentesCombinables(poblacion, null, "provincia", { dataset: "eurostat" }, [], 2023);
    expect(ops.find((o) => o.nombre === "INE")!.motivo).toBe("sin dato en 2023");
    const ok = fuentesCombinables(poblacion, null, "provincia", { dataset: "eurostat" }, [], 2021);
    expect(ok.find((o) => o.nombre === "INE")!.motivo).toBeUndefined();
  });

  it("la unidad de la expresión debe ser la de la primaria", () => {
    const weo = fuentesCombinables(poblacion, null, "pais", { dataset: "eurostat" }).find((o) => o.nombre === "FMI WEO")!;
    expect(weo.motivo).toBe("publica en millones de personas, no en personas");
  });

  it("una unidad sin declarar no bloquea si la expresión es la misma", () => {
    const ops = fuentesCombinables(poblacion, null, "pais", { dataset: "eurostat" });
    expect(ops.find((o) => o.nombre === "Maddison")!.motivo).toBeUndefined();
  });

  it("otra expresión no es combinable", () => {
    const ops = fuentesCombinables(poblacion, null, "pais", { dataset: "eurostat" });
    expect(ops.find((o) => o.nombre === "Banco Mundial")!.motivo).toBe("no publica esta expresión a este nivel");
  });

  it("sin cobertura (catálogo anterior a la 106) se cae a los niveles de la edición", () => {
    const vieja = { ...poblacion, cobertura: [] };
    expect(motivos(fuentesCombinables(vieja, null, "provincia", { dataset: "eurostat" }, [], 2023)).INE).toBe("ok");
  });

  it("las ya elegidas y el tope llevan motivo", () => {
    const ya = fuentesCombinables(poblacion, null, "provincia", { dataset: "eurostat" }, [
      { dataset: "eurostat" }, { dataset: "ine" },
    ]);
    expect(ya.find((o) => o.nombre === "INE")!.motivo).toBe("ya está en la lista");
    const lleno = fuentesCombinables(poblacion, null, "provincia", { dataset: "eurostat" },
      ["eurostat", "a", "b", "c"].map((d) => ({ dataset: d })));
    expect(lleno.find((o) => o.nombre === "INE")!.motivo).toBe(`máximo ${MAX_FUENTES} fuentes`);
  });

  it("sin primaria resuelta no se puede comparar la unidad", () => {
    const ops = fuentesCombinables(poblacion, null, "provincia", null);
    expect(ops.find((o) => o.nombre === "INE")!.motivo).toBe("esperando a la fuente principal");
  });

  it("traduce la fuente resuelta por el servidor a su dataset", () => {
    expect(fuenteDeSourceId(poblacion.fuentes, "ine_padron")).toEqual({ dataset: "ine" });
    expect(fuenteDeSourceId(poblacion.fuentes, "suelta")).toEqual({ dataset: null, sourceId: "suelta" });
    expect(fuenteDeSourceId(poblacion.fuentes, null)).toBeNull();
  });
});

describe("core/fuentes · expresionesDeFilas", () => {
  it("la clave es la clave efectiva del cliente, y funde la expresión por defecto", () => {
    const dimsPc = { normalizacion: "per_capita", moneda: "USD" };
    const ex = expresionesDeFilas("poblacion", [
      { dimensiones: {}, unidades: ["personas"] },
      { dimensiones: { normalizacion: "total" }, unidades: ["personas"] },
      { dimensiones: dimsPc, unidades: ["a", "b"] },
    ]);
    expect(ex).toEqual([
      { clave: "poblacion", unidad: "personas" },
      { clave: claveEfectiva("poblacion", dimsPc), unidad: null },
    ]);
    // La cadena exacta que compara el cliente: el orden de las dimensiones no cuenta.
    expect(ex[1].clave).toBe(claveEfectiva("poblacion", { moneda: "USD", normalizacion: "per_capita" }));
  });
});

// ── Fontanería: de las respuestas a los items ────────────────────────────────

const permisiva: FlagsLicencia = {
  redistribuible: true, derivable: true, comercial: true, copyleft: false, clasificacion: "evidencia",
};
const noDerivable: FlagsLicencia = { ...permisiva, derivable: false };

const item = (clave: string): ResultadoAmbito => (conBloque({
  id: 0, clave, nombre: clave, ganador: null, partidos: [], participacion: null,
}));

const extra = (id: string, items: { clave: string; valor: number }[], lic: FlagsLicencia | null = permisiva): ResultadoFuente => ({
  id, fuente: { dataset: id }, periodo: "2021", estado: "ok",
  entrada: entradaDeRespuesta(id, { items, licencia: lic ? { ...lic, fuente: `${id}_src` } : null }),
});

describe("fuentes · de las respuestas a los items", () => {
  const datos = agruparRespuestas(
    [{ codigo: "poblacion", periodo: "2021", dataset: "eurostat" }],
    [{ items: [{ clave: "28", valor: 7 }, { clave: "08", valor: 5 }], licencia: { ...permisiva, fuente: "eurostat_demo" } }],
  );

  it("agruparRespuestas recuerda la fuente a la que resolvió el servidor", () => {
    expect(datos.fuenteResueltaByCodigo?.get("poblacion")).toBe("eurostat_demo");
  });

  it("combinarDatos sustituye la clave por la combinación y marca cada territorio", () => {
    const { datos: d, recuento } = combinarDatos(datos, "poblacion", "eurostat", [
      extra("ine", [{ clave: "28", valor: 7.1 }, { clave: "51", valor: 0.08 }], noDerivable),
    ]);
    expect(recuento).toEqual({ eurostat: 2, ine: 1 });
    // La licencia de la clave es la combinada de las que aportan: el INE no deja derivar.
    expect(d.licenciasByCodigo.get("poblacion")?.derivable).toBe(false);
    const items = enriquecerConIndicadores(
      [item("28"), item("51"), item("AGG:ccaa:08")], d.byCodigo, undefined, d.procedenciaByCodigo,
      d.licenciasByCodigo, d.periodoByCodigo, d.fuentesByCodigo,
    );
    expect(columnas(items[0]).indicadoresFuente).toEqual({ poblacion: "eurostat" });
    expect(columnas(items[0]).indicadoresPorFuente).toEqual({ poblacion: { eurostat: 7, ine: 7.1 } });
    // La licencia del item es la de SU fuente: Eurostat es permisiva.
    expect(columnas(items[0]).licencias).toBeUndefined();
    expect(columnas(items[1]).indicadores).toEqual({ poblacion: 0.08 });
    expect(columnas(items[1]).indicadoresFuente).toEqual({ poblacion: "ine" });
    expect(columnas(items[1]).licencias?.poblacion?.derivable).toBe(false);
    // Casa por el código oficial, como el valor.
    expect(columnas(items[2]).indicadoresFuente).toEqual({ poblacion: "eurostat" });
  });

  it("si la fuente que aporta es permisiva, la licencia que ya traía el item se va", () => {
    const { datos: d } = combinarDatos(datos, "poblacion", "eurostat", [
      extra("ine", [{ clave: "51", valor: 0.08 }], noDerivable),
    ]);
    const [it] = enriquecerConIndicadores(
      [conColumnas({ ...item("28"), licencias: { poblacion: noDerivable } })], d.byCodigo, undefined,
      d.procedenciaByCodigo, d.licenciasByCodigo, d.periodoByCodigo, d.fuentesByCodigo,
    );
    expect(columnas(it).indicadores?.poblacion).toBe(7);
    expect(columnas(it).indicadoresFuente).toEqual({ poblacion: "eurostat" });
    expect(columnas(it).licencias).toBeUndefined();
  });

  it("una fuente que no aporta no condiciona la licencia", () => {
    const { datos: d } = combinarDatos(datos, "poblacion", "eurostat", [extra("ine", [], noDerivable)]);
    expect(d.licenciasByCodigo.has("poblacion")).toBe(false);
  });

  it("una edición a mano quita la marca de fuente", () => {
    const { datos: d } = combinarDatos(datos, "poblacion", "eurostat", [extra("ine", [{ clave: "28", valor: 7.1 }])]);
    const [it] = enriquecerConIndicadores(
      [item("28")], d.byCodigo, { "28": { poblacion: 9 } }, d.procedenciaByCodigo, d.licenciasByCodigo,
      d.periodoByCodigo, d.fuentesByCodigo,
    );
    expect(columnas(it).indicadores?.poblacion).toBe(9);
    // Antes quedaban las columnas vacías (`{}`); en celdas, ninguna celda lleva fuente.
    expect(columnas(it).indicadoresFuente).toBeUndefined();
    expect(columnas(it).indicadoresPorFuente).toBeUndefined();
  });

  it("sinIndicadores limpia también las marcas de fuente", () => {
    const [it] = sinIndicadores([
      conColumnas({ ...item("28"), indicadores: { p: 1 }, indicadoresFuente: { p: "a" }, indicadoresPorFuente: { p: { a: 1, b: 2 } } }),
    ]);
    expect(it).toEqual(item("28"));
  });

  it("sin fuentes extra, enriquecer no añade marcas (idéntico a hoy)", () => {
    const [it] = enriquecerConIndicadores([item("28")], datos.byCodigo, undefined, datos.procedenciaByCodigo,
      datos.licenciasByCodigo, datos.periodoByCodigo);
    expect(columnas(it)).not.toHaveProperty("indicadoresFuente");
    expect(columnas(it)).not.toHaveProperty("indicadoresPorFuente");
  });

  it("reqsDeFuentes: la petición del dato con otra fuente y el periodo de la primaria", () => {
    const req = { codigo: "poblacion", variante: { Sexo: "Total" }, dataset: "ine" };
    expect(reqsDeFuentes(req, [{ dataset: "eurostat" }], null)).toEqual([]);
    expect(reqsDeFuentes(req, [{ dataset: "eurostat" }, { dataset: "weo", sourceId: "weo_1" }], "2021")).toEqual([
      { id: "eurostat", fuente: { dataset: "eurostat" }, req: { codigo: "poblacion", variante: { Sexo: "Total" }, periodo: "2021", dataset: "eurostat" } },
      { id: "weo_1", fuente: { dataset: "weo", sourceId: "weo_1" }, req: { codigo: "poblacion", variante: { Sexo: "Total" }, periodo: "2021", fuente: "weo_1" } },
    ]);
  });

  it("un 451 no se reintenta; otro fallo sí, hasta tres veces", () => {
    expect(reintentarIndicador(0, new ErrorHttp(451, "/x"))).toBe(false);
    expect(reintentarIndicador(0, new ErrorHttp(500, "/x"))).toBe(true);
    expect(reintentarIndicador(3, new Error("red"))).toBe(false);
  });
});

describe("fuentes · tramas del mapa", () => {
  it("la primaria va lisa; cada otra fuente, con la trama de su posición", () => {
    const items = [
      { clave: "28", indicadoresFuente: { p: "eurostat" } },
      { clave: "51", indicadoresFuente: { p: "ine" } },
      { clave: "52", indicadoresFuente: { p: "wdi" } },
      { clave: "AGG:ccaa:01", indicadoresFuente: { p: FUENTE_MIXTA } },
      { clave: "07" },
    ].map((x) => conColumnas(x));
    expect(tramasDeItems(items, "p", ["eurostat", "ine", "weo", "wdi"])).toEqual([
      { id: "ine", patron: "puntos", codigos: ["51"] },
      { id: "wdi", patron: "cruz", codigos: ["52"] },
    ]);
  });
});

describe("fuentes · contrastando por fuente, la A es la primaria sola", () => {
  const d = conFuentes(ind("poblacion"), [{ dataset: "eurostat" }, { dataset: "ine" }]);
  it("con el eje fuente solo cuenta la primaria; con otro eje, todas", () => {
    expect(fuentesActivas(d, { eje: "fuente" })).toEqual([{ dataset: "eurostat" }]);
    expect(fuentesActivas(d, { eje: "tiempo" })).toHaveLength(2);
    expect(fuentesActivas(d, null)).toHaveLength(2);
  });
});

describe("fuentes · la sustitución del servidor (preferencia + año)", () => {
  const f = (dataset: string, sourceId = `${dataset}_1`) => ({ sourceId, dataset, nombre: dataset, vintage: null, servible: true });
  const res = (pref: string, usada: string | null, motivo: "no_cubre_anio" | "no_cubre_nivel" = "no_cubre_anio"): ResolucionFuente => ({
    anio: 2023,
    usada: usada ? f(usada) : null,
    preferida: f(pref),
    explicita: true,
    sustitucion: usada && usada !== pref ? { de: f(pref), motivo } : null,
    alternativas: [],
    sinDato: !usada,
  });

  it("otra edición del mismo dataset sigue siendo esa fuente; otro dataset no", () => {
    expect(sustituidaPorOtra(res("ine", "ine"))).toBe(false);
    expect(sustituidaPorOtra({ ...res("ine", "ine"), usada: f("ine", "ine_2"), preferida: f("ine", "ine_1") })).toBe(false);
    expect(sustituidaPorOtra(res("ine", "eurostat"))).toBe(true);
    expect(sustituidaPorOtra(null)).toBe(false);
  });

  it("el motivo se dice como lo dice la leyenda", () => {
    expect(motivoSinDato(res("ine", "eurostat"))).toBe("no cubre 2023");
    expect(motivoSinDato(res("ine", "eurostat", "no_cubre_nivel"))).toBe("no publica a este nivel");
  });

  it("una extra servida por otra fuente no aporta nada", () => {
    const e = entradaDeRespuesta("ine", { items: [{ clave: "28", valor: 1 }], resolucion: res("ine", "eurostat") });
    expect(e.valores.size).toBe(0);
    const ok = entradaDeRespuesta("ine", { items: [{ clave: "28", valor: 1 }], resolucion: res("ine", "ine") });
    expect(ok.valores.size).toBe(1);
  });

  it("con `entidad=1`, la extra va por la clave de cada entidad, como la primaria (fase 3, C6a)", () => {
    // Las provincias por su clave: Eurostat no publica Ceuta (51) y el INE la completa.
    const ine = entradaDeRespuesta("ine", {
      items: [
        { clave: "28", entidad_id: 283130, valor: 6.75 },
        { clave: "51", entidad_id: 283133, valor: 0.08 },
        // Una fila sin entidad, por su código, como siempre.
        { clave: "XX", valor: 1 },
      ],
    });
    expect([...ine.valores.keys()]).toEqual(["id:283130", "id:283133", "XX"]);
    const c = combinarFuentes([entrada("eurostat", { "id:283130": 6.7 }), ine]);
    expect(c.valores.get("id:283133")).toBe(0.08);
    expect(c.fuente.get("id:283133")).toBe("ine");
    expect(c.fuente.get("id:283130")).toBe("eurostat");
    expect(c.alternativas.get("id:283130")).toEqual({ eurostat: 6.7, ine: 6.75 });
  });

  it("la primaria sustituida se atribuye a la extra de ese dataset, sin contarla dos veces", () => {
    const lista = [{ dataset: "eurostat" }, { dataset: "ine" }];
    const extras = [extra("ine", [{ clave: "28", valor: 1 }])];
    const p = primariaEfectiva(lista, res("eurostat", "ine"), extras);
    expect(p).toEqual({ primariaId: "ine", extras: [], sustituta: "ine" });
    // Sustituida por una fuente que no está en la lista: se queda con su id (se nombra aparte).
    expect(primariaEfectiva(lista, res("eurostat", "wdi"), extras)).toMatchObject({ primariaId: "eurostat", sustituta: "wdi" });
    expect(primariaEfectiva(lista, res("eurostat", "eurostat"), extras)).toMatchObject({ primariaId: "eurostat", sustituta: null });
  });
});
