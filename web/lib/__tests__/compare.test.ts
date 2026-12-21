import { describe, expect, it } from "vitest";
import { comparar, formatDelta } from "../core/compare";

describe("core/comparar — operador dirigido por tipo", () => {
  it("numérico: delta = a − b; flip null", () => {
    const r = comparar(5, 3, "numero");
    expect(r.diff).toBe(2);
    expect(r.flip).toBeNull();
    expect(r.modo).toBe("delta");
  });

  it("porcentaje: delta en fracción (lo pasa a puntos el formateo)", () => {
    expect(comparar(0.52, 0.5, "porcentaje").diff).toBeCloseTo(0.02, 10);
  });

  it("ratio: a / b, y null si b = 0", () => {
    expect(comparar(6, 3, "numero", "ratio").diff).toBe(2);
    expect(comparar(6, 0, "numero", "ratio").diff).toBeNull();
  });

  it("texto: solo flip (cambió/no), nunca resta", () => {
    expect(comparar("PP", "PSOE", "texto").flip).toBe(true);
    expect(comparar("PP", "PP", "texto").flip).toBe(false);
    expect(comparar("PP", "PSOE", "texto").diff).toBeNull();
  });

  it("modo flip explícito sobre cualquier tipo", () => {
    expect(comparar(1, 1, "entero", "flip").flip).toBe(false);
    expect(comparar(1, 2, "entero", "flip").flip).toBe(true);
  });

  it("degrada a null si falta un operando", () => {
    expect(comparar(null, 3, "numero").diff).toBeNull();
    expect(comparar(5, null, "numero").diff).toBeNull();
    expect(comparar(null, "PP", "texto").flip).toBeNull();
  });

  it("no resta strings en modo numérico (no comparable → null)", () => {
    expect(comparar("PP", "PSOE", "numero").diff).toBeNull();
  });
});

describe("core/formatDelta — delta de las métricas cross-elección", () => {
  // Equivalente al antiguo delta(a, b, isPct) de la tabla comparativa, ya retirada.
  const oldDelta = (a: number, b: number, isPct = false): string => {
    const d = a - b;
    const sign = d >= 0 ? "+" : "";
    const fmtM = (n: number) =>
      n >= 1_000_000
        ? `${(n / 1_000_000).toLocaleString("es-ES", { maximumFractionDigits: 1 })} M`
        : n.toLocaleString("es-ES");
    return isPct ? `${sign}${(d * 100).toFixed(1).replace(".", ",")} pp` : `${sign}${fmtM(d)}`;
  };

  const cases: Array<[number, number, boolean]> = [
    [0.52, 0.5, true],
    [0.3, 0.45, true],
    [1234, 200, false],
    [200, 1234, false],
    [3_500_000, 1_000_000, false],
    [5, 5, false],
  ];

  it.each(cases)("delta(%f, %f, %s) coincide", (a, b, isPct) => {
    const tipo = isPct ? "porcentaje" : "numero";
    expect(formatDelta(comparar(a, b, tipo).diff, tipo)).toBe(oldDelta(a, b, isPct));
  });

  it("diff null → guion", () => {
    expect(formatDelta(null, "numero")).toBe("—");
  });
});

describe("core/comparar — regresión de las métricas cross (eje tiempo)", () => {
  it("delta_pct_votos = comparar(now, then, porcentaje).diff", () => {
    const now = 0.31, then = 0.28;
    expect(comparar(now, then, "porcentaje").diff).toBeCloseTo(now - then, 10);
  });

  it("flip_vs = comparar(ganadorNow, ganadorThen, texto) → 1/0", () => {
    const flip = (a: string | null, b: string | null) => {
      const r = comparar(a, b, "texto");
      return r.flip === null ? null : r.flip ? 1 : 0;
    };
    expect(flip("PP", "PSOE")).toBe(1);
    expect(flip("PSOE", "PSOE")).toBe(0);
    expect(flip("PP", null)).toBeNull();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Bloque 3 · el EJE de comparación (A implícita, B explícita, un solo eje activo)
// ─────────────────────────────────────────────────────────────────────────────

import {
  compararItems,
  deltaAgregado,
  dominioComun,
  ejeDe,
  escalaComun,
  formatCompareResult,
  mismaB,
  nuevaComparacion,
  rotuloComparacion,
  comparacionTrasCambiarDato,
  type CoordenadaB,
} from "../core/compare";
import { agregar } from "../core/ambito";
import { grupo } from "./_fixtures";

const item = (codigo: string, extra: Partial<ResultadoPlano> = {}): ResultadoAmbito => (conBloque({
  id: Number(codigo),
  clave: codigo,
  nombre: `Ubicación ${codigo}`,
  ganador: null,
  partidos: [],
  participacion: null,
  ...extra,
}));
const conPib = (codigo: string, pib: number) => item(codigo, conColumnas({ indicadores: { pib } }));
const conGanador = (codigo: string, sigla: string) =>
  item(codigo, { ganador: { sigla, color: "#000", votos: 10, pct: 0.4, escanos: 1 } });
const pibDe = (it: ResultadoAmbito) => columnas(it).indicadores?.pib ?? null;
const ganadorDe = (it: ResultadoAmbito) => plana(it).ganador?.sigla ?? null;

describe("core/Comparison — el eje se deriva de la forma de la B", () => {
  it("cada forma de B cae en su eje", () => {
    // Otra elección es otro periodo con la medida de su dominio (fase 5, P8c1).
    expect(ejeDe({ periodo: "generales-2019-11-10", medida: { kind: "resultado" } as QueryMetric })).toBe("tiempo");
    expect(ejeDe({ periodo: "2015" })).toBe("tiempo");
    expect(ejeDe({ versionId: "sim-1" })).toBe("escenario");
    expect(ejeDe({ ambito: { nivel: "ccaa", codigo: "09" } })).toBe("ubicacion");
    expect(ejeDe({ fuente: { dataset: "ine" } })).toBe("fuente");
  });

  it("una B de forma desconocida no cae en silencio al eje tiempo", () => {
    expect(() => ejeDe({ otra: 1 } as unknown as CoordenadaB)).toThrow();
    expect(mismaB({ otra: 1 } as unknown as CoordenadaB, { periodo: "1" })).toBe(false);
  });

  it("nuevaComparacion arranca en lado a lado y con el eje coherente", () => {
    const c = nuevaComparacion({ periodo: "2015" });
    expect(c).toEqual({ eje: "tiempo", b: { periodo: "2015" }, modo: "lado_a_lado" });
  });

  it("mismaB distingue forma y valor", () => {
    const bs: CoordenadaB[] = [
      { periodo: "e1", medida: { kind: "resultado" } as QueryMetric },
      { periodo: "e1", medida: { kind: "resultado", vuelta: 2 } as QueryMetric },
      { periodo: "e1" },
      { versionId: "e1" },
      { ambito: { nivel: "ccaa", codigo: "e1" } },
      { ambito: { nivel: "provincia", codigo: "e1" } },
      { fuente: { dataset: "e1" } },
      { fuente: { dataset: "ine", sourceId: "ine_2024" } },
    ];
    for (let i = 0; i < bs.length; i++)
      for (let j = 0; j < bs.length; j++) expect(mismaB(bs[i], bs[j])).toBe(i === j);
  });
});

describe("core/compararItems — celda a celda por código", () => {
  it("numérico: Δ por código; el que falta en B sale null, nunca 0", () => {
    const r = compararItems(
      [conPib("28", 100), conPib("08", 50), conPib("41", 7)],
      [conPib("28", 90), conPib("08", 60)],
      "numero",
      pibDe,
    );
    expect(r.get("28")?.diff).toBe(10);
    expect(r.get("08")?.diff).toBe(-10);
    expect(r.get("41")?.diff).toBeNull();
    expect(r.get("41")?.a).toBe(7);
  });

  it("lo que solo está en B también se lista, con a = null", () => {
    const r = compararItems([conPib("28", 1)], [conPib("28", 1), conPib("99", 5)], "numero", pibDe);
    expect(r.get("99")).toMatchObject({ a: null, b: 5, diff: null });
  });

  it("porcentaje: la resta queda en fracción", () => {
    const r = compararItems(
      [item("28", { participacion: { pct: 0.7 } as ResultadoPlano["participacion"] })],
      [item("28", { participacion: { pct: 0.65 } as ResultadoPlano["participacion"] })],
      "porcentaje",
      (it) => plana(it).participacion?.pct ?? null,
    );
    expect(r.get("28")?.diff).toBeCloseTo(0.05, 10);
  });

  it("sin métrica (ganador): flip de texto, jamás resta", () => {
    const r = compararItems(
      [conGanador("28", "PP"), conGanador("08", "PSOE"), item("41")],
      [conGanador("28", "PSOE"), conGanador("08", "PSOE"), conGanador("41", "PP")],
      "texto",
      ganadorDe,
    );
    expect(r.get("28")?.flip).toBe(true);
    expect(r.get("08")?.flip).toBe(false);
    expect(r.get("41")?.flip).toBeNull();
    expect(r.get("28")?.diff).toBeNull();
  });

  it("modo lado a lado conserva los dos valores y no calcula diff", () => {
    const r = compararItems([conPib("28", 3)], [conPib("28", 5)], "numero", pibDe, "lado_a_lado");
    expect(r.get("28")).toMatchObject({ modo: "lado_a_lado", a: 3, b: 5, diff: null });
  });
});

describe("core/deltaAgregado — la Δ del total, no la suma de las Δ", () => {
  const A = [conPib("28", 100), conPib("08", 50), conPib("41", 20)];
  const B = [conPib("28", 80), conPib("08", 70), conPib("41", 20)];
  const opts = { id: 0, clave: "G", nombre: "Grupo", conjunto: true };

  it("sobre un grupo construido con grupo(): el Δ del agregado", () => {
    const g = grupo({ id: "g1", label: "Dos", color: "#000", codigos: ["28", "08"] });
    // Mismo nivel que los items (provincia): el código de dibujo coincide con el del miembro.
    const codigos = new Set(g.miembros.map((m) => m.codigo));
    const aggA = agregar(A.filter((i) => codigos.has(i.clave)), opts);
    const aggB = agregar(B.filter((i) => codigos.has(i.clave)), opts);
    const d = deltaAgregado(aggA, aggB, "numero", pibDe);
    expect(columnas(aggA)?.indicadores?.pib).toBe(150);
    expect(columnas(aggB)?.indicadores?.pib).toBe(150);
    expect(d.diff).toBe(0); // +(-20) y +20 se anulan en el total; por celda no serían 0
  });

  it("A o B sin agregado → null", () => {
    expect(deltaAgregado(agregar(A, opts), null, "numero", pibDe).diff).toBeNull();
    expect(deltaAgregado(null, null, "numero", pibDe).diff).toBeNull();
  });
});

describe("core/dominioComun — una escala para los dos mapas", () => {
  it("min y max cruzados entre A y B", () => {
    expect(dominioComun([conPib("1", 5), conPib("2", 9)], [conPib("1", 1), conPib("2", 7)], pibDe)).toEqual([1, 9]);
  });
  it("con B vacía devuelve el de A; ignora lo no numérico; null si no hay nada", () => {
    expect(dominioComun([conPib("1", 5), conPib("2", 9)], [], pibDe)).toEqual([5, 9]);
    expect(dominioComun([conGanador("1", "PP")], [item("2")], ganadorDe)).toBeNull();
    expect(dominioComun([item("1")], [item("2")], pibDe)).toBeNull();
  });
  it("es la escala robusta (p2–p98) de A y B juntos: un atípico no la estira", () => {
    const A = Array.from({ length: 60 }, (_, i) => conPib(`a${i}`, i + 1));
    const B = [...Array.from({ length: 40 }, (_, i) => conPib(`b${i}`, i + 61)), conPib("atipico", 1e9)];
    // 101 valores: se recortan dos por cada lado.
    expect(dominioComun(A, B, pibDe)).toEqual([3, 99]);
    const escala = escalaComun(A, B, pibDe)!;
    expect([escala.porDebajo, escala.porEncima]).toEqual([2, 2]);
    expect(escala.mediana).toBe(51);
  });
});

describe("core/rotuloComparacion — la diferencia, rotulada", () => {
  it("con Δ numérica", () => {
    const d = comparar(0.72, 0.697, "porcentaje");
    expect(rotuloComparacion({ a: "Generales 2023", b: "Generales 2019", metrica: "Participación" }, d, "porcentaje"))
      .toBe("Generales 2023 ⇄ Generales 2019 · Δ Participación +2,3 pp");
  });
  it("sin Δ, o con una que no se pudo calcular, se queda en A ⇄ B", () => {
    expect(rotuloComparacion({ a: "2015", b: "2020" })).toBe("2015 ⇄ 2020");
    expect(rotuloComparacion({ a: "2015", b: "2020" }, comparar(null, 3, "numero"), "numero")).toBe("2015 ⇄ 2020");
  });
  it("flip y ratio tienen su texto", () => {
    expect(formatCompareResult(comparar("PP", "PSOE", "texto"), "texto")).toBe("PP → PSOE");
    expect(formatCompareResult(comparar(1, 2, "entero", "flip"), "entero")).toBe("cambió");
    expect(formatCompareResult(comparar("PP", "PP", "texto"), "texto")).toBe("igual");
    expect(formatCompareResult(comparar(6, 4, "numero", "ratio"), "numero")).toBe("×1,5");
    expect(formatCompareResult(comparar(6, 4, "numero", "lado_a_lado"), "numero")).toBe("6 · 4");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Paso 3 · los datos de la B y la escala común del gradiente
// ─────────────────────────────────────────────────────────────────────────────

import { computeGradientColors, dominioGradiente, getMetricValue, type CrossContext } from "../query/evaluateQuery";
import {
  RAMPA_DIVERGENTE,
  RAMPA_SECUENCIAL,
  dominioDivergente,
  esDominioDivergente,
  rampaDesdeTono,
} from "../map/rampas";
import { escalaDe } from "../core/metrics";
import { reqsDeFuenteB, alAmbitoDeA, itemsAlNivel, sinIndicadores, type PadresAlNivel } from "../query/useItemsB";
import { agregarEnSusPadres } from "@/lib/core/padres";

describe("query/computeGradientColors — dominio común", () => {
  const metrica = { kind: "indicador", codigo: "pib" } as const;
  const A = [conPib("1", 0), conPib("2", 100)];
  const B = [conPib("1", 50), conPib("2", 60)];
  // Con un color propio, la rampa de un tono de ese color (§4.2), del tema claro por defecto.
  const rampa = rampaDesdeTono("#0d9488", "claro");

  it("sin dominio: el mínimo lleva el primer paso y el máximo el último", () => {
    const c = computeGradientColors(B, metrica, "#0d9488");
    expect(c.find((x) => x.clave === "2")?.color).toBe(rampa[8]);
    expect(c.find((x) => x.clave === "1")?.color).toBe(rampa[0]);
  });

  it("sin color propio, la rampa por defecto del tema (--seq-*), de claro a oscuro o al revés", () => {
    for (const tema of ["claro", "oscuro"] as const) {
      const c = computeGradientColors(B, metrica, null, undefined, { tema });
      expect(c.find((x) => x.clave === "1")?.color).toBe(RAMPA_SECUENCIAL[tema][0]);
      expect(c.find((x) => x.clave === "2")?.color).toBe(RAMPA_SECUENCIAL[tema][8]);
    }
    // Los pasos vigentes (de `useTokensMapa`) mandan sobre la copia por defecto.
    const vigentes = ["#000000", "#ffffff"];
    const c = computeGradientColors(B, metrica, null, undefined, { pasos: vigentes, tema: "oscuro" });
    expect(c.map((x) => x.color)).toEqual(vigentes);
  });

  it("con el mismo dominio, el mismo valor sale del mismo color en las dos llamadas", () => {
    const dominio = dominioComun(A, B, pibDe);
    const cA = computeGradientColors([...A, conPib("9", 50)], metrica, "#0d9488", undefined, { dominio });
    const cB = computeGradientColors(B, metrica, "#0d9488", undefined, { dominio });
    expect(cA.find((x) => x.clave === "9")?.color).toBe(cB.find((x) => x.clave === "1")?.color);
    // Y el 60 de B ya no es «el máximo»: no lleva el último paso.
    expect(cB.find((x) => x.clave === "2")?.color).not.toBe(rampa[8]);
  });

  it("un valor fuera del dominio se recorta a los extremos en vez de salirse del color", () => {
    const c = computeGradientColors([conPib("1", 999), conPib("2", -5)], metrica, "#0d9488", undefined, { dominio: [0, 100] });
    expect(c.find((x) => x.clave === "1")?.color).toBe(rampa[8]);
    expect(c.find((x) => x.clave === "2")?.color).toBe(
      computeGradientColors([conPib("z", 0), conPib("y", 100)], metrica, "#0d9488").find((x) => x.clave === "z")?.color,
    );
  });

  it("dominioGradiente da la misma escala que el color, con la mediana y lo que queda fuera", () => {
    expect(dominioGradiente(B, metrica)).toMatchObject({ min: 50, max: 60, mediana: 55, porDebajo: 0, porEncima: 0 });
    expect(dominioGradiente([conPib("1", 999), conPib("2", -5), conPib("3", 50)], metrica, undefined, [0, 100])).toMatchObject({
      min: 0,
      max: 100,
      porDebajo: 1,
      porEncima: 1,
    });
    expect(dominioGradiente([item("1")], metrica)).toBeNull();
  });
});

describe("escala divergente (Δ) — la comparación comparte centro y semiancho", () => {
  // Δ participación frente a una elección de referencia: valores en fracción, exactos en binario.
  const metrica = { kind: "delta_participacion", periodo: "ref" } as const;
  const conPart = (codigo: string, pct: number) =>
    item(codigo, { participacion: { censo: 100, votantes: pct * 100, validos: 0, blancos: 0, nulos: 0, pct } });
  const ctx: CrossContext = new Map([["ref", new Map(["1", "2", "3", "4"].map((c) => [c, conPart(c, 0.5)] as const))]]);
  // A: Δ = +0,25 · 0 · +0,125 · +0,0625.   B: Δ = −0,125 · 0 · +0,0625.
  const A = [conPart("1", 0.75), conPart("2", 0.5), conPart("3", 0.625), conPart("4", 0.5625)];
  const B = [conPart("1", 0.375), conPart("2", 0.5), conPart("3", 0.5625)];
  const deltaDe = (it: ResultadoAmbito) => getMetricValue(it, metrica, ctx);
  const div = RAMPA_DIVERGENTE.claro;
  const colorDe = (c: Array<{ clave: string; color: string }>, codigo: string) =>
    c.find((x) => x.clave === codigo)?.color;

  it("los Δ declaran escala divergente; el vuelco no (es categórico)", () => {
    expect(escalaDe({ kind: "delta_pct_votos", sigla: "PSOE", periodo: "ref" })).toBe("divergente");
    expect(escalaDe(metrica)).toBe("divergente");
    expect(escalaDe({ kind: "flip_vs", periodo: "ref" })).toBe("secuencial");
    expect(escalaDe({ kind: "indicador", codigo: "pib" })).toBe("secuencial");
    expect(escalaDe(null)).toBe("secuencial");
  });

  it("escalaComun divergente: A y B con el mismo centro (0) y el mismo semiancho, el de los dos juntos", () => {
    const comun = escalaComun(A, B, deltaDe, "divergente")!;
    expect(esDominioDivergente(comun)).toBe(true);
    expect(comun).toMatchObject({ centro: 0, semiancho: 0.25, min: -0.25, max: 0.25 });
    expect(dominioComun(A, B, deltaDe, "divergente")).toEqual([-0.25, 0.25]);
    // Por su cuenta, la B tendría su propio semiancho (0,125): por eso hace falta la común.
    expect(dominioDivergente(B.map(deltaDe) as number[])?.semiancho).toBe(0.125);
    // Sin decir divergente, la de siempre (secuencial, de −0,125 a +0,25).
    expect(dominioComun(A, B, deltaDe)).toEqual([-0.125, 0.25]);
  });

  it("con la escala común, el 0 es --div-0 en los dos mapas y el mismo Δ sale del mismo color", () => {
    const dominio = dominioComun(A, B, deltaDe, "divergente");
    // El color propio (el del partido) no cuenta en un Δ: la rampa es la divergente.
    const cA = computeGradientColors(A, metrica, "#e30613", ctx, { dominio, tema: "claro" });
    const cB = computeGradientColors(B, metrica, "#e30613", ctx, { dominio, div });
    expect(colorDe(cA, "2")).toBe(div[4]);
    expect(colorDe(cB, "2")).toBe(div[4]);
    expect(colorDe(cA, "1")).toBe(div[8]);
    expect(colorDe(cA, "3")).toBe(div[6]);
    expect(colorDe(cA, "4")).toBe(div[5]);
    expect(colorDe(cB, "3")).toBe(colorDe(cA, "4"));
    // El −0,125 de B es medio brazo morado, no el extremo (que sí sería con su propia escala).
    expect(colorDe(cB, "1")).toBe(div[2]);
    expect(colorDe(computeGradientColors(B, metrica, null, ctx, { div }), "1")).toBe(div[0]);
  });

  it("sin dominio, la escala divergente propia: el 0 es el centro aunque todo suba", () => {
    const suben = [conPart("1", 0.5), conPart("2", 0.625), conPart("3", 0.75)];
    for (const tema of ["claro", "oscuro"] as const) {
      const c = computeGradientColors(suben, metrica, null, ctx, { tema });
      expect(c.map((x) => x.color)).toEqual([RAMPA_DIVERGENTE[tema][4], RAMPA_DIVERGENTE[tema][6], RAMPA_DIVERGENTE[tema][8]]);
    }
    // Los pasos vigentes (`useTokensMapa().div`) mandan sobre la copia por defecto.
    expect(computeGradientColors(suben, metrica, null, ctx, { div: ["#000000", "#808080", "#ffffff"] }).map((x) => x.color))
      .toEqual(["#808080", expect.stringMatching(/^#[0-9a-f]{6}$/), "#ffffff"]);
  });

  it("dominioGradiente de un Δ es la escala divergente que pinta (la propia o la común)", () => {
    expect(dominioGradiente(B, metrica, ctx)).toMatchObject({ centro: 0, semiancho: 0.125, porDebajo: 0, porEncima: 0 });
    expect(dominioGradiente(B, metrica, ctx, [-0.25, 0.25])).toMatchObject({ centro: 0, semiancho: 0.25, min: -0.25, max: 0.25 });
  });
});

describe("query/useItemsB — la B obedece al ámbito de la A", () => {
  const u = (clave: string) => ({ clave }) as ResultadoAmbito;

  it("dentro de un ámbito, la B se queda con las mismas ubicaciones que la A", () => {
    const b = [u("04"), u("11"), u("28"), u("08")];
    expect(alAmbitoDeA(b, [u("04"), u("11")]).map((x) => x.clave)).toEqual(["04", "11"]);
  });

  it("si la B no está al nivel de la A no hay nada que comparar", () => {
    expect(alAmbitoDeA([u("28"), u("08")], [u("2807901001")])).toEqual([]);
  });

  it("mientras la A no ha cargado no se recorta nada", () => {
    const b = [u("28")];
    expect(alAmbitoDeA(b, [])).toBe(b);
  });
});

describe("query/useItemsB — resolutores puros de la B", () => {
  // Las comunidades y sus provincias, de las aristas (fase 3, C5b: sin `/api/ccaa`).
  const arista = (prov: string, ca: string) => ({ hijoCodigo: prov, hijoNivel: "provincia", padreCodigo: ca, padreNivel: "ccaa" });
  const hierarchy = buildHierarchy({
    niveles: [
      { key: "ccaa", depth: 0, entityType: "ca", labelSing: "CCAA", labelPlur: "CCAA" },
      { key: "provincia", depth: 1, entityType: "provincia", labelSing: "Prov", labelPlur: "Provs" },
    ],
    edges: [arista("08", "09"), arista("17", "09"), arista("25", "09"), arista("43", "09"), arista("28", "13")],
  });
  const NOMBRES: Record<string, string> = { "09": "Cataluña", "13": "Madrid" };
  const comunidades: PadresAlNivel = { hierarchy, nivel: "ccaa", nombreDe: (c) => NOMBRES[c] };
  const provB = [conPib("08", 10), conPib("17", 5), conPib("28", 7)];

  it("a nivel ccaa reproduce agregarEnSusPadres; a nación, un solo agregado; a provincia, tal cual", () => {
    const ccaa = itemsAlNivel(provB, "ccaa", comunidades);
    expect(ccaa.map((c) => c.clave).sort()).toEqual(
      [...agregarEnSusPadres(provB, hierarchy, { nivelPadre: "ccaa", nombreDe: comunidades.nombreDe }).keys()].sort(),
    );
    expect(ccaa.map((c) => c.clave).sort()).toEqual(["09", "13"]);
    expect(columnas(ccaa.find((c) => c.clave.endsWith("09")))?.indicadores?.pib).toBe(15);
    // La vista de la raíz como una sola unidad: su nivel y su clave, los de la jerarquía (fase 3, C9a).
    const raiz = { codigo: "id:77", nombre: "España", nivelComoUnidad: "nacion" };
    const nacion = itemsAlNivel(provB, "nacion", comunidades, raiz);
    expect(nacion).toHaveLength(1);
    expect(columnas(nacion[0]).indicadores?.pib).toBe(22);
    expect(nacion[0].nombre).toBe("España");
    expect(nacion[0].clave).toBe("id:77");
    expect(itemsAlNivel(provB, "provincia", comunidades)).toBe(provB);
    expect(itemsAlNivel([], "nacion", comunidades, raiz)).toEqual([]);
    // Sin jerarquía, el nivel no es el de ninguna raíz: tal cual.
    expect(itemsAlNivel(provB, "nacion", comunidades)).toBe(provB);
  });

  it("sinIndicadores despoja el indicador de A y conserva lo demás (la B parte de cero)", () => {
    const it = conColumnas({ ...conPib("08", 10), indicadoresProcedencia: { pib: { tipo: "observado" } } } as ResultadoAmbito);
    const out = sinIndicadores([it, item("17")]);
    expect(columnas(out[0]).indicadores).toBeUndefined();
    expect(columnas(out[0]).indicadoresProcedencia).toBeUndefined();
    expect(out[0].nombre).toBe("Ubicación 08");
    expect(out[1]).toBe(out[1]); // un item sin indicadores no se copia
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Paso 6 · la coordenada de la B en el eje ubicación
// ─────────────────────────────────────────────────────────────────────────────
import { coordenadaDeAmbito, type CoordenadaVista } from "../query/useTerritoryData";
import { selectAmbito } from "../store/selectors";
import { buildHierarchy } from "../core/hierarchy";
import { columnas, conColumnas } from "@/lib/__tests__/_columnas";
import type { QueryMetric } from "@/lib/core/medida";
import type { ResultadoAmbito, ResultadoPlano } from "@/lib/dominios/electoral/tipos";
import { conBloque, plana } from "@/lib/__tests__/_bloque";

describe("query/coordenadaDeAmbito — la B de ubicación se deriva de la A", () => {
  const A: CoordenadaVista = {
    eleccionId: "e-2023",
    nivel: "provincia",
    drillPath: [{ nivel: "ccaa", codigo: "09" }],
    expandidas: ["08"],
    colapsadas: ["01"],
    viewportBbox: [0, 0, 1, 1],
    modoLibre: true,
    fuenteFronteras: "ne",
    asOf: null,
    selectionGroups: [grupo({ id: "g", label: "G", color: "#000", codigos: ["08"] })],
    autocompletar: false,
    fusiones: [],
    fusionesVisibles: true,
    vistaUrlPendiente: false,
  };
  const childLevel = (nivel: string) => (nivel === "ccaa" ? "provincia" : nivel === "provincia" ? "municipio" : null);

  it("entra en el ámbito B al nivel que cuelga de él, sin frontera, sin modo libre y sin grupos", () => {
    const B = coordenadaDeAmbito(A, { nivel: "ccaa", codigo: "13" }, childLevel);
    expect(B.drillPath).toEqual([{ nivel: "ccaa", codigo: "13" }]);
    expect(B.nivel).toBe("provincia");
    expect(B.expandidas).toEqual([]);
    expect(B.colapsadas).toEqual([]);
    expect(B.viewportBbox).toBeNull();
    expect(B.modoLibre).toBe(false);
    expect(B.selectionGroups).toEqual([]);
    // Lo demás se hereda: misma elección, misma cartografía, mismo autocompletado.
    expect(B.eleccionId).toBe("e-2023");
    expect(B.fuenteFronteras).toBe("ne");
    expect(B.autocompletar).toBe(false);
  });

  it("una provincia como B se mira por municipios; sin nivel hijo conocido, al nivel de A", () => {
    expect(coordenadaDeAmbito(A, { nivel: "provincia", codigo: "28" }, childLevel).nivel).toBe("municipio");
    expect(coordenadaDeAmbito(A, { nivel: "pais", codigo: "FRA" }, () => null).nivel).toBe("provincia");
  });

  it("selectAmbito sobre la coordenada B devuelve el ámbito pedido", () => {
    const h = buildHierarchy({
      niveles: [
        { key: "nacion", depth: 0, entityType: "nacion", labelSing: "España", labelPlur: "España" },
        { key: "ccaa", depth: 1, entityType: "ca", labelSing: "CCAA", labelPlur: "CCAA" },
        { key: "provincia", depth: 2, entityType: "provincia", labelSing: "Prov", labelPlur: "Provs" },
      ],
      edges: [],
    });
    const B = coordenadaDeAmbito(A, { nivel: "ccaa", codigo: "13" }, childLevel);
    expect(selectAmbito({ drillPath: B.drillPath }, h)).toEqual({ nivel: "ccaa", codigo: "13" });
  });
});

describe("core/comparacionTrasCambiarDato — la B de fuente", () => {
  const cmp = nuevaComparacion({ fuente: { dataset: "ine" } });
  it("sobrevive a cambios del mismo indicador", () => {
    expect(comparacionTrasCambiarDato(cmp, { mismoIndicador: true, electoral: false, primaria: { dataset: "eurostat" } })).toBe(cmp);
  });
  it("cae al cambiar de indicador o pasar a lo electoral", () => {
    expect(comparacionTrasCambiarDato(cmp, { mismoIndicador: false, electoral: false })).toBeNull();
    expect(comparacionTrasCambiarDato(cmp, { mismoIndicador: true, electoral: true })).toBeNull();
  });
  it("cae cuando la B pasa a ser la primaria (se compararía consigo misma)", () => {
    expect(comparacionTrasCambiarDato(cmp, { mismoIndicador: true, electoral: false, primaria: { dataset: "ine" } })).toBeNull();
  });
});

describe("query/useItemsB — la B de otra fuente", () => {
  const activa = { codigo: "poblacion", dataset: "eurostat" };
  const peso = { codigo: "superficie" };
  const reqs = [activa, peso];
  it("cambia la fuente de la petición activa, con el periodo de la A; el resto igual", () => {
    expect(reqsDeFuenteB(reqs, { clave: "poblacion", req: activa }, { dataset: "ine" }, "2021")).toEqual([
      { codigo: "poblacion", periodo: "2021", dataset: "ine" },
      peso,
    ]);
    expect(reqsDeFuenteB(reqs, { clave: "poblacion", req: activa }, { dataset: null, sourceId: "ine_1" }, "2021")[0])
      .toEqual({ codigo: "poblacion", periodo: "2021", fuente: "ine_1" });
  });
  it("sin periodo de la A aún, no se pide nada", () => {
    expect(reqsDeFuenteB(reqs, { clave: "poblacion", req: activa }, { dataset: "ine" }, null)).toEqual([]);
    expect(reqsDeFuenteB(reqs, null, { dataset: "ine" }, "2021")).toEqual([]);
  });
});
