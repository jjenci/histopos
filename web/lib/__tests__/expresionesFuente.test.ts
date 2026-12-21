import { describe, it, expect } from "vitest";
import {
  clavesPublicadas,
  expresionesDeDataset,
  publicaActiva,
  saltoAlElegirFuente,
  textoRangos,
} from "@/lib/core/expresionesFuente";
import { agruparPorDataset } from "@/lib/core/fuentes";
import { claveEfectiva } from "@/lib/core/claveIndicador";
import type { IndicadorCobertura, IndicadorDisponible, IndicadorFuente } from "@/lib/types";
import { POBLACION } from "./_catalogoPibPoblacion";

// La población real del catálogo con tres fuentes: el INE (total, por provincia), el
// Banco Mundial (total y % urbana, por país) y Maddison (solo la estimación histórica,
// con fronteras actuales y con las de la época, por país).

const TOTAL = { normalizacion: "total" };
const URBANA = { normalizacion: "pct_de_poblacion", zona: "urbana" };
const MADDISON = { metodo: "estimacion_historica", normalizacion: "total" };
const MADDISON_EPOCA = { ...MADDISON, referencia: "epoca" };

const claveDe = (d: Record<string, string>) => POBLACION.expresiones.find(
  (e) => JSON.stringify(e.dimensiones, Object.keys(e.dimensiones).sort()) === JSON.stringify(d, Object.keys(d).sort()),
)!.clave;

const celda = (sourceId: string, dataset: string, nivel: string, dims: Record<string, string>, rangos: [number, number][]): IndicadorCobertura => ({
  sourceId, dataset, estado: "vigente", nivel, variante: "{}", expresion: claveDe(dims), rangos, orden: 0,
});

const fuente = (sourceId: string, dataset: string, nombre: string, niveles: string[], dims: Record<string, string>[]): IndicadorFuente => ({
  sourceId, nombre, niveles, unidad: "personas", dataset, datasetNombre: nombre, vintage: null,
  vintageEstado: "vigente", vigenteDesde: null, licencia: null,
  expresiones: dims.map((d) => ({ clave: claveEfectiva("poblacion", d), unidad: "personas" })),
});

const ficha: IndicadorDisponible = {
  ...POBLACION,
  fuentes: [
    fuente("ine_padron", "ine", "INE", ["provincia"], [TOTAL]),
    fuente("wdi", "wdi", "Banco Mundial", ["pais"], [TOTAL, URBANA]),
    fuente("ggdc_mpd_2023", "ggdc_mpd", "Maddison Project Database", ["pais"], [MADDISON, MADDISON_EPOCA]),
  ],
  cobertura: [
    celda("ine_padron", "ine", "provincia", TOTAL, [[1996, 2021]]),
    celda("wdi", "wdi", "pais", TOTAL, [[1960, 2024]]),
    celda("wdi", "wdi", "pais", URBANA, [[1960, 2024]]),
    celda("ggdc_mpd_2023", "ggdc_mpd", "pais", MADDISON, [[1, 1], [1000, 1000], [1500, 1600], [1601, 2022]]),
    celda("ggdc_mpd_2023", "ggdc_mpd", "pais", MADDISON_EPOCA, [[1, 2022]]),
  ],
};
const datasets = agruparPorDataset(ficha.fuentes);
const ds = (codigo: string) => datasets.find((d) => d.codigo === codigo)!;

describe("core/expresionesFuente · qué publica una fuente", () => {
  it("Maddison publica la estimación histórica, con sus años unidos, y no la población a secas", () => {
    const l = expresionesDeDataset(ficha, ds("ggdc_mpd"), null, "pais");
    expect(l.map((x) => x.expresion.dimensiones)).toEqual([MADDISON_EPOCA, MADDISON]);
    const madd = l.find((x) => !x.expresion.dimensiones.referencia)!;
    expect(madd.rangos).toEqual([[1, 1], [1000, 1000], [1500, 2022]]);
    expect(madd.niveles).toEqual(["pais"]);
    expect(madd.enNivel).toBe(true);
    // En automática se sirve la de defecto (sin `metodo`): ninguna de Maddison lo es.
    expect(l.some((x) => x.activa)).toBe(false);
    expect(publicaActiva(l)).toBe(false);
  });

  it("con la estimación histórica elegida, la de Maddison es la activa", () => {
    const l = expresionesDeDataset(ficha, ds("ggdc_mpd"), MADDISON, "pais");
    expect(l.filter((x) => x.activa).map((x) => x.expresion.dimensiones)).toEqual([MADDISON]);
    expect(publicaActiva(l)).toBe(true);
  });

  it("fuera de su nivel, la expresión sale pero no en el nivel, y con todos sus años", () => {
    const l = expresionesDeDataset(ficha, ds("ggdc_mpd"), null, "provincia");
    expect(l.every((x) => !x.enNivel)).toBe(true);
    expect(l[0].rangos).toEqual([[1, 2022]]);
  });

  it("primero las del nivel activo, en el orden del catálogo", () => {
    const l = expresionesDeDataset(ficha, ds("wdi"), null, "pais");
    expect(l.map((x) => x.expresion.dimensiones)).toEqual([TOTAL, URBANA]);
    expect(l[0].activa).toBe(true);
  });

  it("sin cobertura (catálogo anterior a la 106) se usa lo que declara cada edición", () => {
    const vieja = { ...ficha, cobertura: [] };
    const l = expresionesDeDataset(vieja, ds("ggdc_mpd"), null, "pais");
    expect(l.map((x) => x.expresion.dimensiones)).toEqual([MADDISON_EPOCA, MADDISON]);
    expect(l.every((x) => x.rangos.length === 0 && x.enNivel)).toBe(true);
  });

  it("un indicador sin expresiones no tiene nada que enseñar", () => {
    expect(expresionesDeDataset({ ...ficha, expresiones: [] }, ds("wdi"), null, "pais")).toEqual([]);
  });

  it("clavesPublicadas: las del nivel; si no hay ninguna en él, todas", () => {
    const enPais = expresionesDeDataset(ficha, ds("wdi"), null, "pais");
    expect([...clavesPublicadas(enPais)]).toEqual([claveDe(TOTAL), claveDe(URBANA)]);
    const enProvincia = expresionesDeDataset(ficha, ds("ggdc_mpd"), null, "provincia");
    expect(clavesPublicadas(enProvincia).size).toBe(2);
  });
});

describe("core/expresionesFuente · el salto al elegir la fuente", () => {
  const salto = (codigo: string, dims: Record<string, string> | null, nivel = "pais") =>
    saltoAlElegirFuente(ficha, expresionesDeDataset(ficha, ds(codigo), dims, nivel), dims);

  it("Maddison con la población a secas salta a la estimación histórica con fronteras actuales", () => {
    expect(salto("ggdc_mpd", null)).toEqual(MADDISON);
    expect(salto("ggdc_mpd", TOTAL)).toEqual(MADDISON);
  });

  it("desde las fronteras de la época, salta a la de la época", () => {
    expect(salto("ggdc_mpd", { normalizacion: "total", referencia: "epoca" })).toEqual(MADDISON_EPOCA);
  });

  it("una fuente que publica la expresión activa no la toca", () => {
    expect(salto("wdi", null)).toBeUndefined();
    expect(salto("ggdc_mpd", MADDISON)).toBeUndefined();
  });

  it("con un empate entre las suyas no salta: se avisa y se elige a mano", () => {
    // Desde «% 65 o más» las dos del Banco Mundial están a la misma distancia.
    expect(salto("wdi", { grupo_edad: "65_mas", normalizacion: "pct_de_poblacion" })).toBeUndefined();
  });

  it("si no publica nada en el nivel activo, no salta", () => {
    expect(salto("ggdc_mpd", null, "provincia")).toBeUndefined();
  });
});

describe("core/expresionesFuente · textoRangos", () => {
  it("tramos y años sueltos, con los antes de Cristo", () => {
    expect(textoRangos([[1, 2022]])).toBe("1–2022");
    expect(textoRangos([[1960, 2024], [2030, 2030]])).toBe("1960–2024, 2030");
    expect(textoRangos([[-500, -1]])).toBe("500 a. C.–1 a. C.");
    expect(textoRangos([])).toBe("");
  });
});
