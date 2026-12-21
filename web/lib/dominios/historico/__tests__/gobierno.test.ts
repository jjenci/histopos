import { describe, expect, it } from "vitest";
import { diaDeFecha, esQid, iso3DeCodigo, mandatosVigentes, referenciaGobierno } from "@/lib/dominios/historico/gobierno";

const m = (persona: string, rol: string, desde: string | null, hasta: string | null = null) => ({
  persona, rol, desde, hasta, precision: "day",
});

describe("mandatosVigentes", () => {
  const HOY = "2026-10-26";

  it("devuelve el jefe del Estado y el del Gobierno vigentes, en ese orden", () => {
    const r = mandatosVigentes(
      [
        m("Pedro Sánchez", "head_of_government", "2018-06-02"),
        m("Felipe VI", "head_of_state", "2014-06-19"),
        m("Mariano Rajoy", "head_of_government", "2011-12-21", "2018-06-01"),
        m("Juan Carlos I", "head_of_state", "1975-11-22", "2014-06-18"),
      ],
      HOY,
    );
    expect(r.map((x) => [x.rol, x.persona])).toEqual([
      ["head_of_state", "Felipe VI"],
      ["head_of_government", "Pedro Sánchez"],
    ]);
    expect(r.every((x) => !x.sinFecha && x.qid === null)).toBe(true);
  });

  it("cada vigente lleva el partido de su mandato (tarea 08), o null", () => {
    const pp = { sigla: "PP", nombre: "Partido Popular", posicion: "derecha", posicionLabel: "Derecha", editorial: false, fuente: "Wikidata" };
    const r = mandatosVigentes(
      [{ ...m("José María Aznar", "head_of_government", "1996-05-04", "2004-04-16"), partido: pp }, m("Juan Carlos I", "head_of_state", "1975-11-22", "2014-06-18")],
      "1996-07-01",
    );
    expect(r.map((x) => [x.persona, x.partido?.sigla ?? null])).toEqual([
      ["Juan Carlos I", null],
      ["José María Aznar", "PP"],
    ]);
  });

  it("con varios mandatos abiertos del mismo rol manda el que empezó el último (Australia)", () => {
    const r = mandatosVigentes(
      [m("Peter Cosgrove", "head_of_state", "2014-03-28"), m("Carlos III", "head_of_state", "2022-09-08")],
      HOY,
    );
    expect(r.map((x) => x.persona)).toEqual(["Carlos III"]);
  });

  it("un mandato abierto sin fecha de inicio solo cuenta si el rol no tiene ninguno fechado", () => {
    expect(
      mandatosVigentes([m("Edi Rama", "head_of_government", null), m("Otro", "head_of_government", "2020-01-01")], HOY)
        .map((x) => x.persona),
    ).toEqual(["Otro"]);
    const solo = mandatosVigentes([m("Edi Rama", "head_of_government", null)], HOY);
    expect(solo).toHaveLength(1);
    expect(solo[0]).toMatchObject({ persona: "Edi Rama", sinFecha: true, desde: null });
  });

  it("con dos sin fecha enseña los dos, ordenados, nunca más de dos", () => {
    const r = mandatosVigentes(
      [m("B", "head_of_state", null), m("C", "head_of_state", null), m("A", "head_of_state", null)],
      HOY,
    );
    expect(r.map((x) => x.persona)).toEqual(["A", "B"]);
  });

  it("un mandato ya terminado o que aún no ha empezado no es vigente", () => {
    expect(mandatosVigentes([m("X", "head_of_state", "1990-01-01", "2000-01-01")], HOY)).toEqual([]);
    expect(mandatosVigentes([m("X", "head_of_state", "2030-01-01")], HOY)).toEqual([]);
    // El último día de mandato todavía cuenta.
    expect(mandatosVigentes([m("X", "head_of_state", "1990-01-01", HOY)], HOY)).toHaveLength(1);
  });

  it("en una fecha pasada manda quien gobernaba entonces", () => {
    const ms = [
      m("Rajoy", "head_of_government", "2011-12-21", "2018-06-01"),
      m("Sánchez", "head_of_government", "2018-06-02"),
    ];
    expect(mandatosVigentes(ms, "2015-07-01").map((x) => x.persona)).toEqual(["Rajoy"]);
    expect(mandatosVigentes(ms, "2018-06-01").map((x) => x.persona)).toEqual(["Rajoy"]);
    expect(mandatosVigentes(ms, "2018-06-02").map((x) => x.persona)).toEqual(["Sánchez"]);
  });

  it("entiende las fechas antes de Cristo", () => {
    const ms = [m("César", "head_of_state", "0049-01-10 BC", "0044-03-15 BC")];
    expect(mandatosVigentes(ms, "0046-07-01 BC").map((x) => x.persona)).toEqual(["César"]);
    expect(mandatosVigentes(ms, "0043-07-01 BC")).toEqual([]);
    expect(mandatosVigentes(ms, "0050-07-01 BC")).toEqual([]);
  });

  it("una persona que llega como QID de Wikidata se marca, sin inventarle nombre", () => {
    const r = mandatosVigentes([m("Q1058", "head_of_government", "2014-05-26")], HOY);
    expect(r[0]).toMatchObject({ persona: "Q1058", qid: "Q1058" });
    expect(esQid("Q1058")).toBe(true);
    expect(esQid("Quique")).toBe(false);
  });

  it("sin mandatos, o con una fecha de referencia que no se entiende, no hay nadie", () => {
    expect(mandatosVigentes([], HOY)).toEqual([]);
    expect(mandatosVigentes([m("X", "head_of_state", "2000-01-01")], "ayer")).toEqual([]);
  });

  it("un mandato con una fecha que no se entiende se descarta en vez de contarse como abierto", () => {
    expect(mandatosVigentes([m("X", "head_of_state", "no-se-sabe")], HOY)).toEqual([]);
    expect(mandatosVigentes([m("X", "head_of_state", "2000-01-01", "no-se-sabe")], HOY)).toEqual([]);
  });

  it("otros roles salen después de los dos conocidos, por nombre, y el orden de entrada no importa", () => {
    const a = [m("P", "regent", "2020-01-01"), m("H", "head_of_government", "2020-01-01"), m("E", "head_of_state", "2020-01-01")];
    const r1 = mandatosVigentes(a, HOY).map((x) => x.rol);
    const r2 = mandatosVigentes([...a].reverse(), HOY).map((x) => x.rol);
    expect(r1).toEqual(["head_of_state", "head_of_government", "regent"]);
    expect(r2).toEqual(r1);
  });
});

describe("diaDeFecha", () => {
  it("ordena fechas AD y BC", () => {
    const d = (f: string) => diaDeFecha(f)!;
    expect(d("2000-01-01")).toBeGreaterThan(d("1999-12-31"));
    expect(d("0001-01-01")).toBeGreaterThan(d("0001-01-01 BC"));
    expect(d("0044-03-15 BC")).toBeGreaterThan(d("0049-01-10 BC"));
    expect(diaDeFecha("x")).toBeNull();
    expect(diaDeFecha(null)).toBeNull();
  });
});

describe("referenciaGobierno / iso3DeCodigo", () => {
  it("sin año del mapa, hoy; con año, el año", () => {
    const hoy = new Date("2026-10-26T12:00:00Z");
    expect(referenciaGobierno(null, hoy)).toEqual({ asOf: "2026-10-26", fecha: "2026-10-26" });
    expect(referenciaGobierno("1900", hoy)).toEqual({ asOf: "1900", fecha: "1900-07-01" });
    expect(referenciaGobierno("-0044", hoy).fecha).toBe("0044-07-01 BC");
  });

  it("solo un ISO-3 es un país del mapa", () => {
    expect(iso3DeCodigo("ESP")).toBe("ESP");
    for (const c of ["08", "ADM:493", "entidad:id:9", "esp", null, undefined, ""]) expect(iso3DeCodigo(c)).toBeNull();
  });
});
