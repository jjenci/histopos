import { describe, expect, it } from "vitest";
import { claveEfectiva } from "@/lib/core/claveIndicador";
import {
  atribucionDe,
  construirLinaje,
  describirCalculo,
  describirLicencia,
  describirLinaje,
  licenciaPorConfirmar,
  nombreFuente,
} from "@/lib/core/linaje";
import { bloqueado, reconstruido } from "@/lib/core/procedencia";
import type { FlagsLicencia } from "@/lib/core/licencias";
import type { VersionEscenario } from "@/lib/core/escenario";
import type { SerieProcedencia } from "@/lib/types";
import { procedenciaCampoElectoral } from "@/lib/dominios/electoral/procedencia";

const PIB = "indicador:pib";
const POB = "indicador:poblacion";
// El PIB per cápita es `pib` con dimensiones desde la 088: su campo lleva la clave efectiva.
const PIB_PC_COD = claveEfectiva("pib", { normalizacion: "per_capita", conversion: "mercado", precios: "corrientes", moneda: "USD" });
const PIB_PC = `indicador:${PIB_PC_COD}`;

const version = (parcial: Partial<VersionEscenario> = {}): VersionEscenario => ({
  id: "v1",
  label: "Sim",
  ambito: "local",
  base: { kind: "real" },
  ops: {},
  indicadores: {},
  fijados: [],
  derivados: {},
  ...parcial,
});

const serie = (parcial: Partial<SerieProcedencia> = {}): SerieProcedencia => ({
  serieId: 1,
  indicador: "poblacion",
  serieNombre: "Poblacion residente",
  serieExterna: "9663",
  variante: { Sexo: "Total" },
  unidad: "personas",
  nivel: "provincia",
  periodo: "2024",
  tipoDato: "Definitivo",
  calculo: "observado",
  derivacion: null,
  url: null,
  fuente: {
    sourceId: "ine_datos_abiertos",
    nombre: "INEbase y API datos abiertos",
    proveedor: "Instituto Nacional de Estadistica",
    urlOficial: "https://www.ine.es/datosabiertos/",
    estado: "active",
    licencia: { texto: "Condiciones INE con atribucion", atribucion: null, requerida: true, flags: null },
  },
  captura: { snapshotId: "snap-1", fetchedAt: "2026-08-04T21:21:47Z" },
  ...parcial,
});

describe("construirLinaje", () => {
  it("un dato publicado es observado y toma la unidad DE LA SERIE", () => {
    const l = construirLinaje({
      campo: POB, valor: 7_763_362, codigo: "08", version: null, serie: serie(),
    });
    expect(l.calculo.tipo).toBe("observado");
    expect(l.origen).toBe("real");
    // No la `unidad_defecto` del indicador: es lo que arreglaba el «52,28 personas».
    expect(l.unidad).toBe("personas");
  });

  it("una serie derivada en la ingesta NO se presenta como observada", () => {
    // El PIB real histórico (migración 048) no lo publica el Maddison Project: lo
    // calcula la ingesta. Decir «observado» sería atribuirle al GGDC un número que
    // nunca dio.
    const derivada = serie({
      indicador: "pib_real_2011",
      unidad: "M US$ de 2011 (PPA)",
      calculo: "derivado",
      derivacion: {
        operacion: "producto",
        operandos: ["poblacion_historica", "pib_per_capita_ppa_2011"],
        formula: "población histórica × PIB per cápita real",
        factor: 0.001,
      },
    });
    const l = construirLinaje({
      campo: "indicador:pib_real_2011",
      valor: 1_625_139.9,
      codigo: "ESP",
      version: null,
      serie: derivada,
    });
    expect(l.calculo).toMatchObject({
      tipo: "derivado_en_origen",
      formula: "población histórica × PIB per cápita real",
      operandos: ["poblacion_historica", "pib_per_capita_ppa_2011"],
      factor: 0.001,
    });
    // La fuente sigue citándose: los operandos SÍ son suyos, la cuenta no.
    expect(describirCalculo(l.calculo)).toContain("Calculado en la ingesta");
    expect(describirCalculo(l.calculo)).toContain("Instituto Nacional de Estadistica");
    expect(l.unidad).toBe("M US$ de 2011 (PPA)");
  });

  it("una serie marcada derivada pero sin fórmula no se cree la marca", () => {
    // `aSerieProcedencia` ya normaliza esto, pero el núcleo no debe depender de que
    // el llamante lo haya hecho: sin fórmula que enseñar, se trata como observada.
    const l = construirLinaje({
      campo: POB, valor: 1, codigo: "08", version: null,
      serie: serie({ calculo: "derivado", derivacion: null }),
    });
    expect(l.calculo.tipo).toBe("observado");
  });

  it("un valor completado desde abajo dice de qué nivel y con qué regla subió", () => {
    const l = construirLinaje({
      campo: POB,
      valor: 7_763_362,
      codigo: "09",
      version: null,
      procedencia: reconstruido({ nivelOrigen: "provincia", nHijos: 4, nHijosTotal: 4 }),
    });
    expect(l.calculo).toMatchObject({
      tipo: "reconstruido",
      modo: "suma",
      detalle: { nivelOrigen: "provincia", nHijos: 4 },
    });
  });

  it("un indicador intensivo se reconstruye promediando, no sumando", () => {
    const l = construirLinaje({
      campo: PIB_PC,
      valor: 33_510,
      codigo: "09",
      version: null,
      procedencia: reconstruido({ nivelOrigen: "provincia", nHijos: 4, nHijosTotal: 4 }),
    });
    expect(l.calculo).toMatchObject({ tipo: "reconstruido", modo: "media_ponderada", peso: "poblacion" });
  });

  it("un campo derivado cuenta la fórmula, la constante y sus operandos", () => {
    const v = version({
      indicadores: { ESP: { pib: 1897.5, [PIB_PC_COD]: 38883.196 } },
      derivados: {
        ESP: [{
          campo: PIB_PC,
          valor: 38883.196,
          relacion: "pib_pc",
          operandos: { [POB]: 48.8, [PIB]: 1897.5 },
          k: 1e-3,
        }],
      },
    });
    const l = construirLinaje({ campo: PIB_PC, valor: 38883.196, codigo: "ESP", version: v });
    expect(l.origen).toBe("derivada");
    if (l.calculo.tipo !== "formula") throw new Error("debería ser formula");
    expect(l.calculo.relacionId).toBe("pib_pc");
    expect(l.calculo.formula).toBe("= PIB / población");
    expect(l.calculo.k).toBe(1e-3);
    // El árbol baja: cada operando es un nodo con su propio linaje.
    expect(l.calculo.operandos.map((o) => o.campo).sort()).toEqual([PIB, POB].sort());
    const pob = l.calculo.operandos.find((o) => o.campo === POB);
    expect(pob?.valor).toBe(48.8);
  });

  it("sin relación registrada NO se inventa una fórmula", () => {
    // Es el caso de un escenario guardado con el schema 1-2: se sabe que el campo
    // es derivado, pero no cuál de las identidades lo movió.
    const v = version({
      indicadores: { ESP: { [PIB_PC_COD]: 1 } },
      derivados: { ESP: [{ campo: PIB_PC, valor: NaN, relacion: "", operandos: {}, k: NaN }] },
    });
    const l = construirLinaje({ campo: PIB_PC, valor: 1, codigo: "ESP", version: v });
    if (l.calculo.tipo !== "formula") throw new Error("debería ser formula");
    expect(l.calculo.formula).toBeNull();
    expect(l.calculo.operandos).toEqual([]);
    expect(describirLinaje(l)).toContain("relación entre campos");
  });

  it("la recursión de operandos está acotada", () => {
    const v = version({
      derivados: {
        ESP: [
          { campo: PIB_PC, valor: 1, relacion: "pib_pc", operandos: { [PIB]: 2 }, k: 1 },
          { campo: PIB, valor: 2, relacion: "pib_pc", operandos: { [PIB_PC]: 1 }, k: 1 },
        ],
      },
    });
    // Cada campo remite al otro: sin tope, la construcción no terminaría.
    const l = construirLinaje({ campo: PIB_PC, valor: 1, codigo: "ESP", version: v }, 2);
    expect(l.calculo.tipo).toBe("formula");
    expect(() => JSON.stringify(l)).not.toThrow();
  });

  it("un campo escrito por el usuario es «editado», y dice si está fijado", () => {
    const v = version({ indicadores: { "08": { pib: 300 } }, fijados: [PIB] });
    const l = construirLinaje({ campo: PIB, valor: 300, codigo: "08", version: v });
    expect(l.calculo).toEqual({ tipo: "editado", fijado: true });
    expect(l.origen).toBe("edit");
  });

  it("un campo electoral es observado: la fuente de lo que sirve su dominio, sin serie", () => {
    // Antes caía en «desconocido», que era falso: el censo y los votos SÍ tienen procedencia, la
    // fuente de la elección (desde P6c, la de su respuesta de `/api/datos`), con los textos del dominio.
    const fuente = {
      sourceId: "mir_infoelectoral_resultados",
      nombre: "InfoElectoral",
      proveedor: "Ministerio del Interior",
      urlOficial: null,
      estado: "candidate",
      licencia: { texto: "RISP con atribucion", atribucion: null, requerida: true, flags: null },
    };
    const l = construirLinaje({
      campo: "censo", valor: 260213, codigo: "08", version: null,
      dominio: procedenciaCampoElectoral({ fuente }),
    });
    expect(l.calculo).toMatchObject({ tipo: "observado", serie: null, dominio: { fuente } });
    // El mismo texto que el nodo electoral de antes.
    expect(describirLinaje(l)).toBe("Resultado electoral · Ministerio del Interior");
    const sin = construirLinaje({ campo: "censo", valor: 1, codigo: "08", version: null, dominio: procedenciaCampoElectoral(null) });
    expect(describirLinaje(sin)).toBe("Resultado electoral");
  });

  it("sin elección en contexto, un campo electoral no afirma procedencia", () => {
    const l = construirLinaje({ campo: "censo", valor: 1, codigo: "08", version: null });
    expect(l.calculo.tipo).toBe("desconocido");
  });

  it("un agregado explícito declara cuántos miembros y con qué regla", () => {
    const l = construirLinaje({
      campo: POB, valor: 100, codigo: "grupo", version: null,
      agregado: { nivelMiembros: "provincia", nMiembros: 3 },
    });
    expect(l.calculo).toMatchObject({ tipo: "agregado", modo: "suma", nMiembros: 3 });
  });

  it("la simulación viaja en el nodo, con el escenario de BD si lo hay", () => {
    const v = version({ base: { kind: "escenario", parentId: "v0" } });
    const padres = new Map([["v0", version({ id: "v0", label: "Base" })]]);
    const l = construirLinaje({
      campo: POB, valor: 1, codigo: "08", version: v, versionsById: padres,
      escenario: { id: "e1", nombre: "Recorte", version: 3 },
    });
    expect(l.version).toMatchObject({ label: "Sim", derivaDe: "Base" });
    expect(describirLinaje(l)).toContain("«Recorte» v3");
  });
});

describe("licencia y atribución", () => {
  it("el crédito sale de la fuente, y cae al proveedor si no hay texto propio", () => {
    expect(atribucionDe(serie())).toBe("Instituto Nacional de Estadistica");
    const s = serie();
    s.fuente.licencia.atribucion = "INE, Cifras de Poblacion";
    expect(atribucionDe(s)).toBe("INE, Cifras de Poblacion");
  });

  it("una fuente que no exige atribución no genera crédito", () => {
    const s = serie();
    s.fuente.licencia.requerida = false;
    expect(atribucionDe(s)).toBeNull();
  });

  it("«por confirmar» es no tener evidencia citable, no el estado de ingesta", () => {
    const con = (flags: FlagsLicencia | null) => ({ licencia: { flags } });
    expect(licenciaPorConfirmar(con({ ...PERMISIVA, clasificacion: "evidencia" }))).toBe(false);
    expect(licenciaPorConfirmar(con({ ...PERMISIVA, clasificacion: "inferida" }))).toBe(true);
    expect(licenciaPorConfirmar(con({ ...PERMISIVA, clasificacion: "manual" }))).toBe(true);
    expect(licenciaPorConfirmar(con({ ...PERMISIVA, clasificacion: null }))).toBe(true);
    // Sin flags (world.source, o la BD antes de la 078) tampoco se afirma nada.
    expect(licenciaPorConfirmar(con(null))).toBe(true);
  });

  it("se cita al proveedor antes que al nombre del dataset", () => {
    expect(nombreFuente(serie().fuente)).toBe("Instituto Nacional de Estadistica");
    const s = serie();
    s.fuente.proveedor = null;
    expect(nombreFuente(s.fuente)).toBe("INEbase y API datos abiertos");
  });
});

// ── Bloque 5: licencias en el linaje ─────────────────────────────────────────

const PERMISIVA: FlagsLicencia = {
  redistribuible: true, derivable: true, comercial: true, copyleft: false, clasificacion: "evidencia",
};

describe("linaje · licencias (Bloque 5)", () => {
  it("un valor bloqueado por licencia se describe como tal, con la fuente si consta", () => {
    const l = construirLinaje({
      campo: POB, valor: null, codigo: "CA:09", version: null,
      procedencia: bloqueado({ fuente: "vdem_cy_core_v16" }),
      agregado: { nivelMiembros: "provincia", nMiembros: 2 },
    });
    expect(l.calculo.tipo).toBe("bloqueado");
    expect(describirLinaje(l)).toBe(
      "Sin dato por licencia · vdem_cy_core_v16 no permite obras derivadas",
    );
    expect(describirCalculo(bloqueadoSinFuente())).toBe(
      "Sin dato por licencia · la serie de origen no permite obras derivadas",
    );
  });

  it("un observado lleva los flags de su serie y NO se marca como derivado con copyleft", () => {
    const s = serie();
    s.fuente.licencia.flags = { ...PERMISIVA, copyleft: true };
    const l = construirLinaje({ campo: POB, valor: 1, codigo: "08", version: null, serie: s });
    expect(l.licencia?.copyleft).toBe(true);
    expect(describirLinaje(l)).not.toContain("derivado con componente");
  });

  it("un agregado con una componente CC BY-SA lo dice", () => {
    const l = construirLinaje({
      campo: POB, valor: 3, codigo: "CA:09", version: null,
      agregado: { nivelMiembros: "provincia", nMiembros: 2 },
      licencia: { ...PERMISIVA, copyleft: true },
    });
    expect(describirLinaje(l)).toBe("Suma de 2 ubicaciones · derivado con componente CC BY-SA");
  });

  it("describirLicencia es el punto único del texto", () => {
    expect(describirLicencia({ ...PERMISIVA, copyleft: true }, "CC BY-SA 4.0")).toBe(
      "CC BY-SA 4.0 · redistribuible · derivable · uso comercial · marcado copyleft (CC BY-SA) · con evidencia",
    );
    expect(describirLicencia({ ...PERMISIVA, comercial: false, clasificacion: "inferida" })).toBe(
      "redistribuible · derivable · sin uso comercial · clasificación inferida",
    );
    expect(describirLicencia(null)).toBe("licencia sin clasificar");
    expect(describirLicencia({ ...PERMISIVA, derivable: null, clasificacion: null })).toBe(
      "licencia sin clasificar",
    );
  });
});

function bloqueadoSinFuente() {
  return { tipo: "bloqueado" as const, motivo: "no_derivable" as const, fuente: null, serie: null };
}

describe("linaje · reasignación de ubicaciones", () => {
  const base = {
    campo: PIB,
    valor: 10,
    codigo: "26",
    version: null,
    procedencia: reconstruido({ nivelOrigen: "provincia", nHijos: 2, nHijosTotal: 2 }),
  };

  it("sin reasignación no añade nada al resumen", () => {
    const l = construirLinaje(base);
    expect(l.reasignacion).toBeUndefined();
    expect(describirLinaje(l)).not.toContain("reasignación");
  });

  it("una reasignación vacía tampoco deja rastro", () => {
    const l = construirLinaje({ ...base, reasignacion: { entradas: [], salidas: [] } });
    expect(l.reasignacion).toBeUndefined();
  });

  it("dice qué entra y qué sale, con códigos si no hay nombres", () => {
    const l = construirLinaje({
      ...base,
      reasignacion: {
        entradas: [{ nivel: "provincia", codigo: "09" }],
        salidas: [{ nivel: "provincia", codigo: "24" }],
      },
    });
    expect(l.reasignacion?.entradas).toEqual([{ nivel: "provincia", codigo: "09" }]);
    expect(describirLinaje(l)).toBe(
      "Reconstruido desde 2 de 2 ubicaciones inferiores · ajustado por reasignación (+09, \u221224)",
    );
  });

  it("usa `nombreDe` cuando se le da", () => {
    const l = construirLinaje({
      ...base,
      reasignacion: {
        entradas: [{ nivel: "provincia", codigo: "24" }],
        salidas: [{ nivel: "provincia", codigo: "09" }],
      },
    });
    const nombres: Record<string, string> = { "24": "León", "09": "Burgos" };
    expect(describirLinaje(l, (m) => nombres[m.codigo])).toContain(
      "ajustado por reasignación (+León, \u2212Burgos)",
    );
  });
});
