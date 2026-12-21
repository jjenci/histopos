/**
 * Paridad con la ingesta del reparto por proxy (149): `lib/core/repartoProxy.ts` es una
 * copia de `pesos_proxy` y `elige_periodo` de `hist_reparto.py`, y estos casos dorados son
 * sus salidas en Python. La misma fixture vive en `datamaps-ingest/ingest/tests/fixtures/`
 * y su suite la recorre contra el código de verdad.
 *
 * Sincronía de las dos copias: OPT-IN, como `metaDatoBd.test.ts`. Con
 * `INGEST_FIXTURE=<ruta a la copia de la ingesta>` se comprueba que son idénticas.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import casos from "./fixtures/reparto_proxy_casos.json";
import {
  eligePeriodo,
  masasDe,
  pesosProxy,
  redondeaComoPython,
  sumaComoPython,
  type ReglaPeriodo,
} from "@/lib/core/repartoProxy";

type Caso = {
  caso: string;
  pesos_area: [number, number, number][];
  masas: [number, number, number][];
  anio_proxy: number | null;
  esperado: {
    filas: [number, number, number, Record<string, number | null>][];
    origenes_con_proxy: number;
    origenes_sin_bloque: number;
    negativos: number[];
    corregidos: [number, number][];
  };
};

// El JSON se infiere con tipos demasiado anchos (number[][]): se fija la forma a mano.
const CASOS = casos.pesos_proxy as unknown as Caso[];

describe("pesosProxy · casos dorados de la ingesta", () => {
  it.each(CASOS.map((c) => [c.caso, c] as const))("%s", (_n, c) => {
    const r = pesosProxy(
      c.pesos_area.map(([origen, destino, pesoOrigen]) => ({ origen, destino, pesoOrigen })),
      masasDe(c.masas),
      { anioProxy: c.anio_proxy },
    );
    // Igualdad EXACTA (toEqual compara con Object.is): al último decimal.
    expect(r.filas.map((f) => [f.origen, f.destino, f.pesoOrigen, f.detalles])).toEqual(c.esperado.filas);
    expect(r.origenesConProxy).toBe(c.esperado.origenes_con_proxy);
    expect(r.origenesSinBloque).toBe(c.esperado.origenes_sin_bloque);
    expect(r.negativos).toEqual(c.esperado.negativos);
    expect(r.corregidos).toEqual(c.esperado.corregidos);
  });

  it("la fixture cubre 5/4/1, el empate de redondeo y el truncado", () => {
    const nombres = CASOS.map((c) => c.caso);
    expect(nombres).toEqual(expect.arrayContaining([
      "castilla_aragon_navarra_1500_proxy_5_4_1", "portugal_sin_proxy_suma_0_98", "un_solo_destino_con_masa",
      "masa_total_cero", "masa_negativa", "suma_mayor_que_uno_se_trunca", "empate_de_redondeo_al_par",
    ]));
  });
});

describe("eligePeriodo · casos dorados", () => {
  it.each(casos.elige_periodo.map((p) => [p.nota, p] as const))("%s", (_n, p) => {
    expect(eligePeriodo(p.regla as unknown as ReglaPeriodo, p.anios, p.anio)).toBe(p.esperado);
  });
});

describe("lo que hay que imitar de Python", () => {
  it("round al par en los empates exactos, correcto fuera de ellos", () => {
    expect(redondeaComoPython(0.0078125, 6)).toBe(0.007812);
    expect(Number((0.0078125).toFixed(6))).toBe(0.007813); // por qué hace falta
    expect(redondeaComoPython(0.9921875, 6)).toBe(0.992188);
    expect(redondeaComoPython(2.5, 0)).toBe(2);
    expect(redondeaComoPython(3.5, 0)).toBe(4);
    expect(redondeaComoPython(-0.0078125, 6)).toBe(-0.007812);
    // 1,005 es 1,00499999… en binario: no es empate, baja.
    expect(redondeaComoPython(1.005, 2)).toBe(1);
    expect(redondeaComoPython(1234.56789, 3)).toBe(1234.568);
  });

  it("sum de floats compensada (Python 3.12)", () => {
    expect(sumaComoPython([0.1, 0.2, 0.3])).toBe(0.6);
    expect(0.1 + 0.2 + 0.3).not.toBe(0.6);
    expect(sumaComoPython([1e100, 1, -1e100])).toBe(1);
    expect(sumaComoPython([])).toBe(0);
  });
});

describe.skipIf(!process.env.INGEST_FIXTURE)("sincronía con la copia de la ingesta", () => {
  it("las dos fixtures son idénticas", () => {
    const otra = JSON.parse(readFileSync(process.env.INGEST_FIXTURE!, "utf-8"));
    expect(otra).toEqual(casos);
  });
});
