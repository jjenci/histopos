import { describe, it, expect } from "vitest";
import {
  arbolDePlantilla,
  desmontarArbol,
  montarArbol,
  claveBaseDeRanura,
  claveOperando,
  evaluarFormula,
  formatearNumero,
  hojasDato,
  MAX_OPERANDOS_DATO,
  nombreFormula,
  periodoComunFormula,
  publicadoEquivalente,
  sanearFormula,
  sanearFormulas,
  tiparFormula,
  trazarFormula,
  unidadDesdeCatalogo,
  type Formula,
  type NodoFormula,
  type OperandoDato,
} from "@/lib/core/formula";
import { getDescriptor, reglaDeAgregacion } from "@/lib/core/metrics";
import { getMetricValue } from "@/lib/query/evaluateQuery";
import { agregar } from "@/lib/core/ambito";
import type { IndicadorDisponible, IndicadorFuente } from "@/lib/types";
import type { FlagsLicencia } from "@/lib/core/licencias";
import { PIB, POBLACION } from "./_catalogoPibPoblacion";
import type { ResultadoAmbito } from "@/lib/dominios/electoral/tipos";
import { columnas, conColumnas } from "@/lib/__tests__/_columnas";

// ─── El caso del «hecho cuando»: PIB (FMI, USD corrientes) / Población (Maddison) ──

const fuente = (sourceId: string, dataset: string, datasetNombre: string): IndicadorFuente =>
  ({
    sourceId, nombre: datasetNombre, niveles: ["pais"], unidad: null, dataset, datasetNombre,
    vintage: null, vintageEstado: "vigente", vigenteDesde: null, licencia: null,
  }) as unknown as IndicadorFuente;

const FICHA_PIB: IndicadorDisponible = {
  ...PIB,
  fuentes: [fuente("imf_weo_2026_10", "imf_weo", "FMI WEO")],
  cobertura: [
    {
      sourceId: "imf_weo_2026_10", dataset: "imf_weo", estado: "vigente", nivel: "pais", variante: "",
      expresion: JSON.stringify({ conversion: "mercado", moneda: "USD", normalizacion: "total", precios: "corrientes" }),
      rangos: [[1980, 2031]], orden: 0,
    },
  ],
};
const MADDISON_DIM = { normalizacion: "total", metodo: "estimacion_historica" };
const FICHA_POB: IndicadorDisponible = {
  ...POBLACION,
  fuentes: [fuente("ggdc_mpd_2023", "ggdc_mpd", "Maddison Project")],
  cobertura: [
    {
      sourceId: "ggdc_mpd_2023", dataset: "ggdc_mpd", estado: "vigente", nivel: "pais", variante: "",
      expresion: JSON.stringify({ metodo: "estimacion_historica", normalizacion: "total" }), rangos: [[1, 2022]], orden: 0,
    },
  ],
};
const FICHAS = [FICHA_PIB, FICHA_POB];

const OP_PIB: OperandoDato = { tipo: "dato", codigo: "pib", dataset: "imf_weo" };
const OP_POB: OperandoDato = { tipo: "dato", codigo: "poblacion", dimensiones: MADDISON_DIM };

const PIB_PC: Formula = {
  id: "fx1",
  nombre: "",
  raiz: { tipo: "op", op: "cociente", a: OP_PIB, b: OP_POB },
  plantilla: "per_capita",
};

const R_PIB = claveOperando(OP_PIB);
const R_POB = claveOperando(OP_POB);

const item = (codigo: string, ind: Record<string, number>, extra: Partial<ResultadoAmbito> = {}): ResultadoAmbito => (conColumnas({
  id: 1, clave: codigo, nombre: codigo, ganador: null, partidos: [], participacion: null,
  escanos_circunscripcion: 0, indicadores: ind, ...extra,
}));

describe("formula — ranuras", () => {
  it("cada operando tiene su ranura y la base es su clave efectiva", () => {
    expect(R_PIB).toBe("pib~ds:imf_weo~cinta");
    expect(R_POB).toBe("poblacion#metodo=estimacion_historica,normalizacion=total~auto~cinta");
    expect(claveBaseDeRanura(R_POB)).toBe("poblacion#metodo=estimacion_historica,normalizacion=total");
    // El mismo indicador en otro periodo o de otra fuente es OTRA ranura (rebase).
    expect(claveOperando({ ...OP_PIB, periodo: "2008" })).not.toBe(R_PIB);
    expect(claveOperando({ ...OP_PIB, dataset: undefined, fuente: "imf_weo_2025_04" })).toBe("pib~src:imf_weo_2025_04~cinta");
  });
});

describe("formula — tipos y unidades", () => {
  const unidadDe = unidadDesdeCatalogo(FICHAS);

  it("PIB / población: extensiva / extensiva = intensiva, en M US$ por persona con aviso", () => {
    const t = tiparFormula(PIB_PC.raiz, unidadDe);
    expect(t.errores).toEqual([]);
    expect(t.magnitud).toBe("intensiva");
    expect(t.unidad).toBe("M US$ / personas");
    expect(t.avisos.join(" ")).toMatch(/M US\$ \/ personas/);
    expect(t.avisos.join(" ")).toMatch(/constante/);
  });

  it("rechaza el producto de dos totales y un per cápita entre un total", () => {
    const pc: OperandoDato = { tipo: "dato", codigo: "pib", dimensiones: { normalizacion: "per_capita", conversion: "mercado", precios: "corrientes", moneda: "USD" } };
    expect(tiparFormula({ tipo: "op", op: "producto", a: OP_PIB, b: OP_POB }, unidadDe).errores.length).toBe(1);
    expect(tiparFormula({ tipo: "op", op: "cociente", a: pc, b: OP_POB }, unidadDe).errores.length).toBe(1);
    // ext × int = ext (per cápita × población = total): sin errores.
    const t = tiparFormula({ tipo: "op", op: "producto", a: pc, b: OP_POB }, unidadDe);
    expect(t.errores).toEqual([]);
    expect(t.magnitud).toBe("extensiva");
  });

  it("suma y resta exigen la misma unidad y no admiten constantes", () => {
    expect(tiparFormula({ tipo: "op", op: "suma", a: OP_PIB, b: OP_POB }, unidadDe).errores[0]).toMatch(/unidades no cuadran/);
    expect(
      tiparFormula({ tipo: "op", op: "resta", a: OP_PIB, b: { tipo: "constante", valor: 1, rotulo: "" } }, unidadDe).errores[0],
    ).toMatch(/constante/);
  });

  it("% de: mismo indicador o misma unidad; el resultado es un porcentaje", () => {
    const urbana: OperandoDato = { tipo: "dato", codigo: "poblacion", dimensiones: { normalizacion: "total", zona: "urbana" } };
    const ok = tiparFormula({ tipo: "op", op: "pct_de", a: urbana, b: { tipo: "dato", codigo: "poblacion" } }, unidadDe);
    expect(ok.errores).toEqual([]);
    expect(ok.tipo).toBe("porcentaje");
    expect(tiparFormula({ tipo: "op", op: "pct_de", a: OP_PIB, b: OP_POB }, unidadDe).errores[0]).toMatch(/misma unidad/);
    const f: Formula = { id: "p", nombre: "", raiz: { tipo: "op", op: "pct_de", a: urbana, b: OP_POB } };
    expect(getDescriptor({ kind: "formula", formula: f }).tipo).toBe("porcentaje");
  });

  it("una constante solo multiplica o divide, y no va en el numerador", () => {
    const k: NodoFormula = { tipo: "constante", valor: 1e6, rotulo: "×1.000.000 · M US$ → US$" };
    const t = tiparFormula({ tipo: "op", op: "producto", a: PIB_PC.raiz, b: k }, unidadDe);
    expect(t.errores).toEqual([]);
    expect(t.unidad).toBe("M US$ / personas");
    expect(tiparFormula({ tipo: "op", op: "cociente", a: k, b: OP_POB }, unidadDe).errores.length).toBe(1);
  });

  it("unidad no declarada: aviso, no error", () => {
    const t = tiparFormula({ tipo: "op", op: "cociente", a: { tipo: "dato", codigo: "desconocido" }, b: OP_POB }, unidadDe);
    expect(t.errores).toEqual([]);
    expect(t.avisos[0]).toMatch(/no declarada/);
  });
});

describe("formula — evaluación, etiqueta y agregación", () => {
  it("evalúa sobre las ranuras y da null con divisor 0 o un operando ausente", () => {
    expect(evaluarFormula(item("ESP", { [R_PIB]: 1_600_000, [R_POB]: 48_000_000 }), PIB_PC)).toBeCloseTo(1 / 30);
    expect(evaluarFormula(item("ESP", { [R_PIB]: 1, [R_POB]: 0 }), PIB_PC)).toBeNull();
    expect(evaluarFormula(item("ESP", { [R_PIB]: 1 }), PIB_PC)).toBeNull();
    // Es un `QueryMetric` más: `getMetricValue` (mapa, Tabla, Series) la evalúa igual.
    expect(getMetricValue(item("ESP", { [R_PIB]: 10, [R_POB]: 4 }), { kind: "formula", formula: PIB_PC })).toBe(2.5);
  });

  it("la etiqueta por defecto nombra cada operando con su expresión y su fuente", () => {
    expect(nombreFormula(PIB_PC, FICHAS)).toMatch(/^PIB \(FMI WEO\) \/ Población · Total · estimación histórica/);
    expect(nombreFormula({ ...PIB_PC, nombre: "PIB per cápita propio" }, FICHAS)).toBe("PIB per cápita propio");
  });

  it("un agregado suma cada operando y la fórmula se aplica después (Σ/Σ, nunca la suma de per cápitas)", () => {
    const a = item("A", { [R_PIB]: 100, [R_POB]: 10 });
    const b = item("B", { [R_PIB]: 300, [R_POB]: 90 });
    const g = agregar([a, b], { id: -1, clave: "G", nombre: "G", conjunto: true })!;
    expect(columnas(g).indicadores?.[R_PIB]).toBe(400);
    expect(columnas(g).indicadores?.[R_POB]).toBe(100);
    expect(evaluarFormula(g, PIB_PC)).toBe(4);
    // La suma de los per cápitas sería 10 + 3,33: no es lo que sale.
    expect(evaluarFormula(g, PIB_PC)).not.toBeCloseTo(evaluarFormula(a, PIB_PC)! + evaluarFormula(b, PIB_PC)!);
    expect(reglaDeAgregacion({ kind: "formula", formula: PIB_PC })).toMatch(/recompuesta/);
  });

  it("con un índice entre sus operandos no tiene agregado", () => {
    const indice: OperandoDato = { tipo: "dato", codigo: "pib", dimensiones: { frecuencia: "trimestral", normalizacion: "indice", precios: "encadenados" } };
    const f: Formula = { id: "i", nombre: "", raiz: { tipo: "op", op: "producto", a: indice, b: { tipo: "constante", valor: 2, rotulo: "×2" } } };
    expect(getDescriptor({ kind: "formula", formula: f }).agregacion).toBe("no_agregable");
    const g = agregar(
      [item("A", { [claveOperando(indice)]: 100 }), item("B", { [claveOperando(indice)]: 110 })],
      { id: -1, clave: "G", nombre: "G", conjunto: true },
    )!;
    expect(evaluarFormula(g, f)).toBeNull();
  });
});

describe("formula — traza y licencias", () => {
  const meta = {
    nombreDe: (op: OperandoDato) => (op.codigo === "pib" ? "PIB (FMI WEO)" : "Población (Maddison)"),
    unidadDe: unidadDesdeCatalogo(FICHAS),
    periodoDe: (c: string) => (c === R_PIB ? "2022" : "2022"),
    fuenteDe: (c: string) => (c === R_PIB ? "FMI WEO 2026-10" : "Maddison Project 2023"),
  };

  it("enseña los dos valores, la operación, el resultado y la fuente de cada uno", () => {
    const t = trazarFormula(item("ESP", { [R_PIB]: 1_600_000, [R_POB]: 48_000 }), PIB_PC, meta);
    expect(t.texto).toBe("1.600.000 / 48.000 = 33,33");
    expect(t.operandos.map((o) => [o.etiqueta, o.valor, o.fuente, o.unidad])).toEqual([
      ["PIB (FMI WEO)", 1_600_000, "FMI WEO 2026-10", "M US$"],
      ["Población (Maddison)", 48_000, "Maddison Project 2023", "personas"],
    ]);
    // Los valores pequeños (M US$ por persona) no se redondean a 0.
    expect(formatearNumero(1 / 30)).toBe("0,0333");
    expect(t.copyleft).toBe(false);
    expect(t.licencia).toBeNull();
  });

  it("avisa si los operandos de la cinta se muestran en periodos distintos", () => {
    const t = trazarFormula(item("ESP", { [R_PIB]: 1, [R_POB]: 2 }), PIB_PC, {
      ...meta,
      periodoDe: (c: string) => (c === R_PIB ? "2031" : "2022"),
    });
    expect(t.avisos.some((a) => /periodos distintos: 2031 y 2022/.test(a))).toBe(true);
  });

  const SA: FlagsLicencia = { redistribuible: true, derivable: true, comercial: true, copyleft: true, clasificacion: "evidencia" };
  const ND: FlagsLicencia = { redistribuible: true, derivable: false, comercial: true, copyleft: false, clasificacion: "evidencia" };

  it("licencia = unión de las de sus operandos; el copyleft se hereda", () => {
    const t = trazarFormula(item("ESP", { [R_PIB]: 10, [R_POB]: 2 }, conColumnas({ licencias: { [R_POB]: SA } })), PIB_PC, meta);
    expect(t.copyleft).toBe(true);
    expect(t.licencia?.copyleft).toBe(true);
    expect(t.resultado).toBe(5);
  });

  it("un operando no derivable deja la fórmula sin dato, y lo dice", () => {
    const it0 = item("ESP", { [R_PIB]: 10, [R_POB]: 2 }, conColumnas({ licencias: { [R_PIB]: ND } }));
    expect(evaluarFormula(it0, PIB_PC)).toBeNull();
    const t = trazarFormula(it0, PIB_PC, meta);
    expect(t.bloqueada).toBe(true);
    expect(t.texto).toMatch(/sin dato por licencia/);
  });
});

describe("formula — periodo común, plantillas y «ya publicado»", () => {
  it("el último año en que los dos operandos de la cinta tienen dato", () => {
    // FMI llega a 2031 y Maddison a 2022: la fórmula se mira en 2022.
    expect(periodoComunFormula(PIB_PC, FICHAS, "pais", ["pais"])).toBe("2022");
    // Un operando fijado no limita la cinta.
    const rebase = arbolDePlantilla("rebase", OP_PIB, null, "2008");
    expect(periodoComunFormula({ id: "r", nombre: "", raiz: rebase }, FICHAS, "pais", ["pais"])).toBe("2031");
  });

  it("las plantillas son composiciones del conjunto cerrado", () => {
    const pc = arbolDePlantilla("per_capita", OP_PIB, OP_POB, null);
    expect(pc).toEqual(PIB_PC.raiz);
    const r = arbolDePlantilla("rebase", OP_PIB, null, "2008");
    expect(hojasDato(r).map((h) => h.periodo ?? "cinta")).toEqual(["cinta", "2008"]);
    const d = arbolDePlantilla("deflactar", OP_PIB, { tipo: "dato", codigo: "ipc" }, "2015");
    expect(hojasDato(d).map((h) => `${h.codigo}@${h.periodo ?? "cinta"}`)).toEqual(["pib@cinta", "ipc@cinta", "ipc@2015"]);
  });

  it("ofrece la expresión publicada antes de componer un per cápita", () => {
    expect(publicadoEquivalente("per_capita", OP_PIB, FICHAS)?.dimensiones).toEqual({
      conversion: "mercado", moneda: "USD", normalizacion: "per_capita", precios: "corrientes",
    });
    expect(publicadoEquivalente("rebase", OP_PIB, FICHAS)).toBeNull();
  });
});

describe("formula — compositor", () => {
  it("montar y desmontar son inversos en cada plantilla, con y sin factor", () => {
    const k = { tipo: "constante" as const, valor: 1e6, rotulo: "×1.000.000 · M US$ → US$" };
    const casos = [
      { plantilla: "per_capita" as const, a: OP_PIB, b: OP_POB, op: "cociente" as const, anioBase: null, factor: null },
      { plantilla: "per_capita" as const, a: OP_PIB, b: OP_POB, op: "cociente" as const, anioBase: null, factor: k },
      { plantilla: "rebase" as const, a: OP_PIB, b: null, op: "cociente" as const, anioBase: "2008", factor: null },
      { plantilla: "deflactar" as const, a: OP_PIB, b: { tipo: "dato" as const, codigo: "ipc" }, op: "cociente" as const, anioBase: "2015", factor: null },
      { plantilla: "libre" as const, a: OP_PIB, b: OP_POB, op: "resta" as const, anioBase: null, factor: null },
    ];
    for (const e of casos) expect(desmontarArbol(montarArbol(e), e.plantilla)).toEqual(e);
  });

  it("un árbol que el compositor no sabe montar no se desmonta", () => {
    const raro: NodoFormula = { tipo: "op", op: "suma", a: PIB_PC.raiz, b: PIB_PC.raiz };
    expect(desmontarArbol(raro)).toBeNull();
  });
});

describe("formula — saneo", () => {
  it("una fórmula buena sobrevive a la ida y vuelta por JSON", () => {
    expect(sanearFormula(JSON.parse(JSON.stringify(PIB_PC)))).toEqual(PIB_PC);
  });

  it("rechaza ids y códigos con ~ @ #, constantes no finitas, raíz sin operación y árboles fuera de tope", () => {
    expect(sanearFormula({ ...PIB_PC, id: "a~b" })).toBeNull();
    expect(sanearFormula({ ...PIB_PC, raiz: { ...PIB_PC.raiz, a: { tipo: "dato", codigo: "pib@2015" } } })).toBeNull();
    expect(sanearFormula({ ...PIB_PC, raiz: { tipo: "op", op: "producto", a: OP_PIB, b: { tipo: "constante", valor: Infinity, rotulo: "" } } })).toBeNull();
    expect(sanearFormula({ ...PIB_PC, raiz: OP_PIB })).toBeNull();
    expect(sanearFormula({ ...PIB_PC, raiz: { tipo: "op", op: "potencia", a: OP_PIB, b: OP_POB } })).toBeNull();
    // Profundidad 4.
    let n: NodoFormula = OP_PIB;
    for (let i = 0; i < 4; i++) n = { tipo: "op", op: "producto", a: n, b: { tipo: "constante", valor: 2, rotulo: "" } };
    expect(sanearFormula({ ...PIB_PC, raiz: n })).toBeNull();
    // Más de MAX_OPERANDOS_DATO operandos de dato.
    const muchos: NodoFormula = {
      tipo: "op", op: "suma",
      a: { tipo: "op", op: "suma", a: OP_PIB, b: OP_PIB },
      b: { tipo: "op", op: "suma", a: OP_PIB, b: { tipo: "op", op: "suma", a: OP_PIB, b: OP_PIB } },
    };
    expect(hojasDato(muchos).length).toBeGreaterThan(MAX_OPERANDOS_DATO);
    expect(sanearFormula({ ...PIB_PC, raiz: muchos })).toBeNull();
  });

  it("la lista descarta duplicados y basura", () => {
    expect(sanearFormulas([PIB_PC, PIB_PC, null, { id: 3 }]).map((f) => f.id)).toEqual(["fx1"]);
    expect(sanearFormulas("nada")).toEqual([]);
  });
});

describe("formula — factor con rótulo", () => {
  it("con un factor en la raíz el aviso lo nombra y la etiqueta no repite el signo", () => {
    const k = { tipo: "constante" as const, valor: 1e6, rotulo: "×1.000.000 · M US$ → US$" };
    const raiz: NodoFormula = { tipo: "op", op: "producto", a: PIB_PC.raiz, b: k };
    const t = tiparFormula(raiz, unidadDesdeCatalogo(FICHAS));
    expect(t.avisos).toEqual(["Unidades: M US$ / personas, multiplicado por 1.000.000 (×1.000.000 · M US$ → US$)."]);
    expect(nombreFormula({ id: "k", nombre: "", raiz }, FICHAS)).toMatch(/\) ×1\.000\.000 · M US\$ → US\$$/);
  });
});
