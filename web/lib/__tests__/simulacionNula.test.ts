// Simulación nula con el motor de HOY (generalización, fase 5, P0): una simulación recién creada, sin
// swing, trasvases ni ediciones (la regla por defecto: D'Hondt con barrera del 3 % por circunscripción),
// resuelta sobre la baseline grabada de cada una de las 10 generales (`fixtures/electoral/`), da los
// escaños publicados en cada circunscripción y en total.
//
// Salvo dos, anotadas aquí como lo que el motor da HOY, con sus cifras: Navarra en 2015-12-20 y en
// 2019-04-28. El motor reparte por partido canónico y la baseline funde en EH-BILDU dos candidaturas que
// se presentaron por separado (GBAI y EH Bildu): con sus votos juntos superan a la última candidatura que
// sacó escaño (Podemos en 2015, el PSOE en 2019-04). El paso que cambie el motor (reparto por
// candidatura, decisión D-1 del dueño) tiene que ver moverse ESTAS dos entradas a propósito: si
// desaparecen sin que se haya cambiado el motor, o aparece otra, el test falla.

import { describe, expect, it } from "vitest";
import { versionNueva } from "@/lib/core/escenario";
import { operacionSimulacion } from "@/lib/dominios/electoral/simulacion";
import { esResultado } from "@/lib/dominios/electoral/tipos";
import type { ResultadoAmbito } from "@/lib/dominios/electoral/tipos";
import type { CircunscripcionBase } from "@/lib/types";
import { ELECCIONES_DORADO, baselineGrabada, resultadosGrabados } from "./_doradoElectoral";
import { plana } from "@/lib/__tests__/_bloque";

type Escanos = Record<string, number>;

/** Lo que HOY difiere de lo publicado: elección → circunscripción (clave) → escaños publicados y simulados. */
const DIFERENCIAS_HOY: Record<string, Record<string, { publicado: Escanos; simulado: Escanos }>> = {
  "generales-2015-12-20": {
    "31": {
      publicado: { PP: 2, "PODEMOS-IU-EQUO": 2, PSOE: 1 },
      simulado: { PP: 2, "PODEMOS-IU-EQUO": 1, "EH-BILDU": 1, PSOE: 1 },
    },
  },
  "generales-2019-04-28": {
    "31": {
      publicado: { "NA+": 2, PSOE: 2, "PODEMOS-IU-EQUO": 1 },
      simulado: { "NA+": 2, PSOE: 1, "EH-BILDU": 1, "PODEMOS-IU-EQUO": 1 },
    },
  },
};

const conEscanos = (it: ResultadoAmbito): Escanos =>
  Object.fromEntries(plana(it).partidos.filter((p) => p.escanos > 0).map((p) => [p.sigla, p.escanos]));

function simularSinCambios(eleccion: string) {
  const r = resultadosGrabados(eleccion);
  const b = baselineGrabada(eleccion);
  const filas = r.items as unknown as ResultadoAmbito[];
  const circunscripciones: CircunscripcionBase[] = b.circunscripciones.map((c) => ({
    clave: c.clave, nombre: c.nombre, escanos: c.escanos, votos_validos: c.votos_validos,
    votos_por_partido: c.votos_por_partido,
    // La respuesta trae null donde el tipo dice opcional; el motor los lee con `??`, así que es lo mismo.
    censo: c.censo ?? undefined, votantes: c.votantes ?? undefined, blancos: c.blancos ?? undefined, nulos: c.nulos ?? undefined,
  }));
  // La simulación como operación del escenario (fase 5, P7b; antes `resolveScenario`).
  const simuladas = operacionSimulacion(versionNueva("nula", "Sin cambios"), new Map())!.sobreCircunscripciones(circunscripciones, filas, b.partidos);
  return { filas, simuladas };
}

describe("simulación sin cambios con el motor de hoy (las 10 generales)", () => {
  it.each(ELECCIONES_DORADO)("%s: da lo publicado salvo lo anotado como hoy", (eleccion) => {
    const { filas, simuladas } = simularSinCambios(eleccion);
    expect(simuladas).toHaveLength(filas.length);
    const diferencias: Record<string, { publicado: Escanos; simulado: Escanos }> = {};
    let total = 0;
    for (const [i, real] of filas.entries()) {
      const sim = simuladas[i];
      expect(sim.clave).toBe(real.clave);
      if (!esResultado(sim)) throw new Error(`${real.clave} sin resultado simulado`);
      const publicado = conEscanos(real);
      const simulado = conEscanos(sim);
      // La magnitud y la participación no se tocan.
      expect(plana(sim).escanos_circunscripcion).toBe(plana(real).escanos_circunscripcion);
      expect(plana(sim).participacion?.validos).toBe(plana(real).participacion?.validos);
      expect(Object.values(simulado).reduce((s, n) => s + n, 0)).toBe(plana(real).escanos_circunscripcion);
      total += Object.values(simulado).reduce((s, n) => s + n, 0);
      if (JSON.stringify(Object.entries(publicado).sort()) !== JSON.stringify(Object.entries(simulado).sort())) {
        diferencias[real.clave] = { publicado, simulado };
      }
    }
    expect(total).toBe(350);
    expect(diferencias).toEqual(DIFERENCIAS_HOY[eleccion] ?? {});
  });

  it("las diferencias de hoy son solo de Navarra (un escaño que cambia de manos) en 2015-12 y 2019-04", () => {
    expect(Object.keys(DIFERENCIAS_HOY).sort()).toEqual(["generales-2015-12-20", "generales-2019-04-28"]);
    for (const [eleccion, porClave] of Object.entries(DIFERENCIAS_HOY)) {
      const navarra = resultadosGrabados(eleccion).items.find((it) => it.clave === "31");
      expect(navarra?.nombre).toBe("Navarra");
      expect(Object.keys(porClave)).toEqual(["31"]);
    }
  });
});
