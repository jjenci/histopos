/**
 * EL DIFERENCIAL DEL RESULTADO POR CELDAS (fase 5, P6a1): las filas que el cliente arma hoy desde
 * `/api/results` (lado A, de producción) frente a las que salen de `/api/datos` (lado B, el resultado
 * entero en una petición) con el adaptador (`filasDeCeldas`), objeto a objeto.
 *
 *   · Por unidades (provincias, municipios, secciones): hoy, `porSuClave(items, esquema)` (lo que
 *     devuelve `consultaResultadosPorClave`); con celdas, la identidad de cada fila de hoy (id, entidad,
 *     clave, nombre, código para mostrar: no es del resultado) más el bloque del adaptador.
 *   · Mesas: hoy, los `items` tal cual (las pide el Inspector, sin re-clavar).
 *   · Comunidades con `completar`: hoy, `agregarBloqueElectoral` de sus provincias (lo que suma el
 *     cliente); con celdas, el bloque de la comunidad reconstruida por el núcleo.
 *
 * Un empate de votos se ordena con el desempate estable y provisional de `ordenDeEmpate`; hoy, en el orden en que los
 * devolvía la consulta (sin criterio). Esas filas se cuentan aparte (`empates`), y aparte las que por
 * eso cambiarían de ganador. Con `DIFERENCIAL_DIR` lee lo grabado por `diferencial-celdas.mjs` (todos
 * los casos); sin él, sus fixtures. El guion se retiró con `/api/results` (fase 5, P11; su última pasada,
 * producción contra producción, dio 19 casos sin diferencias): lo de antes queda en estas fixtures.
 */
import fs from "node:fs";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import zlib from "node:zlib";
import { describe, expect, it } from "vitest";
import type { RespuestaDatos } from "@/lib/core/datos";
import { porSuClave } from "@/lib/query/territorio/porClave";
import { agregarBloqueElectoral } from "../agregar";
import { bloquesDeCeldas, filasDeCeldas, urlDelResultado, type PreguntaResultado } from "../celdas";
import { desdeFilaPlana, type BloqueElectoral, type ResultadoAmbito, type ResultadoPlano, type ResultadosResponse } from "../tipos";
import { plana } from "@/lib/__tests__/_bloque";

interface Fixture {
  id: string;
  tipo: "unidades" | "mesas" | "arriba";
  pregunta: PreguntaResultado;
  urlB: string;
  esquema: string | null;
  padres?: Record<string, number>;
  a: ResultadosResponse;
  b: RespuestaDatos;
}

const DIR_FIXTURES = path.join(__dirname, "fixtures", "celdas");
const DIR = process.env.DIFERENCIAL_DIR || DIR_FIXTURES;

function leerFixtures(dir: string): Fixture[] {
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".json") || f.endsWith(".json.gz"))
    .sort()
    .map((f) => {
      const crudo = fs.readFileSync(path.join(dir, f));
      return JSON.parse((f.endsWith(".gz") ? zlib.gunzipSync(crudo) : crudo).toString("utf8")) as Fixture;
    });
}

/** El bloque con los partidos empatados en un orden fijo (votos y sigla), para ver si solo difiere eso. */
function sinOrdenDeEmpates<T extends BloqueElectoral>(x: T): T {
  const partidos = [...x.partidos].sort((a, b) => b.votos - a.votos || (a.sigla < b.sigla ? -1 : a.sigla > b.sigla ? 1 : 0));
  return { ...x, partidos, ganador: x.ganador ? { ...x.ganador, sigla: "", color: "", escanos: 0, pct: 0 } : null };
}

interface Resultado {
  comparadas: number;
  /** Filas distintas en algo más que el orden de un empate (con su detalle). */
  diferencias: string[];
  /** Filas que solo difieren en el orden de partidos empatados. */
  empates: number;
  /** De ellas, las que cambian de ganador (un empate en cabeza). */
  ganadorPorEmpate: string[];
}

function comparar<T extends BloqueElectoral>(id: string, hoy: T, mia: T, r: Resultado): void {
  r.comparadas++;
  if (isDeepStrictEqual(mia, hoy)) return;
  if (isDeepStrictEqual(sinOrdenDeEmpates(mia), sinOrdenDeEmpates(hoy))) {
    r.empates++;
    if (mia.ganador?.sigla !== hoy.ganador?.sigla) r.ganadorPorEmpate.push(`${id}: ${hoy.ganador?.sigla} → ${mia.ganador?.sigla}`);
    return;
  }
  r.diferencias.push(`${id}: hoy ${JSON.stringify(hoy).slice(0, 400)}\n    celdas ${JSON.stringify(mia).slice(0, 400)}`);
}

/** Lo que hace la comparación de un caso. */
function diferencial(f: Fixture): Resultado {
  const r: Resultado = { comparadas: 0, diferencias: [], empates: 0, ganadorPorEmpate: [] };
  if (f.tipo === "arriba") {
    const miembros = new Map<number, ResultadoAmbito[]>();
    for (const it of porSuClave(f.a.items, f.esquema)) {
      const padre = it.entidad_id != null ? f.padres![String(it.entidad_id)] : undefined;
      if (padre !== undefined) miembros.set(padre, [...(miembros.get(padre) ?? []), it]);
    }
    const hijos = new Map<number, number>();
    for (const p of Object.values(f.padres!)) hijos.set(p, (hijos.get(p) ?? 0) + 1);
    const bloques = bloquesDeCeldas(f.b);
    for (const [padre, ms] of miembros) {
      const hoy = agregarBloqueElectoral(ms.map(desdeFilaPlana), { id: -2, clave: `id:${padre}`, nombre: "", nivelMiembros: "provincia", nMiembrosTotal: hijos.get(padre) ?? ms.length });
      const mia = bloques.get(padre) ?? null;
      if (!hoy || !mia) {
        r.comparadas++;
        if (hoy !== mia) r.diferencias.push(`id:${padre}: hoy ${hoy ? "con" : "sin"} bloque, celdas ${mia ? "con" : "sin"} bloque`);
        continue;
      }
      comparar(`id:${padre}`, hoy, mia, r);
    }
    return r;
  }
  const hoy: ResultadoAmbito[] = f.tipo === "mesas" ? f.a.items : porSuClave(f.a.items, f.esquema);
  const identidades = hoy.map((x) => ({
    id: x.id,
    ...(x.entidad_id != null ? { entidad_id: x.entidad_id } : {}),
    clave: x.clave,
    nombre: x.nombre,
    ...(x.codigoMostrar ? { codigoMostrar: x.codigoMostrar } : {}),
  }));
  const mias = filasDeCeldas(f.b, identidades);
  hoy.forEach((x, i) => comparar(x.clave, x as ResultadoPlano, plana(mias[i]!), r));
  return r;
}

const FIXTURES = fs.existsSync(DIR) ? leerFixtures(DIR) : [];

describe(`diferencial del resultado por celdas (${DIR === DIR_FIXTURES ? "fixtures" : DIR})`, () => {
  it("hay casos que comparar", () => {
    expect(FIXTURES.length).toBeGreaterThan(0);
  });

  for (const f of FIXTURES) {
    it(`${f.id}: la URL es la del adaptador y las filas son las de hoy`, () => {
      expect(f.urlB).toBe(urlDelResultado(f.pregunta));
      const r = diferencial(f);
      // Una línea por caso, para el informe (comparadas, diferencias, empates).
      console.log(`${f.id}\tfilas=${r.comparadas}\tdiferencias=${r.diferencias.length}\tempates=${r.empates}\tganador por empate=${r.ganadorPorEmpate.length}`
        + (r.ganadorPorEmpate.length > 0 ? ` (${r.ganadorPorEmpate.slice(0, 5).join("; ")})` : ""));
      expect(r.comparadas).toBeGreaterThan(0);
      expect(r.diferencias.slice(0, 5)).toEqual([]);
      // Un empate en cabeza cambia el ganador (y el color): hoy lo decide el orden de la consulta, sin
      // criterio, y no hay cómo reproducirlo. En las fixtures no hay ninguno; en lo grabado se cuenta
      // (decisión del dueño: cómo desempatar).
      if (DIR === DIR_FIXTURES) expect(r.ganadorPorEmpate).toEqual([]);
    });
  }
});
