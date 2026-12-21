import { describe, it, expect } from "vitest";
import {
  RELACIONES,
  campoLabel,
  camposRelacionados,
  claveCampo,
  coherencia,
  esAlmacenable,
  formulaDe,
  indicadoresRelacionados,
  metricaDeClave,
  relacionesDe,
  resolver,
  tieneRelacion,
} from "@/lib/core/relaciones";
import type { CampoKey } from "@/lib/core/relaciones";

// Las formas del PIB son `pib` con dimensiones desde la 088, y la densidad es
// `poblacion` por km² desde la 098: sus campos llevan la clave EFECTIVA. La
// expresión por defecto (el PIB total en US$, la población en personas) colapsa al
// código a secas.
const PIB = "indicador:pib";
const POB = "indicador:poblacion";
const ind = (codigo: string, dimensiones: Record<string, string>) =>
  claveCampo({ kind: "indicador", codigo, dimensiones })!;
const PIB_PC = ind("pib", { normalizacion: "per_capita", conversion: "mercado", precios: "corrientes", moneda: "USD" });
const PIB_PPA = ind("pib", { normalizacion: "total", conversion: "ppa", precios: "corrientes", moneda: "int$" });
const PIB_PPA_PC = ind("pib", { normalizacion: "per_capita", conversion: "ppa", precios: "corrientes", moneda: "int$" });
const DENS = ind("poblacion", { normalizacion: "por_km2" });
const SUP = "indicador:superficie";

// Datos de España a nivel país en las unidades que se publican hoy: PIB en millones
// de US$, población en personas, PIB pc en US$. La identidad se cumple con un
// factor 1e-6, que es justo lo que el solver calibra.
const ESP = {
  [PIB]: 1_725_000,
  [POB]: 48_800_000,
  [PIB_PC]: 35348.36,
};

/** Valor de un campo en la solución, redondeado para comparar sin ruido de coma flotante. */
function val(valores: Record<CampoKey, number>, campo: CampoKey, decimales = 4): number {
  return Number(valores[campo].toFixed(decimales));
}

describe("core/relaciones — claves de campo", () => {
  it("mapea métricas a claves y de vuelta", () => {
    expect(claveCampo({ kind: "indicador", codigo: "pib" })).toBe(PIB);
    expect(claveCampo({ kind: "censo" })).toBe("censo");
    expect(claveCampo({ kind: "participacion" })).toBe("participacion");
    expect(metricaDeClave(PIB)).toEqual({ kind: "indicador", codigo: "pib" });
    expect(metricaDeClave("votantes")).toEqual({ kind: "votantes" });
  });

  it("rechaza las métricas que no pueden entrar en una relación", () => {
    expect(claveCampo({ kind: "pct_votos", sigla: "PSOE" })).toBeNull();
    expect(claveCampo({ kind: "ganador" })).toBeNull();
    expect(metricaDeClave("ganador")).toBeNull();
    expect(metricaDeClave("indicador:")).toBeNull();
  });

  it("la participación es el único campo sin almacenamiento", () => {
    expect(esAlmacenable("participacion")).toBe(false);
    expect(esAlmacenable("censo")).toBe(true);
    expect(esAlmacenable(PIB_PC)).toBe(true);
  });

  it("la expresión por defecto es el campo a secas; las demás llevan su expresión", () => {
    // Pedir «Población» desde el atajo ({normalizacion: total}) y verla en el
    // Inspector (sin expresión) es el MISMO campo: mismo override, misma relación.
    expect(claveCampo({ kind: "indicador", codigo: "poblacion", dimensiones: { normalizacion: "total" } }))
      .toBe(POB);
    expect(DENS).toBe("indicador:poblacion#normalizacion=por_km2");
    expect(DENS).not.toBe(POB);
    expect(metricaDeClave(DENS)).toEqual({
      kind: "indicador", codigo: "poblacion", dimensiones: { normalizacion: "por_km2" },
    });
  });
});

describe("core/relaciones — catálogo", () => {
  it("toda relación prioriza exactamente sus tres campos", () => {
    for (const rel of RELACIONES) {
      const campos = [rel.resultado, ...rel.operandos];
      expect(new Set(rel.prioridad)).toEqual(new Set(campos));
      expect(rel.prioridad).toHaveLength(3);
    }
  });

  it("relacionesDe encuentra el campo en cualquiera de sus huecos", () => {
    expect(relacionesDe(PIB).map((r) => r.id)).toEqual(["pib_pc"]);
    // La población es el campo más conectado: los dos per-cápita y la densidad.
    expect(relacionesDe(POB).map((r) => r.id)).toEqual(["pib_pc", "pib_ppp_pc", "densidad"]);
    // `votantes` es el resultado de dos identidades distintas.
    expect(relacionesDe("votantes").map((r) => r.id)).toEqual(["participacion", "escrutinio"]);
    expect(tieneRelacion("blancos")).toBe(false);
  });

  it("camposRelacionados dice qué hay que cargar además de lo pedido", () => {
    expect(new Set(camposRelacionados([PIB_PC]))).toEqual(new Set([PIB, POB]));
    // Lo ya pedido no se repite…
    expect(camposRelacionados([PIB, PIB_PC])).toEqual([POB]);
    // …pero la población arrastra también la identidad del PIB PPA y la de la
    // densidad, que la comparten.
    expect(new Set(camposRelacionados([PIB, POB, PIB_PC]))).toEqual(
      new Set([
        PIB_PPA,
        PIB_PPA_PC,
        SUP,
        DENS,
      ]),
    );
    expect(new Set(indicadoresRelacionados([PIB_PC.slice("indicador:".length)]))).toEqual(
      new Set(["pib", "poblacion"]),
    );
    expect(indicadoresRelacionados(["censo"])).toEqual([]);
  });

  it("la densidad es una identidad invertible con factor 1 exacto", () => {
    // Datos reales de España 2023 del Banco Mundial (WDI): población en personas,
    // superficie TERRESTRE en km² y densidad en hab./km² de superficie terrestre.
    // A diferencia de las dos identidades de PIB, aquí el factor es 1 exacto porque
    // las tres series salen del mismo proveedor y comparten denominador.
    const ESP_2023 = {
      [POB]: 48352528,
      [SUP]: 499697.4,
      [DENS]: 96.7636173412149,
    };
    expect(coherencia(ESP_2023)).toEqual([]);

    // Fijada la superficie (un territorio no cambia de tamaño), editar la población
    // mueve la densidad: es lo que el usuario espera de un what-if demográfico.
    const sol = resolver(ESP_2023, { campo: POB, valor: 60_000_000 }, [SUP]);
    expect(sol.conflictos).toEqual([]);
    expect(val(sol.valores, DENS, 4)).toBe(
      Number((60_000_000 / 499697.4).toFixed(4)),
    );

    // Y al revés: fijada la población, editar la densidad despeja la superficie.
    const inversa = resolver(ESP_2023, { campo: DENS, valor: 100 }, [POB]);
    expect(inversa.conflictos).toEqual([]);
    expect(val(inversa.valores, SUP, 2)).toBe(
      Number((48352528 / 100).toFixed(2)),
    );
  });

  it("formulaDe describe cómo sale cada hueco", () => {
    const pibPc = RELACIONES.find((r) => r.id === "pib_pc")!;
    expect(formulaDe(pibPc, PIB)).toBe("= población × PIB per cápita");
    expect(formulaDe(pibPc, PIB_PC)).toBe("= PIB / población");
    const escrutinio = RELACIONES.find((r) => r.id === "escrutinio")!;
    expect(formulaDe(escrutinio, "validos")).toBe("= votantes − nulos");
    expect(campoLabel("validos")).toBe("válidos");
    expect(campoLabel(PIB_PC)).toBe("PIB per cápita");
    // Un indicador fuera del catálogo de relaciones sigue cayendo a su código.
    expect(campoLabel("indicador:ipc")).toBe("ipc");
  });
});

describe("core/relaciones — las tres configuraciones de fijado del PIB", () => {
  it("fijar PIB y población: editar el PIB mueve el PIB per cápita", () => {
    const s = resolver(ESP, { campo: PIB, valor: 1_897_500 }, [PIB, POB]);
    // +10 % de PIB con la misma población = +10 % de PIB pc.
    expect(val(s.valores, PIB_PC, 2)).toBe(38883.2);
    expect(val(s.valores, POB)).toBe(48_800_000);
    expect(s.derivados.map((d) => d.campo)).toEqual([PIB_PC]);
    expect(s.derivados[0].relacion).toBe("pib_pc");
    expect(s.conflictos).toEqual([]);
  });

  it("fijar PIB y población: editar la población también mueve el PIB per cápita", () => {
    const s = resolver(ESP, { campo: POB, valor: 61_000_000 }, [PIB, POB]);
    // +25 % de población con el mismo PIB = −20 % de PIB pc.
    expect(val(s.valores, PIB_PC, 2)).toBe(28278.69);
    expect(val(s.valores, PIB, 2)).toBe(1_725_000);
    expect(s.derivados.map((d) => d.campo)).toEqual([PIB_PC]);
  });

  it("fijar población y PIB per cápita: editar el PIB per cápita mueve el PIB", () => {
    const s = resolver(ESP, { campo: PIB_PC, valor: 38883.196 }, [POB, PIB_PC]);
    expect(val(s.valores, PIB, 1)).toBe(1_897_500);
    expect(val(s.valores, POB)).toBe(48_800_000);
    expect(s.derivados.map((d) => d.campo)).toEqual([PIB]);
  });

  it("fijar población y PIB per cápita: editar la población mueve el PIB", () => {
    const s = resolver(ESP, { campo: POB, valor: 61_000_000 }, [POB, PIB_PC]);
    // Mismo PIB pc, +25 % de población → +25 % de PIB.
    expect(val(s.valores, PIB, 2)).toBe(2_156_250);
    expect(val(s.valores, PIB_PC, 2)).toBe(35348.36);
  });

  it("sin fijar nada, absorbe el campo derivado por defecto (el per cápita)", () => {
    const s = resolver(ESP, { campo: PIB, valor: 1_897_500 });
    expect(s.derivados.map((d) => d.campo)).toEqual([PIB_PC]);
    expect(val(s.valores, POB)).toBe(48_800_000);
    expect(s.conflictos).toEqual([]);
  });

  it("con los tres fijados, la edición no se propaga y se avisa del conflicto", () => {
    const s = resolver(ESP, { campo: PIB, valor: 1_897_500 }, [PIB, POB, PIB_PC]);
    expect(s.derivados).toEqual([]);
    expect(s.conflictos).toEqual([
      { relacion: "pib_pc", label: "PIB = población × PIB per cápita", motivo: "sin_absorbente" },
    ]);
    // El valor editado sí queda, para que la UI pueda mostrarlo junto al aviso.
    expect(s.valores[PIB]).toBe(1_897_500);
  });

  it("fijarlo todo NO molesta si se edita un campo de otra relación", () => {
    const valores = { ...ESP, censo: 1000, votantes: 700, participacion: 0.7 };
    const s = resolver(valores, { campo: "censo", valor: 1200 }, [PIB, POB, PIB_PC]);
    expect(s.conflictos).toEqual([]);
    expect(val(s.valores, "participacion", 6)).toBe(0.583333);
  });
});

describe("core/relaciones — calibración de unidades", () => {
  it("respeta el factor implícito del dato en vez de suponer pib/poblacion", () => {
    // PIB en millones y población en personas: la identidad exige 1e-6; el solver
    // lo deduce solo.
    const s = resolver(ESP, { campo: POB, valor: 48_800_000 * 2 }, [POB, PIB]);
    expect(val(s.valores, PIB_PC, 2)).toBe(17674.18);
  });

  it("funciona igual con las unidades del INE (población en personas)", () => {
    const conPersonas = {
      [PIB]: 1725e9,
      [POB]: 48_800_000,
      [PIB_PC]: 35348.36,
    };
    const s = resolver(conPersonas, { campo: PIB, valor: 1897.5e9 }, [PIB, POB]);
    expect(val(s.valores, PIB_PC, 2)).toBe(38883.2);
  });

  it("coherencia delata el dato que no cuadra con el factor declarado", () => {
    expect(coherencia(ESP)).toEqual([]);
    // Un PIB pc diez veces mayor rompe la identidad declarada.
    const roto = { ...ESP, [PIB_PC]: 353_483.6 };
    const inc = coherencia(roto);
    expect(inc).toHaveLength(1);
    expect(inc[0].relacion).toBe("pib_pc");
    expect(inc[0].esperado).toBe(1e-6);
    expect(inc[0].observado).toBeCloseTo(1e-7, 12);
  });
});

describe("core/relaciones — cascada y campos electorales", () => {
  it("editar la población mueve los DOS per cápita", () => {
    const valores = {
      ...ESP,
      [PIB_PPA]: 2_600_000,
      [PIB_PPA_PC]: 53278.69,
    };
    const s = resolver(valores, { campo: POB, valor: 61_000_000 }, [POB, PIB, PIB_PPA]);
    expect(new Set(s.derivados.map((d) => d.campo))).toEqual(new Set([PIB_PC, PIB_PPA_PC]));
    expect(val(s.valores, PIB_PC, 2)).toBe(28278.69);
    expect(val(s.valores, PIB_PPA_PC, 2)).toBe(42622.95);
  });

  it("editar la participación con el censo fijado mueve los votantes", () => {
    const valores = { censo: 1000, votantes: 700, participacion: 0.7, validos: 690, nulos: 10 };
    const s = resolver(valores, { campo: "participacion", valor: 0.8 }, ["censo"]);
    expect(val(s.valores, "votantes")).toBe(800);
    expect(val(s.valores, "censo")).toBe(1000);
    // Y la cascada ajusta los válidos manteniendo los nulos.
    expect(val(s.valores, "validos")).toBe(790);
    expect(val(s.valores, "nulos")).toBe(10);
    expect(s.derivados.map((d) => d.campo)).toEqual(["votantes", "validos"]);
  });

  it("editar la participación con los votantes fijados mueve el censo", () => {
    const valores = { censo: 1000, votantes: 700, participacion: 0.7 };
    const s = resolver(valores, { campo: "participacion", valor: 0.35 }, ["votantes"]);
    expect(val(s.valores, "censo")).toBe(2000);
    expect(val(s.valores, "votantes")).toBe(700);
  });

  it("editar el censo sin fijar nada solo mueve la participación (que no se almacena)", () => {
    const valores = { censo: 1000, votantes: 700, participacion: 0.7, validos: 690, nulos: 10 };
    const s = resolver(valores, { campo: "censo", valor: 1400 });
    expect(val(s.valores, "participacion")).toBe(0.5);
    expect(val(s.valores, "votantes")).toBe(700);
    expect(val(s.valores, "validos")).toBe(690);
    expect(s.derivados.every((d) => !esAlmacenable(d.campo))).toBe(true);
  });

  it("editar los votantes reparte por las dos identidades que los contienen", () => {
    const valores = { censo: 1000, votantes: 700, participacion: 0.7, validos: 690, nulos: 10 };
    const s = resolver(valores, { campo: "votantes", valor: 800 });
    expect(val(s.valores, "participacion")).toBe(0.8); // votantes/censo
    expect(val(s.valores, "validos")).toBe(790); // votantes − nulos
    expect(val(s.valores, "censo")).toBe(1000);
    expect(val(s.valores, "nulos")).toBe(10);
  });
});

describe("core/relaciones — bordes", () => {
  it("una relación sin datos completos se salta sin romper", () => {
    const s = resolver({ "indicador:pib": 1725 }, { campo: PIB, valor: 2000 });
    expect(s.derivados).toEqual([]);
    expect(s.conflictos).toEqual([]);
    expect(s.valores[PIB]).toBe(2000);
  });

  it("un campo sin ninguna relación solo se escribe a sí mismo", () => {
    const s = resolver({ blancos: 12 }, { campo: "blancos", valor: 20 });
    expect(s.valores).toEqual({ blancos: 20 });
    expect(s.derivados).toEqual([]);
  });

  it("no calibra con un producto nulo (evita dividir por cero)", () => {
    const valores = { censo: 0, votantes: 0, participacion: 0 };
    const s = resolver(valores, { campo: "censo", valor: 100 });
    expect(s.derivados).toEqual([]);
    expect(s.conflictos).toEqual([]);
  });

  it("no toca el objeto de entrada", () => {
    const valores = { ...ESP };
    resolver(valores, { campo: PIB, valor: 9999 });
    expect(valores).toEqual(ESP);
  });
});

describe("resolver · licencia (Bloque 5)", () => {
  it("con un operando no derivable la identidad no se despeja y el conflicto lo dice", () => {
    const sol = resolver(ESP, { campo: POB, valor: 50 }, [], new Set([PIB]));
    // Ninguna relación con el PIB se resuelve: no hay derivados y queda el motivo.
    expect(sol.derivados.filter((d) => d.campo === PIB_PC || d.campo === PIB)).toEqual([]);
    expect(sol.conflictos.map((c) => c.motivo)).toContain("licencia");
    // El campo editado sí se escribe: editar no es derivar.
    expect(sol.valores[POB]).toBe(50);
  });

  it("sin no derivables el comportamiento es el de siempre", () => {
    const a = resolver(ESP, { campo: POB, valor: 50 }, []);
    const b = resolver(ESP, { campo: POB, valor: 50 }, [], new Set());
    expect(b).toEqual(a);
    expect(a.conflictos).toEqual([]);
  });
});
