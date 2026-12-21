import { describe, expect, it } from "vitest";
import { columnasCircunscripcion, columnasPartidaElectorales } from "@/lib/dominios/electoral/tabla";
import { INTERFAZ } from "@/lib/dominios/interfaz";
import type { Fila } from "@/lib/core/fila";
import type { CtxFilas } from "@/lib/dominios/tipos";
import type { VotosPartido } from "@/lib/types";
import type { ResultadoAmbito, ResultadoPlano } from "@/lib/dominios/electoral/tipos";
import { conColumnas } from "@/lib/__tests__/_columnas";
import { conBloque } from "@/lib/__tests__/_bloque";

// Las columnas con que abren la Tabla y las coincidencias de una consulta mirando una elección
// las da el dominio electoral (`TablaDominio.columnasPartida`, fase 2, E13): antes la Tabla las
// elegía con `dominio === "elecciones"` y calculaba aparte las de las circunscripciones (ELL-76).

const p = (sigla: string, votos: number, escanos = 0): VotosPartido => ({ sigla, color: "#123456", votos, pct: 0, escanos });
const circ = (id: number, codigo: string, partidos: VotosPartido[], extra: Partial<ResultadoPlano> = {}): ResultadoAmbito => (conBloque({
  id, clave: codigo, nombre: codigo, partidos, ganador: partidos[0] ?? null, participacion: null, ...extra,
}));
const PARTICIPACION = { censo: 100, votantes: 70, validos: 68, blancos: 1, nulos: 1, pct: 0.7 };
const ctx = (vista: CtxFilas["vista"], filas: readonly Fila[], nivel = "provincia"): CtxFilas => ({ vista, nivel, filas });

describe("Tabla por circunscripciones: columnas por defecto", () => {
  it("ganador, escaños y votos/escaños de los partidos más votados", () => {
    const items = [circ(1, "1", [p("CDU", 50, 1), p("SPD", 30), p("AfD", 20)]), circ(2, "2", [p("AfD", 60, 1), p("SPD", 40)])];
    expect(columnasCircunscripcion(items, 2)).toEqual([
      { kind: "ganador" },
      { kind: "escanos_total" },
      { kind: "votos_abs", sigla: "AfD" },
      { kind: "escanos", sigla: "AfD" },
      { kind: "votos_abs", sigla: "SPD" },
    ]);
  });

  it("sin ningún escaño publicado (el tier de lista), sin columnas de escaños", () => {
    const cols = columnasCircunscripcion([circ(1, "1", [p("CDU", 10), p("SPD", 5)])]);
    expect(cols.some((c) => c.kind === "escanos" || c.kind === "escanos_total")).toBe(false);
  });
});

describe("columnas de partida del dominio electoral", () => {
  it("en la Tabla, participación y censo cuando la elección los publica (las de siempre en España)", () => {
    const filas = [circ(1, "28", [p("PP", 10, 1)], { participacion: PARTICIPACION })];
    expect(columnasPartidaElectorales(ctx("tabla", filas))).toEqual([{ kind: "participacion" }, { kind: "censo" }]);
  });

  it("en la Tabla, sin filas con resultado todavía, ninguna: no se adivina lo que no ha llegado", () => {
    // Si no, una elección por circunscripciones abriría con participación y censo y las
    // cambiaría por votos y escaños al cargar.
    expect(columnasPartidaElectorales(ctx("tabla", []))).toEqual([]);
  });

  it("en la Tabla, una elección que no publica participación (por circunscripciones) abre con votos y escaños", () => {
    const filas = [circ(1, "1", [p("CDU", 50, 1), p("SPD", 30)]), circ(2, "2", [p("SPD", 60, 1)])];
    expect(columnasPartidaElectorales(ctx("tabla", filas, "circunscripcion"))).toEqual(columnasCircunscripcion(filas));
  });

  it("las filas neutras (sin resultado) no cuentan para decidir", () => {
    const neutra: Fila = conColumnas({ id: 9, clave: "X", nombre: "X", indicadores: { pib: 1 } });
    expect(columnasPartidaElectorales(ctx("tabla", [neutra]))).toEqual([]);
    const conParticipacion = circ(1, "28", [p("PP", 10, 1)], { participacion: PARTICIPACION });
    expect(columnasPartidaElectorales(ctx("tabla", [neutra, conParticipacion]))).toEqual([
      { kind: "participacion" },
      { kind: "censo" },
    ]);
  });

  it("en las coincidencias de una consulta, ganador, participación y censo", () => {
    expect(columnasPartidaElectorales(ctx("consulta", []))).toEqual([
      { kind: "ganador" },
      { kind: "participacion" },
      { kind: "censo" },
    ]);
  });

  it("las registra la interfaz del dominio, con «+ bloques» y el ⓘ de sus columnas", () => {
    const tabla = INTERFAZ.tabla("electoral");
    expect(tabla?.columnasPartida).toBe(columnasPartidaElectorales);
    expect(tabla?.acciones?.map((a) => a.id)).toEqual(["bloques"]);
    expect(tabla?.ProcedenciaColumna).toBeTypeOf("function");
    // Sin dominio activo, nada.
    expect(INTERFAZ.tabla(null)).toBeNull();
    expect(INTERFAZ.tabla("historico")).toBeNull();
  });
});
