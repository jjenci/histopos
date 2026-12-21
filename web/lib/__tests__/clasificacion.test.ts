import { describe, expect, it } from "vitest";
import {
  normalizeSigla,
  grupoDeSigla,
  buildClasificacionSistema,
  buildClasificacionPactometro,
  migrarPactometro,
  ID_CLASIF_PACTOMETRO,
  GRUPO_PACTO_ID,
  GRUPO_CONTRA_ID,
  GRUPO_ABSTENCION_ID,
} from "../clasificacion";
import { getMetricValue } from "../query/evaluateQuery";
import type { VotosPartido } from "../types";
import type { ResultadoAmbito } from "@/lib/dominios/electoral/tipos";
import { conBloque } from "@/lib/__tests__/_bloque";

function vp(sigla: string, votos: number, escanos: number): VotosPartido {
  return { sigla, color: "#111", votos, pct: 0, escanos };
}
function ambito(partidos: VotosPartido[], validos: number): ResultadoAmbito {
  return conBloque({
    id: 0, clave: "X", nombre: "X",
    ganador: partidos[0] ?? null,
    partidos,
    participacion: { censo: validos, votantes: validos, validos, blancos: 0, nulos: 0, pct: 1 },
  });
}

describe("normalizeSigla", () => {
  it("unifica variantes históricas a una clave de familia", () => {
    expect(normalizeSigla("PSOE")).toBe("PSOE");
    expect(normalizeSigla("P.S.O.E.")).toBe("PSOE");
    expect(normalizeSigla("PSOE-PROGR.")).toBe("PSOE");
    expect(normalizeSigla("P.P.")).toBe("PP");
    expect(normalizeSigla("I.U.")).toBe("IU");
    expect(normalizeSigla("IU-LV")).toBe("IU");
    expect(normalizeSigla("ESQUERRA")).toBe("ERC");
    expect(normalizeSigla("ERC-CATSÍ")).toBe("ERC");
    expect(normalizeSigla("EAJ-PNV")).toBe("PNV");
    expect(normalizeSigla("C'S")).toBe("CS");
    expect(normalizeSigla("PODEMOS-IU-EQUO")).toBe("PODEMOS");
  });

  it("no fuerza partidos menores a familias mayores", () => {
    expect(normalizeSigla("PPSO")).not.toBe("PP");
    expect(normalizeSigla("PACMA")).toBe("PACMA");
  });
});

describe("clasificación del sistema", () => {
  const sistema = buildClasificacionSistema();

  it("clasifica los grandes en su bloque, tolerando variantes", () => {
    expect(grupoDeSigla(sistema, "PSOE")?.id).toBe("izquierda");
    expect(grupoDeSigla(sistema, "P.S.O.E.")?.id).toBe("izquierda");
    expect(grupoDeSigla(sistema, "IU-LV")?.id).toBe("izquierda");
    expect(grupoDeSigla(sistema, "ESQUERRA")?.id).toBe("izquierda");
    expect(grupoDeSigla(sistema, "PP")?.id).toBe("derecha");
    expect(grupoDeSigla(sistema, "VOX")?.id).toBe("derecha");
    expect(grupoDeSigla(sistema, "C'S")?.id).toBe("derecha");
    expect(grupoDeSigla(sistema, "EAJ-PNV")?.id).toBe("derecha");
  });

  it("devuelve null para siglas sin clasificar", () => {
    expect(grupoDeSigla(sistema, "PACMA")).toBeNull();
  });
});

describe("clasificación pactómetro", () => {
  it("crea tres bloques (a favor / en contra / abstención), editable, con las siglas dadas", () => {
    const vacio = buildClasificacionPactometro();
    expect(vacio.id).toBe(ID_CLASIF_PACTOMETRO);
    expect(vacio.fuente).toBe("pactometro");
    expect(vacio.editable).toBe(true);
    expect(vacio.grupos).toHaveLength(3);
    expect(vacio.grupos.map((g) => g.id)).toEqual([
      GRUPO_PACTO_ID,
      GRUPO_CONTRA_ID,
      GRUPO_ABSTENCION_ID,
    ]);
    expect(vacio.grupos[0].siglas).toEqual([]);

    const conMiembros = buildClasificacionPactometro(["PSOE", "SUMAR"]);
    expect(grupoDeSigla(conMiembros, "P.S.O.E.")?.id).toBe(GRUPO_PACTO_ID);
    expect(grupoDeSigla(conMiembros, "PP")).toBeNull();
  });

  it("migrarPactometro completa el pactómetro antiguo de 1 grupo conservando las siglas", () => {
    const antiguo = {
      id: ID_CLASIF_PACTOMETRO,
      label: "Pactómetro",
      fuente: "pactometro" as const,
      editable: true,
      grupos: [{ id: GRUPO_PACTO_ID, label: "Pacto", color: "#10b981", siglas: ["PSOE"] }],
    };
    const migrado = migrarPactometro(antiguo);
    expect(migrado.grupos).toHaveLength(3);
    expect(migrado.grupos[0].siglas).toEqual(["PSOE"]);
    expect(migrado.grupos.map((g) => g.id)).toEqual([
      GRUPO_PACTO_ID,
      GRUPO_CONTRA_ID,
      GRUPO_ABSTENCION_ID,
    ]);
  });
});

describe("métricas por-partido normalizan variantes históricas", () => {
  it("pct_votos / votos_abs / escanos casan la sigla variante (P.S.O.E. → PSOE)", () => {
    const item = ambito([vp("P.S.O.E.", 100, 5), vp("PP", 90, 4)], 200);
    expect(getMetricValue(item, { kind: "pct_votos", sigla: "PSOE" })).toBeCloseTo(100 / 200, 6);
    expect(getMetricValue(item, { kind: "votos_abs", sigla: "PSOE" })).toBe(100);
    expect(getMetricValue(item, { kind: "escanos", sigla: "PSOE" })).toBe(5);
  });

  it("suma las variantes de una misma familia presentes en el item", () => {
    const item = ambito([vp("IU", 30, 1), vp("IU-LV", 20, 0)], 100);
    expect(getMetricValue(item, { kind: "votos_abs", sigla: "IU" })).toBe(50);
  });

  it("devuelve null si la familia no aparece (hueco en la serie)", () => {
    const item = ambito([vp("PP", 90, 4)], 200);
    expect(getMetricValue(item, { kind: "votos_abs", sigla: "VOX" })).toBeNull();
    expect(getMetricValue(item, { kind: "pct_votos", sigla: "VOX" })).toBeNull();
  });

  it("coalicion_pct también normaliza", () => {
    const item = ambito([vp("P.P.", 60, 0), vp("VOX", 40, 0)], 200);
    expect(getMetricValue(item, { kind: "coalicion_pct", siglas: ["PP", "VOX"] })).toBeCloseTo(100 / 200, 6);
  });
});

describe("métricas de grupo (getMetricValue)", () => {
  // PSOE (variante histórica) + IU = izquierda; PP + VOX = derecha.
  const item = ambito([vp("P.S.O.E.", 100, 5), vp("I.U.", 40, 1), vp("PP", 90, 4), vp("VOX", 30, 1)], 260);

  it("grupo_votos suma por sigla normalizada", () => {
    expect(getMetricValue(item, { kind: "grupo_votos", siglas: ["PSOE", "IU"] })).toBe(140);
    expect(getMetricValue(item, { kind: "grupo_votos", siglas: ["PP", "VOX"] })).toBe(120);
  });

  it("grupo_escanos suma escaños del grupo", () => {
    expect(getMetricValue(item, { kind: "grupo_escanos", siglas: ["PSOE", "IU"] })).toBe(6);
  });

  it("grupo_pct divide por válidos", () => {
    expect(getMetricValue(item, { kind: "grupo_pct", siglas: ["PSOE", "IU"] })).toBeCloseTo(140 / 260, 6);
  });
});
