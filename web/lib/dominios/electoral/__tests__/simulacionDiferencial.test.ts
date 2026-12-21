// El diferencial del motor nuevo de simulación (generalización, fase 5, P7a): para las 10 generales y
// una batería de escenarios con todas las operaciones de hoy (swing, trasvases, ediciones de votos, de
// escaños y de participación, partidos ocultos, método y barrera elegidos, escenarios derivados), el
// motor con la regla como dato (`simularConRegla`).
//
//  - Por partido (`porCandidatura: false`, el interruptor de `conservar.ts` como está): P7a lo comparó
//    aquí con el camino que usaba la interfaz (`resolveScenario`): 0 diferencias. Desde P7b ese camino ya
//    no existe (la interfaz simula con este motor) y la comparación con lo de antes es el diferencial de
//    `simulacionOperacion.test.ts` (huellas grabadas con el camino viejo). Aquí queda que la batería mueve
//    escaños de verdad.
//  - Por candidatura (`true`): coincide con el modo por partido salvo en las circunscripciones donde dos
//    candidaturas comparten partido canónico, que son las de `fixtures/simulacion/candidaturas-compartidas.tsv`
//    (lo que verá cambiar el dueño si enciende el interruptor). Que sin cambios da lo publicado lo
//    prueba `reglaReproduceEscanos.test.ts`.
//
// Bases: los votos por candidatura volcados por P4 (`fixtures/reparto/`), con cada circunscripción por su
// clave (`id:N`); para elegir los protagonistas de la batería, la baseline por partido grabada por P0
// (`lib/__tests__/fixtures/electoral/`). Sin red ni BD. Regenerar el fixture de las compartidas:
// `DM_REGENERAR_COMPARTIDAS=1 vitest run lib/dominios/electoral/__tests__/simulacionDiferencial.test.ts`.

import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { claveDeEntidad } from "@/lib/core/clave";
import type { ResultadoAmbito } from "@/lib/dominios/electoral/tipos";
import { CONSERVAR, modoSimulacion } from "@/lib/dominios/electoral/conservar";
import { emptyEdits, type Edits } from "@/lib/dominios/electoral/motor/edits";
import {
  reglaElegida,
  simularConRegla,
  type EleccionSimulable,
  type ModoSimulacion,
  type OpsSimulacion,
  type ResultadoSimulado,
} from "@/lib/dominios/electoral/motor/simular";
import { DEFAULT_METHOD, type ApportionMethod } from "@/lib/dominios/electoral/motor/apportion";
import { BARRERA_POR_DEFECTO } from "@/lib/dominios/electoral/reglas";
import type { Deltas, Transferencia } from "@/lib/dominios/electoral/motor/swing";
import type { CircunscripcionBase } from "@/lib/types";
import { ELECCIONES_DORADO, baselineGrabada, resultadosGrabados } from "@/lib/__tests__/_doradoElectoral";
import { leerVolcada, publicada, type EleccionVolcada } from "./_reparto";

const POR_PARTIDO: ModoSimulacion = { porCandidatura: false };
const POR_CANDIDATURA: ModoSimulacion = { porCandidatura: true };
const FIXTURE_COMPARTIDAS = path.join(__dirname, "fixtures", "simulacion", "candidaturas-compartidas.tsv");

/** Un escenario de hoy: sus operaciones electorales (las de `OpsElectorales`, sin `eleccionId`). */
interface Capa {
  deltas?: Deltas;
  transferencias?: Transferencia[];
  edits?: Partial<Edits>;
  method?: ApportionMethod;
  umbralPct?: number;
}

/** Un caso de la batería: la cadena de escenarios, del más lejano al propio. */
interface Caso {
  nombre: string;
  cadena: Capa[];
}

/** Lo que se necesita de una elección para los dos motores. */
interface Datos {
  eleccion: string;
  volcada: EleccionVolcada;
  baseHoy: CircunscripcionBase[];
  partidos: { sigla: string; color: string }[];
  filas: ResultadoAmbito[];
  nueva: EleccionSimulable;
}

function datos(eleccion: string): Datos {
  const b = baselineGrabada(eleccion);
  const r = resultadosGrabados(eleccion);
  const volcada = leerVolcada(eleccion);
  // La clave con que la interfaz nombra la circunscripción (`baselineDeLaRed`, `porSuClave`).
  const baseHoy: CircunscripcionBase[] = b.circunscripciones.map((c) => ({
    entidad_id: c.entidad_id,
    clave: claveDeEntidad(c.entidad_id),
    nombre: c.nombre,
    escanos: c.escanos,
    votos_validos: c.votos_validos,
    votos_por_partido: c.votos_por_partido,
    censo: c.censo ?? undefined,
    votantes: c.votantes ?? undefined,
    blancos: c.blancos ?? undefined,
    nulos: c.nulos ?? undefined,
  }));
  const filas = r.items.map((it) => ({ ...it, clave: claveDeEntidad(it.entidad_id) })) as unknown as ResultadoAmbito[];
  const p = publicada(volcada);
  const porClave = new Map(volcada.circunscripciones.map((c) => [c.clave, c]));
  const nueva: EleccionSimulable = {
    regla: p.regla,
    partidoDe: Object.fromEntries(Object.entries(volcada.candidaturas).map(([id, c]) => [id, c.partido])),
    circunscripciones: p.circunscripciones.map((c) => {
      const v = porClave.get(c.clave)!;
      return {
        ...c,
        clave: claveDeEntidad(Number(c.clave)),
        censo: v.censo,
        votantes: v.votantes,
        blancos: v.blancos,
        nulos: v.nulos,
      };
    }),
  };
  return { eleccion, volcada, baseHoy, partidos: b.partidos, filas, nueva };
}

const edits = (e: Partial<Edits> = {}): Edits => ({ ...emptyEdits(), ...e });

/** Los partidos por votos en toda la elección y las circunscripciones por magnitud (y válidos). */
function protagonistas(d: Datos) {
  const total: Record<string, number> = {};
  for (const c of d.baseHoy) for (const [p, v] of Object.entries(c.votos_por_partido)) total[p] = (total[p] ?? 0) + v;
  const partidos = Object.keys(total).sort((a, b) => total[b] - total[a]);
  const circs = [...d.baseHoy].sort((a, b) => b.escanos - a.escanos || b.votos_validos - a.votos_validos);
  return {
    grande: partidos[0],
    segundo: partidos[1],
    tercero: partidos[2],
    pequeno: partidos[5],
    circGrande: circs[0],
    circMediana: circs[Math.floor(circs.length / 2)],
    circPequena: circs[circs.length - 1],
  };
}

/** La batería de una elección (los partidos y circunscripciones salen de sus datos, no de literales). */
function bateria(d: Datos): Caso[] {
  const { grande, segundo, tercero, pequeno, circGrande, circMediana, circPequena } = protagonistas(d);
  const v = (c: CircunscripcionBase, p: string) => c.votos_por_partido[p] ?? 0;
  // En la pequeña, el segundo supera al primero de allí por mil votos.
  const primeroPequena = Math.max(...Object.values(circPequena.votos_por_partido));
  const votosGrande = { [circGrande.clave]: { [grande]: Math.round(v(circGrande, grande) * 1.15), [segundo]: Math.round(v(circGrande, segundo) * 0.9) } };
  const votosPequena = { [circPequena.clave]: { [segundo]: primeroPequena + 1000, [pequeno]: 5000 } };
  const participacion = {
    [circMediana.clave]: {
      votantes: (circMediana.votantes ?? 0) + 20000,
      nulos: (circMediana.nulos ?? 0) + 3000,
      blancos: (circMediana.blancos ?? 0) + 5000,
    },
  };
  const trasvase: Transferencia = { desde: segundo, hacia: tercero, pct: 25 };
  return [
    { nombre: "sin cambios", cadena: [{}] },
    { nombre: "swing +2 al grande", cadena: [{ deltas: { [grande]: 2 } }] },
    { nombre: "swing -3 al grande", cadena: [{ deltas: { [grande]: -3 } }] },
    { nombre: "swing +2 al pequeño", cadena: [{ deltas: { [pequeno]: 2 } }] },
    { nombre: "swing -3 al pequeño", cadena: [{ deltas: { [pequeno]: -3 } }] },
    { nombre: "trasvase", cadena: [{ transferencias: [trasvase] }] },
    { nombre: "votos en la circunscripción grande", cadena: [{ edits: { votos: votosGrande } }] },
    { nombre: "votos en la circunscripción pequeña", cadena: [{ edits: { votos: votosPequena } }] },
    { nombre: "participación", cadena: [{ edits: { participacion } }] },
    { nombre: "válidos editados", cadena: [{ edits: { participacion: { [circMediana.clave]: { validos: Math.round(circMediana.votos_validos * 0.8) } } } }] },
    { nombre: "escaños editados", cadena: [{ edits: { escanos: { [circGrande.clave]: circGrande.escanos + 3, [circPequena.clave]: 2 } } }] },
    { nombre: "partido oculto", cadena: [{ edits: { removed: [tercero] } }] },
    { nombre: "Sainte-Laguë", cadena: [{ method: "sainte_lague" }] },
    { nombre: "Hare", cadena: [{ method: "hare" }] },
    { nombre: "barrera 0 %", cadena: [{ umbralPct: 0 }] },
    { nombre: "barrera 5 %", cadena: [{ umbralPct: 0.05 }] },
    {
      nombre: "combinación: swing, trasvase, votos, Sainte-Laguë y 5 %",
      cadena: [
        {
          deltas: { [grande]: 2, [pequeno]: -3 },
          transferencias: [{ desde: segundo, hacia: tercero, pct: 15 }],
          edits: { votos: votosGrande },
          method: "sainte_lague",
          umbralPct: 0.05,
        },
      ],
    },
    {
      nombre: "combinación derivada: padre con ediciones y trasvase, hijo con swing, Hare y sin barrera",
      cadena: [
        { transferencias: [{ desde: tercero, hacia: segundo, pct: 30 }], edits: { votos: votosPequena, participacion } },
        { deltas: { [segundo]: 4, [grande]: -1 }, edits: { votos: votosGrande }, method: "hare", umbralPct: 0 },
      ],
    },
  ];
}

/** El caso con el motor nuevo: la misma cadena traducida a `OpsSimulacion` (la regla, la del propio). */
function conMotorNuevo(d: Datos, caso: Caso, modo: ModoSimulacion): ResultadoSimulado {
  const cadena: OpsSimulacion[] = caso.cadena.map((c, i) => ({
    deltas: c.deltas,
    transferencias: c.transferencias,
    edits: edits(c.edits),
    ...(i === caso.cadena.length - 1 ? { regla: reglaElegida(c.method ?? DEFAULT_METHOD, c.umbralPct ?? BARRERA_POR_DEFECTO, d.nueva.regla) } : {}),
  }));
  return simularConRegla(d.nueva, cadena, modo);
}

const conEscanos = (r: Record<string, number>) => Object.fromEntries(Object.entries(r).filter(([, n]) => n > 0).sort());

/** Lo que se compara de una circunscripción: escaños y votos (redondeados, como los enseña hoy) por partido. */
function huellaNueva(r: ResultadoSimulado, clave: string) {
  const escanos = r.porCircunscripcion[clave] ?? {};
  const v = r.circunscripciones[clave];
  const votos = Object.fromEntries(
    Object.entries(v.votos)
      .map(([p, n]) => [p, Math.round(n)] as const)
      .filter(([p, n]) => n > 0 || (escanos[p] ?? 0) > 0)
      .sort(),
  );
  return { escanos: conEscanos(escanos), votos, magnitud: v.magnitud, participacion: [v.censo, v.votantes, v.validos, v.blancos, v.nulos] };
}

/** Las circunscripciones donde dos candidaturas (con votos) comparten partido canónico, y los partidos. */
function compartidas(d: Datos): Map<string, { partido: string; candidaturas: string[] }[]> {
  const out = new Map<string, { partido: string; candidaturas: string[] }[]>();
  for (const c of d.volcada.circunscripciones) {
    const porPartido = new Map<string, string[]>();
    for (const [k, v] of Object.entries(c.votos)) {
      if (!(v > 0)) continue;
      const p = d.volcada.candidaturas[k]?.partido ?? k;
      porPartido.set(p, [...(porPartido.get(p) ?? []), d.volcada.candidaturas[k]?.sigla ?? k]);
    }
    const varias = [...porPartido].filter(([, cs]) => cs.length > 1).map(([partido, candidaturas]) => ({ partido, candidaturas: candidaturas.sort() }));
    if (varias.length) out.set(claveDeEntidad(Number(c.clave)), varias);
  }
  return out;
}

const texto = (r: Record<string, number>) =>
  Object.entries(r)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([p, n]) => `${p} ${n}`)
    .join(", ");

const DATOS = new Map(ELECCIONES_DORADO.map((e) => [e, datos(e)]));

describe("el interruptor", () => {
  it("hoy está apagado: la simulación que se ve reparte por partido", () => {
    expect(modoSimulacion()).toEqual(POR_PARTIDO);
    expect(modoSimulacion({ ...CONSERVAR, simularPorCandidatura: true })).toEqual(POR_CANDIDATURA);
  });
});

describe("la batería", () => {
  it.each(ELECCIONES_DORADO)("%s: mueve escaños de verdad (no compara dos simulaciones sin cambios)", (eleccion) => {
    const d = DATOS.get(eleccion)!;
    const casos = bateria(d);
    expect(casos.length).toBeGreaterThanOrEqual(18);
    const escanos = (caso: Caso) => JSON.stringify(conMotorNuevo(d, caso, POR_PARTIDO).porCircunscripcion);
    const sinCambios = escanos(casos[0]!);
    const movidos = casos.slice(1).filter((caso) => escanos(caso) !== sinCambios);
    expect(movidos.length).toBeGreaterThan(casos.length / 2);
  });
});

describe("por candidatura: solo cambia donde dos candidaturas comparten partido", () => {
  const filasFixture: string[] = [];

  it.each(ELECCIONES_DORADO)("%s", (eleccion) => {
    const d = DATOS.get(eleccion)!;
    const casos = bateria(d);
    const comp = compartidas(d);
    const nombre = new Map(d.filas.map((f) => [f.clave, f.nombre]));
    const cambian = new Map<string, number>();
    for (const caso of casos) {
      const [a, b] = [conMotorNuevo(d, caso, POR_PARTIDO), conMotorNuevo(d, caso, POR_CANDIDATURA)];
      expect(b.noSoportada).toBeNull();
      for (const clave of Object.keys(a.porCircunscripcion)) {
        const [ha, hb] = [huellaNueva(a, clave), huellaNueva(b, clave)];
        // Los votos por partido son los mismos en los dos modos (redondeados como se enseñan).
        expect(hb.votos, `${caso.nombre} · ${nombre.get(clave)}`).toEqual(ha.votos);
        if (JSON.stringify(ha.escanos) === JSON.stringify(hb.escanos)) continue;
        expect(comp.has(clave), `${caso.nombre} · ${nombre.get(clave)} cambia sin candidaturas compartidas`).toBe(true);
        cambian.set(clave, (cambian.get(clave) ?? 0) + 1);
      }
    }
    // La lista: cada circunscripción con candidaturas compartidas, sus escaños sin cambios en los dos
    // modos y en cuántos casos de la batería cambia algo al encender el interruptor.
    const [a0, b0] = [conMotorNuevo(d, casos[0], POR_PARTIDO), conMotorNuevo(d, casos[0], POR_CANDIDATURA)];
    for (const [clave, partidos] of comp) {
      for (const { partido, candidaturas } of partidos) {
        filasFixture.push(
          [
            eleccion,
            nombre.get(clave),
            clave,
            partido,
            candidaturas.join(" + "),
            texto(conEscanos(a0.porCircunscripcion[clave])),
            texto(conEscanos(b0.porCircunscripcion[clave])),
            `${cambian.get(clave) ?? 0}/${casos.length}`,
          ].join("\t"),
        );
      }
    }
  });

  it("la lista de lo que cambia al encenderlo está en el fixture", () => {
    const cabecera = [
      "eleccion",
      "circunscripcion",
      "clave",
      "partido",
      "candidaturas",
      "sin_cambios_por_partido",
      "sin_cambios_por_candidatura",
      "casos_que_cambian",
    ].join("\t");
    const generado = [cabecera, ...filasFixture].join("\n") + "\n";
    if (process.env.DM_REGENERAR_COMPARTIDAS) writeFileSync(FIXTURE_COMPARTIDAS, generado);
    expect(generado).toBe(readFileSync(FIXTURE_COMPARTIDAS, "utf8"));
  });
});

describe("rendimiento", () => {
  it("una elección entera con ediciones, swing y trasvase, por candidatura, en menos de 5 ms", () => {
    const d = DATOS.get("generales-2023-07-23")!;
    const caso = bateria(d).at(-1)!;
    for (let i = 0; i < 20; i++) conMotorNuevo(d, caso, POR_CANDIDATURA);
    const tiempos: number[] = [];
    for (let i = 0; i < 30; i++) {
      const t0 = performance.now();
      conMotorNuevo(d, caso, POR_CANDIDATURA);
      tiempos.push(performance.now() - t0);
    }
    tiempos.sort((a, b) => a - b);
    // El mínimo, no la media: con la máquina cargada por otros tests la media mide la máquina.
    expect(tiempos[0]).toBeLessThan(5);
  });
});
