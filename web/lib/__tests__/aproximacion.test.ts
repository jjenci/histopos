/**
 * Fase 3 del reparto por proxy: aproximar en el escenario el dato de una pieza que
 * cambia de país (`lib/core/aproximacion.ts`), por la misma vía de siempre
 * (`ajustarPorReasignacion`), con un único punto de resolución.
 */
import { describe, expect, it } from "vitest";
import {
  aproximador,
  completarConAproximados,
  cuotasProxy,
  type Aproximar,
  type ProxyEnUso,
} from "@/lib/core/aproximacion";
import { proxyParaReasignacion } from "@/lib/core/proxiesReasignacion";
import { ajustarPorReasignacion } from "@/lib/core/reasignacion";
import {
  cobertura,
  describirProcedencia,
  esAproximado,
  esDerivadoTerritorial,
  rotuloProcedencia,
  type Procedencia,
} from "@/lib/core/procedencia";
import { construirLinaje, describirCalculo, describirLinaje } from "@/lib/core/linaje";
import type { FlagsLicencia } from "@/lib/core/licencias";
import type { Miembro } from "@/lib/types";
import type { ResultadoAmbito } from "@/lib/dominios/electoral/tipos";
import { columnas, conColumnas } from "@/lib/__tests__/_columnas";

const item = (codigo: string, nombre: string, indicadores?: Record<string, number>, extra: Partial<ResultadoAmbito> = {}): ResultadoAmbito => conColumnas({
  id: 1, clave: codigo, nombre, ganador: null, partidos: [], participacion: null,
  ...(indicadores ? { indicadores } : {}),
  ...extra,
});

// PIB del FMI sintético (el «pib» a secas: total, USD de mercado) y Eurostat 2020.
const ESP = item("ESP", "España", { pib: 1400 });
const FRA = item("FRA", "Francia", { pib: 2700 });
const CATALUNA = item("09", "Cataluña", {}); // sin el PIB del FMI: el FMI no publica por comunidad
const CAT: Miembro = { nivel: "ccaa", codigo: "09" };
const PROXY: ProxyEnUso = {
  clave: "pib_eurostat_ccaa", rotulo: "PIB regional de 2020 (Eurostat)", anio: 2020,
  sourceId: "eurostat_dissemination", licencia: null,
};
const EUROSTAT = new Map([["09", 213], ["13", 221]]);
const cuotas = (total = 1122) =>
  cuotasProxy({
    piezas: [{ pieza: CAT, origen: "ESP" }],
    proxyDe: (m) => EUROSTAT.get(m.codigo),
    totalDe: (o) => (o === "ESP" ? total : undefined),
  });
const aprox = (over: Partial<Parameters<typeof aproximador>[0]> = {}): Aproximar =>
  aproximador({ clave: "pib", cuotas: cuotas(), origenes: new Map([["ESP", ESP]]), proxy: PROXY, ...over });
const opts = (aproximar?: Aproximar) => ({ nivelHijos: "ccaa", ...(aproximar ? { aproximar } : {}) });

describe("cuotasProxy", () => {
  it("la cuota de Cataluña es su PIB regional sobre el de España, redondeada como la ingesta", () => {
    expect(cuotas().get("ccaa:09")).toEqual({ cuota: 0.18984, origen: "ESP" });
  });

  it("sin dato del proxy, sin total o con un resto negativo: sin cuota", () => {
    expect(cuotasProxy({ piezas: [{ pieza: { nivel: "ccaa", codigo: "99" }, origen: "ESP" }], proxyDe: () => undefined, totalDe: () => 1 }).size).toBe(0);
    expect(cuotas(Number.NaN).size).toBe(0);
    expect(cuotasProxy({ piezas: [{ pieza: CAT, origen: "ESP" }], proxyDe: () => 213, totalDe: () => undefined }).size).toBe(0);
    expect(cuotas(100).size).toBe(0); // 213 > 100: el proxy no casa con su total
  });

  it("una pieza sin proxy no falsea a las demás (su masa va en el resto)", () => {
    const c = cuotasProxy({
      piezas: [{ pieza: CAT, origen: "ESP" }, { pieza: { nivel: "ccaa", codigo: "99" }, origen: "ESP" }],
      proxyDe: (m) => EUROSTAT.get(m.codigo), totalDe: () => 1122,
    });
    expect(c.get("ccaa:09")?.cuota).toBe(0.18984);
    expect(c.has("ccaa:99")).toBe(false);
  });

  it("todo el país sale: la cuota es 1", () => {
    const c = cuotasProxy({ piezas: [{ pieza: CAT, origen: "ESP" }], proxyDe: () => 213, totalDe: () => 213 });
    expect(c.get("ccaa:09")?.cuota).toBe(1);
  });
});

describe("Cataluña → Francia en 2020 (caso puro: la app no deja mover una comunidad a Francia)", () => {
  const a = aprox();
  const esp = ajustarPorReasignacion(ESP, [CATALUNA], [], opts(a));
  const fra = ajustarPorReasignacion(FRA, [], [CATALUNA], opts(a));
  const c = 0.18984;

  it("España pierde y Francia gana la MISMA cantidad: la suma se conserva", () => {
    expect(columnas(esp).indicadores?.pib).toBeCloseTo(1400 * (1 - c), 9);
    expect(columnas(fra).indicadores?.pib).toBeCloseTo(2700 + 1400 * c, 9);
    expect(columnas(esp).indicadores!.pib + (columnas(fra).indicadores!.pib - 2700)).toBeCloseTo(1400, 9);
  });

  it("los dos quedan marcados «aproximado» y cuentan como derivación territorial", () => {
    for (const x of [esp, fra]) {
      const p = columnas(x).indicadoresProcedencia?.pib;
      expect(esAproximado(p)).toBe(true);
      expect(esDerivadoTerritorial(p)).toBe(true);
      expect(rotuloProcedencia(p)).toBe("Aproximado");
      expect(cobertura(p)).toBeNull();
    }
    expect(describirProcedencia(columnas(esp).indicadoresProcedencia?.pib)).toBe(
      "Aproximado en este escenario: Cataluña ≈ 19,0 % de España por PIB regional de 2020 (Eurostat)",
    );
    const p = columnas(fra).indicadoresProcedencia!.pib as Extract<Procedencia, { tipo: "aproximado" }>;
    expect(p.piezas).toEqual([{ miembro: CAT, nombre: "Cataluña", cuota: c, signo: 1, origen: { codigo: "ESP", nombre: "España" } }]);
    expect((columnas(esp).indicadoresProcedencia!.pib as typeof p).piezas[0]!.signo).toBe(-1);
  });

  it("la marca de reasignación sigue como siempre", () => {
    expect(esp.reasignacion?.salidas).toEqual([CAT]);
    expect(fra.reasignacion?.entradas).toEqual([CAT]);
  });
});

describe("Cataluña → país virtual", () => {
  it("España resta lo mismo que el virtual suma", () => {
    const a = aprox();
    const esp = ajustarPorReasignacion(ESP, [CATALUNA], [], opts(a));
    const vir = completarConAproximados(item("VIR:1", "Cataluña independiente"), [{ miembro: CAT, item: CATALUNA }], "pib", a);
    expect(columnas(vir).indicadores?.pib).toBeCloseTo(1400 * 0.18984, 9);
    expect(columnas(esp).indicadores!.pib + columnas(vir).indicadores!.pib).toBeCloseTo(1400, 9);
    expect(esAproximado(columnas(vir).indicadoresProcedencia?.pib)).toBe(true);
  });

  it("con el dato ya presente, o sin aproximación posible, el MISMO item", () => {
    const con = item("VIR:1", "V", { pib: 5 });
    expect(completarConAproximados(con, [{ miembro: CAT, item: CATALUNA }], "pib", aprox())).toBe(con);
    const sin = item("VIR:1", "V");
    expect(completarConAproximados(sin, [{ miembro: CAT, item: CATALUNA }], "pib", aprox({ cuotas: new Map() }))).toBe(sin);
    expect(completarConAproximados(sin, [], "pib", aprox())).toBe(sin);
  });
});

describe("licencias", () => {
  const flags = (o: Partial<FlagsLicencia>): FlagsLicencia => ({
    redistribuible: true, derivable: true, comercial: true, copyleft: false, clasificacion: "evidencia", ...o,
  });

  it("un proxy que no deja derivar bloquea, nombrando la fuente", () => {
    const a = aprox({ proxy: { ...PROXY, licencia: flags({ derivable: false }) } });
    const esp = ajustarPorReasignacion(ESP, [CATALUNA], [], opts(a));
    expect(columnas(esp).indicadores?.pib).toBeUndefined();
    expect(columnas(esp).indicadoresProcedencia?.pib).toEqual({ tipo: "bloqueado", motivo: "licencia", flag: "derivable", fuente: "eurostat_dissemination" });
    const vir = completarConAproximados(item("VIR:1", "V"), [{ miembro: CAT, item: CATALUNA }], "pib", a);
    expect(columnas(vir).indicadoresProcedencia?.pib?.tipo).toBe("bloqueado");
  });

  it("un proxy copyleft marca el resultado, y el linaje lo dice", () => {
    const a = aprox({ proxy: { ...PROXY, licencia: flags({ copyleft: true }) } });
    const fra = ajustarPorReasignacion(FRA, [], [CATALUNA], opts(a));
    expect(columnas(fra).licencias?.pib?.copyleft).toBe(true);
    const l = construirLinaje({
      campo: "indicador:pib", valor: columnas(fra).indicadores!.pib, codigo: "FRA", version: null,
      procedencia: columnas(fra).indicadoresProcedencia!.pib, licencia: columnas(fra).licencias!.pib,
    });
    expect(l.calculo.tipo).toBe("aproximado");
    expect(describirCalculo(l.calculo)).toBe("Aproximado en este escenario por PIB regional de 2020 (Eurostat)");
    expect(describirLinaje(l)).toContain("derivado con componente");
  });

  it("un proxy permisivo no añade licencias", () => {
    const fra = ajustarPorReasignacion(FRA, [], [CATALUNA], opts(aprox()));
    expect(columnas(fra).licencias).toBeUndefined();
  });

  it("la licencia que ya constaba en la unidad sin dato se combina con la del proxy", () => {
    const propia = item("VIR:1", "V", undefined, conColumnas({ licencias: { pib: flags({ comercial: false }) } }));
    const vir = completarConAproximados(propia, [{ miembro: CAT, item: CATALUNA }], "pib", aprox());
    expect(columnas(vir).indicadores?.pib).toBeCloseTo(1400 * 0.18984, 9);
    expect(columnas(vir).licencias?.pib?.comercial).toBe(false);
  });
});

describe("lo que NO se aproxima", () => {
  it("sin proxy (sin cuota) o con un resto negativo: sin valor, como hoy", () => {
    expect(columnas(ajustarPorReasignacion(ESP, [CATALUNA], [], opts(aprox({ cuotas: new Map() })))).indicadores?.pib).toBeUndefined();
    expect(columnas(ajustarPorReasignacion(ESP, [CATALUNA], [], opts(aprox({ cuotas: cuotas(100) })))).indicadores?.pib).toBeUndefined();
  });

  it("un intensivo no se aproxima", () => {
    const pc = "pib#moneda=USD,conversion=mercado,normalizacion=per_capita,precios=corrientes";
    const a = aproximador({ clave: pc, cuotas: cuotas(), origenes: new Map([["ESP", item("ESP", "España", { [pc]: 30000 })]]), proxy: PROXY });
    expect(a(CAT, CATALUNA, pc, ESP, -1)).toBeNull();
    expect(proxyParaReasignacion(pc)).toBeNull();
  });

  it("otra clave que la activa no se aproxima", () => {
    expect(aprox()(CAT, CATALUNA, "poblacion", ESP, -1)).toBeNull();
  });

  it("fuentes distintas en el origen y en el destino: sin valor", () => {
    const esp = item("ESP", "España", { pib: 1400 }, conColumnas({ indicadoresFuente: { pib: "imf" } }));
    const fra = item("FRA", "Francia", { pib: 2700 }, conColumnas({ indicadoresFuente: { pib: "wb" } }));
    const a = aprox({ origenes: new Map([["ESP", esp]]) });
    expect(columnas(ajustarPorReasignacion(fra, [], [CATALUNA], opts(a))).indicadores?.pib).toBeUndefined();
    const fraImf = conColumnas({ ...fra, indicadoresFuente: { pib: "imf" } });
    expect(columnas(ajustarPorReasignacion(fraImf, [], [CATALUNA], opts(a))).indicadores?.pib).toBeCloseTo(2700 + 1400 * 0.18984, 9);
  });

  it("la pieza que trae su propio valor lo usa (no se aproxima)", () => {
    const conValor = item("09", "Cataluña", { pib: 300 });
    const esp = ajustarPorReasignacion(ESP, [conValor], [], opts(aprox()));
    expect(columnas(esp).indicadores?.pib).toBe(1100);
    expect(columnas(esp).indicadoresProcedencia?.pib).toBeUndefined();
  });

  it("sin movimientos, el mismo objeto", () => {
    expect(ajustarPorReasignacion(ESP, [], [], opts(aprox()))).toBe(ESP);
  });
});

describe("ajustarPorReasignacion sin `aproximar` (regresión)", () => {
  it("da exactamente lo de hoy", () => {
    const sin = ajustarPorReasignacion(ESP, [CATALUNA], [], opts());
    const conNull = ajustarPorReasignacion(ESP, [CATALUNA], [], opts(() => null));
    expect(columnas(sin).indicadores?.pib).toBeUndefined();
    expect(conNull).toEqual(sin);
    expect(columnas(sin)).not.toHaveProperty("licencias");
  });
});

describe("proxyParaReasignacion", () => {
  it("el PIB total en cualquier conversión, y la población total", () => {
    expect(proxyParaReasignacion("pib")?.fuente).toBe("eurostat_dissemination");
    expect(proxyParaReasignacion("pib#conversion=ppa,moneda=int$,normalizacion=total,precios=corrientes")?.clave).toBe("pib_eurostat_ccaa");
    expect(proxyParaReasignacion("poblacion")?.rotulo(2021)).toBe("población de 2021 (Eurostat)");
    expect(proxyParaReasignacion("pib#frecuencia=trimestral,normalizacion=total")).toBeNull();
    expect(proxyParaReasignacion("pib#normalizacion=total,referencia=epoca")).toBeNull();
    expect(proxyParaReasignacion("renta")).toBeNull();
  });
});
