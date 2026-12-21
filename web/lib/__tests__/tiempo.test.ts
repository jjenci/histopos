/**
 * La coordenada de tiempo (`lib/core/tiempo.ts`, fase 4, D1a): ida y vuelta de la URL, años antes
 * de Cristo y de menos de cuatro cifras (los datos bajan al año 1 y al 730, y los asentamientos al
 * −4501), la fecha con que se pide lo que tiene fecha, y `vigenteEn`, que tiene que dar lo mismo
 * que `eleccionVigente` sobre las elecciones reales y sobre casos generados.
 */
import { describe, expect, it } from "vitest";
import { DIA_DEL_ANIO, fechaPostgres } from "@/lib/core/asOf";
import { eleccionVigente } from "@/lib/dominios/electoral/tiempo";
import {
  anioDeFecha,
  compararFechas,
  escribirTiempo,
  esTiempoValido,
  fechaDeVista,
  FRECUENCIAS,
  intervaloDePeriodo,
  periodoEnTiempo,
  periodosEnAnios,
  periodosHasta,
  tiempoDePeriodo,
  type Frecuencia,
  leerTiempo,
  MES_DIA_DE_UN_ANIO,
  normalizarFecha,
  TIEMPO_ULTIMO,
  tiempoDeAnio,
  tiempoDeInstante,
  vigenteEn,
  type Tiempo,
} from "@/lib/core/tiempo";
import type { Eleccion } from "@/lib/types";

/** Generador con semilla fija (mulberry32): los casos generados son siempre los mismos. */
function azar(semilla: number): () => number {
  let a = semilla >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const entre = (r: () => number, a: number, b: number) => a + Math.floor(r() * (b - a + 1));

/** Las elecciones de `elections.eleccion` en la BD del PC (2026-11-25): diez generales. */
const FECHAS_REALES = [
  "1996-03-03", "2000-03-12", "2004-03-14", "2008-03-09", "2011-11-20",
  "2015-12-20", "2016-06-26", "2019-04-28", "2019-11-10", "2023-07-23",
];
const eleccion = (id: string, fecha: string): Eleccion => ({
  id, tipo: "generales", fecha, denominacion: id, jurisdiccion_id: "J", pais: null, vueltas: 1,
});
const REALES = FECHAS_REALES.map((f) => eleccion(`generales-${f}`, f));

describe("leerTiempo y escribirTiempo", () => {
  it("un año, un día y lo último", () => {
    expect(leerTiempo("2024")).toEqual({ anio: 2024, instante: null });
    expect(leerTiempo("2024-06-01")).toEqual({ anio: 2024, instante: "2024-06-01" });
    expect(leerTiempo("")).toBe(TIEMPO_ULTIMO);
    expect(leerTiempo(null)).toBe(TIEMPO_ULTIMO);
    expect(leerTiempo(undefined)).toBe(TIEMPO_ULTIMO);
    expect(escribirTiempo(TIEMPO_ULTIMO)).toBeNull();
    expect(escribirTiempo(tiempoDeAnio(2024))).toBe("2024");
    expect(escribirTiempo({ anio: 2024, instante: "2024-06-01" })).toBe("2024-06-01");
  });

  it("años de menos de cuatro cifras y antes de Cristo", () => {
    expect(leerTiempo("1")).toEqual({ anio: 1, instante: null });
    expect(leerTiempo("730")).toEqual({ anio: 730, instante: null });
    expect(leerTiempo("0730")).toEqual({ anio: 730, instante: null });
    expect(escribirTiempo(leerTiempo("0730")!)).toBe("730");
    expect(leerTiempo("-4501")).toEqual({ anio: -4501, instante: null });
    expect(leerTiempo("-44")).toEqual({ anio: -44, instante: null });
    expect(leerTiempo("730-06-01")).toEqual({ anio: 730, instante: "0730-06-01" });
    expect(leerTiempo("0001-01-01")).toEqual({ anio: 1, instante: "0001-01-01" });
    expect(leerTiempo("-0044-03-15")).toEqual({ anio: -44, instante: "-0044-03-15" });
    expect(escribirTiempo(leerTiempo("-44-03-15")!)).toBe("-0044-03-15");
  });

  it("lo que no es un tiempo", () => {
    for (const malo of ["0", "-0", "0000-01-01", "12345", "2024-13-01", "2023-02-29", "2024-6-1", "hoy", "+2024", " 2024", "2024-06-01T00:00"]) {
      expect(leerTiempo(malo), malo).toBeNull();
    }
    expect(leerTiempo("2024-02-29")).toEqual({ anio: 2024, instante: "2024-02-29" });
    // Bisiesto proléptico en numeración astronómica: el 1 a. C. (año 0 astronómico) lo es.
    expect(leerTiempo("-0001-02-29")).toEqual({ anio: -1, instante: "-0001-02-29" });
    expect(leerTiempo("-0002-02-29")).toBeNull();
  });

  it("ida y vuelta con años y días generados", () => {
    const r = azar(20261125);
    for (let i = 0; i < 2000; i++) {
      let anio = entre(r, -9999, 9999);
      if (anio === 0) anio = 1;
      const t: Tiempo = r() < 0.5
        ? tiempoDeAnio(anio)
        : tiempoDeInstante(`${anio < 0 ? "-" : ""}${String(Math.abs(anio)).padStart(4, "0")}-${String(entre(r, 1, 12)).padStart(2, "0")}-${String(entre(r, 1, 28)).padStart(2, "0")}`)!;
      expect(esTiempoValido(t)).toBe(true);
      expect(leerTiempo(escribirTiempo(t))).toEqual(t);
    }
  });

  it("esTiempoValido: el año de un día es el suyo", () => {
    expect(esTiempoValido(TIEMPO_ULTIMO)).toBe(true);
    expect(esTiempoValido({ anio: 2023, instante: "2024-06-01" })).toBe(false);
    expect(esTiempoValido({ anio: null, instante: "2024-06-01" })).toBe(false);
    expect(esTiempoValido({ anio: 730, instante: "730-06-01" })).toBe(false);
    expect(esTiempoValido({ anio: 0, instante: null })).toBe(false);
    expect(esTiempoValido({ anio: 2024.5, instante: null })).toBe(false);
  });
});

describe("fechas", () => {
  it("se ordenan en el tiempo, no como texto", () => {
    const orden = ["-4501-01-01", "-0500-06-01", "-0044-03-15", "0001-01-01", "0730-01-01", "1996-03-03", "2024-06-01"];
    const barajadas = [...orden].reverse();
    expect(barajadas.sort(compararFechas)).toEqual(orden);
    expect(compararFechas("0044-03-15 BC", "-0044-03-15")).toBe(0);
    expect(anioDeFecha("0044-03-15 BC")).toBe(-44);
    expect(anioDeFecha("0730-01-01")).toBe(730);
    expect(normalizarFecha("730-1-1")).toBeNull();
    expect(normalizarFecha("730-01-01")).toBe("0730-01-01");
  });

  it("una fecha que no se lee va antes que todas, y dos ilegibles empatan", () => {
    expect(compararFechas("ilegible", "-4501-01-01")).toBeLessThan(0);
    expect(compararFechas("-4501-01-01", "ilegible")).toBeGreaterThan(0);
    expect(compararFechas("x", "y")).toBe(0);
    expect(["2024-01-01", "nada", "0001-01-01"].sort(compararFechas)).toEqual(["nada", "0001-01-01", "2024-01-01"]);
  });
});

describe("fechaDeVista", () => {
  it("solo con fecha en la cartografía", () => {
    expect(fechaDeVista(tiempoDeAnio(2024), false)).toBeNull();
    expect(fechaDeVista({ anio: 2024, instante: "2024-03-01" }, false)).toBeNull();
  });

  it("el día, o la mitad del año, como `asOf`", () => {
    expect(`-${MES_DIA_DE_UN_ANIO}`).toBe(DIA_DEL_ANIO);
    expect(fechaDeVista(tiempoDeAnio(2024), true)).toBe("2024-07-01");
    expect(fechaDeVista({ anio: 2024, instante: "2024-03-01" }, true)).toBe("2024-03-01");
    expect(fechaDeVista(tiempoDeAnio(730), true)).toBe("0730-07-01");
    expect(fechaDeVista(tiempoDeAnio(1), true)).toBe("0001-07-01");
    expect(fechaDeVista(TIEMPO_ULTIMO, true)).toBeNull();
  });

  it("antes de Cristo sale en la forma que Postgres lee", () => {
    expect(fechaDeVista(tiempoDeAnio(-44), true)).toBe("-0044-07-01");
    expect(fechaPostgres(fechaDeVista(tiempoDeAnio(-44), true)!)).toBe("0044-07-01 BC");
    expect(fechaPostgres(fechaDeVista(tiempoDeAnio(730), true)!)).toBe("0730-07-01");
  });
});

describe("vigenteEn generaliza eleccionVigente", () => {
  it("las elecciones reales, en cualquier orden, cada año de 1990 a 2030", () => {
    const r = azar(7);
    for (let vuelta = 0; vuelta < 20; vuelta++) {
      const xs = [...REALES].sort(() => r() - 0.5);
      for (let anio = 1990; anio <= 2030; anio++) {
        expect(vigenteEn(xs, tiempoDeAnio(anio)), String(anio)).toBe(eleccionVigente(xs, anio));
      }
    }
  });

  it("casos de borde: nada antes, el mismo año, dos el mismo año y el mismo día", () => {
    expect(vigenteEn(REALES, tiempoDeAnio(1995))).toBeNull();
    expect(vigenteEn(REALES, tiempoDeAnio(1996))?.fecha).toBe("1996-03-03");
    expect(vigenteEn(REALES, tiempoDeAnio(2019))?.fecha).toBe("2019-11-10");
    expect(vigenteEn([], tiempoDeAnio(2019))).toBeNull();
    const a = eleccion("a", "2019-04-28");
    const b = eleccion("b", "2019-04-28");
    expect(vigenteEn([a, b], tiempoDeAnio(2019))).toBe(eleccionVigente([a, b], 2019));
    expect(vigenteEn([b, a], tiempoDeAnio(2019))).toBe(eleccionVigente([b, a], 2019));
  });

  it("casos generados: fechas repetidas, años sin nada y años fuera", () => {
    const r = azar(424242);
    for (let caso = 0; caso < 500; caso++) {
      const n = entre(r, 0, 12);
      const xs: Eleccion[] = [];
      for (let i = 0; i < n; i++) {
        const fecha = r() < 0.2 && xs.length > 0
          ? xs[entre(r, 0, xs.length - 1)]!.fecha
          : `${entre(r, 1900, 2030)}-${String(entre(r, 1, 12)).padStart(2, "0")}-${String(entre(r, 1, 28)).padStart(2, "0")}`;
        xs.push(eleccion(`e${caso}_${i}`, fecha));
      }
      for (let k = 0; k < 10; k++) {
        const anio = entre(r, 1890, 2040);
        expect(vigenteEn(xs, tiempoDeAnio(anio))).toBe(eleccionVigente(xs, anio));
      }
    }
  });

  it("con un día manda el día; sin año, lo último", () => {
    const en = (f: string) => vigenteEn(REALES, tiempoDeInstante(f)!)?.fecha ?? null;
    expect(en("2019-04-27")).toBe("2016-06-26");
    expect(en("2019-04-28")).toBe("2019-04-28");
    expect(en("2019-06-01")).toBe("2019-04-28");
    expect(en("2019-12-31")).toBe("2019-11-10");
    expect(en("1996-03-02")).toBeNull();
    expect(vigenteEn(REALES, TIEMPO_ULTIMO)?.fecha).toBe("2023-07-23");
    expect(vigenteEn([...REALES].reverse(), TIEMPO_ULTIMO)?.fecha).toBe("2023-07-23");
  });

  it("con un día que no existe, nada", () => {
    expect(vigenteEn(REALES, { anio: 2019, instante: "2019-02-30" })).toBeNull();
    expect(vigenteEn(REALES, { anio: 2019, instante: "hoy" })).toBeNull();
  });

  it("antes de Cristo y años cortos", () => {
    const xs = [
      { id: "c", fecha: "0730-01-01" },
      { id: "a", fecha: "-0500-06-01" },
      { id: "b", fecha: "0044-03-15 BC" },
      { id: "d", fecha: "0001-01-01" },
      { id: "x", fecha: "ilegible" },
    ];
    expect(vigenteEn(xs, tiempoDeAnio(-501))).toBeNull();
    expect(vigenteEn(xs, tiempoDeAnio(-100))?.id).toBe("a");
    expect(vigenteEn(xs, tiempoDeAnio(-44))?.id).toBe("b");
    expect(vigenteEn(xs, tiempoDeAnio(1))?.id).toBe("d");
    expect(vigenteEn(xs, tiempoDeAnio(729))?.id).toBe("d");
    expect(vigenteEn(xs, tiempoDeAnio(730))?.id).toBe("c");
    expect(vigenteEn(xs, tiempoDeInstante("-0044-03-14")!)?.id).toBe("a");
    expect(vigenteEn(xs, TIEMPO_ULTIMO)?.id).toBe("c");
  });
});

describe("periodos", () => {
  const per = (periodo: string, frecuencia: Frecuencia) => ({ periodo, frecuencia });

  it("el intervalo de cada frecuencia", () => {
    expect(intervaloDePeriodo("2024", "anual")).toEqual({ inicio: "2024-01-01", fin: "2024-12-31" });
    expect(intervaloDePeriodo("730", "anual")).toEqual({ inicio: "0730-01-01", fin: "0730-12-31" });
    expect(intervaloDePeriodo("1", "anual")).toEqual({ inicio: "0001-01-01", fin: "0001-12-31" });
    expect(intervaloDePeriodo("-4501", "anual")).toEqual({ inicio: "-4501-01-01", fin: "-4501-12-31" });
    expect(intervaloDePeriodo("2024-S2", "semestral")).toEqual({ inicio: "2024-07-01", fin: "2024-12-31" });
    expect(intervaloDePeriodo("2024-T1", "trimestral")).toEqual({ inicio: "2024-01-01", fin: "2024-03-31" });
    expect(intervaloDePeriodo("2024-T4", "trimestral")).toEqual({ inicio: "2024-10-01", fin: "2024-12-31" });
    expect(intervaloDePeriodo("2024-M02", "mensual")).toEqual({ inicio: "2024-02-01", fin: "2024-02-29" });
    expect(intervaloDePeriodo("2023-M02", "mensual")).toEqual({ inicio: "2023-02-01", fin: "2023-02-28" });
    expect(intervaloDePeriodo("2024-06-03", "diaria")).toEqual({ inicio: "2024-06-03", fin: "2024-06-03" });
    // Una semana empieza en su etiqueta (lunes en el Weekly Oil Bulletin) y puede cruzar el año.
    expect(intervaloDePeriodo("2024-12-30", "semanal")).toEqual({ inicio: "2024-12-30", fin: "2025-01-05" });
    expect(intervaloDePeriodo("2024-02-26", "semanal")).toEqual({ inicio: "2024-02-26", fin: "2024-03-03" });
    // Del 1 a. C. al 1 d. C. no hay año 0.
    expect(intervaloDePeriodo("-0001-12-28", "semanal")).toEqual({ inicio: "-0001-12-28", fin: "0001-01-03" });
  });

  it("una etiqueta que no es de su frecuencia no tiene intervalo", () => {
    for (const [p, f] of [
      ["2024-T2", "mensual"], ["2024-M06", "trimestral"], ["2024-T5", "trimestral"], ["2024-S3", "semestral"],
      ["2024-M13", "mensual"], ["2024-M6", "mensual"], ["2024-T02", "trimestral"], ["2024", "trimestral"],
      ["2024-06-31", "diaria"], ["0", "anual"], ["2024-06-03", "anual"], ["24-06-03", "diaria"], ["2024T2", "trimestral"],
    ] as [string, Frecuencia][]) {
      expect(intervaloDePeriodo(p, f), `${p} ${f}`).toBeNull();
    }
    expect(FRECUENCIAS.length).toBe(6);
  });

  const TRIM = ["2023-T3", "2023-T4", "2024-T1", "2024-T2"].map((p) => per(p, "trimestral"));
  const MES = ["2024-M01", "2024-M02", "2024-M03", "2024-M05"].map((p) => per(p, "mensual"));
  const ANUAL = ["1", "730", "1990", "2000", "2023"].map((p) => per(p, "anual"));

  it("exacto con un año: el último periodo con dato de ese año", () => {
    expect(periodoEnTiempo(TRIM, tiempoDeAnio(2024))?.periodo).toBe("2024-T2");
    expect(periodoEnTiempo(TRIM, tiempoDeAnio(2023))?.periodo).toBe("2023-T4");
    expect(periodoEnTiempo(TRIM, tiempoDeAnio(2022))).toBeNull();
    expect(periodoEnTiempo(ANUAL, tiempoDeAnio(730))?.periodo).toBe("730");
    expect(periodoEnTiempo(ANUAL, tiempoDeAnio(731))).toBeNull();
    expect(periodoEnTiempo([...TRIM].reverse(), tiempoDeAnio(2024))?.periodo).toBe("2024-T2");
  });

  it("exacto con un día: el periodo que CONTIENE ese día", () => {
    expect(periodoEnTiempo(TRIM, tiempoDeInstante("2024-05-15")!)?.periodo).toBe("2024-T2");
    expect(periodoEnTiempo(TRIM, tiempoDeInstante("2024-04-01")!)?.periodo).toBe("2024-T2");
    expect(periodoEnTiempo(TRIM, tiempoDeInstante("2024-03-31")!)?.periodo).toBe("2024-T1");
    expect(periodoEnTiempo(TRIM, tiempoDeInstante("2024-07-01")!)).toBeNull();
    expect(periodoEnTiempo(MES, tiempoDeInstante("2024-04-10")!)).toBeNull();
    expect(periodoEnTiempo(ANUAL, tiempoDeInstante("2000-06-01")!)?.periodo).toBe("2000");
    expect(periodoEnTiempo([per("2024-12-30", "semanal")], tiempoDeInstante("2025-01-03")!)?.periodo).toBe("2024-12-30");
    // Una semana fechada en 2024 que cruza el año: el 1 de enero de 2025 la sirve; el año 2025, no.
    expect(periodoEnTiempo([per("2024-12-30", "semanal")], tiempoDeInstante("2025-01-01")!)?.periodo).toBe("2024-12-30");
    expect(periodoEnTiempo([per("2024-12-30", "semanal")], tiempoDeAnio(2025))).toBeNull();
    expect(periodoEnTiempo([per("-0001-12-28", "semanal")], tiempoDeInstante("0001-01-02")!)?.periodo).toBe("-0001-12-28");
  });

  it("vigente: el último que no sea posterior", () => {
    expect(periodoEnTiempo(MES, tiempoDeInstante("2024-04-10")!, "vigente")?.periodo).toBe("2024-M03");
    expect(periodoEnTiempo(MES, tiempoDeInstante("2024-05-01")!, "vigente")?.periodo).toBe("2024-M05");
    expect(periodoEnTiempo(ANUAL, tiempoDeAnio(1999), "vigente")?.periodo).toBe("1990");
    expect(periodoEnTiempo(ANUAL, tiempoDeAnio(-44), "vigente")).toBeNull();
    expect(periodoEnTiempo(ANUAL, tiempoDeAnio(100), "vigente")?.periodo).toBe("1");
    expect(periodoEnTiempo(TRIM, tiempoDeAnio(2025), "vigente")?.periodo).toBe("2024-T2");
  });

  it("sin año, lo último con las dos reglas; un día imposible, nada", () => {
    expect(periodoEnTiempo(ANUAL, TIEMPO_ULTIMO)?.periodo).toBe("2023");
    expect(periodoEnTiempo(ANUAL, TIEMPO_ULTIMO, "vigente")?.periodo).toBe("2023");
    expect(periodoEnTiempo([], TIEMPO_ULTIMO)).toBeNull();
    expect(periodoEnTiempo(TRIM, { anio: 2024, instante: "2024-02-30" })).toBeNull();
    expect(periodoEnTiempo([per("basura", "anual"), ...ANUAL], TIEMPO_ULTIMO)?.periodo).toBe("2023");
  });

  it("generado: con un día, exacto da el periodo cuyo intervalo lo contiene, y vigente el último que empieza antes", () => {
    const r = azar(99);
    const frecs: Frecuencia[] = ["anual", "semestral", "trimestral", "mensual", "diaria"];
    for (let caso = 0; caso < 300; caso++) {
      const f = frecs[entre(r, 0, frecs.length - 1)]!;
      const anio = entre(r, 1990, 2030);
      const etiqueta = (a: number) =>
        f === "anual" ? String(a)
          : f === "semestral" ? `${a}-S${entre(r, 1, 2)}`
            : f === "trimestral" ? `${a}-T${entre(r, 1, 4)}`
              : f === "mensual" ? `${a}-M${String(entre(r, 1, 12)).padStart(2, "0")}`
                : `${a}-${String(entre(r, 1, 12)).padStart(2, "0")}-${String(entre(r, 1, 28)).padStart(2, "0")}`;
      const ps = [...new Set(Array.from({ length: entre(r, 1, 8) }, () => etiqueta(anio + entre(r, -1, 1))))].map((p) => per(p, f));
      const dia = tiempoDeInstante(`${anio}-${String(entre(r, 1, 12)).padStart(2, "0")}-${String(entre(r, 1, 28)).padStart(2, "0")}`)!;
      const exacto = periodoEnTiempo(ps, dia);
      const contienen = ps.filter((p) => {
        const i = intervaloDePeriodo(p.periodo, f)!;
        return compararFechas(i.inicio, dia.instante!) <= 0 && compararFechas(dia.instante!, i.fin) <= 0;
      });
      expect(exacto?.periodo ?? null).toBe(contienen.length > 0 ? contienen.sort((a, b) => compararFechas(intervaloDePeriodo(a.periodo, f)!.inicio, intervaloDePeriodo(b.periodo, f)!.inicio)).at(-1)!.periodo : null);
      const vigente = periodoEnTiempo(ps, dia, "vigente");
      const antes = ps.filter((p) => compararFechas(intervaloDePeriodo(p.periodo, f)!.inicio, dia.instante!) <= 0);
      expect(vigente?.periodo ?? null).toBe(antes.length > 0 ? antes.sort((a, b) => compararFechas(intervaloDePeriodo(a.periodo, f)!.inicio, intervaloDePeriodo(b.periodo, f)!.inicio)).at(-1)!.periodo : null);
    }
  });

  it("tiempoDePeriodo: el tiempo que pide exactamente ese periodo, y vuelve él mismo (generado)", () => {
    const r = azar(31415);
    const frecs: Frecuencia[] = ["anual", "semestral", "trimestral", "mensual", "semanal", "diaria"];
    for (let caso = 0; caso < 300; caso++) {
      const f = frecs[entre(r, 0, frecs.length - 1)]!;
      // Periodos de una misma frecuencia, sin solaparse (las semanas, de siete en siete días).
      const base = entre(r, -3000, 2030) || 1;
      const ps = new Set<string>();
      for (let i = entre(r, 1, 10); i > 0; i--) {
        const a = base + entre(r, 0, 3) || 1;
        const y = a < 0 ? `-${String(-a).padStart(4, "0")}` : String(a).padStart(4, "0");
        if (f === "anual") ps.add(String(a));
        else if (f === "semestral") ps.add(`${y}-S${entre(r, 1, 2)}`);
        else if (f === "trimestral") ps.add(`${y}-T${entre(r, 1, 4)}`);
        else if (f === "mensual") ps.add(`${y}-M${String(entre(r, 1, 12)).padStart(2, "0")}`);
        else if (f === "diaria") ps.add(`${y}-${String(entre(r, 1, 12)).padStart(2, "0")}-${String(entre(r, 1, 28)).padStart(2, "0")}`);
        else ps.add(`${y}-01-${String(1 + 7 * entre(r, 0, 3)).padStart(2, "0")}`);
      }
      const lista = [...ps].map((p) => per(p, f));
      for (const p of lista) {
        const t = tiempoDePeriodo(p.periodo, f)!;
        expect(esTiempoValido(t), p.periodo).toBe(true);
        expect(periodoEnTiempo(lista, t)?.periodo, `${p.periodo} ${f}`).toBe(p.periodo);
        expect(leerTiempo(escribirTiempo(t))).toEqual(t);
      }
    }
    expect(tiempoDePeriodo("-0044-T1", "trimestral")).toEqual({ anio: -44, instante: "-0044-01-01" });
    expect(tiempoDePeriodo("730", "anual")).toEqual({ anio: 730, instante: null });
    expect(tiempoDePeriodo("2024-M13", "mensual")).toBeNull();
  });

  it("periodosHasta: los no posteriores, en orden; su último es el vigente (generado)", () => {
    expect(periodosHasta(MES, tiempoDeInstante("2024-03-31")!).map((p) => p.periodo)).toEqual(["2024-M01", "2024-M02", "2024-M03"]);
    expect(periodosHasta([...ANUAL].reverse(), tiempoDeAnio(1990)).map((p) => p.periodo)).toEqual(["1", "730", "1990"]);
    expect(periodosHasta(ANUAL, TIEMPO_ULTIMO)).toHaveLength(ANUAL.length);
    expect(periodosHasta(ANUAL, { anio: 2019, instante: "2019-02-30" })).toEqual([]);
    expect(periodosHasta([per("basura", "anual"), per("2024-T2", "mensual"), ...ANUAL], tiempoDeAnio(1))).toEqual([ANUAL[0]]);
    const r = azar(2718);
    for (let caso = 0; caso < 300; caso++) {
      const ps = [...TRIM, ...MES, ...ANUAL].filter(() => r() < 0.5);
      const x = r();
      const t = x < 0.2 ? TIEMPO_ULTIMO : x < 0.6 ? tiempoDeAnio(entre(r, 1989, 2025)) : tiempoDeInstante(`${entre(r, 2023, 2024)}-${String(entre(r, 1, 12)).padStart(2, "0")}-15`)!;
      const hasta = periodosHasta(ps, t);
      expect(hasta.at(-1)?.periodo ?? null).toBe(periodoEnTiempo(ps, t, "vigente")?.periodo ?? null);
      for (let i = 1; i < hasta.length; i++) {
        const a = intervaloDePeriodo(hasta[i - 1]!.periodo, hasta[i - 1]!.frecuencia)!.inicio;
        const b = intervaloDePeriodo(hasta[i]!.periodo, hasta[i]!.frecuencia)!.inicio;
        expect(compararFechas(a, b)).toBeLessThanOrEqual(0);
      }
    }
  });

  it("periodosEnAnios: los que empiezan en esos años, en orden", () => {
    expect(periodosEnAnios([...TRIM].reverse(), 2024, 2024).map((p) => p.periodo)).toEqual(["2024-T1", "2024-T2"]);
    expect(periodosEnAnios(ANUAL, 1, 730).map((p) => p.periodo)).toEqual(["1", "730"]);
    expect(periodosEnAnios(ANUAL, 2024, 2030)).toEqual([]);
    expect(periodosEnAnios([per("2024-12-30", "semanal")], 2025, 2025)).toEqual([]);
  });
});
