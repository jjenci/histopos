// @vitest-environment node
//
// La forma de `/api/indicadores` desde `/api/datos` (fase 4, D6a; `lib/core/respuestaIndicadores.ts`),
// pura: la comparten el adaptador de la ruta vieja y el punto único del cliente. Lo que fija:
//   · cada etiqueta de `periodo=` (año, mes, trimestre, semestre, día, sin año, el 0) y el tiempo y la
//     frecuencia con que se piden (la de la etiqueta: la herencia `etiquetaComoHoy` la lee así);
//   · la petición: cada parámetro de hoy a su sitio del contrato, con el ámbito y la cartografía dados;
//   · la respuesta de hoy campo a campo y en el mismo orden (claves, filas, `serieId` solo si se pide
//     la forma vieja, `entidad_id`, procedencia, periodo, licencia, resolución, referencia, fuentes);
//   · lo de hoy que dice la herencia (`MedidaEnNivel.hoy`): la licencia que se declaraba y el periodo
//     ecoado sin filas; sin ella, la regla nueva (la licencia de la serie que sirve la primera fila);
//   · los errores de la petición: vacío (un 404, con la sustitución de la referencia de la época).
// La equivalencia con la ruta vieja sobre la BD de verdad la da la sonda de D6a (f4/d6a).

import { describe, expect, it } from "vitest";
import type { MedidaEnNivel, PeticionDatos, RespuestaDatos } from "@/lib/core/datos";
import type { FlagsLicencia } from "@/lib/core/licencias";
import {
  FRECUENCIA_DE_DIA,
  aRespuestaIndicadores,
  anioDeEtiqueta,
  leerEtiqueta,
  peticionDeIndicadores,
  respuestaDeError,
  respuestaVacia,
  sinSerieEnOtroAnio,
  tiempoDeEtiqueta,
  type ConsultaIndicadores,
} from "@/lib/core/respuestaIndicadores";

const FLAGS: FlagsLicencia = { redistribuible: true, derivable: true, comercial: true, copyleft: false, clasificacion: "evidencia" };
const CERRADA: FlagsLicencia = { redistribuible: null, derivable: null, comercial: null, copyleft: null, clasificacion: null };

interface FilaP { u: number; s: number; v: number; o?: unknown }
function respuesta(p: {
  ubicaciones: { entidad: number; codigo: string; nivel: string }[];
  series: { serie: number | null; sourceId: string; medida?: number; licencia?: FlagsLicencia }[];
  filas: FilaP[];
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
      unidad: null, licencia: s.licencia ?? FLAGS, atribucion: null,
    })),
    medidas: [{
      clave: "ind:x", pedida: { indicador: "x" }, indicador: "poblacion", dimensiones: {}, estado: "ok",
      porNivel: {
        [nivel]: { estado: "ok", frecuencia: "anual", anioServido: 2021, periodoServido: "2021", resolucion: {}, cobertura: [], ...p.enNivel } as MedidaEnNivel,
      },
    }],
    filas: { s: p.filas.map((f) => f.s), u: p.filas.map((f) => f.u), p: p.filas.map(() => 0), v: p.filas.map((f) => f.v), ...(Object.keys(o).length ? { o: o as never } : {}) },
  };
}

const C = (extra: Partial<ConsultaIndicadores> = {}): ConsultaIndicadores => ({
  indicador: "poblacion", nivel: "provincia", completar: false, procedencia: false, entidad: false, ...extra,
});
const TRES = [
  { entidad: 101, codigo: "01", nivel: "provincia" },
  { entidad: 102, codigo: "02", nivel: "provincia" },
  { entidad: 103, codigo: "03", nivel: "provincia" },
];
const hoyLic = (licencia: (FlagsLicencia & { fuente: string | null }) | null, periodo?: string | null) =>
  ({ hoy: { licencia, ...(periodo !== undefined ? { periodo } : {}) } }) as Partial<MedidaEnNivel>;

describe("la etiqueta", () => {
  it("cada forma de `periodo=`", () => {
    expect(leerEtiqueta(undefined)).toEqual({ tipo: "ultimo" });
    expect(leerEtiqueta("2024")).toEqual({ tipo: "anio", anio: 2024 });
    expect(leerEtiqueta("-500")).toEqual({ tipo: "anio", anio: -500 });
    expect(leerEtiqueta("2024-M06")).toEqual({ tipo: "sub", anio: 2024, frecuencia: "mensual" });
    expect(leerEtiqueta("2026-T3")).toEqual({ tipo: "sub", anio: 2026, frecuencia: "trimestral" });
    expect(leerEtiqueta("2025-S2")).toEqual({ tipo: "sub", anio: 2025, frecuencia: "semestral" });
    expect(leerEtiqueta("2024-06-03")).toEqual({ tipo: "dia", anio: 2024 });
    // Hoy, una etiqueta de un año que no es de ninguna frecuencia daba el último periodo de ese año.
    expect(leerEtiqueta("2024-Q1")).toEqual({ tipo: "anio", anio: 2024 });
    expect(leerEtiqueta("2024-M13")).toEqual({ tipo: "anio", anio: 2024 });
    expect(leerEtiqueta("abc")).toEqual({ tipo: "sinAnio" });
    expect(anioDeEtiqueta(leerEtiqueta("2024-M06"))).toBe(2024);
    expect(anioDeEtiqueta(leerEtiqueta(undefined))).toBeNull();
  });

  it("el tiempo que se pide: el año; el primer día del mes, trimestre o semestre con SU frecuencia; el día, como diario", () => {
    expect(tiempoDeEtiqueta({ tipo: "ultimo" }, undefined)).toEqual({ tiempo: { anio: null, instante: null } });
    expect(tiempoDeEtiqueta({ tipo: "anio", anio: 1985 }, "1985")).toEqual({ tiempo: { anio: 1985, instante: null } });
    expect(tiempoDeEtiqueta(leerEtiqueta("2026-T3"), "2026-T3")).toEqual({ tiempo: { anio: 2026, instante: "2026-07-01" }, frecuencia: "trimestral" });
    expect(tiempoDeEtiqueta(leerEtiqueta("2024-M06"), "2024-M06")).toEqual({ tiempo: { anio: 2024, instante: "2024-06-01" }, frecuencia: "mensual" });
    expect(tiempoDeEtiqueta(leerEtiqueta("2014-06-30"), "2014-06-30")).toEqual({ tiempo: { anio: 2014, instante: "2014-06-30" }, frecuencia: FRECUENCIA_DE_DIA });
    // Lo que no cabe en el contrato: sin año, el año 0.
    expect(tiempoDeEtiqueta(leerEtiqueta("abc"), "abc")).toBeNull();
    expect(tiempoDeEtiqueta(leerEtiqueta("0"), "0")).toBeNull();
    expect(tiempoDeEtiqueta(leerEtiqueta("0000-M06"), "0000-M06")).toBeNull();
  });
});

describe("peticionDeIndicadores", () => {
  const DONDE = { ambito: "id:281531", cartografia: "ign_es", nivel: "nacion" };
  it("cada parámetro de hoy a su sitio del contrato, en el ámbito y la cartografía dados", () => {
    const p = peticionDeIndicadores(
      C({
        indicador: "pib", nivel: "nacion", dimensiones: { normalizacion: "per_capita" }, variante: { sexo: "total" },
        fuente: "imf_weo_2026_10", dataset: "imf_weo", completar: true, procedencia: true, entidad: true, periodo: "2024-06-03",
      }),
      DONDE,
    );
    expect(p).toEqual<PeticionDatos>({
      medidas: [{
        indicador: "pib", dimensiones: { normalizacion: "per_capita" }, variante: { sexo: "total" },
        fuente: "imf_weo_2026_10", dataset: "imf_weo", frecuencia: "diaria",
      }],
      ambito: "id:281531", cartografia: "ign_es", nivel: "nacion",
      eje: { tipo: "corte", tiempo: { anio: 2024, instante: "2024-06-03" } },
      completar: true,
    });
  });

  it("lo que no se pide no viaja (ni una expresión vacía, ni la procedencia); lo que no cabe, null", () => {
    expect(peticionDeIndicadores(C({ dimensiones: {}, procedencia: true }), { ambito: "mundo:WLD", cartografia: "c", nivel: "pais" }))
      .toEqual({ medidas: [{ indicador: "poblacion" }], ambito: "mundo:WLD", cartografia: "c", nivel: "pais", eje: { tipo: "corte", tiempo: { anio: null, instante: null } } });
    expect(peticionDeIndicadores(C({ periodo: "abc" }), DONDE)).toBeNull();
    expect(peticionDeIndicadores(C({ periodo: "0" }), DONDE)).toBeNull();
  });
});

describe("aRespuestaIndicadores", () => {
  it("las claves y las filas en el orden de llegada; `serieId` solo con la forma vieja y varias series", () => {
    const r = respuesta({
      ubicaciones: TRES,
      series: [{ serie: 7, sourceId: "ine" }, { serie: 8, sourceId: "ine" }],
      filas: [{ u: 0, s: 0, v: 10 }, { u: 2, s: 1, v: 30 }, { u: 1, s: 0, v: 20 }],
      enNivel: hoyLic({ fuente: "ine", ...FLAGS }),
    });
    expect(JSON.stringify(aRespuestaIndicadores(r, C(), { serieId: true }))).toBe(JSON.stringify({
      indicador: "poblacion", nivel: "provincia", periodo: "2021", fuente: null, dataset: null,
      items: [{ clave: "01", valor: 10, serieId: 7 }, { clave: "03", valor: 30, serieId: 8 }, { clave: "02", valor: 20, serieId: 7 }],
      licencia: { fuente: "ine", ...FLAGS },
    }));
    // El cliente no la pide.
    expect(aRespuestaIndicadores(r, C()).items).toEqual([{ clave: "01", valor: 10 }, { clave: "03", valor: 30 }, { clave: "02", valor: 20 }]);
    const una = respuesta({ ubicaciones: TRES, series: [{ serie: 7, sourceId: "ine" }], filas: [{ u: 0, s: 0, v: 1 }, { u: 1, s: 0, v: 2 }] });
    expect(aRespuestaIndicadores(una, C(), { serieId: true }).items).toEqual([{ clave: "01", valor: 1 }, { clave: "02", valor: 2 }]);
  });

  it("`entidad_id` con `entidad=1`; la procedencia de la fila; sin `serieId` en lo reconstruido (completado)", () => {
    const proc = { tipo: "reconstruido", nivelOrigen: "municipio", nHijos: 2, nHijosTotal: 3 };
    const conCompletado = (hecho: boolean) => respuesta({
      ubicaciones: TRES,
      series: [{ serie: 7, sourceId: "ine" }, { serie: null, sourceId: "ine" }, { serie: 9, sourceId: "ine" }],
      filas: [{ u: 0, s: 0, v: 1 }, { u: 2, s: 2, v: 3 }, { u: 1, s: 1, v: 2, o: proc }],
      enNivel: { completado: hecho ? { hecho: true } : { hecho: false, motivo: "no_agregable" } },
    });
    const b = aRespuestaIndicadores(conCompletado(true), C({ entidad: true, completar: true }), { serieId: true });
    expect(JSON.stringify(b.items)).toBe(JSON.stringify([
      { clave: "01", entidad_id: 101, valor: 1 }, { clave: "03", entidad_id: 103, valor: 3 }, { clave: "02", entidad_id: 102, valor: 2, procedencia: proc },
    ]));
    expect(aRespuestaIndicadores(conCompletado(false), C(), { serieId: true }).items.map((x) => x.serieId)).toEqual([7, 9, undefined]);
  });

  it("solo las filas de la medida en el nivel servido, con código; el nivel servido puede ser otro nombre (el único)", () => {
    const r = respuesta({
      ubicaciones: [...TRES, { entidad: 1, codigo: "WLD", nivel: "mundo" }, { entidad: 104, codigo: "", nivel: "provincia" }],
      series: [{ serie: 7, sourceId: "ine" }, { serie: 8, sourceId: "ine", medida: 1 }],
      filas: [{ u: 3, s: 0, v: 9 }, { u: 4, s: 0, v: 9 }, { u: 0, s: 1, v: 9 }, { u: 1, s: 0, v: 2 }],
    });
    expect(aRespuestaIndicadores(r, C()).items).toEqual([{ clave: "02", valor: 2 }]);
    // La raíz como una unidad (`nacion`) se sirve con su nivel del dato: el eco es el pedido.
    const nac = respuesta({ nivel: "nacional", ubicaciones: [{ entidad: 5, codigo: "ES", nivel: "nacional" }], series: [{ serie: 1, sourceId: "ine" }], filas: [{ u: 0, s: 0, v: 47 }] });
    const b = aRespuestaIndicadores(nac, C({ nivel: "nacion", entidad: true }));
    expect(b.nivel).toBe("nacion");
    expect(b.items).toEqual([{ clave: "ES", entidad_id: 5, valor: 47 }]);
  });

  it("el periodo: con `periodo`, el servido si alguna edición tiene el año, si no el pedido; sin él, el servido o el de hoy", () => {
    const usada = { anio: 2021, usada: { sourceId: "ine" }, preferida: { sourceId: "ine" } } as never;
    const sinDato = { anio: 2021, usada: null, preferida: { sourceId: "ine" }, sinDato: true } as never;
    const con = (res: unknown, periodo: string | undefined, filas = true, extra: Partial<MedidaEnNivel> = {}) => aRespuestaIndicadores(
      respuesta({ ubicaciones: TRES, series: [{ serie: 7, sourceId: "ine" }], filas: filas ? [{ u: 0, s: 0, v: 1 }] : [], enNivel: { resolucion: res ? { 2021: res } : {}, periodoServido: "2021-M12", ...extra } as never }),
      C(periodo ? { periodo } : {}),
    );
    expect(con(usada, "2021").periodo).toBe("2021-M12");
    expect(con(usada, "2021").resolucion).toBe(usada);
    expect(con(usada, "2021-M06").resolucion).toBe(usada);
    expect(con(usada, "2021", false).periodo).toBe("2021");
    expect(con(sinDato, "2021", false).periodo).toBe("2021");
    // Con filas pero sin edición que tenga el año en el nivel (lo reconstruido desde debajo): el pedido.
    expect(con(sinDato, "2021").periodo).toBe("2021");
    expect(con(null, "2021", false)).not.toHaveProperty("resolucion");
    expect(con(null, undefined).periodo).toBe("2021-M12");
    expect(con(null, undefined, false).periodo).toBeNull();
    // Sin `periodo` no hay `resolucion`, aunque la respuesta la traiga.
    expect(con(usada, undefined)).not.toHaveProperty("resolucion");
    // La herencia `datasetQueNoAplicaSinFiltro`: el periodo de hoy, haya filas o no.
    expect(con(null, undefined, false, hoyLic(null, "2100")).periodo).toBe("2100");
    expect(con(null, undefined, true, hoyLic(null, null)).periodo).toBeNull();
  });

  it("la licencia: la que dice la herencia (con filas o sin ellas); sin ella, la de la serie de la primera fila", () => {
    const r = (enNivel: Partial<MedidaEnNivel> = {}, filas = true) => respuesta({
      ubicaciones: TRES, series: [{ serie: 7, sourceId: "imf", licencia: { ...FLAGS, comercial: false } }, { serie: 8, sourceId: "ine" }],
      filas: filas ? [{ u: 0, s: 0, v: 1 }, { u: 1, s: 1, v: 2 }] : [], enNivel,
    });
    expect(aRespuestaIndicadores(r(hoyLic({ fuente: "imf", ...FLAGS })), C()).licencia).toEqual({ fuente: "imf", ...FLAGS });
    expect(aRespuestaIndicadores(r(hoyLic({ fuente: "ine", ...CERRADA }), false), C()).licencia).toEqual({ fuente: "ine", ...CERRADA });
    expect(aRespuestaIndicadores(r(hoyLic(null)), C())).not.toHaveProperty("licencia");
    // Sin la herencia (el interruptor apagado): la de la serie que sirve la primera fila; sin filas, ninguna.
    expect(aRespuestaIndicadores(r(), C()).licencia).toEqual({ fuente: "imf", ...FLAGS, comercial: false });
    expect(aRespuestaIndicadores(r({}, false), C())).not.toHaveProperty("licencia");
  });

  it("la referencia: la que dice la respuesta del nivel", () => {
    const ref = { pedida: "epoca", servida: "actual" } as const;
    const r = respuesta({ ubicaciones: TRES, series: [{ serie: 7, sourceId: "ine" }], filas: [{ u: 0, s: 0, v: 1 }], enNivel: { referencia: ref } });
    expect(aRespuestaIndicadores(r, C()).referencia).toEqual(ref);
    expect(Object.keys(aRespuestaIndicadores(r, C()))).toEqual(["indicador", "nivel", "periodo", "fuente", "dataset", "items", "licencia", "referencia"]);
  });

  it("`procedencia=1`: las fuentes de la forma vieja en su sitio (vacías si no llegan); sin ella, ni la clave", () => {
    const fuente = { sourceId: "b" } as never;
    const r = respuesta({
      ubicaciones: TRES, series: [{ serie: 7, sourceId: "b" }], filas: [{ u: 0, s: 0, v: 1 }],
      enNivel: { resolucion: { 2021: { anio: 2021, usada: { sourceId: "b" } } as never } },
    });
    const b = aRespuestaIndicadores(r, C({ procedencia: true, periodo: "2021" }), { fuentes: [fuente] });
    expect(b.fuentes).toEqual([fuente]);
    expect(Object.keys(b)).toEqual(["indicador", "nivel", "periodo", "fuente", "dataset", "items", "licencia", "fuentes", "resolucion"]);
    expect(aRespuestaIndicadores(r, C({ procedencia: true })).fuentes).toEqual([]);
    expect(aRespuestaIndicadores(r, C(), { fuentes: [fuente] })).not.toHaveProperty("fuentes");
  });

  it("sin medidas (una respuesta vacía): el eco de la pregunta", () => {
    const r: RespuestaDatos = { v: 1, periodos: [], ubicaciones: [], series: [], medidas: [], filas: { s: [], p: [], v: [] } };
    expect(aRespuestaIndicadores(r, C({ periodo: "2020", fuente: "f", dataset: "d" }))).toEqual({
      indicador: "poblacion", nivel: "provincia", periodo: "2020", fuente: "f", dataset: "d", items: [],
    });
  });
});

describe("respuestaVacia y respuestaDeError", () => {
  it("vacía con lo que se le dé, en el orden de hoy", () => {
    const res = { anio: 0, usada: null } as never;
    expect(JSON.stringify(respuestaVacia(C({ periodo: "0", procedencia: true }), { licencia: { fuente: "a", ...FLAGS }, resolucion: res, referencia: null })))
      .toBe(JSON.stringify({ indicador: "poblacion", nivel: "provincia", periodo: "0", fuente: null, dataset: null, items: [], licencia: { fuente: "a", ...FLAGS }, fuentes: [], resolucion: res }));
  });

  it("un 404 (un indicador que no existe): vacío, con la sustitución de la referencia de la época; un 400, vacío", () => {
    expect(respuestaDeError(C({ indicador: "no_existe", dimensiones: { referencia: "epoca" } }), 404))
      .toEqual({ indicador: "no_existe", nivel: "provincia", periodo: null, fuente: null, dataset: null, items: [], referencia: { pedida: "epoca", servida: "actual" } });
    expect(respuestaDeError(C({ dimensiones: { referencia: "epoca" } }), 400)).not.toHaveProperty("referencia");
    expect(respuestaDeError(C(), 404)).not.toHaveProperty("referencia");
  });
});

describe("sinSerieEnOtroAnio", () => {
  const sin = (anio: number, extra: Partial<MedidaEnNivel> = {}): RespuestaDatos => ({
    v: 1, periodos: [], ubicaciones: [], series: [],
    medidas: [{
      clave: "ind:x", pedida: { indicador: "x", frecuencia: "mensual" }, indicador: "x", dimensiones: {}, estado: "sin_serie_en_nivel",
      porNivel: {
        municipio: {
          estado: "sin_serie_en_nivel", frecuencia: null, anioServido: null, periodoServido: null, cobertura: [],
          resolucion: { [anio]: { anio, usada: null, preferida: { sourceId: "wb" }, sinDato: true } as never },
          hoy: { licencia: { fuente: "wb", ...FLAGS } }, ...extra,
        },
      },
    }],
    filas: { s: [], p: [], v: [] },
  });

  it("la de otro año: la misma, con la resolución de ese año y la medida pedida", () => {
    const r = sinSerieEnOtroAnio(sin(2020), 2020, 2023, { indicador: "x" })!;
    expect(r.medidas[0]!.porNivel.municipio!.resolucion).toEqual({ 2023: { anio: 2023, usada: null, preferida: { sourceId: "wb" }, sinDato: true } });
    expect(r.medidas[0]!.pedida).toEqual({ indicador: "x" });
    expect(r.medidas[0]!.clave).toBe("ind:x");
    expect(r.medidas[0]!.porNivel.municipio!.hoy).toEqual({ licencia: { fuente: "wb", ...FLAGS } });
    // Sin resolución (la herencia `resolucionComoHoy` apagada), sin resolución.
    expect(sinSerieEnOtroAnio(sin(2020, { resolucion: {} }), 2020, 2023, { indicador: "x" })!.medidas[0]!.porNivel.municipio!.resolucion).toEqual({});
  });

  it("nada si la respuesta no es «sin serie»: con filas, otro estado, varias medidas o ningún nivel", () => {
    expect(sinSerieEnOtroAnio(sin(2020, { estado: "sin_dato" }), 2020, 2021, { indicador: "x" })).toBeNull();
    const conFila = { ...sin(2020), filas: { s: [0], p: [0], v: [1] } };
    expect(sinSerieEnOtroAnio(conFila, 2020, 2021, { indicador: "x" })).toBeNull();
    const dos = { ...sin(2020), medidas: [...sin(2020).medidas, ...sin(2020).medidas] };
    expect(sinSerieEnOtroAnio(dos, 2020, 2021, { indicador: "x" })).toBeNull();
    const sinNiveles = { ...sin(2020), medidas: [{ ...sin(2020).medidas[0]!, porNivel: {} }] };
    expect(sinSerieEnOtroAnio(sinNiveles, 2020, 2021, { indicador: "x" })).toBeNull();
  });
});

