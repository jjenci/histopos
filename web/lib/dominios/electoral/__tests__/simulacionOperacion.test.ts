// La simulación como operación del escenario (generalización, fase 5, P7b): antes = después.
//
// Lo de antes se grabó con el camino viejo (`resolveScenario`, `resolveScenarioVotos`, `baselineDeEdicion`
// y `resolverEscenarioAjustado` sobre la baseline de `/api/simulador-baseline`) en
// `fixtures/simulacion/antes.tsv`: una huella por elección (las 10 generales), caso (los escenarios del
// encargo y cada uno con la reasignación Burgos → La Rioja) y lector (las filas de las circunscripciones,
// las de debajo, la base del Editor y lo que calculan Reparto y Pactos; ver `_lectoresSimulacion.ts`).
// Aquí, lo mismo con la operación del módulo (`operacionSimulacion`, el motor de la regla como dato) sobre
// la base que sale de las filas de `/api/datos` (`baseDeFilas`): las mismas huellas.
//
// Una huella distinta solo puede venir del ORDEN de dos partidos con exactamente los mismos votos en una
// circunscripción (o de escaños en Reparto y Pactos): la baseline vieja traía los partidos en el orden de
// salida de su consulta (un GROUP BY sin orden: sin regla), la base nueva en el de la fila (votos y, a
// igualdad, `ordenDeEmpate`, el desempate provisional de P6a2); y del ruido de sumar en otro orden (1e-11).
// Por eso se comparan dos huellas: la «sin empates» (`sinEmpates`) tiene que ser igual en TODO; la exacta
// cambia solo en los casos de `fixtures/simulacion/empates-orden.tsv`.

import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { SIN_AFECTADOS } from "@/lib/core/reasignacion";
import { partidosDeResultados } from "../baseElectoral";
import { baseDeFilas, operacionSimulacion, simulacionAjustada } from "../simulacion";
import { ELECCIONES, bateria, conReasignacion, filasDeLaEleccion, huella, versionesDe } from "./_lectoresSimulacion";

const ANTES = path.join(__dirname, "fixtures", "simulacion", "antes.tsv");
const EMPATES = path.join(__dirname, "fixtures", "simulacion", "empates-orden.tsv");

/** eleccion·caso·lector → [sha exacto, sha sin empates], de lo grabado con el camino viejo. */
function antes(): Map<string, [string, string]> {
  const out = new Map<string, [string, string]>();
  for (const l of readFileSync(ANTES, "utf8").split("\n")) {
    if (!l || l.startsWith("#")) continue;
    const [e, caso, lector, exacto, visible] = l.split("\t");
    out.set(`${e}\t${caso}\t${lector}`, [exacto!, visible!]);
  }
  return out;
}

const GRABADO = antes();

/** Los casos cuya huella EXACTA cambia (solo por el orden de empates o por ruido de redondeo). */
function cambiosDeOrden(): Set<string> {
  return new Set(
    readFileSync(EMPATES, "utf8")
      .split("\n")
      .filter((l) => l && !l.startsWith("#")),
  );
}

describe("la simulación como operación: lo que ven los lectores, igual que antes", () => {
  it("la grabación cubre las 10 generales × 24 casos × 4 lectores", () => {
    expect(GRABADO.size).toBe(10 * 24 * 4);
  });

  const exactas: string[] = [];
  it.each(ELECCIONES)("%s: mismas cifras, participación, escaños y ganadores en todos los casos y lectores", (eleccion) => {
    const filas = filasDeLaEleccion(eleccion);
    const { circunscripciones, partidos } = baseDeFilas(filas);
    const partidosFilas = partidosDeResultados(filas);
    const distintas: string[] = [];
    for (const caso of bateria(filas)) {
      const { activa, porId } = versionesDe(caso);
      const op = operacionSimulacion(activa, porId);
      const { base, cambiadas } = caso.reasignacion ? conReasignacion(circunscripciones, filas) : { base: circunscripciones, cambiadas: new Set<string>() };
      const provincias = simulacionAjustada(op, base, filas, partidos, SIN_AFECTADOS, cambiadas, "provincia");
      const debajo = op ? op.sobreFilas(filas, partidosFilas) : filas;
      const editor = op ? op.baseDeEdicion(base, partidos) : { circunscripciones: base, partidos };
      const h = huella({ provincias, debajo, editor, version: activa });
      for (const lector of Object.keys(h.shas) as (keyof typeof h.shas)[]) {
        const clave = `${eleccion}\t${caso.nombre}\t${lector}`;
        const [exacto, visible] = GRABADO.get(clave)!;
        if (visible !== h.visibles[lector]) distintas.push(`${caso.nombre} · ${lector}`);
        if (exacto !== h.shas[lector]) exactas.push(clave);
      }
    }
    expect(distintas).toEqual([]);
  });

  it("lo único que cambia a la vista es el orden de partidos empatados (la lista de `empates-orden.tsv`)", () => {
    if (process.env.DM_REGENERAR_EMPATES) {
      writeFileSync(EMPATES, `${CABECERA_EMPATES}${exactas.sort().join("\n")}\n`);
    }
    expect(new Set(exactas)).toEqual(cambiosDeOrden());
  });
});

const CABECERA_EMPATES = `# Los casos del diferencial de P7b cuya huella EXACTA cambia frente al camino viejo, aunque no cambie
# ninguna cifra (ver simulacionOperacion.test.ts): el orden de partidos con exactamente el mismo valor
# (votos en una circunscripción, escaños en Reparto y Pactos) o el ruido de sumar en otro orden.
# Regenerar: DM_REGENERAR_EMPATES=1 vitest run lib/dominios/electoral/__tests__/simulacionOperacion.test.ts
`;
