import { describe, it, expect } from "vitest";
import fixture from "./fixtures/metaDato.json";
import {
  agregar, agregarJerarquico, agregarPorPadre, clavesDePeso, type ResultadoLookup,
} from "@/lib/core/ambito";
import { agregarEnSusPadres } from "@/lib/core/padres";
import { claveEfectiva } from "@/lib/core/claveIndicador";
import { FUENTE_MIXTA } from "@/lib/core/fuentes";
import { buildHierarchy } from "@/lib/core/hierarchy";
import { pesosRequeridos } from "@/lib/core/indicadores";
import { metaDatoDe, registrarMetaDato, vaciarMetaDato, type MetaDato } from "@/lib/core/metaDato";
import type { FlagsLicencia, HierarchyData } from "@/lib/types";
import type { ResultadoAmbito } from "@/lib/dominios/electoral/tipos";
import { type ColumnasPlanas, columnas, conColumnas } from "@/lib/__tests__/_columnas";
import { conBloque, plana } from "@/lib/__tests__/_bloque";

const HDATA: HierarchyData = {
  niveles: [
    { key: "ccaa", depth: 0, entityType: "ca", labelSing: "CCAA", labelPlur: "CCAA" },
    { key: "provincia", depth: 1, entityType: "provincia", labelSing: "Prov", labelPlur: "Provs" },
    { key: "municipio", depth: 2, entityType: "municipio", labelSing: "Muni", labelPlur: "Munis" },
  ],
  edges: [
    { hijoCodigo: "08", hijoNivel: "provincia", padreCodigo: "09", padreNivel: "ccaa" },
    { hijoCodigo: "17", hijoNivel: "provincia", padreCodigo: "09", padreNivel: "ccaa" },
  ],
};
const hierarchy = buildHierarchy(HDATA);

// Provincia con un único partido y participación mínima, para sumar de forma comprobable.
const prov = (codigo: string, votos: number, escanos: number): ResultadoAmbito => (conBloque({
  id: Number(codigo),
  clave: codigo,
  nombre: codigo,
  ganador: { sigla: "X", color: "#000", votos, pct: 1, escanos },
  partidos: [{ sigla: "X", color: "#000", votos, pct: 1, escanos }],
  participacion: { censo: votos * 2, votantes: votos, validos: votos, blancos: 0, nulos: 0, pct: 0.5 },
  escanos_circunscripcion: escanos,
}));

describe("core/agregarJerarquico", () => {
  const data = new Map<string, ResultadoAmbito>([
    ["08", prov("08", 100, 3)],
    ["17", prov("17", 40, 2)],
  ]);
  const lookup: ResultadoLookup<ResultadoAmbito> = (_nivel, codigo) => data.get(codigo);

  it("devuelve el dato directo cuando existe (sin agregar)", () => {
    const r = agregarJerarquico("08", "provincia", hierarchy, lookup, {
      nombre: "Barcelona",
    });
    expect(r?.clave).toBe("08");
    expect(plana(r)?.partidos[0]?.votos).toBe(100);
  });

  it("CCAA sin dato directo agrega los de sus provincias (fallback descendente)", () => {
    const r = agregarJerarquico("09", "ccaa", hierarchy, lookup, {
      nombre: "Cataluña",
      codigoIne: "AGG:ccaa:09",
    });
    expect(r).not.toBeNull();
    expect(r?.clave).toBe("AGG:ccaa:09");
    // Suma de votos (100+40) y de escaños (3+2) de las provincias 08 y 17.
    expect(plana(r)?.partidos[0]?.votos).toBe(140);
    expect(plana(r)?.partidos[0]?.escanos).toBe(5);
    expect(plana(r)?.participacion?.votantes).toBe(140);
  });

  it("null cuando no hay dato directo ni hijos con dato", () => {
    const r = agregarJerarquico("16", "ccaa", hierarchy, lookup, {
      nombre: "Sin datos",
    });
    expect(r).toBeNull();
  });

  it("solo una provincia con dato → agrega esa (CCAA parcial)", () => {
    const parcial = new Map<string, ResultadoAmbito>([["08", prov("08", 100, 3)]]);
    const r = agregarJerarquico("09", "ccaa", hierarchy, (_n, c) => parcial.get(c), {
      nombre: "Cataluña",
    });
    expect(plana(r)?.partidos[0]?.votos).toBe(100);
  });
});

describe("core/agregar — indicadores (fuente de datos activa)", () => {
  const conInd = (codigo: string, poblacion: number): ResultadoAmbito => (conColumnas({
    ...prov(codigo, 10, 1),
    indicadores: { poblacion },
  }));

  it("suma los indicadores enriquecidos de los miembros por código", () => {
    const r = agregar([conInd("08", 5000), conInd("17", 3000)], {
      id: -1,
      clave: "G1",
      nombre: "Grupo",
      conjunto: true,
    });
    expect(columnas(r)?.indicadores?.poblacion).toBe(8000);
  });

  it("con varias fuentes, el agregado dice la suya o «varias fuentes»", () => {
    const opts = { id: -1, clave: "G1", nombre: "Grupo", conjunto: true };
    const de = (codigo: string, fuente?: string): ResultadoAmbito => conColumnas({
      ...conInd(codigo, 100),
      ...(fuente ? { indicadoresFuente: { poblacion: fuente } } : {}),
    });
    expect(columnas(agregar([de("08", "eurostat"), de("17", "eurostat")], opts))?.indicadoresFuente)
      .toEqual({ poblacion: "eurostat" });
    expect(columnas(agregar([de("08", "eurostat"), de("17", "ine")], opts))?.indicadoresFuente)
      .toEqual({ poblacion: FUENTE_MIXTA });
    // Un miembro sin marca (editado a mano, o una sola fuente) no cuenta.
    expect(columnas(agregar([de("08", "ine"), de("17")], opts))?.indicadoresFuente).toEqual({ poblacion: "ine" });
    expect(columnas(agregar([de("08"), de("17")], opts))).not.toHaveProperty("indicadoresFuente");
  });

  // Un «% del PIB» pedido con su expresión por defecto EXPLÍCITA se guarda bajo el
  // código pelado. El peso que se manda cargar tiene que ser el que `agregar` busca.
  it("pondera un % del PIB pedido con su expresión por defecto explícita", () => {
    const dims = { normalizacion: "pct_del_pib" };
    const clave = claveEfectiva("exportaciones", dims);
    const [peso] = pesosRequeridos([{ codigo: "exportaciones", dimensiones: dims }]);
    const clavePeso = claveEfectiva(peso.codigo, peso.dimensiones);
    const miembro = (codigo: string, pct: number, pib: number): ResultadoAmbito => (conColumnas({
      ...prov(codigo, 10, 1),
      indicadores: { [clave]: pct, [clavePeso]: pib },
    }));
    const r = agregar([miembro("08", 10, 9000), miembro("17", 50, 1000)], {
      id: -1,
      clave: "G1",
      nombre: "Grupo",
      conjunto: true,
    });
    // (10·9000 + 50·1000) / 10000, no la media simple (30).
    expect(columnas(r)?.indicadores?.[clave]).toBe(14);
  });

  it("no añade `indicadores` cuando ningún miembro los trae", () => {
    const r = agregar([prov("08", 10, 1)], {
      id: -1,
      clave: "G1",
      nombre: "Grupo",
      conjunto: true,
    });
    expect(columnas(r)?.indicadores).toBeUndefined();
  });

  it("suma solo los miembros que traen el indicador (cobertura parcial)", () => {
    const r = agregar([conInd("08", 5000), prov("17", 10, 1)], {
      id: -1,
      clave: "G1",
      nombre: "Grupo",
      conjunto: true,
    });
    expect(columnas(r)?.indicadores?.poblacion).toBe(5000);
  });

  // Magnitud intensiva (per-cápita): media ponderada por población, no suma.
  const conPib = (codigo: string, poblacion: number, pibPc: number): ResultadoAmbito => (conColumnas({
    ...prov(codigo, 10, 1),
    indicadores: { poblacion, renta: pibPc },
  }));

  it("promedia los per-cápita ponderando por población (no los suma)", () => {
    // A: 100 hab · 10 ; B: 300 hab · 20 → media = (100·10 + 300·20)/400 = 17,5
    const r = agregar([conPib("08", 100, 10), conPib("17", 300, 20)], {
      id: -1,
      clave: "G1",
      nombre: "Grupo",
      conjunto: true,
    });
    expect(columnas(r)?.indicadores?.renta).toBeCloseTo(17.5, 6);
    expect(columnas(r)?.indicadores?.poblacion).toBe(400); // la población sí suma
  });

  it("per-cápita sin peso disponible en ningún miembro → media simple de reserva", () => {
    const sinPeso = (codigo: string, pibPc: number): ResultadoAmbito => (conColumnas({
      ...prov(codigo, 10, 1),
      indicadores: { renta: pibPc },
    }));
    const r = agregar([sinPeso("08", 10), sinPeso("17", 30)], {
      id: -1,
      clave: "G1",
      nombre: "Grupo",
      conjunto: true,
    });
    expect(columnas(r)?.indicadores?.renta).toBe(20); // (10+30)/2
  });
});

// ── Autocompletado de abajo a arriba: procedencia del valor ───────────────────

/** Provincia con indicadores enriquecidos, para probar el rollup y su etiqueta. */
const provInd = (
  codigo: string,
  indicadores: Record<string, number>,
  procedencia?: ColumnasPlanas["indicadoresProcedencia"],
): ResultadoAmbito => (conColumnas({
  ...prov(codigo, 100, 1),
  indicadores,
  ...(procedencia ? { indicadoresProcedencia: procedencia } : {}),
}));

describe("core/agregar — procedencia (autocompletado)", () => {
  it("sin nivelMiembros no emite procedencia (cero cambio para los llamantes históricos)", () => {
    const agg = agregar([provInd("08", { poblacion: 10 })], {
      id: 1, clave: "X", nombre: "X",
    });
    expect(plana(agg)?.procedencia).toBeUndefined();
    expect(columnas(agg)?.indicadoresProcedencia).toBeUndefined();
  });

  it("con nivelMiembros marca el agregado y cada indicador como reconstruido", () => {
    const agg = agregar([provInd("08", { poblacion: 10 }), provInd("17", { poblacion: 30 })], {
      id: 1, clave: "AGG:ccaa:09", nombre: "CCAA",
      nivelMiembros: "provincia", nMiembrosTotal: 4,
    });
    expect(columnas(agg)?.indicadores?.poblacion).toBe(40);
    expect(columnas(agg)?.indicadoresProcedencia?.poblacion).toEqual({
      tipo: "reconstruido", nivelOrigen: "provincia", nHijos: 2, nHijosTotal: 4,
    });
    // El resultado electoral del agregado también es reconstruido.
    expect(plana(agg)?.procedencia).toMatchObject({ tipo: "reconstruido", nivelOrigen: "provincia" });
  });

  it("cuenta solo los miembros que aportan ESE indicador", () => {
    const agg = agregar(
      [provInd("08", { poblacion: 10, renta: 5 }), provInd("17", { poblacion: 30 })],
      { id: 1, clave: "X", nombre: "X",
        nivelMiembros: "provincia", nMiembrosTotal: 2 },
    );
    expect(columnas(agg)?.indicadoresProcedencia?.poblacion).toMatchObject({ nHijos: 2 });
    expect(columnas(agg)?.indicadoresProcedencia?.renta).toMatchObject({ nHijos: 1, nHijosTotal: 2 });
  });

  it("la cobertura ponderada mide el peso cubierto, no el recuento", () => {
    // Una provincia grande con dato y una pequeña sin él: 1 de 2, pero casi todo el peso.
    const agg = agregar(
      [provInd("08", { poblacion: 900, renta: 20 }), provInd("17", { poblacion: 100 })],
      { id: 1, clave: "X", nombre: "X", nivelMiembros: "provincia" },
    );
    const p = columnas(agg)?.indicadoresProcedencia?.renta;
    expect(p).toMatchObject({ nHijos: 1, nHijosTotal: 2 });
    expect(p && "coberturaPeso" in p ? p.coberturaPeso : null).toBeCloseTo(0.9);
  });

  it("un indicador no agregable se OMITE del agregado en vez de inventar una cifra", () => {
    const clave = claveEfectiva("pib", { normalizacion: "indice", precios: "encadenados", frecuencia: "trimestral" });
    const agg = agregar([provInd("08", { [clave]: 101 }), provInd("17", { [clave]: 99 })], {
      id: 1, clave: "X", nombre: "X", nivelMiembros: "provincia",
    });
    expect(columnas(agg)?.indicadores?.[clave]).toBeUndefined();
  });

  it("la media ponderada se recompone bien aunque el miembro venga ya reconstruido", () => {
    // renta se pondera por población: (20·900 + 40·100)/1000 = 22.
    const agg = agregar(
      [
        provInd("08", { poblacion: 900, renta: 20 }, {
          renta: { tipo: "reconstruido", nivelOrigen: "municipio", nHijos: 3, nHijosTotal: 3 },
        }),
        provInd("17", { poblacion: 100, renta: 40 }),
      ],
      { id: 1, clave: "X", nombre: "X", nivelMiembros: "provincia" },
    );
    expect(columnas(agg)?.indicadores?.renta).toBeCloseTo(22);
    // El escalón que se acaba de sumar es el de provincia (convención compartida con el SQL).
    expect(columnas(agg)?.indicadoresProcedencia?.renta).toMatchObject({ nivelOrigen: "provincia" });
  });
});

describe("core/agregar — cobertura de una media ponderada", () => {
  it("un miembro con valor pero sin peso no cuenta como cubierto", () => {
    const con = (codigo: string, ind: Record<string, number>): ResultadoAmbito => (conColumnas({
      ...prov(codigo, 10, 1),
      indicadores: ind,
    }));
    const r = agregar(
      [con("08", { renta: 10000, poblacion: 1000 }), con("17", { renta: 30000 })],
      { id: -1, clave: "G1", nombre: "Grupo", conjunto: true, nivelMiembros: "provincia" },
    );
    // La cifra sale solo de 08 (el único con peso)…
    expect(columnas(r)?.indicadores?.renta).toBe(10000);
    // …y la procedencia lo dice: 1 de 2, no 2 de 2.
    const p = columnas(r)?.indicadoresProcedencia?.renta;
    expect(p && "nHijos" in p ? p.nHijos : null).toBe(1);
  });
});

describe("core/agregarJerarquico — procedencia", () => {
  const data = new Map<string, ResultadoAmbito>([["08", prov("08", 100, 3)], ["17", prov("17", 40, 2)]]);
  const lookup: ResultadoLookup<ResultadoAmbito> = (_nivel, codigo) => data.get(codigo);

  it("el dato DIRECTO no se marca (el dato directo gana)", () => {
    const r = agregarJerarquico("08", "provincia", hierarchy, lookup, {
      nombre: "Prov",
    });
    expect(plana(r)?.procedencia).toBeUndefined();
  });

  it("el fallback descendente se marca con el nivel y la cobertura", () => {
    const r = agregarJerarquico("09", "ccaa", hierarchy, lookup, {
      nombre: "CCAA",
    });
    expect(plana(r)?.procedencia).toMatchObject({
      tipo: "reconstruido", nivelOrigen: "provincia", nHijos: 2, nHijosTotal: 2,
    });
  });

  it("cobertura parcial: solo una de las dos provincias tiene dato", () => {
    const parcial: ResultadoLookup<ResultadoAmbito> = (_n, c) => (c === "08" ? data.get("08") : undefined);
    const r = agregarJerarquico("09", "ccaa", hierarchy, parcial, {
      nombre: "CCAA",
    });
    expect(plana(r)?.procedencia).toMatchObject({ nHijos: 1, nHijosTotal: 2 });
  });
});

describe("core/agregarPorPadre — agregación genérica padre↔hijos", () => {
  it("agrupa por el padre que diga `padreDe`, sea cual sea el par de niveles", () => {
    // Municipios → provincia: el par que las aristas coarse NO cubren.
    const munis = [
      provInd("08019", { poblacion: 100 }),
      provInd("08001", { poblacion: 50 }),
      provInd("17001", { poblacion: 7 }),
    ];
    const out = agregarPorPadre(munis, {
      nivelHijos: "municipio",
      nivelPadre: "provincia",
      padreDe: (c) => c.slice(0, 2),
      totalHijos: (c) => (c === "08" ? 3 : 1),
    });
    expect([...out.keys()].sort()).toEqual(["AGG:provincia:08", "AGG:provincia:17"]);
    const bcn = out.get("AGG:provincia:08");
    expect(columnas(bcn)?.indicadores?.poblacion).toBe(150);
    // La cobertura sale del total declarado: 2 de los 3 municipios que existen.
    expect(columnas(bcn)?.indicadoresProcedencia?.poblacion).toMatchObject({
      tipo: "reconstruido", nivelOrigen: "municipio", nHijos: 2, nHijosTotal: 3,
    });
  });

  it("ignora los hijos sin padre conocido", () => {
    const out = agregarPorPadre([provInd("XX", { poblacion: 1 })], {
      nivelHijos: "municipio",
      nivelPadre: "provincia",
      padreDe: () => null,
    });
    expect(out.size).toBe(0);
  });

  // Fase 3, C5b: fuera `agregarComunidades` y su lista de provincias por comunidad (`/api/ccaa`). El
  // adaptador de la base provincial del módulo electoral compone lo mismo por la jerarquía: el padre
  // de cada provincia (`parentOf`) y el total, las hijas que le cuelga (`childrenOf`).
  it("agregarEnSusPadres da lo mismo por la jerarquía: el padre de cada provincia y, de total, sus hijas", () => {
    const h = buildHierarchy({
      niveles: HDATA.niveles,
      edges: ["08", "17", "25", "43"].map((p) => ({ hijoCodigo: p, hijoNivel: "provincia", padreCodigo: "09", padreNivel: "ccaa" })),
    });
    const provs = [provInd("08", { poblacion: 10 }), provInd("17", { poblacion: 20 })];
    const out = agregarEnSusPadres(provs, h, { nivelPadre: "ccaa", nombreDe: (c) => (c === "09" ? "Cataluña" : undefined) });
    expect([...out.keys()]).toEqual(["09"]);
    const ca = out.get("09");
    expect(ca?.clave).toBe("09");
    expect(ca?.nombre).toBe("Cataluña");
    expect(columnas(ca)?.indicadores?.poblacion).toBe(30);
    expect(columnas(ca)?.indicadoresProcedencia?.poblacion).toMatchObject({
      nivelOrigen: "provincia", nHijos: 2, nHijosTotal: 4,
    });
    // Un padre sin nombre no se compone: su fila se nombraría por su clave.
    expect(agregarEnSusPadres(provs, h, { nivelPadre: "ccaa", nombreDe: () => undefined }).size).toBe(0);
  });
});

// ── Bloque 5: agregar() obedece la licencia ─────────────────────────────────

const LIC_OK: FlagsLicencia = {
  redistribuible: true, derivable: true, comercial: true, copyleft: false, clasificacion: "evidencia",
};
const NO_DERIVABLE: FlagsLicencia = { ...LIC_OK, derivable: false };
const SA: FlagsLicencia = { ...LIC_OK, copyleft: true };

const provLic = (
  codigo: string,
  indicadores: Record<string, number>,
  licencias: Record<string, FlagsLicencia>,
): ResultadoAmbito => (conColumnas({ ...provInd(codigo, indicadores), licencias }));

describe("core/agregar — licencia (Bloque 5)", () => {
  const opts = { id: 1, clave: "X", nombre: "X", nivelMiembros: "provincia" };

  it("un código no derivable se omite del agregado y la procedencia dice por qué", () => {
    const agg = agregar(
      [provLic("08", { poblacion: 10, renta: 20 }, { renta: NO_DERIVABLE }), provInd("17", { poblacion: 30, renta: 40 })],
      opts,
    );
    expect(columnas(agg)?.indicadores?.renta).toBeUndefined();
    expect(columnas(agg)?.indicadoresProcedencia?.renta).toEqual({
      tipo: "bloqueado", motivo: "licencia", flag: "derivable", fuente: null,
    });
    // El otro código sigue sumándose: el bloqueo es por serie, no por ubicación.
    expect(columnas(agg)?.indicadores?.poblacion).toBe(40);
    expect(columnas(agg)?.indicadoresProcedencia?.poblacion).toMatchObject({ tipo: "reconstruido", nHijos: 2 });
  });

  it("basta UN miembro no derivable para bloquear el código entero", () => {
    const agg = agregar(
      [provInd("08", { poblacion: 10 }), provLic("17", { poblacion: 30 }, { poblacion: NO_DERIVABLE })],
      opts,
    );
    expect(columnas(agg)?.indicadores).toBeUndefined();
    expect(columnas(agg)?.indicadoresProcedencia?.poblacion?.tipo).toBe("bloqueado");
  });

  it("un flag que no consta cierra igual que un false (null nunca abre)", () => {
    const agg = agregar(
      [provLic("08", { poblacion: 10 }, { poblacion: { ...LIC_OK, derivable: null } })],
      opts,
    );
    expect(columnas(agg)?.indicadores?.poblacion).toBeUndefined();
  });

  it("el bloqueo se explica aunque no se haya pedido procedencia", () => {
    const agg = agregar([provLic("08", { renta: 20 }, { renta: NO_DERIVABLE })], {
      id: 1, clave: "X", nombre: "X",
    });
    expect(columnas(agg)?.indicadoresProcedencia?.renta?.tipo).toBe("bloqueado");
  });

  it("el agregado hereda la combinación de licencias: una componente SA lo marca", () => {
    const agg = agregar(
      [provLic("08", { poblacion: 10 }, { poblacion: SA }), provInd("17", { poblacion: 30 })],
      opts,
    );
    expect(columnas(agg)?.indicadores?.poblacion).toBe(40);
    expect(columnas(agg)?.licencias?.poblacion).toEqual(SA);
  });

  it("sin licencias en los miembros no aparece nada nuevo en el agregado (cero cambio)", () => {
    const agg = agregar([provInd("08", { poblacion: 10 }), provInd("17", { poblacion: 30 })], opts);
    expect(columnas(agg)?.licencias).toBeUndefined();
    expect(columnas(agg)?.indicadores?.poblacion).toBe(40);
  });
});

describe("agregar con votos no aditivos (Senado, tarea 11)", () => {
  // Dos circunscripciones del Senado: los votos son a candidatos (cada elector vota a
  // tres) y no se pueden sumar; los escaños sí.
  const circ = (codigo: string, partidos: [string, number, number][]): ResultadoAmbito => {
    const ps = partidos.map(([sigla, votos, escanos]) => ({ sigla, color: "#111", votos, pct: 0.5, escanos }));
    return conBloque({
      id: Number(codigo), clave: codigo, nombre: codigo, ganador: ps[0] ?? null, partidos: ps,
      participacion: null, escanos_circunscripcion: 4, votos_no_aditivos: true,
    });
  };
  const opts = { id: 0, clave: "ES", nombre: "España" };

  it("suma los escaños, no los votos, gana el de más escaños y marca el agregado", () => {
    // B tiene más votos sumados (900 > 700) pero menos escaños (3 < 5).
    const ag = agregar([circ("01", [["A", 300, 3], ["B", 500, 1]]), circ("02", [["A", 400, 2], ["B", 400, 2]])], opts)!;
    expect(plana(ag).partidos.map((p) => [p.sigla, p.escanos, p.votos, p.pct])).toEqual([
      ["A", 5, 0, 0],
      ["B", 3, 0, 0],
    ]);
    expect(plana(ag).ganador?.sigla).toBe("A");
    expect(plana(ag).escanos_circunscripcion).toBe(8);
    expect(plana(ag).votos_no_aditivos).toBe(true);
    expect(plana(ag).votos_sin_sumar).toBe(true);
    // Un agregado de agregados sigue sin sumar votos.
    expect(plana(agregar([ag, circ("03", [["B", 10, 4]])], opts)!).partidos.map((p) => [p.sigla, p.escanos, p.votos])).toEqual([
      ["B", 7, 0],
      ["A", 5, 0],
    ]);
  });

  it("con miembros aditivos, el resultado de siempre (sin marcas)", () => {
    const a = agregar([prov("08", 100, 3), prov("17", 40, 2)], opts)!;
    expect(plana(a).partidos).toEqual([{ sigla: "X", color: "#000", votos: 140, pct: 1, escanos: 5 }]);
    expect("votos_no_aditivos" in plana(a)).toBe(false);
    expect("votos_sin_sumar" in plana(a)).toBe(false);
  });
});

describe("clavesDePeso sigue al registro de metadatos", () => {
  // Un indicador que solo conoce la BD: sin metadatos no tiene regla (ni en el legado), con
  // ellos se pondera por la población.
  const NUEVO = "indicador_ponderado_solo_en_bd";
  const CON_NUEVO = metaDatoDe({
    ...fixture,
    indicadores: {
      ...fixture.indicadores,
      [NUEVO]: { magnitud: "intensiva", regla: { agregacion: "media_ponderada", pesoIndicador: "poblacion" } },
    },
  }) as MetaDato;
  const miembro = (codigo: string, poblacion: number, valor: number): ResultadoAmbito => (conColumnas({
    id: Number(codigo), clave: codigo, nombre: codigo, ganador: null, partidos: [], participacion: null,
    indicadores: { poblacion, [NUEVO]: valor },
  }));
  const OPTS = { id: -1, clave: "G1", nombre: "Grupo", conjunto: true };

  it("una llamada antes de cargar los metadatos no deja el indicador «sin peso» para siempre", () => {
    try {
      vaciarMetaDato();
      expect(clavesDePeso(NUEVO)).toEqual([]);
      registrarMetaDato(CON_NUEVO);
      expect(clavesDePeso(NUEVO)).toEqual(["poblacion"]);
      // Y `agregar()` pondera: (100·10 + 300·20) / 400 = 17,5, no la media simple (15).
      const grupo = agregar([miembro("1", 100, 10), miembro("2", 300, 20)], OPTS);
      expect(columnas(grupo)?.indicadores?.[NUEVO]).toBeCloseTo(17.5);
    } finally {
      registrarMetaDato(metaDatoDe(fixture) as MetaDato);
    }
  });

  it("cambiar la regla (p. ej. desde /admin) cambia el peso en la llamada siguiente", () => {
    try {
      registrarMetaDato(CON_NUEVO);
      expect(clavesDePeso(NUEVO)).toEqual(["poblacion"]);
      registrarMetaDato(metaDatoDe({
        ...CON_NUEVO,
        indicadores: { ...CON_NUEVO.indicadores, [NUEVO]: { magnitud: "extensiva", regla: { agregacion: "suma" } } },
      }) as MetaDato);
      expect(clavesDePeso(NUEVO)).toEqual([]);
    } finally {
      registrarMetaDato(metaDatoDe(fixture) as MetaDato);
    }
  });
});
