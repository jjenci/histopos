import { describe, expect, it } from "vitest";
import {
  escanosDeCircunscripcion,
  escanosPublicados,
  mayoriaAbsoluta,
  textoCobertura,
  textoPleno,
} from "../escanosPublicados";
import { capacidadesEleccion } from "../capacidades";
import type { VotosPartido } from "@/lib/types";
import type { ResultadoAmbito, ResultadoPlano } from "@/lib/dominios/electoral/tipos";
import { conBloque } from "@/lib/__tests__/_bloque";

const p = (sigla: string, escanos: number, votos = 100): VotosPartido => ({
  sigla, color: "#123456", votos, pct: 0, escanos,
});
const circ = (codigo: string, partidos: VotosPartido[], extra: Partial<ResultadoPlano> = {}): ResultadoAmbito => (conBloque({
  id: Number(codigo), clave: codigo, nombre: codigo, partidos, ganador: partidos[0] ?? null,
  participacion: null, ...extra,
}));

describe("escanosPublicados", () => {
  it("Bundestag 2025: 276 mandatos directos de 630, y lo dice", () => {
    // 299 Wahlkreise, 23 ganadores sin escaño (la fuente cargada no trae los de lista).
    const tier1 = Array.from({ length: 299 }, (_, i) =>
      circ(String(i + 1), [p(i < 200 ? "CDU" : "AfD", i < 276 ? 1 : 0), p("SPD", 0)]),
    );
    // El tier 2 (listas): escaños NULL en la BD, 0 en la respuesta (los Länder que agrupan a los
    // Wahlkreise no llegan: no son circunscripciones de la vista, fase 3, C13).
    const tier2 = [circ("1", [p("CDU", 0)])];
    const ep = escanosPublicados([tier1, tier2], 630);
    expect(ep.total).toBe(276);
    expect(ep.esperados).toBe(630);
    expect(ep.completo).toBe(false);
    expect(ep.porPartido.map((x) => x.sigla)).toEqual(["CDU", "AfD"]);
    expect(ep.porPartido.find((x) => x.sigla === "SPD")).toBeUndefined();
    expect(textoCobertura(ep, { sistema: "mmp", jurisdiccion_id: "DE-BT" })).toBe(
      "276 de 630: la fuente cargada solo trae los mandatos directos",
    );
  });

  it("Francia: los escaños de la elección suman las dos vueltas", () => {
    const v1 = [circ("01", [p("RN", 1)]), circ("02", [p("ENS", 0), p("RN", 0)])];
    const v2 = [circ("02", [p("ENS", 1), p("RN", 0)])];
    const ep = escanosPublicados([v1, v2], 2);
    expect(ep.total).toBe(2);
    expect(ep.completo).toBe(true);
    expect(textoCobertura(ep, { sistema: "dos_vueltas", jurisdiccion_id: "FR-AN" })).toBe("2 de 2");
  });

  it("suma lo que llega: las que agrupan a otras ya no llegan (fase 3, C13: `/api/results`)", () => {
    const ep = escanosPublicados([[circ("w", [p("A", 1)])]], null);
    expect(ep.total).toBe(1);
    expect(ep.esperados).toBeNull();
    expect(textoCobertura(ep, null)).toBe("1 escaños publicados");
  });

  it("sin nada publicado ni cámara conocida, no hay texto", () => {
    expect(textoCobertura(escanosPublicados([], undefined), null)).toBeNull();
  });

  it("mayoría absoluta", () => {
    expect(mayoriaAbsoluta(630)).toBe(316);
    expect(mayoriaAbsoluta(577)).toBe(289);
    expect(mayoriaAbsoluta(350)).toBe(176);
  });
});

describe("escanosDeCircunscripcion (tarea 11: el pleno de un ayuntamiento)", () => {
  const burgos = (magnitud: number, escanos: number[]) =>
    circ("09059", escanos.map((n, i) => p(["PP", "PSOE", "Cs", "Vox", "PODEMOS"][i]!, n)), {
      nombre: "Burgos", escanos_circunscripcion: magnitud,
    });

  it("un pleno de 21 completo, con su mayoría sobre la magnitud legal", () => {
    const listas = [[circ("28079", [p("PP", 15)], { escanos_circunscripcion: 57 }), burgos(21, [8, 7, 3, 2, 1])]];
    const pl = escanosDeCircunscripcion(listas, "09059")!;
    expect(pl.nombre).toBe("Burgos");
    expect([pl.total, pl.esperados, pl.completo]).toEqual([21, 21, true]);
    expect(pl.porPartido.map((x) => x.sigla)).toEqual(["PP", "PSOE", "Cs", "Vox", "PODEMOS"]);
    expect(textoPleno(pl)).toBe("21 de 21 concejales");
    expect(mayoriaAbsoluta(pl.esperados!)).toBe(11);
  });

  it("con vacantes: «19 de 21», y la mayoría sigue siendo la de 21", () => {
    const pl = escanosDeCircunscripcion([[burgos(21, [8, 7, 3, 1, 0])]], "09059")!;
    expect([pl.total, pl.esperados, pl.completo]).toEqual([19, 21, false]);
    expect(textoPleno(pl)).toMatch(/^19 de 21 concejales: .*vacantes/);
    expect(mayoriaAbsoluta(pl.esperados ?? pl.total)).toBe(11);
  });

  it("un código que no está no es un pleno", () => {
    expect(escanosDeCircunscripcion([[burgos(21, [21])]], "28079")).toBeNull();
  });

  it("el Senado publicado entero (208 de 208) sigue sin Pactos", () => {
    const provincias = Array.from({ length: 52 }, (_, i) => circ(String(i + 1), [p("PSOE", 2), p("PP", 2)]));
    const ep = escanosPublicados([provincias], 208);
    expect(ep.completo).toBe(true);
    const se = capacidadesEleccion({
      id: "senado-2019-11-10", tipo: "senado", fecha: "2019-11-10", denominacion: "Senado 10N 2019",
      jurisdiccion_id: "ES-SE", pais: "ES", vueltas: 1, escanos_totales: 208, sistema: "voto_limitado",
    });
    expect(se.pactos).toBe(false);
  });
});
