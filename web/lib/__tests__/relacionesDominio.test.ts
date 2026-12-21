import { describe, expect, it } from "vitest";
import { claveCampo, enDominio, resolver } from "@/lib/core/relaciones";

// El solver despeja identidades, pero un resultado aritméticamente correcto puede
// ser imposible. Eso es un conflicto: el derivado no vuelve (y por tanto no se
// escribe como edición) y la interfaz avisa.

const MESA = { censo: 1000, votantes: 700, participacion: 0.7, validos: 690, nulos: 10 };

describe("resolver · dominio de los campos", () => {
  it("más nulos que votantes no deja válidos negativos", () => {
    const s = resolver(MESA, { campo: "nulos", valor: 800 });
    expect(s.conflictos).toEqual([
      { relacion: "escrutinio", label: "votantes = válidos + nulos", motivo: "fuera_de_dominio" },
    ]);
    expect(s.derivados).toEqual([]);
    // Ni recorte ni valor imposible: los válidos se quedan como estaban.
    expect(s.valores.validos).toBe(690);
  });

  it("un censo menor que los votantes no deja una participación por encima de 1", () => {
    const s = resolver(MESA, { campo: "censo", valor: 500 });
    expect(s.conflictos.map((c) => [c.relacion, c.motivo])).toEqual([
      ["participacion", "fuera_de_dominio"],
    ]);
    expect(s.derivados).toEqual([]);
    expect(s.valores.participacion).toBe(0.7);
  });

  it("una participación editada por encima de 1 no escribe más votantes que censo", () => {
    const s = resolver(MESA, { campo: "participacion", valor: 1.2 }, ["censo"]);
    expect(s.conflictos.map((c) => c.motivo)).toEqual(["fuera_de_dominio"]);
    expect(s.derivados).toEqual([]);
    expect(s.valores.votantes).toBe(700);
  });

  it("el conflicto corta la cascada: lo que no se aplicó no se propaga", () => {
    // Votantes negativos por la primera identidad: los válidos no se recalculan.
    const s = resolver(MESA, { campo: "participacion", valor: -0.1 }, ["censo"]);
    expect(s.derivados).toEqual([]);
    expect(s.valores.validos).toBe(690);
  });

  it("los bordes del dominio son válidos", () => {
    const pleno = resolver(MESA, { campo: "votantes", valor: 1000 });
    expect(pleno.conflictos).toEqual([]);
    expect(pleno.valores.participacion).toBeCloseTo(1, 12);
    const sinValidos = resolver(MESA, { campo: "nulos", valor: 700 });
    expect(sinValidos.conflictos).toEqual([]);
    expect(sinValidos.valores.validos).toBe(0);
  });

  it("un indicador tampoco se despeja a negativo", () => {
    const pc = claveCampo({
      kind: "indicador",
      codigo: "pib",
      dimensiones: { normalizacion: "per_capita", conversion: "mercado", precios: "corrientes", moneda: "USD" },
    })!;
    const esp = { "indicador:pib": 1_725_000, "indicador:poblacion": 48_800_000, [pc]: 35348.36 };
    const s = resolver(esp, { campo: "indicador:pib", valor: -5 });
    expect(s.conflictos.map((c) => c.motivo)).toEqual(["fuera_de_dominio"]);
    expect(s.derivados).toEqual([]);
  });

  it("enDominio: un campo sin dominio declarado no se acota", () => {
    expect(enDominio("indicador:saldo_migratorio", -3)).toBe(true);
    expect(enDominio("validos", -1)).toBe(false);
    expect(enDominio("participacion", 1)).toBe(true);
    expect(enDominio("participacion", 1.4)).toBe(false);
  });
});
