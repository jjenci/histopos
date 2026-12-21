import { describe, expect, it } from "vitest";
import {
  aRangos,
  enRangos,
  elegirFuente,
  pideReferenciaEpoca,
  referenciaAServir,
  type FuenteCandidata,
} from "@/lib/core/resolucionFuente";

function c(sourceId: string, dataset: string, extra: Partial<FuenteCandidata> = {}): FuenteCandidata {
  return {
    sourceId, dataset, nombre: dataset.toUpperCase(), vintage: null, estado: "vigente",
    servible: true, cubreNivel: true, cubreAnio: true, ...extra,
  };
}

describe("elegirFuente", () => {
  it("sin preferencia del usuario sirve la primera por política si cubre el año", () => {
    const r = elegirFuente([c("fm", "imf_fm"), c("weo", "imf_weo")], { anio: 2020 });
    expect(r.usada?.dataset).toBe("imf_fm");
    expect(r.explicita).toBe(false);
    expect(r.sustitucion).toBeNull();
    expect(r.sinDato).toBe(false);
    expect(r.alternativas.map((a) => a.dataset)).toEqual(["imf_weo"]);
  });

  it("si la de defecto no llega al año, sirve la siguiente y lo dice", () => {
    const r = elegirFuente(
      [c("fm", "imf_fm", { cubreAnio: false }), c("fpp", "imf_fpp")],
      { anio: 1850 },
    );
    expect(r.usada?.dataset).toBe("imf_fpp");
    expect(r.preferida?.dataset).toBe("imf_fm");
    expect(r.sustitucion).toEqual({ de: expect.objectContaining({ dataset: "imf_fm" }), motivo: "no_cubre_anio" });
    expect(r.alternativas).toEqual([]);
  });

  it("el dataset elegido a mano es una preferencia: manda cuando cubre el año", () => {
    const candidatos = [c("fm", "imf_fm"), c("weo", "imf_weo")];
    const r = elegirFuente(candidatos, { dataset: "imf_weo", anio: 2020 });
    expect(r.usada?.dataset).toBe("imf_weo");
    expect(r.explicita).toBe(true);
    expect(r.sustitucion).toBeNull();
    expect(r.alternativas.map((a) => a.dataset)).toEqual(["imf_fm"]);
  });

  it("…y cede a la siguiente por prioridad cuando no lo cubre", () => {
    const candidatos = [c("fm", "imf_fm"), c("weo", "imf_weo", { cubreAnio: false }), c("gdd", "imf_gdd")];
    const r = elegirFuente(candidatos, { dataset: "imf_weo", anio: 1960 });
    expect(r.usada?.dataset).toBe("imf_fm");
    expect(r.preferida?.dataset).toBe("imf_weo");
    expect(r.explicita).toBe(true);
    expect(r.sustitucion?.motivo).toBe("no_cubre_anio");
    expect(r.alternativas.map((a) => a.dataset)).toEqual(["imf_gdd"]);
  });

  it("una edición fijada cede antes a otra edición de su dataset que a otro proveedor", () => {
    const candidatos = [
      c("fm", "imf_fm"),
      c("weo_2026_04", "imf_weo"),
      c("weo_2025_10", "imf_weo", { estado: "historico", cubreAnio: false }),
    ];
    const r = elegirFuente(candidatos, { sourceId: "weo_2025_10", anio: 2031 });
    expect(r.usada?.sourceId).toBe("weo_2026_04");
    expect(r.sustitucion?.de.sourceId).toBe("weo_2025_10");
    // La otra edición del mismo dataset no cuenta como alternativa: ya es la usada.
    expect(r.alternativas.map((a) => a.dataset)).toEqual(["imf_fm"]);
  });

  it("una edición fijada que ya no está entre los candidatos: la sustitución se declara", () => {
    const r = elegirFuente([c("weo_2026_10", "imf_weo"), c("wdi_2026", "wb_wdi")], { sourceId: "weo_2024_04", anio: 2020 });
    expect(r.usada?.sourceId).toBe("weo_2026_10");
    expect(r.sustitucion).toMatchObject({ de: { sourceId: "weo_2024_04" }, motivo: "no_disponible" });
    expect(r.explicita).toBe(true);
    // Con su dataset pedido, la sustituye otra edición del mismo informe, y se nombra.
    const d = elegirFuente([c("fm", "imf_fm"), c("weo_2026_10", "imf_weo")], { sourceId: "weo_2024_04", dataset: "imf_weo", anio: 2020 });
    expect(d.usada?.sourceId).toBe("weo_2026_10");
    expect(d.sustitucion).toMatchObject({ de: { sourceId: "weo_2024_04", dataset: "imf_weo" }, motivo: "no_disponible" });
  });

  it("una edición fijada ausente y ningún año: sin dato, sin sustitución", () => {
    const r = elegirFuente([c("wdi_2026", "wb_wdi", { cubreAnio: false })], { sourceId: "weo_2024_04", anio: 2020 });
    expect(r.sinDato).toBe(true);
    expect(r.sustitucion).toBeNull();
  });

  it("distingue «no cubre el año» de «no publica a este nivel»", () => {
    const r = elegirFuente(
      [c("weo", "imf_weo", { cubreNivel: false, cubreAnio: false }), c("ine", "ine")],
      { dataset: "imf_weo", anio: 2020 },
    );
    expect(r.sustitucion?.motivo).toBe("no_cubre_nivel");
  });

  it("la preferida cerrada por licencia se mantiene si cubre el año (decide el 451)", () => {
    const r = elegirFuente(
      [c("cerrada", "sipri", { servible: false }), c("wdi", "wb_wdi")],
      { anio: 2020 },
    );
    expect(r.usada?.dataset).toBe("sipri");
    expect(r.usada?.servible).toBe(false);
  });

  it("una fuente cerrada nunca es el sustituto automático", () => {
    const r = elegirFuente(
      [c("a", "a", { cubreAnio: false }), c("cerrada", "sipri", { servible: false }), c("wdi", "wb_wdi")],
      { anio: 1900 },
    );
    expect(r.usada?.dataset).toBe("wb_wdi");
    // …pero se enseña como disponible, marcada.
    expect(r.alternativas).toEqual([expect.objectContaining({ dataset: "sipri", servible: false })]);
  });

  it("sin ninguna fuente para el año: sin dato, y la preferida sigue nombrada", () => {
    const r = elegirFuente(
      [c("fm", "imf_fm", { cubreAnio: false }), c("weo", "imf_weo", { cubreAnio: false })],
      { anio: 1500 },
    );
    expect(r.sinDato).toBe(true);
    expect(r.usada).toBeNull();
    expect(r.preferida?.dataset).toBe("imf_fm");
    expect(r.sustitucion).toBeNull();
    expect(r.alternativas).toEqual([]);
  });

  it("un dataset pedido que no publica el indicador no cuenta como preferencia", () => {
    const r = elegirFuente([c("fm", "imf_fm")], { dataset: "no_existe", anio: 2020 });
    expect(r.usada?.dataset).toBe("imf_fm");
    expect(r.explicita).toBe(false);
  });

  it("sin candidatos no hay nada que servir", () => {
    const r = elegirFuente([], { anio: 2020 });
    expect(r).toMatchObject({ usada: null, preferida: null, sinDato: true, alternativas: [] });
  });
});

describe("aRangos / enRangos", () => {
  it("comprime años contiguos y conserva los huecos", () => {
    expect(aRangos([1990, 1991, 1992, 2000, 2002, 2003])).toEqual([[1990, 1992], [2000, 2000], [2002, 2003]]);
    expect(aRangos([])).toEqual([]);
  });
  it("enRangos respeta los extremos y los huecos", () => {
    const r = aRangos([1990, 1991, 2000]);
    expect(enRangos(r, 1990)).toBe(true);
    expect(enRangos(r, 1991)).toBe(true);
    expect(enRangos(r, 1995)).toBe(false);
    expect(enRangos(r, 2001)).toBe(false);
  });
});

describe("referenciaAServir: las fronteras de la época son una preferencia (143)", () => {
  const MADDISON = { normalizacion: "total", metodo: "estimacion_historica" };

  it("con serie `epoca` se sirve `epoca` sin sustitución", () => {
    const dims = { ...MADDISON, referencia: "epoca" };
    expect(referenciaAServir(dims, true)).toEqual({ dimensiones: dims, referencia: null });
  });

  it("sin serie `epoca` se quita el eje (= actual) y se declara", () => {
    expect(referenciaAServir({ ...MADDISON, referencia: "epoca" }, false)).toEqual({
      dimensiones: MADDISON,
      referencia: { pedida: "epoca", servida: "actual" },
    });
    expect(referenciaAServir({ referencia: "epoca" }, false).dimensiones).toBeUndefined();
  });

  it("sin `referencia` (o con otra) no cambia nada", () => {
    expect(referenciaAServir(MADDISON, false)).toEqual({ dimensiones: MADDISON, referencia: null });
    expect(referenciaAServir(undefined, false)).toEqual({ dimensiones: undefined, referencia: null });
    expect(referenciaAServir({ referencia: "agente" }, false).referencia).toBeNull();
    expect(pideReferenciaEpoca({ referencia: "epoca" })).toBe(true);
    expect(pideReferenciaEpoca(null)).toBe(false);
  });
});
