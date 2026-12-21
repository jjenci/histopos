/**
 * El adaptador del resultado por celdas (fase 5, P6a1) con una respuesta pequeña escrita a mano: qué
 * se pide (una petición, las medidas del bloque, los ejes fijados) y cómo se rehace el bloque (orden y
 * desempate, porcentajes desde sus componentes, `null` donde hoy, partidos sin color fuera, agregados).
 * El diferencial contra producción es `celdasDiferencial.test.ts`.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { leerPeticion, VERSION_DATOS, type RespuestaDatos } from "@/lib/core/datos";
import {
  bloquesDeCeldas, filasDeCeldas, fnv1a32, MEDIDA, medidasDelResultado, ordenDeEmpate, peticionDelResultado, urlDelResultado,
} from "../celdas";
import { plana } from "@/lib/__tests__/_bloque";

const LIC = { redistribuible: true, derivable: true, comercial: true, copyleft: false, clasificacion: null };

/** Una respuesta con las medidas de `medidasDelResultado` (en su orden) y las filas dadas. */
function respuesta(filas: { m: string; partido?: string; entidad: number; v: number; o?: unknown }[], conValores = true): RespuestaDatos {
  const medidas = medidasDelResultado({}).map((pedida) => ({
    clave: pedida.indicador, pedida, indicador: pedida.indicador, dimensiones: {}, estado: "ok" as const, porNivel: {},
  }));
  const series: RespuestaDatos["series"][number][] = [];
  const ubicaciones: RespuestaDatos["ubicaciones"][number][] = [];
  const s: number[] = [];
  const u: number[] = [];
  const o: Record<number, unknown> = {};
  for (const f of filas) {
    const im = medidas.findIndex((x) => x.indicador === f.m);
    let is = series.findIndex((x) => x.medida === im && x.dimensiones?.partido === f.partido);
    if (is < 0) {
      is = series.push({
        medida: im, serie: null, sourceId: "src", dataset: "src", nombre: null, vintage: null, unidad: null, licencia: LIC, atribucion: null,
        ...(f.partido ? { dimensiones: { partido: f.partido } } : {}),
      }) - 1;
    }
    let iu = ubicaciones.findIndex((x) => x.entidad === f.entidad);
    if (iu < 0) iu = ubicaciones.push({ entidad: f.entidad, codigo: String(f.entidad), nivel: "provincia" }) - 1;
    if (f.o) o[s.length] = f.o;
    s.push(is);
    u.push(iu);
  }
  return {
    v: VERSION_DATOS,
    periodos: [{ periodo: "2023-07-23", fecha: "2023-07-23", anio: 2023, frecuencia: "diaria" }],
    ubicaciones,
    series,
    medidas,
    ...(conValores
      ? { valoresEje: { partido: {
          "1": { etiqueta: "A", nombre: "Partido A", color: "#111111" },
          "2": { etiqueta: "B", nombre: null, color: "#222222" },
          "3": { etiqueta: "C", nombre: null, color: "#333333" },
          "9": { etiqueta: "SIN", nombre: null, color: null },
        } } }
      : {}),
    filas: { s, u, p: s.map(() => 0), v: filas.map((f) => f.v), ...(Object.keys(o).length ? { o: o as RespuestaDatos["filas"]["o"] } : {}) },
  };
}

describe("qué se pide", () => {
  it("una petición con las medidas del bloque, votos y escaños abiertos por partido", () => {
    const p = peticionDelResultado({ ambito: "id:281531", cartografia: "ign_es", nivel: "provincia", fecha: "2023-07-23" });
    expect(p.medidas.map((m) => m.indicador)).toEqual([
      MEDIDA.votos, MEDIDA.escanos, MEDIDA.escanosEnJuego, MEDIDA.censo, MEDIDA.votantes, MEDIDA.validos, MEDIDA.blancos, MEDIDA.nulos,
    ]);
    expect(p.medidas.filter((m) => m.desglose).map((m) => m.indicador)).toEqual([MEDIDA.votos, MEDIDA.escanos]);
    // Los porcentajes no se piden: se recalculan desde sus componentes.
    expect(p.medidas.some((m) => m.indicador === MEDIDA.participacion || m.indicador === MEDIDA.pctVotos)).toBe(false);
    const url = urlDelResultado({ ambito: "id:281531", cartografia: "ign_es", nivel: "provincia", fecha: "2023-07-23" });
    const leida = leerPeticion(new URL(url, "http://x").searchParams);
    expect(leida.ok).toBe(true);
  });

  it("la jurisdicción, la vuelta y el tier se fijan en todas las medidas", () => {
    const ms = medidasDelResultado({ jurisdiccion: "ES-CD", vuelta: 1, tier: 2 });
    expect(new Set(ms.map((m) => JSON.stringify(m.dimensiones)))).toEqual(new Set([JSON.stringify({ jurisdiccion: "ES-CD", vuelta: "1", tier: "2" })]));
  });
});

describe("el bloque", () => {
  it("como `groupResultRows`: orden por votos con desempate estable, porcentaje redondeado sobre los válidos", () => {
    const r = respuesta([
      { m: MEDIDA.votos, partido: "3", entidad: 10, v: 50 },
      { m: MEDIDA.votos, partido: "2", entidad: 10, v: 50 },
      { m: MEDIDA.votos, partido: "1", entidad: 10, v: 200 },
      { m: MEDIDA.votos, partido: "9", entidad: 10, v: 7 },
      { m: MEDIDA.escanos, partido: "1", entidad: 10, v: 2 },
      { m: MEDIDA.escanosEnJuego, entidad: 10, v: 3 },
      { m: MEDIDA.censo, entidad: 10, v: 1000 },
      { m: MEDIDA.votantes, entidad: 10, v: 333 },
      { m: MEDIDA.validos, entidad: 10, v: 301 },
      { m: MEDIDA.blancos, entidad: 10, v: 1 },
      { m: MEDIDA.nulos, entidad: 10, v: 2 },
    ]);
    const b = bloquesDeCeldas(r).get(10)!;
    // B y C empatan a 50: el desempate estable de la unidad 10 (SIN, sin color: fuera, como hoy).
    const empatados = ordenDeEmpate(10, "2", "3") < 0 ? ["B", "C"] : ["C", "B"];
    expect(b.partidos.map((p) => p.sigla)).toEqual(["A", ...empatados]);
    expect(b.partidos[0]).toEqual({ sigla: "A", color: "#111111", votos: 200, pct: Math.round((200 / 301) * 1e6) / 1e6, escanos: 2 });
    expect(b.partidos[1]!.escanos).toBe(0);
    expect(b.ganador).toEqual(b.partidos[0]);
    expect(b.ganador).not.toBe(b.partidos[0]); // como tras el JSON: otro objeto
    expect(b.participacion).toEqual({ censo: 1000, votantes: 333, validos: 301, blancos: 1, nulos: 2, pct: 333 / 1000 });
    expect(b.escanos_circunscripcion).toBe(3);
    expect("procedencia" in b).toBe(false);
  });

  it("sin censo, participación null y porcentaje sobre los votos; sin magnitud, sin la clave", () => {
    const b = bloquesDeCeldas(respuesta([
      { m: MEDIDA.votos, partido: "1", entidad: 10, v: 3 },
      { m: MEDIDA.votos, partido: "2", entidad: 10, v: 1 },
    ])).get(10)!;
    expect(b.participacion).toBeNull();
    expect(b.partidos.map((p) => p.pct)).toEqual([0.75, 0.25]);
    expect("escanos_circunscripcion" in b).toBe(false);
  });

  it("reconstruida desde abajo: como el agregado del cliente (porcentaje sin redondear, magnitud sumada, procedencia)", () => {
    const pr = { tipo: "reconstruido", nivelOrigen: "provincia", nHijos: 2, nHijosTotal: 2 };
    const b = bloquesDeCeldas(respuesta([
      { m: MEDIDA.votos, partido: "1", entidad: 20, v: 2, o: pr },
      { m: MEDIDA.censo, entidad: 20, v: 10, o: pr },
      { m: MEDIDA.votantes, entidad: 20, v: 4, o: pr },
      { m: MEDIDA.validos, entidad: 20, v: 3, o: pr },
    ])).get(20)!;
    expect(b.partidos[0]!.pct).toBe(2 / 3);
    expect(b.escanos_circunscripcion).toBe(0);
    expect(b.procedencia).toEqual(pr);
  });

  it("las filas: la identidad de quien llama, en su orden, y el bloque vacío de hoy sin cifras", () => {
    const r = respuesta([{ m: MEDIDA.votos, partido: "1", entidad: 10, v: 3 }]);
    const filas = filasDeCeldas(r, [
      { id: 1, entidad_id: 11, clave: "id:11", nombre: "Sin" },
      { id: 2, entidad_id: 10, clave: "id:10", nombre: "Con" },
    ], { votosNoAditivos: true });
    // El bloque, en la ranura del dominio (fase 5, P6d).
    expect(filas[0]).toEqual({ id: 1, entidad_id: 11, clave: "id:11", nombre: "Sin", electoral: { ganador: null, partidos: [], participacion: null, votos_no_aditivos: true } });
    expect(plana(filas[1]!).partidos.map((p) => p.sigla)).toEqual(["A"]);
    expect(plana(filas[1]!).votos_no_aditivos).toBe(true);
  });
});

describe("el desempate de partidos con los mismos votos (provisional hasta la decisión 25 del dueño)", () => {
  it("FNV-1a de 32 bits: los valores de referencia", () => {
    expect(fnv1a32("")).toBe(0x811c9dc5);
    expect(fnv1a32("a")).toBe(0xe40c292c);
    expect(fnv1a32("foobar")).toBe(0xbf9cf968);
  });

  it("determinista y antisimétrico; el id del partido solo si el hash empata", () => {
    for (const e of [1, 289697, 5_000_000]) {
      expect(ordenDeEmpate(e, "1", "2")).toBe(ordenDeEmpate(e, "1", "2"));
      expect(Math.sign(ordenDeEmpate(e, "1", "2"))).toBe(-Math.sign(ordenDeEmpate(e, "2", "1")));
      expect(ordenDeEmpate(e, "7", "7")).toBe(0);
    }
  });

  it("el mismo orden para la unidad se pida como se pida (sola, con otras, en otro orden)", () => {
    const tres = (entidad: number) => (["3", "1", "2"] as const).map((partido) => ({ m: MEDIDA.votos, partido, entidad, v: 40 }));
    const sola = bloquesDeCeldas(respuesta(tres(77))).get(77)!.partidos.map((p) => p.sigla);
    // Pedida dentro de un ámbito mayor: otras unidades antes, las series en otro orden.
    const conOtras = bloquesDeCeldas(respuesta([
      { m: MEDIDA.votos, partido: "2", entidad: 5, v: 1 },
      { m: MEDIDA.votos, partido: "1", entidad: 6, v: 9 },
      ...tres(77).reverse(),
      ...tres(78),
    ])).get(77)!.partidos.map((p) => p.sigla);
    expect(conOtras).toEqual(sola);
    expect(new Set(sola)).toEqual(new Set(["A", "B", "C"]));
  });

  it("vale para todas las posiciones empatadas, no solo la cabeza", () => {
    const b = bloquesDeCeldas(respuesta([
      { m: MEDIDA.votos, partido: "1", entidad: 12, v: 90 },
      { m: MEDIDA.votos, partido: "2", entidad: 12, v: 3 },
      { m: MEDIDA.votos, partido: "3", entidad: 12, v: 3 },
    ])).get(12)!;
    expect(b.partidos.map((p) => p.sigla)).toEqual(["A", ...(ordenDeEmpate(12, "2", "3") < 0 ? ["B", "C"] : ["C", "B"])]);
  });

  it("sin favorito fijo: en los empates PP–PSOE en cabeza de las generales cargadas ganan los dos", () => {
    // PSOE = partido 1, PP = partido 2 (`valoresEje.partido` de /api/datos).
    const f = path.join(__dirname, "fixtures/celdas/empates-cabeza-pp-psoe.tsv");
    const filas = fs.readFileSync(f, "utf8").split("\n").filter((l) => l && !l.startsWith("#")).map((l) => l.split("\t"));
    expect(filas.length).toBeGreaterThan(400);
    const reparto = new Map<string, { PP: number; PSOE: number }>();
    for (const [eleccion, nivel, entidad] of filas) {
      const k = `${eleccion} ${nivel}`;
      const r = reparto.get(k) ?? { PP: 0, PSOE: 0 };
      r[ordenDeEmpate(Number(entidad), "2", "1") < 0 ? "PP" : "PSOE"]++;
      reparto.set(k, r);
    }
    console.log([...reparto].map(([k, r]) => `${k}: PP ${r.PP}, PSOE ${r.PSOE}`).join("\n"));
    for (const [, r] of reparto) {
      const n = r.PP + r.PSOE;
      // Ninguno se lleva más de dos tercios de los empates de un nivel y una elección.
      expect(Math.max(r.PP, r.PSOE)).toBeLessThan((2 / 3) * n);
    }
  });
});
