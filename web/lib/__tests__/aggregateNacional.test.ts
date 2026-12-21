import { describe, expect, it } from "vitest";
import { aggregateNacional } from "../query/aggregateNacional";

/** La raíz por su clave (fase 3, C9a): el agregado lleva la suya, no un código propio. */
const RAIZ = { codigo: "id:77", nombre: "España" };
import type { VotosPartido } from "../types";
import type { ResultadoAmbito } from "@/lib/dominios/electoral/tipos";
import { conBloque, plana } from "@/lib/__tests__/_bloque";

function vp(sigla: string, votos: number, escanos: number, color = "#111"): VotosPartido {
  return { sigla, color, votos, pct: 0, escanos };
}

function ambito(
  codigo: string,
  partidos: VotosPartido[],
  part: { censo: number; votantes: number; validos: number; blancos: number; nulos: number } | null,
  escanosCirc?: number,
): ResultadoAmbito {
  return conBloque({
    id: 0,
    clave: codigo,
    nombre: codigo,
    ganador: partidos[0] ?? null,
    partidos,
    participacion: part ? { ...part, pct: part.censo ? part.votantes / part.censo : 0 } : null,
    escanos_circunscripcion: escanosCirc,
  });
}

describe("aggregateNacional", () => {
  it("devuelve null sin items", () => {
    expect(aggregateNacional([], RAIZ)).toBeNull();
  });

  it("sin raíz (la jerarquía aún no ha llegado) no hay agregado", () => {
    expect(aggregateNacional([ambito("01", [vp("A", 1, 0)], null)], null)).toBeNull();
  });

  it("suma votos y escaños por sigla y recalcula pct sobre válidos nacionales", () => {
    const items = [
      ambito("01", [vp("PSOE", 60, 2), vp("PP", 40, 1)], { censo: 200, votantes: 110, validos: 100, blancos: 0, nulos: 10 }, 3),
      ambito("02", [vp("PP", 70, 3), vp("PSOE", 30, 1)], { censo: 200, votantes: 110, validos: 100, blancos: 0, nulos: 10 }, 4),
    ];
    const agg = aggregateNacional(items, RAIZ)!;

    expect(agg.clave).toBe("id:77");
    expect(agg.nombre).toBe("España");

    const psoe = plana(agg).partidos.find((p) => p.sigla === "PSOE")!;
    const pp = plana(agg).partidos.find((p) => p.sigla === "PP")!;
    expect(psoe.votos).toBe(90);
    expect(pp.votos).toBe(110);
    expect(psoe.escanos).toBe(3);
    expect(pp.escanos).toBe(4);

    // válidos nacionales = 200 → pct = votos / 200
    expect(pp.pct).toBeCloseTo(110 / 200, 6);
    expect(psoe.pct).toBeCloseTo(90 / 200, 6);

    // ganador nacional = el más votado
    expect(plana(agg).ganador?.sigla).toBe("PP");

    // escaños de circunscripción = suma (total nacional)
    expect(plana(agg).escanos_circunscripcion).toBe(7);
  });

  it("suma participación y recalcula pct = votantes/censo", () => {
    const items = [
      ambito("01", [vp("A", 50, 0)], { censo: 100, votantes: 60, validos: 50, blancos: 5, nulos: 5 }),
      ambito("02", [vp("A", 50, 0)], { censo: 300, votantes: 150, validos: 140, blancos: 5, nulos: 5 }),
    ];
    const agg = aggregateNacional(items, { codigo: "id:77" })!;
    expect(plana(agg).participacion).not.toBeNull();
    expect(plana(agg).participacion!.censo).toBe(400);
    expect(plana(agg).participacion!.votantes).toBe(210);
    expect(plana(agg).participacion!.pct).toBeCloseTo(210 / 400, 6);
  });

  it("la fila de la raíz lleva su clave y, con su país, el código para mostrar (su ISO-3): no es una entidad histórica", () => {
    const items = [ambito("01", [vp("A", 50, 0)], { censo: 100, votantes: 60, validos: 50, blancos: 5, nulos: 5 })];
    const agg = aggregateNacional(items, { codigo: "id:77", nombre: "España", codigoPais: "ESP", nivel: "pais" })!;
    expect(agg.clave).toBe("id:77");
    expect(agg.codigoMostrar).toEqual({ esquema: "iso_3166_1_alpha3", codigo: "ESP" });
    // Sin país, ninguno (el sujeto «ámbito», un comodín).
    expect(aggregateNacional(items, { codigo: "*" })!.codigoMostrar).toBeUndefined();
  });
});
