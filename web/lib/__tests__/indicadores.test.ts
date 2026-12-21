// El motor de agregación (`lib/core/indicadores.ts`) sobre metadatos SINTÉTICOS: precedencia de
// los tres niveles, veto de eje, `peso_hereda`, códigos sin regla y registro sin reglas. Qué
// regla tiene cada indicador del catálogo no se prueba aquí código a código: lo fija fila a
// fila la tabla dorada (`agregacionDorada.test.ts`) con el fixture de la BD.
import { afterEach, describe, it, expect, vi } from "vitest";
import { claveDeRanura } from "@/lib/core/fila";
import {
  indicadorAgg, esPonderado, pesosRequeridos, esAutocompletable, magnitudDe, reglaEfectiva,
} from "@/lib/core/indicadores";
import { META_VACIO, metaDatoDe, registrarMetaDato, type MetaDato } from "@/lib/core/metaDato";
import fixture from "./fixtures/metaDato.json";
import { indicadoresConPeso } from "@/lib/query/evaluateQuery";
import { enriquecerConIndicadores } from "@/lib/query/useIndicadorData";
import type { ResultadoAmbito } from "@/lib/dominios/electoral/tipos";
import { columnas, conColumnas } from "@/lib/__tests__/_columnas";
import { conBloque } from "@/lib/__tests__/_bloque";

// La forma del PIB per cápita (fixture de la BD), para las pruebas de `indicadoresConPeso`.
const PIB_PC = { normalizacion: "per_capita", conversion: "mercado", precios: "corrientes", moneda: "USD" };

describe("query/indicadoresConPeso", () => {
  it("añade el indicador de peso cuando la métrica es intensiva", () => {
    const reqs = indicadoresConPeso([{ kind: "indicador", codigo: "pib", dimensiones: PIB_PC }]);
    const codigos = reqs.map((r) => r.codigo).sort();
    expect(codigos).toEqual(["pib", "poblacion"]);
  });

  it("no duplica el peso si la propia métrica ya es el peso", () => {
    const reqs = indicadoresConPeso([{ kind: "indicador", codigo: "poblacion" }]);
    expect(reqs.map((r) => r.codigo)).toEqual(["poblacion"]);
  });

  it("propaga el periodo al indicador y a su peso (coherencia temporal)", () => {
    const reqs = indicadoresConPeso([{ kind: "indicador", codigo: "pib", dimensiones: PIB_PC }], "2020");
    expect(reqs.every((r) => r.periodo === "2020")).toBe(true);
  });

  it("una métrica electoral no pide indicadores", () => {
    expect(indicadoresConPeso([{ kind: "participacion" }])).toEqual([]);
  });
});

describe("query/enriquecerConIndicadores — emparejamiento de códigos", () => {
  // Desde la fase 3 (C5a) una comunidad se nombra por su entidad (`id:N`) en su vista y, agrupada
  // entre provincias, con su código de agregado (`AGG:ccaa:id:N`); su dato llega por entidad
  // (`entidad=1`), indexado por esa misma clave. Una sola clave por fila (NIV-20, IND-67).
  const items = [
    { clave: "08", nombre: "Barcelona", partidos: [] },
    { clave: "id:283089", nombre: "Cataluña", partidos: [] },
    { clave: "AGG:ccaa:id:283089", nombre: "Cataluña", partidos: [] },
    { clave: "ES", nombre: "España", partidos: [] },
  ] as unknown as ResultadoAmbito[];

  it("empareja por la clave del mapa y, un agregado, por la de su unidad", () => {
    const byCodigo = new Map([
      ["poblacion", new Map([["08", 5_714_730]])],
      ["epa_tasa_paro", new Map([["id:283089", 8.5]])], // publicado por CCAA, por su entidad
    ]);
    const [prov, ccaa, agrupada, esp] = enriquecerConIndicadores(items, byCodigo);
    expect(columnas(prov).indicadores?.poblacion).toBe(5_714_730);
    expect(columnas(ccaa).indicadores?.epa_tasa_paro).toBe(8.5);
    // La comunidad agrupada (`AGG:ccaa:id:283089`) recibe el dato de su entidad.
    expect(columnas(agrupada).indicadores?.epa_tasa_paro).toBe(8.5);
    expect(columnas(esp).indicadores).toBeUndefined();
  });

  it("conserva el valor ya agregado cuando no hay dato directo para esa unidad", () => {
    const conAgregado = [
      conColumnas({ clave: "id:283089", nombre: "Cataluña", partidos: [], indicadores: { poblacion: 7_763_362 } }),
    ] as unknown as ResultadoAmbito[];
    const [ccaa] = enriquecerConIndicadores(conAgregado, new Map([["epa_tasa_paro", new Map([["id:283089", 8.5]])]]));
    expect(columnas(ccaa).indicadores).toEqual({ poblacion: 7_763_362, epa_tasa_paro: 8.5 });
  });
});

describe("query/enriquecerConIndicadores — una comunidad no coge el dato de una provincia", () => {
  // El zoom alejado colapsa las CCAA en un mapa de datos de provincias: «08» es Barcelona y era
  // también el código de Castilla-La Mancha. Con la comunidad por su entidad el choque no existe:
  // no hace falta decir a qué nivel se pidieron los datos (NIV-20).
  const barcelona = new Map([["poblacion", new Map([["08", 5_714_730]])]]);
  const clm = (extra = {}) =>
    [conColumnas({ clave: "AGG:ccaa:id:283093", nombre: "Castilla-La Mancha", partidos: [], ...extra })] as unknown as ResultadoAmbito[];

  it("con datos de provincias, la comunidad agrupada no coge la cifra de Barcelona", () => {
    const [sin] = enriquecerConIndicadores(clm(), barcelona);
    expect(columnas(sin).indicadores?.poblacion).toBeUndefined();
  });

  it("y conserva lo que ya traía sumado de sus provincias", () => {
    const [con] = enriquecerConIndicadores(clm({ indicadores: { poblacion: 2_049_562 } }), barcelona);
    expect(columnas(con).indicadores?.poblacion).toBe(2_049_562);
  });

  it("con datos de CCAA por entidad sí casa: es la suya", () => {
    const [ccaa] = enriquecerConIndicadores(clm(), new Map([["poblacion", new Map([["id:283093", 2_049_562]])]]));
    expect(columnas(ccaa).indicadores?.poblacion).toBe(2_049_562);
  });
});

describe("query/enriquecerConIndicadores — padre ajustado por reasignación", () => {
  const ajustado = () =>
    conColumnas({
      clave: "01", nombre: "Álava", partidos: [],
      indicadores: { poblacion: 900 },
      // Las claves decididas son claves de celda (`claveDeRanura`).
      reasignacion: { entradas: [], salidas: [], claves: ["poblacion", "renta"].map(claveDeRanura) },
    }) as unknown as ResultadoAmbito;
  const byCodigo = new Map([
    ["poblacion", new Map([["01", 1000]])],
    ["renta", new Map([["01", 20]])],
    ["extra", new Map([["01", 7]])],
  ]);

  it("respeta la clave ajustada, no devuelve la QUITADA y completa las nuevas", () => {
    const [out] = enriquecerConIndicadores([ajustado()], byCodigo);
    expect(columnas(out).indicadores!.poblacion).toBe(900);
    expect(columnas(out).indicadores!.renta).toBeUndefined();
    expect(columnas(out).indicadores!.extra).toBe(7);
  });

  it("un override del escenario sigue mandando sobre el ajuste", () => {
    const [out] = enriquecerConIndicadores([ajustado()], byCodigo, { "01": { renta: 99 } });
    expect(columnas(out).indicadores!.renta).toBe(99);
    expect(columnas(out).indicadores!.poblacion).toBe(900);
  });
});


describe("query/enriquecerConIndicadores — procedencia", () => {
  const item = (codigo: string): ResultadoAmbito => (conBloque({
    id: 1, clave: codigo, nombre: codigo,
    ganador: null, partidos: [], participacion: null,
  }));

  it("adjunta la procedencia del valor reconstruido y deja los observados sin marca", () => {
    const byCodigo = new Map([["poblacion", new Map([["08", 10], ["17", 20]])]]);
    const procs = new Map([[
      "poblacion",
      new Map([["17", { tipo: "reconstruido" as const, nivelOrigen: "municipio", nHijos: 3, nHijosTotal: 4 }]]),
    ]]);
    const [a, b] = enriquecerConIndicadores([item("08"), item("17")], byCodigo, undefined, procs);
    expect(columnas(a).indicadoresProcedencia?.poblacion).toEqual({ tipo: "observado" });
    expect(columnas(b).indicadoresProcedencia?.poblacion).toMatchObject({
      tipo: "reconstruido", nivelOrigen: "municipio", nHijos: 3, nHijosTotal: 4,
    });
  });

  it("el dato DIRECTO de BD pisa la marca de reconstruido que traía el agregado", () => {
    // Una CCAA agregada de sus provincias llega marcada; si la BD publica el dato a
    // nivel CCAA (por su entidad, fase 3, C5a), gana el observado — valor Y etiqueta.
    const agregado: ResultadoAmbito = conColumnas({
      ...item("id:283089"),
      indicadores: { epa_tasa_paro: 9.9 },
      indicadoresProcedencia: {
        epa_tasa_paro: { tipo: "reconstruido", nivelOrigen: "provincia", nHijos: 2, nHijosTotal: 2 },
      },
    });
    const byCodigo = new Map([["epa_tasa_paro", new Map([["id:283089", 8.5]])]]);
    const [out] = enriquecerConIndicadores([agregado], byCodigo, undefined, new Map());
    expect(columnas(out).indicadores?.epa_tasa_paro).toBe(8.5);
    expect(columnas(out).indicadoresProcedencia?.epa_tasa_paro).toEqual({ tipo: "observado" });
  });
});


describe("core/indicadores — el motor lee la regla del catálogo", () => {
  const META_BD = metaDatoDe(fixture) as MetaDato;
  afterEach(() => {
    registrarMetaDato(META_BD);
    vi.restoreAllMocks();
  });

  /**
   * Un catálogo inventado, con la forma que serviría `leerMetaDato()`: los nombres no son del
   * catálogo real para que ninguna prueba dependa de él.
   */
  const SINTETICO = metaDatoDe({
    reglasEnBd: true,
    indicadores: {
      cantidad: { magnitud: "extensiva", regla: { agregacion: "suma" } },
      area: { magnitud: "extensiva", regla: { agregacion: "suma" } },
      tasa: { magnitud: "intensiva", regla: { agregacion: "media_ponderada", pesoIndicador: "cantidad" } },
      cuota: {
        magnitud: "intensiva",
        regla: {
          agregacion: "media_ponderada", pesoIndicador: "cantidad",
          pesoDimensiones: { normalizacion: "total" }, pesoHereda: ["frecuencia", "sexo"],
        },
      },
      indice: { magnitud: "indice", regla: { agregacion: "no_agregable" } },
      // Con magnitud y sin regla (una fila a medio dar de alta): no se agrega.
      a_medias: { magnitud: "intensiva" },
    },
    ejes: [
      { eje: "normalizacion", valor: "total", ordenEje: 1, magnitud: "extensiva", regla: { agregacion: "suma" } },
      { eje: "normalizacion", valor: "per_capita", ordenEje: 1, magnitud: "intensiva",
        regla: { agregacion: "media_ponderada", pesoIndicador: "cantidad" } },
      { eje: "zona", valor: "urbana", ordenEje: 3,
        regla: { agregacion: "media_ponderada", pesoIndicador: "area" } },
      { eje: "moneda", valor: "LCU", ordenEje: 5, regla: { agregacion: "no_agregable" } },
      // Un eje que solo declara magnitud: no implica regla.
      { eje: "precios", valor: "indice", ordenEje: 4, magnitud: "indice" },
    ],
    expresiones: [
      { indicador: "tasa", cuando: { sexo: "mujeres", grupo: "joven" }, orden: 2,
        regla: { agregacion: "no_agregable" } },
      { indicador: "tasa", cuando: { sexo: "mujeres" }, orden: 1,
        regla: { agregacion: "media_ponderada", pesoIndicador: "cantidad", pesoDimensiones: { sexo: "mujeres" } } },
    ],
    alias: { cantidad_pc: { codigo: "cantidad", dimensiones: { normalizacion: "per_capita" } } },
    destacadas: null,
  }) as MetaDato;

  const POR_CANTIDAD = { modo: "media_ponderada", peso: "cantidad" };

  it("cada nivel dice de dónde sale la regla", () => {
    registrarMetaDato(SINTETICO);
    expect(reglaEfectiva("tasa", { sexo: "mujeres" }).origen).toBe("expresion");
    expect(reglaEfectiva("cantidad", { moneda: "LCU" }).origen).toBe("veto_eje");
    expect(reglaEfectiva("cantidad", { normalizacion: "per_capita" }).origen).toBe("eje");
    expect(reglaEfectiva("tasa").origen).toBe("indicador");
    expect(reglaEfectiva("tasa", { sector: "x" }).origen).toBe("indicador");
    expect(reglaEfectiva("lo_que_sea").origen).toBe("sin_regla");
  });

  it("precedencia: expresión > veto de eje > eje > indicador", () => {
    registrarMetaDato(SINTETICO);
    // La regla por expresión gana incluso a un veto de eje.
    expect(indicadorAgg("tasa", { sexo: "mujeres", moneda: "LCU" })).toEqual({
      ...POR_CANTIDAD, pesoDim: { sexo: "mujeres" },
    });
    // El veto gana a la regla de otro eje.
    expect(indicadorAgg("tasa", { normalizacion: "total", moneda: "LCU" })).toEqual({ modo: "no_agregable" });
    // El eje gana al indicador: el total de una tasa se suma.
    expect(indicadorAgg("tasa", { normalizacion: "total" })).toEqual({ modo: "suma" });
    expect(indicadorAgg("cantidad", { normalizacion: "per_capita" })).toEqual(POR_CANTIDAD);
    // Un eje sin regla (o que solo declara magnitud) deja la del indicador.
    expect(indicadorAgg("cantidad", { sector: "x", precios: "indice" })).toEqual({ modo: "suma" });
    expect(indicadorAgg("cantidad")).toEqual({ modo: "suma" });
  });

  it("por expresión gana la primera, por `orden`, cuyo `cuando` esté contenido en lo pedido", () => {
    registrarMetaDato(SINTETICO);
    // Las dos casan con {sexo: mujeres, grupo: joven}: gana la de orden 1, no la más específica.
    expect(reglaEfectiva("tasa", { sexo: "mujeres", grupo: "joven" }).agg).toEqual({
      ...POR_CANTIDAD, pesoDim: { sexo: "mujeres" },
    });
    // Un `cuando` que no está entero en lo pedido no casa.
    expect(reglaEfectiva("tasa", { grupo: "joven" }).origen).toBe("indicador");
    // Las reglas por expresión son de SU indicador.
    expect(reglaEfectiva("cantidad", { sexo: "mujeres" }).origen).toBe("indicador");
  });

  it("dos ejes con regla: gana el de menor `dimension.orden`", () => {
    registrarMetaDato(SINTETICO);
    expect(indicadorAgg("cantidad", { zona: "urbana", normalizacion: "per_capita" })).toEqual(POR_CANTIDAD);
    registrarMetaDato({
      ...SINTETICO,
      ejes: SINTETICO.ejes.map((e) => (e.eje === "zona" ? { ...e, ordenEje: 0 } : e)),
    });
    expect(indicadorAgg("cantidad", { zona: "urbana", normalizacion: "per_capita" })).toEqual({
      modo: "media_ponderada", peso: "area",
    });
  });

  it("`peso_hereda` copia al peso los ejes presentes de la expresión pedida", () => {
    registrarMetaDato(SINTETICO);
    expect(indicadorAgg("cuota")).toEqual({ ...POR_CANTIDAD, pesoDim: { normalizacion: "total" } });
    expect(indicadorAgg("cuota", { frecuencia: "trimestral", sector: "x" })).toEqual({
      ...POR_CANTIDAD, pesoDim: { normalizacion: "total", frecuencia: "trimestral" },
    });
    expect(indicadorAgg("cuota", { frecuencia: "trimestral", sexo: "mujeres" })).toEqual({
      ...POR_CANTIDAD, pesoDim: { normalizacion: "total", frecuencia: "trimestral", sexo: "mujeres" },
    });
    // Sin `peso_hereda`, la expresión pedida no pasa al peso.
    expect(indicadorAgg("tasa", { frecuencia: "trimestral" })).toEqual(POR_CANTIDAD);
    // Y el peso se pide con su expresión.
    expect(pesosRequeridos([{ codigo: "cuota", dimensiones: { frecuencia: "trimestral" } }])).toEqual([
      { codigo: "cantidad", dimensiones: { normalizacion: "total", frecuencia: "trimestral" } },
    ]);
  });

  it("sin regla no se agrega: ni suma, ni autocompleta, ni pide peso", () => {
    registrarMetaDato(SINTETICO);
    for (const codigo of ["lo_que_sea", "a_medias"]) {
      expect(reglaEfectiva(codigo), codigo).toEqual({ agg: { modo: "no_agregable" }, origen: "sin_regla" });
      expect(esAutocompletable(codigo), codigo).toBe(false);
      expect(esPonderado(codigo), codigo).toBe(false);
      expect(pesosRequeridos([codigo]), codigo).toEqual([]);
    }
    // Un código que coincide con lo que hereda un objeto no tiene regla.
    expect(reglaEfectiva("constructor").origen).toBe("sin_regla");
    // Pero una expresión con regla de eje sí se agrega aunque el código no la tenga.
    expect(indicadorAgg("lo_que_sea", { normalizacion: "total" })).toEqual({ modo: "suma" });
  });

  it("un índice no se agrega ni se autocompleta", () => {
    registrarMetaDato(SINTETICO);
    expect(indicadorAgg("indice")).toEqual({ modo: "no_agregable" });
    expect(esAutocompletable("indice")).toBe(false);
    expect(esAutocompletable("cantidad")).toBe(true);
    expect(esAutocompletable("tasa")).toBe(true);
  });

  it("sin reglas en el registro (`reglasEnBd` falso) nada se agrega, y se registra el error una vez", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    registrarMetaDato(META_VACIO);
    expect(reglaEfectiva("cantidad")).toEqual({ agg: { modo: "no_agregable" }, origen: "sin_catalogo" });
    expect(indicadorAgg("cantidad", { normalizacion: "total" })).toEqual({ modo: "no_agregable" });
    expect(esAutocompletable("cantidad")).toBe(false);
    expect(pesosRequeridos(["tasa"])).toEqual([]);
    expect(magnitudDe("cantidad")).toBeUndefined();
    expect(error).toHaveBeenCalledTimes(1);
    expect(String(error.mock.calls[0][0])).toContain("reglasEnBd");
    // Un bloque que no trae reglas (BD anterior a la 161) tampoco, aunque traiga otras piezas.
    registrarMetaDato({ ...SINTETICO, reglasEnBd: false });
    expect(reglaEfectiva("cantidad").origen).toBe("sin_catalogo");
    expect(error).toHaveBeenCalledTimes(2);
    // Cuando llegan las reglas, se agrega.
    registrarMetaDato(SINTETICO);
    expect(indicadorAgg("cantidad")).toEqual({ modo: "suma" });
    expect(error).toHaveBeenCalledTimes(2);
  });

  it("un alias se resuelve antes de buscar la regla; una expresión explícita manda sobre la suya", () => {
    registrarMetaDato(SINTETICO);
    expect(reglaEfectiva("cantidad_pc")).toEqual({ agg: POR_CANTIDAD, origen: "eje" });
    expect(indicadorAgg("cantidad_pc", { normalizacion: "total" })).toEqual({ modo: "suma" });
  });

  it("la magnitud sigue la cascada sin el nivel por expresión; sin ella, la deriva de la regla", () => {
    registrarMetaDato(SINTETICO);
    expect(magnitudDe("cantidad")).toBe("extensiva");
    expect(magnitudDe("cantidad", { normalizacion: "per_capita" })).toBe("intensiva");
    expect(magnitudDe("cantidad", { precios: "indice" })).toBe("indice");
    expect(magnitudDe("cantidad_pc")).toBe("intensiva");
    // El nivel por expresión no cuenta: `tasa` de mujeres sigue siendo intensiva.
    expect(magnitudDe("tasa", { sexo: "mujeres" })).toBe("intensiva");
    expect(magnitudDe("lo_que_sea")).toBeUndefined();
    registrarMetaDato({
      ...SINTETICO,
      indicadores: { ...SINTETICO.indicadores, sin_magnitud: { regla: { agregacion: "no_agregable" } } },
    });
    expect(magnitudDe("sin_magnitud")).toBe("indice");
  });

  it("pesosRequeridos devuelve solo los pesos de las intensivas presentes, sin duplicar", () => {
    registrarMetaDato(SINTETICO);
    expect(pesosRequeridos(["cantidad", "indice"])).toEqual([]);
    expect(pesosRequeridos(["tasa", { codigo: "cantidad", dimensiones: { normalizacion: "per_capita" } }])).toEqual([
      { codigo: "cantidad", dimensiones: undefined },
    ]);
    expect(new Set(pesosRequeridos([
      "tasa", { codigo: "cantidad", dimensiones: { zona: "urbana" } }, "cuota",
    ]).map((p) => p.codigo))).toEqual(new Set(["cantidad", "area"]));
  });
});
