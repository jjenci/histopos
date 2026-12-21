// La regla de reparto como DATO (generalización, fase 5, P4): un catálogo sintético —ni jurisdicciones,
// ni siglas, ni circunscripciones reales— con la regla en el fixture. El motor nuevo (`repartir`,
// `simularConRegla`, `verificarRegla`) aplica la que se le da, sin método ni barrera por defecto.

import { describe, expect, it } from "vitest";
import { repartir, type CircunscripcionReparto, type ReglaReparto } from "@/lib/dominios/electoral/motor/reparto";
import { reglaElegida, simularConRegla } from "@/lib/dominios/electoral/motor/simular";
import { emptyEdits, type Edits } from "@/lib/dominios/electoral/motor/edits";
import { verificarRegla, type CircunscripcionPublicada } from "@/lib/dominios/electoral/motor/verificar";

const regla = (r: Partial<ReglaReparto> = {}): ReglaReparto => ({
  metodo: "dhondt",
  umbralPct: 0.05,
  umbralAmbito: "cada_circunscripcion",
  umbralBase: "validos",
  ...r,
});

// 20 escaños y 1.000 válidos: sin barrera, `d` (4,9 %) se lleva el vigésimo (49 frente a 450/10 = 45).
const CIRC_20: CircunscripcionReparto = {
  clave: "uno",
  magnitud: 20,
  validos: 1000,
  votos: { a: 450, b: 300, c: 200, d: 49 },
};

const escanosDe = (r: ReturnType<typeof repartir>, clave = "uno") =>
  Object.fromEntries(Object.entries(r.porCircunscripcion[clave]).filter(([, n]) => n > 0));

describe("barrera por circunscripción, como dato", () => {
  it("D'Hondt con el 5 %: un 4,9 % se queda sin escaño", () => {
    const r = repartir(regla(), [CIRC_20]);
    expect(r.noSoportada).toBeNull();
    expect(escanosDe(r)).toEqual({ a: 10, b: 6, c: 4 });
    expect(r.porCircunscripcion.uno.d).toBe(0);
    expect(r.totales).toEqual({ a: 10, b: 6, c: 4 });
  });

  it("cambiar la barrera del fixture cambia los escaños", () => {
    expect(escanosDe(repartir(regla({ umbralPct: 0.03 }), [CIRC_20]))).toEqual({ a: 9, b: 6, c: 4, d: 1 });
    expect(escanosDe(repartir(regla({ umbralPct: null, umbralAmbito: null }), [CIRC_20]))).toEqual({ a: 9, b: 6, c: 4, d: 1 });
  });

  it("la base de la barrera: sobre emitidos pesa más que sobre válidos", () => {
    const c = { ...CIRC_20, validos: 1002, emitidos: 1102, votos: { ...CIRC_20.votos, d: 52 } };
    expect(escanosDe(repartir(regla(), [c])).d).toBe(1); // 52 ≥ 5 % de 1.002
    expect(escanosDe(repartir(regla({ umbralBase: "emitidos" }), [c])).d).toBeUndefined(); // 52 < 5 % de 1.102
    expect(repartir(regla({ umbralBase: "emitidos" }), [CIRC_20]).noSoportada).toBe("barrera_sin_base");
  });

  it("una circunscripción con método propio no lleva la barrera de la regla", () => {
    const r = repartir(regla(), [{ ...CIRC_20, metodo: "sainte_lague" }]);
    expect(r.porCircunscripcion.uno.d).toBe(1);
  });
});

describe("barrera sobre el total (la suma de las circunscripciones)", () => {
  // `x` tiene el 20 % en «uno» pero el 2 % del total (200 de 10.000).
  const CIRCS: CircunscripcionReparto[] = [
    { clave: "uno", magnitud: 4, validos: 1000, votos: { p: 500, q: 300, x: 200 } },
    { clave: "dos", magnitud: 4, validos: 9000, votos: { p: 5000, q: 4000 } },
  ];

  it("por circunscripción, `x` entra; sobre el total del 3 %, no", () => {
    expect(escanosDe(repartir(regla({ umbralPct: 0.03 }), CIRCS))).toEqual({ p: 2, q: 1, x: 1 });
    const total = repartir(regla({ umbralPct: 0.03, umbralAmbito: "total" }), CIRCS);
    expect(escanosDe(total)).toEqual({ p: 3, q: 1 });
    expect(escanosDe(total, "dos")).toEqual({ p: 2, q: 2 });
    expect(total.totales).toEqual({ p: 5, q: 3 });
  });

  it("con el 1,5 % sobre el total, `x` entra", () => {
    expect(escanosDe(repartir(regla({ umbralPct: 0.015, umbralAmbito: "total" }), CIRCS))).toEqual({ p: 2, q: 1, x: 1 });
  });
});

describe("otro método de los que el motor implementa", () => {
  const C: CircunscripcionReparto = {
    clave: "uno",
    magnitud: 10,
    validos: 840000,
    votos: { a: 340000, b: 280000, c: 160000, d: 60000 },
  };
  it("Sainte-Laguë da un escaño a la pequeña que D'Hondt no", () => {
    const sinBarrera = { umbralPct: null, umbralAmbito: null } as const;
    expect(escanosDe(repartir(regla(sinBarrera), [C]))).toEqual({ a: 4, b: 4, c: 2 });
    expect(escanosDe(repartir(regla({ ...sinBarrera, metodo: "sainte_lague" }), [C]))).toEqual({ a: 4, b: 3, c: 2, d: 1 });
    expect(escanosDe(repartir(regla({ ...sinBarrera, metodo: "hare" }), [C]))).toEqual({ a: 4, b: 3, c: 2, d: 1 });
  });
});

describe("lo que el motor no hace, lo dice", () => {
  it("sin regla no reparte (no hay método ni barrera por defecto)", () => {
    const r = repartir(null, [CIRC_20]);
    expect(r).toEqual({ noSoportada: "sin_regla", porCircunscripcion: {}, totales: {}, fijas: [] });
  });

  it("barrera regional, ámbito desconocido o método de la regla que no implementa: no soportada", () => {
    expect(repartir(regla({ umbralAmbito: "regional" }), [CIRC_20]).noSoportada).toBe("barrera_regional");
    expect(repartir(regla({ umbralAmbito: null }), [CIRC_20]).noSoportada).toBe("barrera_sin_ambito");
    expect(repartir(regla({ metodo: "voto_limitado", umbralPct: null }), [CIRC_20]).noSoportada).toBe("metodo_no_implementado");
  });

  it("una circunscripción con un método que no implementa, o sin magnitud, queda fija", () => {
    const r = repartir(regla(), [
      CIRC_20,
      { ...CIRC_20, clave: "dos", metodo: "mayoritario_plurinominal" },
      { ...CIRC_20, clave: "tres", magnitud: null },
    ]);
    expect(r.fijas).toEqual([
      { clave: "dos", motivo: "metodo_no_implementado" },
      { clave: "tres", motivo: "sin_magnitud" },
    ]);
    expect(r.totales).toEqual({ a: 10, b: 6, c: 4 });
  });

  it("un empate exacto en el último escaño (cociente y votos) es un sorteo: fija", () => {
    const r = repartir(regla({ umbralPct: null, umbralAmbito: null }), [
      { clave: "uno", magnitud: 3, validos: 400, votos: { a: 200, b: 100, c: 100 } },
    ]);
    expect(r.fijas).toEqual([{ clave: "uno", motivo: "empate" }]);
  });
});

describe("verificarRegla", () => {
  const publicada = (escanos: Record<string, number>, extra: Partial<CircunscripcionPublicada> = {}): CircunscripcionPublicada => ({
    ...CIRC_20,
    escanos,
    ...extra,
  });

  it("reproduce si cada circunscripción da lo publicado; si no, dice dónde", () => {
    expect(verificarRegla({ regla: regla(), circunscripciones: [publicada({ a: 10, b: 6, c: 4 })] })).toEqual({
      veredicto: "reproduce",
      motivo: null,
      comparadas: 1,
      diferencias: [],
      fijas: [],
    });
    const v = verificarRegla({ regla: regla({ umbralPct: 0.03 }), circunscripciones: [publicada({ a: 10, b: 6, c: 4 })] });
    expect(v.veredicto).toBe("no_reproduce");
    expect(v.diferencias).toEqual([{ clave: "uno", publicado: { a: 10, b: 6, c: 4 }, calculado: { a: 9, b: 6, c: 4, d: 1 } }]);
  });

  it("deja fuera las fijas y las vacantes; sin nada que comparar, no soportada", () => {
    const v = verificarRegla({
      regla: regla(),
      circunscripciones: [
        publicada({ a: 10, b: 6, c: 4 }),
        publicada({ a: 1 }, { clave: "dos", metodo: "mayoritario_plurinominal" }),
        publicada({ a: 10, b: 6, c: 3 }, { clave: "tres" }),
      ],
    });
    expect(v.veredicto).toBe("reproduce");
    expect(v.comparadas).toBe(1);
    expect(v.fijas).toEqual([
      { clave: "dos", motivo: "metodo_no_implementado" },
      { clave: "tres", motivo: "vacantes" },
    ]);
    const nada = verificarRegla({ regla: regla(), circunscripciones: [publicada({ a: 1 }, { metodo: "mayoritario_plurinominal" })] });
    expect(nada).toMatchObject({ veredicto: "no_soportada", motivo: "nada_que_comparar" });
    expect(verificarRegla({ regla: null, circunscripciones: [publicada({ a: 10 })] })).toMatchObject({
      veredicto: "no_soportada",
      motivo: "sin_regla",
    });
  });

  it("agrupar antes de repartir (por partido) puede no reproducir lo que por candidatura sí", () => {
    // Dos candidaturas del mismo partido por separado: ninguna llega al tercer escaño (a/2 = 250);
    // juntas (270), sí.
    const c: CircunscripcionPublicada = {
      clave: "uno",
      magnitud: 3,
      validos: 1070,
      votos: { a: 500, b: 300, r1: 140, r2: 130 },
      escanos: { a: 2, b: 1 },
    };
    const sinBarrera = regla({ umbralPct: null, umbralAmbito: null });
    expect(verificarRegla({ regla: sinBarrera, circunscripciones: [c] }).veredicto).toBe("reproduce");
    const porPartido = verificarRegla({ regla: sinBarrera, circunscripciones: [c] }, { agrupar: (k) => (k.startsWith("r") ? "rojo" : k) });
    expect(porPartido.diferencias).toEqual([{ clave: "uno", publicado: { a: 2, b: 1 }, calculado: { a: 1, b: 1, rojo: 1 } }]);
  });
});

describe("simularConRegla: por candidatura, presentado por partido", () => {
  const POR_CANDIDATURA = { porCandidatura: true };
  const eleccion = {
    regla: regla({ umbralPct: null, umbralAmbito: null }),
    circunscripciones: [
      { clave: "uno", magnitud: 3, validos: 1000, votos: { a: 500, b: 300, r1: 110, r2: 90 } },
    ] satisfies CircunscripcionReparto[],
    partidoDe: { a: "azul", b: "verde", r1: "rojo", r2: "rojo" },
  };

  it("sin cambios, el reparto por candidatura (el partido con dos candidaturas no suma)", () => {
    const r = simularConRegla(eleccion, {}, POR_CANDIDATURA);
    expect(r.porCircunscripcion.uno).toEqual({ azul: 2, verde: 1, rojo: 0 });
    expect(r.totales).toEqual({ azul: 2, verde: 1 });
    expect(r.total).toEqual({ azul: 500, verde: 300, rojo: 200 });
  });

  it("el swing de un partido se reparte entre sus candidaturas en proporción", () => {
    // +25 pp al rojo (250 votos): r1 pasa de 110 a 247,5 y r2 de 90 a 202,5; azul y verde ceden en
    // proporción (343,75 y 206,25). r1 saca el segundo escaño; r2 (202,5) se queda detrás de verde.
    const r = simularConRegla(eleccion, { deltas: { rojo: 25 } }, POR_CANDIDATURA);
    expect(r.total.rojo).toBeCloseTo(450, 9);
    expect(r.total.azul).toBeCloseTo(343.75, 9);
    expect(r.total.verde).toBeCloseTo(206.25, 9);
    expect(r.porCircunscripcion.uno).toEqual({ azul: 1, verde: 1, rojo: 1 });
    // Por partido (450 juntos) el rojo se llevaría dos: el reparto es por candidatura.
    expect(r.totales).toEqual({ azul: 1, verde: 1, rojo: 1 });
  });

  it("un trasvase a un partido sin candidatura en la circunscripción compite con la suya", () => {
    const r = simularConRegla(eleccion, { transferencias: [{ desde: "azul", hacia: "nuevo", pct: 60 }] }, POR_CANDIDATURA);
    expect(r.total).toEqual({ azul: 200, verde: 300, rojo: 200, nuevo: 300 });
    expect(r.porCircunscripcion.uno).toMatchObject({ verde: 1, nuevo: 1 });
  });

  it("la regla de un «¿y si…?» explícito sustituye a la de la elección", () => {
    // Con el 35 %, solo el azul pasa.
    const r = simularConRegla(eleccion, { regla: regla({ umbralPct: 0.35 }) }, POR_CANDIDATURA);
    expect(r.totales).toEqual({ azul: 3 });
    expect(simularConRegla({ ...eleccion, regla: null }, {}, POR_CANDIDATURA).noSoportada).toBe("sin_regla");
  });
});

describe("simularConRegla: todas las operaciones del escenario, en los dos modos (P7a)", () => {
  const POR_CANDIDATURA = { porCandidatura: true };
  const POR_PARTIDO = { porCandidatura: false };
  // `rojo` se presenta con dos candidaturas que juntas (280) superan al segundo cociente del azul (250).
  const eleccion = {
    regla: regla({ umbralPct: null, umbralAmbito: null }),
    circunscripciones: [
      { clave: "uno", magnitud: 3, validos: 1000, votos: { a: 500, b: 220, r1: 150, r2: 130 } },
    ] satisfies CircunscripcionReparto[],
    partidoDe: { a: "azul", b: "verde", r1: "rojo", r2: "rojo" },
  };
  const ed = (e: Partial<Edits>): Edits => ({ ...emptyEdits(), ...e });

  it("por partido, las dos candidaturas del rojo suman antes de repartir; por candidatura, no", () => {
    expect(simularConRegla(eleccion, {}, POR_PARTIDO).porCircunscripcion.uno).toEqual({ azul: 2, verde: 0, rojo: 1 });
    expect(simularConRegla(eleccion, {}, POR_CANDIDATURA).porCircunscripcion.uno).toEqual({ azul: 2, verde: 1, rojo: 0 });
  });

  it("la edición de votos de un partido se reparte entre sus candidaturas en proporción", () => {
    // El rojo a 560: r1 300 y r2 260; los válidos pasan a 1.280 (los blancos se conservan).
    const r = simularConRegla(eleccion, { edits: ed({ votos: { uno: { rojo: 560 } } }) }, POR_CANDIDATURA);
    expect(r.circunscripciones.uno).toMatchObject({ validos: 1280, votos: { azul: 500, verde: 220, rojo: 560 } });
    expect(r.porCircunscripcion.uno).toEqual({ azul: 1, verde: 0, rojo: 2 });
  });

  it("la edición de los válidos mueve la barrera", () => {
    const conBarrera = { ...eleccion, regla: regla({ umbralPct: 0.25 }) };
    expect(conBarrera.regla.umbralAmbito).toBe("cada_circunscripcion");
    expect(simularConRegla(conBarrera, {}, POR_CANDIDATURA).porCircunscripcion.uno).toMatchObject({ azul: 3, verde: 0 });
    const r = simularConRegla(conBarrera, { edits: ed({ participacion: { uno: { validos: 800 } } }) }, POR_CANDIDATURA);
    expect(r.porCircunscripcion.uno).toMatchObject({ azul: 2, verde: 1 });
    expect(r.circunscripciones.uno.validos).toBe(800);
  });

  it("la edición de escaños cambia la magnitud", () => {
    const r = simularConRegla(eleccion, { edits: ed({ escanos: { uno: 5 } }) }, POR_CANDIDATURA);
    expect(r.porCircunscripcion.uno).toEqual({ azul: 3, verde: 1, rojo: 1 });
    expect(r.circunscripciones.uno.magnitud).toBe(5);
  });

  it("una cadena de escenarios se aplica en orden: el swing del padre y luego el trasvase del hijo", () => {
    // +10 pp al rojo (380; azul y verde ceden en proporción) y después la mitad del rojo al verde.
    const r = simularConRegla(eleccion, [{ deltas: { rojo: 10 } }, { transferencias: [{ desde: "rojo", hacia: "verde", pct: 50 }] }], POR_PARTIDO);
    expect(r.total.rojo).toBeCloseTo(190, 9);
    expect(r.total.verde).toBeCloseTo(190 + (220 * 620) / 720, 9);
    expect(r.total.azul).toBeCloseTo((500 * 620) / 720, 9);
  });

  it("la regla elegida en el editor toma de la elección dónde y sobre qué se mide la barrera", () => {
    const deLaEleccion = regla({ umbralAmbito: "total", umbralBase: "emitidos" });
    expect(reglaElegida("sainte_lague", 0.05, deLaEleccion)).toEqual({
      metodo: "sainte_lague",
      umbralPct: 0.05,
      umbralAmbito: "total",
      umbralBase: "emitidos",
    });
    expect(reglaElegida("hare", 0, deLaEleccion).umbralAmbito).toBeNull();
    expect(reglaElegida("dhondt", 0.03, null)).toMatchObject({ umbralAmbito: "cada_circunscripcion", umbralBase: "validos" });
  });
});
