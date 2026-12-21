import { describe, expect, it } from "vitest";
import { anioParaOrdenar, ordenarConAnio } from "@/lib/core/etiquetaPeriodo";
import {
  aniosDeLaSerie,
  aniosDeVentana,
  periodosDeLaSerie,
  periodosEnAnios,
  ventanaDesde,
  ventanaEnPresupuesto,
  etiquetaPeriodo,
  periodosDe,
  periodosDeNivel,
  publicaEnNivel,
  soloEnNivel,
  varianteDe,
  ventana,
  ventanaRecortada,
  MAX_PERIODOS_SERIE,
} from "@/lib/core/serie";
import type { IndicadorDisponible, IndicadorNivel } from "@/lib/types";

type IndicadorNivelAnios = IndicadorNivel["anios"];
import { lineasPorFuente, MAX_SUJETOS_POR_FUENTE } from "@/components/panels/series/lineasPorFuente";
import { datosDeFuente } from "@/lib/query/useSerieDato";
import { claveSujeto } from "@/lib/core/sujeto";

const FICHA: IndicadorDisponible = {
  codigo: "poblacion",
  nombre: "Población",
  unidad: null,
  fuentes: [],
  expresiones: [],
  variantes: [
    {
      clave: '{"Sexo":"Total"}', label: "Total", metadata: { Sexo: "Total" },
      niveles: [
        { nivel: "pais", periodos: ["2020", "2019", "2021", "999"] },
        { nivel: "provincia", periodos: ["2021", "2022"] },
      ],
    },
    {
      clave: '{"Sexo":"Mujeres"}', label: "Mujeres", metadata: { Sexo: "Mujeres" },
      niveles: [{ nivel: "pais", periodos: ["2022"] }],
    },
  ],
};

describe("periodosDe", () => {
  it("usa el nivel pedido y cae al país si no hay serie a ese nivel", () => {
    expect(periodosDe(FICHA, null, "provincia")).toEqual(["2021", "2022"]);
    expect(periodosDe(FICHA, null, "ccaa")).toEqual(["999", "2019", "2020", "2021"]);
  });
  it("elige la variante del recorte activo (por metadata, en cualquier orden de claves)", () => {
    expect(periodosDe(FICHA, { Sexo: "Mujeres" }, "pais")).toEqual(["2022"]);
    expect(varianteDe(FICHA, { Sexo: "Total" })?.label).toBe("Total");
    expect(varianteDe(FICHA, { Sexo: "Nadie" })?.label).toBe("Total"); // desconocida → la primera
  });
  it("sin ficha no hay periodos", () => {
    expect(periodosDe(null, null, "pais")).toEqual([]);
  });
});

/** El orden de una lista de etiquetas que solo se tiene como texto (la reserva de la gramática). */
const ordenarPeriodos = (ps: string[]) => ordenarConAnio(ps.map((periodo) => ({ periodo, anio: anioParaOrdenar(periodo) })));

describe("ordenarConAnio / ventana / etiquetaPeriodo", () => {
  it("el año manda y desempata la etiqueta (meses, trimestres)", () => {
    expect(ordenarPeriodos(["2024-M02", "2023", "2024-M01", "2024"])).toEqual(["2023", "2024", "2024-M01", "2024-M02"]);
  });
  it("ventana: últimos n hasta un periodo, o hasta el final; n nulo = todos", () => {
    const ps = ["2018", "2019", "2020", "2021", "2022"];
    expect(ventana(ps, 3)).toEqual(["2020", "2021", "2022"]);
    expect(ventana(ps, 3, "2020")).toEqual(["2018", "2019", "2020"]);
    expect(ventana(ps, 3, "1999")).toEqual(["2020", "2021", "2022"]);
    expect(ventana(ps, null)).toEqual(ps);
    expect(ventana(ps, 10)).toEqual(ps);
    expect(ventana([], 3)).toEqual([]);
  });
  it("ventana: «todos» se queda en los MAX_PERIODOS_SERIE más recientes", () => {
    const ps = Array.from({ length: MAX_PERIODOS_SERIE + 15 }, (_, i) => String(1900 + i));
    const todos = ventana(ps, null);
    expect(todos).toHaveLength(MAX_PERIODOS_SERIE);
    expect(todos.at(-1)).toBe(ps.at(-1));
    expect(todos[0]).toBe(ps[15]);
    expect(ventanaRecortada(ps, null)).toBe(true);
    // Hasta un periodo intermedio: los MAX anteriores a él, no los primeros.
    const hasta = ps[MAX_PERIODOS_SERIE + 4];
    expect(ventana(ps, null, hasta)).toEqual(ps.slice(5, MAX_PERIODOS_SERIE + 5));
    expect(ventanaRecortada(ps, null, ps[MAX_PERIODOS_SERIE - 1])).toBe(false);
    // Las ventanas cortas no se tocan, y una lista corta no se recorta.
    expect(ventanaRecortada(ps, 24)).toBe(false);
    expect(ventanaRecortada(["2020", "2021"], null)).toBe(false);
  });
  it("los semestres (094) se ordenan dentro del año", () => {
    expect(ordenarPeriodos(["2025-S1", "2024-S2", "2024-S1"])).toEqual(["2024-S1", "2024-S2", "2025-S1"]);
  });
    it("etiquetas cortas", () => {
    expect(etiquetaPeriodo("2024-M12")).toBe("12/24");
    expect(etiquetaPeriodo("2024-T3")).toBe("T3 '24");
    expect(etiquetaPeriodo("2024-S2")).toBe("S2 '24");
    expect(etiquetaPeriodo("2024")).toBe("2024");
    // Semanal (Oil Bulletin, el lunes) y diario (BdE): la fecha tal cual, en corto.
    expect(etiquetaPeriodo("2026-09-28")).toBe("28/09/26");
  });
});

describe("nivel exacto (el mundo)", () => {
  const BRENT: IndicadorDisponible = {
    codigo: "precio_petroleo_brent", nombre: "Brent", unidad: null, fuentes: [], expresiones: [],
    variantes: [{ clave: "{}", label: "Total", metadata: {}, niveles: [{ nivel: "mundo", periodos: ["2025", "2024"] }] }],
  };
  it("periodosDeNivel no cae al país: lo que no hay a ese nivel no existe", () => {
    expect(periodosDeNivel(BRENT, null, "mundo")).toEqual(["2024", "2025"]);
    expect(periodosDeNivel(FICHA, null, "mundo")).toEqual([]);
    expect(periodosDeNivel(FICHA, null, "provincia")).toEqual(["2021", "2022"]);
  });
  it("publicaEnNivel / soloEnNivel distinguen un precio mundial de un dato con mapa", () => {
    expect(publicaEnNivel(BRENT, "mundo")).toBe(true);
    expect(soloEnNivel(BRENT, "mundo")).toBe(true);
    expect(publicaEnNivel(FICHA, "mundo")).toBe(false);
    expect(soloEnNivel(FICHA, "mundo")).toBe(false);
    expect(soloEnNivel(null, "mundo")).toBe(false);
  });
});

describe("Series · una línea por fuente", () => {
  const sujeto = (codigo: string) => ({ tipo: "ubicacion" as const, codigo });
  const filas = ["28", "08", "41", "46"].map((c, i) => ({ sujeto: sujeto(c), nombre: `U${c}`, color: `#00${i}` }));
  const serieDe = (id: string, posicion: number) => ({
    id,
    posicion,
    series: new Map(filas.map((f) => [claveSujeto(f.sujeto), [1, 2]])),
  });
  const porFuente = [serieDe("eurostat", 0), serieDe("ine", 1)];

  it("el color es el sujeto y el trazo la fuente; la primaria, continua", () => {
    const { series } = lineasPorFuente(filas.slice(0, 1), porFuente, { eurostat: "Eurostat", ine: "INE" }, "#otros");
    expect(series.map((s) => [s.label, s.color, s.dash])).toEqual([
      ["U28 · Eurostat", "#000", undefined],
      ["U28 · INE", "#000", "6 3"],
    ]);
  });

  it("como mucho tres sujetos, y se dice cuántos quedan fuera", () => {
    const { series, recortados } = lineasPorFuente(filas, porFuente, {}, "#otros");
    expect(series).toHaveLength(MAX_SUJETOS_POR_FUENTE * 2);
    expect(recortados).toBe(1);
  });

  it("un sujeto sin color toma el que da quien llama (el neutro de «Otros»), no un gris fijo", () => {
    const sinColor = [{ sujeto: sujeto("28"), nombre: "U28", color: null }];
    const { series, filas: salida } = lineasPorFuente(sinColor, porFuente, {}, "#otros");
    expect(series.map((s) => s.color)).toEqual(["#otros", "#otros"]);
    expect(salida.map((f) => f.color)).toEqual(["#otros", "#otros"]);
  });
});

describe("Series · datos de una sola fuente", () => {
  const d0 = {
    byCodigo: new Map([["p", new Map([["28", 7]])], ["peso", new Map([["28", 1]])]]),
    procedenciaByCodigo: new Map(),
    licenciasByCodigo: new Map(),
    periodoByCodigo: new Map([["p", "2021"]]),
    resolucionByCodigo: new Map(),
  };
  it("la primaria son los datos tal cual; una extra sustituye solo la clave activa", () => {
    expect(datosDeFuente(d0, "p", null)).toBe(d0);
    const d = datosDeFuente(d0, "p", {
      id: "ine", valores: new Map([["51", 1]]),
      licencia: { redistribuible: true, derivable: false, comercial: true, copyleft: false, clasificacion: "evidencia" },
    });
    expect([...d.byCodigo.get("p")!.keys()]).toEqual(["51"]);
    expect(d.byCodigo.get("peso")).toBe(d0.byCodigo.get("peso"));
    expect(d.licenciasByCodigo.get("p")?.derivable).toBe(false);
  });

  it("la línea de la primaria no lleva lo que sirvió OTRA fuente en ese periodo", () => {
    const usada = { sourceId: "wdi_1", dataset: "wdi", nombre: null, vintage: null, servible: true };
    const preferida = { ...usada, sourceId: "eurostat_1", dataset: "eurostat" };
    const conSust = {
      ...d0,
      resolucionByCodigo: new Map([["p", {
        anio: 2021, usada, preferida, explicita: true, sustitucion: { de: preferida, motivo: "no_cubre_anio" as const },
        alternativas: [], sinDato: false,
      }]]),
    };
    expect(datosDeFuente(conSust, "p", null).byCodigo.get("p")?.size).toBe(0);
  });
});

describe("la ventana en una petición (fase 4, D7)", () => {
  const ANUAL = Array.from({ length: 20 }, (_x, i) => String(2001 + i));
  const MENSUAL = Array.from({ length: 36 }, (_x, i) => `${2020 + Math.floor(i / 12)}-M${String((i % 12) + 1).padStart(2, "0")}`);
  /** Una ficha con una sola lista (la del país) y sus años en tramos, como los da el catálogo. */
  const fichaCon = (periodos: string[], anios?: IndicadorNivelAnios): IndicadorDisponible => ({
    ...FICHA,
    variantes: [{ clave: "{}", label: "", metadata: {}, niveles: [{ nivel: "pais", periodos, anios }] }],
  });
  const A_ANUAL = aniosDeLaSerie(fichaCon(ANUAL, [[2001, 2020, 1]]), null, "pais", null);
  const A_MENSUAL = aniosDeLaSerie(fichaCon(MENSUAL, [[2020, 2022, 12]]), null, "pais", null);

  it("aniosDeLaSerie: el año de cada periodo lo da el catálogo; sin él, la reserva; con el nivel de reserva", () => {
    expect(A_MENSUAL.get("2021-M07")).toBe(2021);
    // Un año que el texto no diría: el del catálogo manda (el primer día del periodo).
    expect(aniosDeLaSerie(fichaCon(["X1", "X2"], [[1990, 1991, 1]]), null, "pais", null)).toEqual(
      new Map([["X1", 1990], ["X2", 1991]]),
    );
    // Sin `anios` (un servidor anterior), la reserva de la gramática.
    expect(aniosDeLaSerie(FICHA, null, "ccaa", null)).toEqual(new Map([["2020", 2020], ["2019", 2019], ["2021", 2021], ["999", 999]]));
    // Las mismas etiquetas que el eje de la Serie, que sigue siendo el de antes.
    expect([...aniosDeLaSerie(FICHA, null, "ccaa", null).keys()].sort()).toEqual([...periodosDeLaSerie(FICHA, null, "ccaa", null)].sort());
  });

  it("aniosDeVentana: del año del primer periodo al del último; sin periodos o sin año, null", () => {
    expect(aniosDeVentana(MENSUAL.slice(5, 20), A_MENSUAL)).toEqual({ desde: 2020, hasta: 2021 });
    expect(aniosDeVentana([], A_MENSUAL)).toBeNull();
    expect(aniosDeVentana(["x"], A_MENSUAL)).toBeNull();
  });

  it("ventanaEnPresupuesto: quita años enteros por el principio hasta caber", () => {
    // 20 años, 2.000 celdas estimadas (100 por periodo), máximo 1.000: caben los 10 más recientes.
    expect(ventanaEnPresupuesto(ANUAL, ANUAL, 2000, 1000, A_ANUAL)).toEqual(ANUAL.slice(10));
    // Mensual: 36 meses, 3.600 celdas, máximo 1.500: cabe un año (el último), no año y medio.
    expect(ventanaEnPresupuesto(MENSUAL, MENSUAL, 3600, 1500, A_MENSUAL)).toEqual(MENSUAL.slice(24));
    // Si cabe, igual; si ni el último año cabe, vacía.
    expect(ventanaEnPresupuesto(ANUAL, ANUAL, 500, 1000, A_ANUAL)).toEqual(ANUAL);
    expect(ventanaEnPresupuesto(MENSUAL, MENSUAL, 3600, 50, A_MENSUAL)).toEqual([]);
    expect(ventanaDesde(MENSUAL, 2022, A_MENSUAL)).toEqual(MENSUAL.slice(24));
  });

  it("periodosEnAnios: cuántos periodos caen en esos años", () => {
    expect(periodosEnAnios(MENSUAL, 2021, 2022, A_MENSUAL)).toBe(24);
    expect(periodosEnAnios(ANUAL, 1990, 2000, A_ANUAL)).toBe(0);
  });
});
