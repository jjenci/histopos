// Decisión 9 (generalización, fase 5, P4): ¿reproduce la regla de la BD los escaños publicados? Un `it`
// por elección volcada (`fixtures/reparto/`, `scripts/electoral/volcar-reparto.mjs`): el veredicto que
// calcula `verificarRegla` —por candidatura, como se presentaron— tiene que ser el anotado en
// `veredictos.tsv`. Cambiar un veredicto exige cambiar el TSV en el mismo commit.
//
// Aparte, documentado: repartiendo por partido canónico (lo que hace HOY el simulador), Navarra no da lo
// publicado en 2015-12-20 ni en 2019-04-28 (GBAI y EH Bildu se presentaron por separado y el partido
// canónico los funde). Son las mismas dos diferencias que `lib/__tests__/simulacionNula.test.ts` anota
// para el motor de hoy, y la simulación que se ve sigue así (decisión D-1 del dueño, pendiente).

import { describe, expect, it } from "vitest";
import { simularConRegla } from "@/lib/dominios/electoral/motor/simular";
import { verificarRegla, type VeredictoRegla } from "@/lib/dominios/electoral/motor/verificar";
import {
  eleccionesVolcadas,
  leerVolcada,
  partidoCanonico,
  publicada,
  simulable,
  veredictosAnotados,
  type EleccionVolcada,
} from "./_reparto";

/** El veredicto en la forma del TSV. */
const enTsv = (v: VeredictoRegla) => ({
  veredicto: v.veredicto === "no_soportada" ? `no_soportada:${v.motivo}` : v.veredicto,
  diferencias: String(v.diferencias.length),
  fijas: String(v.fijas.length),
});

const ANOTADOS = veredictosAnotados();

describe("la regla de la BD reproduce los escaños publicados (por candidatura)", () => {
  it("hay un veredicto anotado por cada elección volcada, y las 10 generales están", () => {
    expect(ANOTADOS.map((a) => a.eleccion)).toEqual(eleccionesVolcadas());
    expect(ANOTADOS).toHaveLength(10);
    expect(ANOTADOS.every((a) => a.veredicto !== "pendiente")).toBe(true);
  });

  it.each(ANOTADOS.map((a) => [a.eleccion, a] as const))("%s: el veredicto calculado es el anotado", (eleccion, anotado) => {
    const e = leerVolcada(eleccion);
    expect(e.jurisdiccion).toBe(anotado.jurisdiccion);
    const v = verificarRegla(publicada(e));
    expect(enTsv(v)).toEqual({ veredicto: anotado.veredicto, diferencias: anotado.diferencias, fijas: anotado.fijas });
    if (v.veredicto === "reproduce") expect(v.comparadas + v.fijas.length).toBe(e.circunscripciones.length);
  });
});

/** Navarra: la circunscripción de las dos diferencias por partido canónico. */
const navarra = (e: EleccionVolcada) => {
  const c = e.circunscripciones.find((x) => x.nombre === "Navarra");
  if (!c) throw new Error(`${e.eleccion} sin Navarra`);
  return c.clave;
};

/** Por partido canónico: elección → lo publicado y lo calculado en Navarra (solo quien saca escaño). */
const DIFERENCIAS_POR_PARTIDO: Record<string, { publicado: Record<string, number>; calculado: Record<string, number> }> = {
  // Navarra (5): PP 102.244, PODEMOS 81.216, PSOE 54.856, EH Bildu 34.939 y GBAI 30.642 por separado;
  // juntos (65.581) superan al segundo cociente de Podemos (40.608).
  "generales-2015-12-20": {
    publicado: { "PODEMOS-IU-EQUO": 2, PP: 2, PSOE: 1 },
    calculado: { "EH-BILDU": 1, "PODEMOS-IU-EQUO": 1, PP: 2, PSOE: 1 },
  },
  // Navarra (5): NA+ 107.619, PSOE 94.551, PODEMOS-IU 68.393, EH Bildu 46.765 y GBAI 22.309; juntos
  // (69.074) superan al segundo cociente del PSOE (47.275,5).
  "generales-2019-04-28": {
    publicado: { "NA+": 2, "PODEMOS-IU-EQUO": 1, PSOE: 2 },
    calculado: { "EH-BILDU": 1, "NA+": 2, "PODEMOS-IU-EQUO": 1, PSOE: 1 },
  },
};

describe("por partido canónico (lo que reparte hoy el simulador): Navarra en 2015-12 y 2019-04", () => {
  it.each(eleccionesVolcadas())("%s", (eleccion) => {
    const e = leerVolcada(eleccion);
    const v = verificarRegla(publicada(e), { agrupar: partidoCanonico(e) });
    const esperada = DIFERENCIAS_POR_PARTIDO[eleccion];
    if (!esperada) {
      expect(v.veredicto).toBe("reproduce");
      return;
    }
    expect(v.veredicto).toBe("no_reproduce");
    expect(v.diferencias).toEqual([{ clave: navarra(e), ...esperada }]);
  });
});

describe("la simulación sin cambios con el motor nuevo da lo publicado, presentado por partido", () => {
  it.each(eleccionesVolcadas())("%s", (eleccion) => {
    const e = leerVolcada(eleccion);
    const r = simularConRegla(simulable(e), {}, { porCandidatura: true });
    expect(r.noSoportada).toBeNull();
    expect(r.fijas).toEqual([]);
    const canonico = partidoCanonico(e);
    let total = 0;
    for (const c of e.circunscripciones) {
      const publicado: Record<string, number> = {};
      for (const [k, n] of Object.entries(c.escanos)) publicado[canonico(k)] = (publicado[canonico(k)] ?? 0) + n;
      const simulado = Object.fromEntries(Object.entries(r.porCircunscripcion[c.clave]).filter(([, n]) => n > 0));
      expect(simulado).toEqual(publicado);
      total += Object.values(simulado).reduce((s, n) => s + n, 0);
    }
    expect(total).toBe(350);
    // Los votos no se tocan: el total por partido es la suma de sus candidaturas.
    const votos = Object.values(r.total).reduce((s, v) => s + v, 0);
    expect(votos).toBe(e.circunscripciones.reduce((s, c) => s + Object.values(c.votos).reduce((t, v) => t + v, 0), 0));
  });
});
