import { describe, it, expect } from "vitest";
import { agregar, agregarJerarquico, type ResultadoLookup } from "@/lib/core/ambito";
import { conAgregadoDeFondo } from "@/lib/core/agregado";
import { bloqueado, OBSERVADO, reconstruido } from "@/lib/core/procedencia";
import type { Fila } from "@/lib/core/fila";
import { buildHierarchy } from "@/lib/core/hierarchy";
import { repartirEdicion } from "@/lib/core/repartoEdicion";
import { operacionDistritoUnico } from "@/lib/dominios/electoral/rereparto";
import type { HierarchyData } from "@/lib/types";
import type { ResultadoAmbito, ResultadoPlano } from "@/lib/dominios/electoral/tipos";
import { columnas, conColumnas } from "@/lib/__tests__/_columnas";
import { conBloque, plana } from "@/lib/__tests__/_bloque";

// Casos de borde de la agregación que una auditoría reprodujo con datos mínimos. Cada
// bloque fija el resultado correcto; sin su arreglo, falla.

const NIVELES: HierarchyData["niveles"] = [
  { key: "ccaa", depth: 0, entityType: "ca", labelSing: "CCAA", labelPlur: "CCAA" },
  { key: "provincia", depth: 1, entityType: "provincia", labelSing: "Prov", labelPlur: "Provs" },
  { key: "municipio", depth: 2, entityType: "municipio", labelSing: "Muni", labelPlur: "Munis" },
];

const unidad = (
  codigo: string,
  extra: Partial<ResultadoPlano> = {},
): ResultadoAmbito => (conBloque({
  id: 1,
  clave: codigo,
  nombre: codigo,
  ganador: null,
  partidos: [],
  participacion: null,
  escanos_circunscripcion: 0,
  ...extra,
}));

describe("agregarJerarquico — el peso cubierto sube de nivel", () => {
  const h = buildHierarchy({
    niveles: NIVELES,
    edges: [
      { hijoCodigo: "P1", hijoNivel: "provincia", padreCodigo: "C", padreNivel: "ccaa" },
      { hijoCodigo: "P2", hijoNivel: "provincia", padreCodigo: "C", padreNivel: "ccaa" },
      { hijoCodigo: "M1", hijoNivel: "municipio", padreCodigo: "P1", padreNivel: "provincia" },
      { hijoCodigo: "M2", hijoNivel: "municipio", padreCodigo: "P1", padreNivel: "provincia" },
    ],
  });
  const datos = new Map<string, ResultadoAmbito>([
    ["M1", unidad("M1", conColumnas({ indicadores: { renta: 10000, poblacion: 100 } }))],
    ["M2", unidad("M2", conColumnas({ indicadores: { poblacion: 9900 } }))],
    ["P2", unidad("P2", conColumnas({ indicadores: { renta: 30000, poblacion: 1000 } }))],
  ]);
  const lookup: ResultadoLookup = (_nivel, codigo) => datos.get(codigo);
  const opts = { nombre: "C" } as const;

  it("la provincia intermedia pesa por la población que TIENE renta, no por toda", () => {
    const r = agregarJerarquico("C", "ccaa", h, lookup, opts);
    // P1 solo conoce la renta de 100 de sus 10.000 habitantes: (10000·100 + 30000·1000)/1100.
    expect(columnas(r)?.indicadores?.renta).toBeCloseTo(31_000_000 / 1100);
    expect(columnas(r)?.indicadores?.poblacion).toBe(11000);
  });

  it("la cobertura del 1 % dentro de la provincia no se pierde un nivel más arriba", () => {
    const r = agregarJerarquico("C", "ccaa", h, lookup, opts);
    const p = columnas(r)?.indicadoresProcedencia?.renta;
    expect(p).toMatchObject({ tipo: "reconstruido", nHijos: 2, nHijosTotal: 2 });
    expect(p && "coberturaPeso" in p ? p.coberturaPeso : null).toBeCloseTo(1100 / 11000);
  });
});

describe("agregar — pct con participación parcial", () => {
  const con = (codigo: string, x: number, y: number, validos: number | null): ResultadoAmbito =>
    unidad(codigo, {
      partidos: [
        { sigla: "X", color: "#000", votos: x, pct: 0, escanos: 0 },
        { sigla: "Y", color: "#111", votos: y, pct: 0, escanos: 0 },
      ],
      participacion:
        validos === null
          ? null
          : { censo: 200, votantes: validos, validos, blancos: 0, nulos: 0, pct: 0.5 },
    });
  const OPTS = { id: -1, clave: "G", nombre: "G", conjunto: true } as const;

  it("si solo ALGUNOS miembros traen válidos, el pct no puede pasar del 100 %", () => {
    const r = agregar([con("A", 50, 28, 78), con("B", 500, 280, null)], OPTS);
    // Los 78 válidos son solo los de A; los votos sumados son los de A y B.
    expect(plana(r)?.partidos.map((p) => p.pct)).toEqual([550 / 858, 308 / 858]);
    expect(plana(r)?.partidos.reduce((s, p) => s + p.pct, 0)).toBeCloseTo(1);
  });

  it("con participación en todos los miembros sigue dividiendo por los válidos", () => {
    const r = agregar([con("A", 50, 28, 100), con("B", 500, 280, 900)], OPTS);
    expect(plana(r)?.partidos[0]?.pct).toBe(550 / 1000);
  });

  it("el re-reparto de distrito único tampoco calcula la barrera sobre válidos parciales", () => {
    // Y tiene el 2,8 % de los votos: fuera con la barrera del 3 %. Sobre los 78 válidos
    // de A «tendría» un 37 %, entraría en el reparto y, con 40 escaños, sacaría uno.
    const miembros = [
      { ...con("A", 50, 28, 78), escanos_circunscripcion: 20 },
      { ...con("B", 950, 1, null), escanos_circunscripcion: 20 },
    ];
    // El distrito único es una operación del escenario sobre el agregado (fase 5, P7c).
    const r = operacionDistritoUnico().sobreAgregado(agregar(miembros, OPTS)!, miembros, { conjunto: true });
    expect(plana(r)?.partidos.find((p) => p.sigla === "Y")?.escanos).toBe(0);
  });
});

describe("repartirEdicion — miembros de signo opuesto que se cancelan", () => {
  const suma = { modo: "suma" } as const;
  const media = { modo: "media_ponderada", peso: "poblacion" } as const;

  it("un saldo casi nulo no se reescala: el cambio se reparte sumando", () => {
    // +5 y −5,1 suman −0,1. Escalar a 2 sería k = −20: −100 y +102.
    const r = repartirEdicion({
      miembros: [{ codigo: "a", valor: 5 }, { codigo: "b", valor: -5.1 }],
      regla: suma, valorNuevo: 2, valorActual: -0.1,
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.escrituras[0]!.valor).toBeCloseTo(6.05);
    expect(r.escrituras[1]!.valor).toBeCloseTo(-4.05);
    expect(r.escrituras.reduce((s, e) => s + e.valor, 0)).toBeCloseTo(2);
  });

  it("tampoco se escala cuando el factor volvería del revés a cada miembro", () => {
    const r = repartirEdicion({
      miembros: [{ codigo: "a", valor: -20 }, { codigo: "b", valor: 30 }],
      regla: suma, valorNuevo: -10, valorActual: 10,
    });
    expect(r).toEqual({ ok: true, escrituras: [{ codigo: "a", valor: -30 }, { codigo: "b", valor: 20 }] });
  });

  it("en media ponderada cada miembro se desplaza lo mismo que la media", () => {
    // Pesos 1 y 1: media = −0,05. Subirla a 1 es sumar 1,05 a cada uno.
    const r = repartirEdicion({
      miembros: [{ codigo: "a", valor: 5 }, { codigo: "b", valor: -5.1 }],
      regla: media, valorNuevo: 1, valorActual: -0.05,
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.escrituras[0]!.valor).toBeCloseTo(6.05);
    expect(r.escrituras[1]!.valor).toBeCloseTo(-4.05);
  });

  it("con todos los miembros del mismo signo se sigue escalando, también a negativo", () => {
    const r = repartirEdicion({
      miembros: [{ codigo: "a", valor: 1 }, { codigo: "b", valor: 3 }],
      regla: suma, valorNuevo: -8, valorActual: 4,
    });
    expect(r).toEqual({ ok: true, escrituras: [{ codigo: "a", valor: -2 }, { codigo: "b", valor: -6 }] });
  });
});

describe("buildHierarchy — un hijo con dos aristas de padre", () => {
  const h = buildHierarchy({
    niveles: NIVELES,
    edges: [
      { hijoCodigo: "08", hijoNivel: "provincia", padreCodigo: "09", padreNivel: "ccaa" },
      { hijoCodigo: "17", hijoNivel: "provincia", padreCodigo: "09", padreNivel: "ccaa" },
      { hijoCodigo: "17", hijoNivel: "provincia", padreCodigo: "16", padreNivel: "ccaa" },
      { hijoCodigo: "01", hijoNivel: "provincia", padreCodigo: "16", padreNivel: "ccaa" },
      // La misma arista repetida tampoco duplica al hijo.
      { hijoCodigo: "01", hijoNivel: "provincia", padreCodigo: "16", padreNivel: "ccaa" },
    ],
  });

  it("childrenOf lista al hijo solo bajo el padre que devuelve parentOf", () => {
    const padre = h.parentOf("17", "provincia")!;
    const otro = padre === "09" ? "16" : "09";
    expect(h.childrenOf(padre, "ccaa")).toContain("17");
    expect(h.childrenOf(otro, "ccaa")).not.toContain("17");
    expect(h.childrenOf("16", "ccaa").filter((c) => c === "01")).toHaveLength(1);
  });

  it("agregarJerarquico no lo cuenta dos veces", () => {
    const datos = new Map<string, ResultadoAmbito>(
      ["08", "17", "01"].map((c) => [c, unidad(c, conColumnas({ indicadores: { poblacion: 100 } }))]),
    );
    const lookup: ResultadoLookup = (_nivel, codigo) => datos.get(codigo);
    const total = ["09", "16"]
      .map((c) => agregarJerarquico(c, "ccaa", h, lookup, { nombre: c }))
      .reduce((s, r) => s + (columnas(r)?.indicadores?.poblacion ?? 0), 0);
    expect(total).toBe(300);
  });
});

describe("conAgregadoDeFondo — la fila sobre su agregado, como las columnas de antes (D6c)", () => {
  const DEL_AGREGADO = reconstruido({ nivelOrigen: null, nHijos: 2, nHijosTotal: 3 });
  const agg = conColumnas({
    id: 0, clave: "agg", nombre: "agg",
    indicadores: { x: 1, y: 2, z: 3 },
    indicadoresProcedencia: { x: DEL_AGREGADO, y: DEL_AGREGADO, z: DEL_AGREGADO },
    indicadoresFuente: { x: "fa" },
  }) as Fila;
  const ccaa = conColumnas({
    id: 1, clave: "c", nombre: "c",
    indicadores: { w: 10, y: 20 },
    indicadoresProcedencia: { y: OBSERVADO, w: OBSERVADO, z: bloqueado({ fuente: null }) },
    indicadoresFuente: { y: "fi" },
  }) as Fila;
  // Lo que hacía el Inspector con las columnas planas (antes de D6c).
  const antes = columnas(agg), propio = columnas(ccaa);
  const esperado = {
    indicadores: { ...antes.indicadores, ...propio.indicadores },
    indicadoresProcedencia: { ...antes.indicadoresProcedencia, ...propio.indicadoresProcedencia },
    indicadoresFuente: propio.indicadoresFuente,
  };

  it("el valor y el origen propios pisan a los del agregado; la fuente es la propia", () => {
    expect(columnas(conAgregadoDeFondo(ccaa, agg))).toEqual(esperado);
  });

  it("los valores, primero los del agregado en su orden y luego los propios que no tenga", () => {
    const cols = columnas(conAgregadoDeFondo(ccaa, agg));
    expect(Object.keys(cols.indicadores!)).toEqual(["x", "y", "z", "w"]);
    expect(Object.keys(cols.indicadores!)).toEqual(Object.keys(esperado.indicadores));
  });
});
