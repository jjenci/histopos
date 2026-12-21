// @vitest-environment node
//
// EL PROVEEDOR ELECTORAL de `/api/datos` (fase 5, P2), con la BD doblada en `servidor/sql.ts`: un
// catálogo, dos jurisdicciones sintéticas (una de ellas con voto limitado) y sus elecciones. Lo que fija:
//   · las medidas son las del catálogo con lectura (ni una más): `sirve`, `regla` y `peso` salen de la BD;
//   · las elecciones como periodos (frecuencia diaria, una edición por fuente, los niveles de cada una,
//     los escaños solo en los de sus circunscripciones, una fecha compartida solo con la jurisdicción);
//   · la lectura en lote: el desglose por partido, el partido fijado, las derivadas en 0–100 como el
//     cociente exacto de su numerador entre su peso del catálogo;
//   · los errores: un eje que la medida no tiene (400), una jurisdicción que no existe (404);
//   · las mesas: solo bajo una entidad que las tiene.
// Sin ningún id de jurisdicción, sigla ni nivel de verdad: todo es de este doble.

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CatalogoBd, EleccionBd, FilaParticipacion, FilaResultado, Lote } from "../servidor/sql";

const dobles = vi.hoisted(() => ({
  catalogo: null as unknown as CatalogoBd,
  elecciones: [] as EleccionBd[],
  resultado: [] as (FilaResultado & { eleccion: string })[],
  participacion: [] as (FilaParticipacion & { eleccion: string })[],
  llamadas: [] as { tipo: string; lote: Lote; o?: unknown }[],
  mesas: new Map<number, number[]>(),
}));

vi.mock("@/lib/dominios/electoral/servidor/sql", () => ({
  leerCatalogo: async () => dobles.catalogo,
  leerElecciones: async () => dobles.elecciones,
  leerJurisdicciones: async () => ["J-A", "J-B", "J-SIN"],
  leerResultado: async (l: Lote, o: { porPartido: boolean; porCandidatura: boolean; partido: number | null }) => {
    dobles.llamadas.push({ tipo: "resultado", lote: l, o });
    const filas = dobles.resultado.filter((f) => f.eleccion === l.eleccion && l.entidades.includes(f.entidad)
      && (o.partido === null || f.partido === o.partido));
    const grupos = new Map<string, FilaResultado>();
    for (const f of filas) {
      const k = `${f.entidad} ${o.porPartido ? f.partido : ""}`;
      const g = grupos.get(k) ?? { entidad: f.entidad, partido: o.porPartido ? f.partido : null, candidatura: null, votos: 0, escanos: null };
      g.votos = (g.votos ?? 0) + (f.votos ?? 0);
      if (f.escanos !== null) g.escanos = (g.escanos ?? 0) + f.escanos;
      grupos.set(k, g);
    }
    return [...grupos.values()];
  },
  leerParticipacion: async (l: Lote) => {
    dobles.llamadas.push({ tipo: "participacion", lote: l });
    return dobles.participacion.filter((f) => f.eleccion === l.eleccion && l.entidades.includes(f.entidad));
  },
  leerMagnitud: async (l: Lote) => (l.eleccion === "a-1" ? l.entidades.filter((e) => e < 10).map((entidad) => ({ entidad, escanos: 3 })) : []),
  leerMesasDe: async (ambito: number) => dobles.mesas.get(ambito) ?? [],
  // El nivel de una entidad en este doble: < 10 circunscripción, < 100 municipio, el resto mesa.
  entidadesDelNivel: async (entidades: readonly number[], nivel: string) =>
    new Set(entidades.filter((e) => (e < 10 ? "nv_circ" : e < 100 ? "nv_muni" : "nv_mesa") === nivel)),
}));

import { olvidarDatos } from "@/lib/datos/memoria";
import type { MedidaDeProveedor } from "@/lib/datos/proveedores";
import { olvidarProveedorElectoral, proveedorElectoral as p } from "../servidor/proveedor";

const CIRC = "nv_circ";
const MUNI = "nv_muni";
const MESA = "nv_mesa";
const libre = { redistribuible: true, derivable: true, comercial: true, copyleft: false, clasificacion: "manual" as const };

function eleccion(id: string, fecha: string, jurisdiccion: string, sourceId: string | null): EleccionBd {
  return {
    id, fecha, jurisdiccion, vueltas: 1, sourceId, fuenteProveedor: sourceId ? "Proveedor" : null,
    fuenteNombre: sourceId ? `Fuente ${sourceId}` : null, ...libre,
    niveles: [
      { nivel: CIRC, tier: 1, esCircunscripcion: true },
      { nivel: MUNI, tier: 1, esCircunscripcion: false },
      { nivel: MESA, tier: 1, esCircunscripcion: false },
    ],
    maxPartidos: 3, maxCandidaturas: 4,
  };
}

const medida = (indicador: string, dimensiones?: Record<string, string>, desglose?: string[]): MedidaDeProveedor => ({
  pedida: { indicador, ...(dimensiones ? { dimensiones } : {}), ...(desglose ? { desglose } : {}) },
  indicador,
  dimensiones,
});

beforeEach(async () => {
  olvidarDatos();
  olvidarProveedorElectoral();
  dobles.llamadas = [];
  const suma = { agregacion: "suma" as const, peso_indicador: null, peso_dimensiones: null, peso_hereda: null };
  const herencia = ["jurisdiccion", "vuelta", "tier"];
  dobles.catalogo = {
    medidas: [
      { codigo: "votos", unidad: "votos", ...suma, ejes: ["jurisdiccion", "vuelta", "tier", "partido", "candidatura"] },
      { codigo: "escanos", unidad: "escaños", ...suma, ejes: ["jurisdiccion", "vuelta", "tier", "partido", "candidatura"] },
      { codigo: "escanos_en_juego", unidad: "escaños", ...suma, ejes: herencia },
      { codigo: "censo_electoral", unidad: "electores", ...suma, ejes: herencia },
      { codigo: "votantes", unidad: "votantes", ...suma, ejes: herencia },
      { codigo: "votos_validos", unidad: "votos", ...suma, ejes: herencia },
      { codigo: "participacion", unidad: "%", agregacion: "media_ponderada", peso_indicador: "censo_electoral", peso_dimensiones: {}, peso_hereda: herencia, ejes: herencia },
      { codigo: "pct_votos", unidad: "%", agregacion: "media_ponderada", peso_indicador: "votos_validos", peso_dimensiones: {}, peso_hereda: herencia, ejes: ["jurisdiccion", "vuelta", "tier", "partido", "candidatura"] },
      // Del catálogo pero sin lectura en el módulo: no se sirve.
      { codigo: "medida_sin_lectura", unidad: null, ...suma, ejes: herencia },
    ],
    reglas: [
      { indicador: "votos", cuando: { jurisdiccion: "J-B" }, agregacion: "no_agregable", peso_indicador: null, peso_dimensiones: null, peso_hereda: null },
    ],
    abiertos: ["candidatura", "partido"],
  };
  dobles.elecciones = [
    eleccion("a-1", "2020-01-05", "J-A", "fuente_a"),
    eleccion("a-2", "2024-03-10", "J-A", "fuente_a"),
    // El mismo día que a-2, de otra jurisdicción.
    eleccion("b-1", "2024-03-10", "J-B", "fuente_b"),
  ];
  // Entidades: 1 y 2 circunscripciones; 11 un municipio.
  dobles.resultado = [
    { eleccion: "a-1", entidad: 1, partido: 7, candidatura: 70, votos: 30, escanos: 2 },
    { eleccion: "a-1", entidad: 1, partido: 8, candidatura: 80, votos: 10, escanos: 1 },
    { eleccion: "a-1", entidad: 1, partido: 8, candidatura: 81, votos: 5, escanos: 0 },
    { eleccion: "a-1", entidad: 2, partido: 7, candidatura: 70, votos: 1, escanos: 0 },
    { eleccion: "a-1", entidad: 11, partido: 7, candidatura: 70, votos: 4, escanos: null },
  ];
  dobles.participacion = [
    { eleccion: "a-1", entidad: 1, censo: 90, votantes: 47, votos_validos: 46, votos_blancos: 1, votos_nulos: 1 },
    { eleccion: "a-1", entidad: 2, censo: 3, votantes: 1, votos_validos: 1, votos_blancos: 0, votos_nulos: 0 },
    { eleccion: "a-1", entidad: 11, censo: 0, votantes: 0, votos_validos: 0, votos_blancos: 0, votos_nulos: 0 },
  ];
  dobles.mesas = new Map([[11, [101, 102]]]);
  await p.preparar!();
});

async function leer(m: MedidaDeProveedor, nivel: string, entidades: number[], periodos = ["2020-01-05"], sourceId = "fuente_a") {
  const out: { entidad: number; periodo: string; valor: number; dimensiones?: Record<string, string> }[] = [];
  await p.leer({ medida: m, nivel, sourceId, frecuencia: "diaria", periodos, entidades }, (c) => out.push(c));
  return out;
}

describe("proveedor electoral · las medidas son las del catálogo", () => {
  it("sirve las del catálogo con lectura; con nivel, solo los de las circunscripciones (desde donde se reconstruye)", async () => {
    expect(p.sirve("votos")).toBe(true);
    // `preparar` solo lee el catálogo; los niveles los dice después de leer las elecciones (`periodos`).
    expect(p.sirve("votos", CIRC)).toBe(false);
    await p.periodos({ medida: medida("votos"), niveles: [CIRC], camino: [] });
    expect(p.sirve("pct_votos")).toBe(true);
    expect(p.sirve("medida_sin_lectura")).toBe(false);
    expect(p.sirve("poblacion")).toBe(false);
    expect(p.sirve("votos", CIRC)).toBe(true);
    expect(p.sirve("votos", MUNI)).toBe(false);
  });

  it("sin catálogo (antes de la 180), no reclama ninguna", async () => {
    olvidarDatos();
    olvidarProveedorElectoral();
    expect(p.sirve("votos")).toBe(false);
    dobles.catalogo = { medidas: [], reglas: [], abiertos: [] };
    await p.preparar!();
    expect(p.sirve("votos")).toBe(false);
  });

  it("la regla y el peso salen de la BD: la media ponderada hereda jurisdicción, vuelta y tier; la regla por expresión gana", () => {
    expect(p.regla("votos", undefined)).toEqual({ modo: "suma" });
    expect(p.regla("votos", { jurisdiccion: "J-A" })).toEqual({ modo: "suma" });
    expect(p.regla("votos", { jurisdiccion: "J-B", partido: "7" })).toEqual({ modo: "no_agregable" });
    expect(p.regla("participacion", { jurisdiccion: "J-A", tier: "1" }))
      .toEqual({ modo: "media_ponderada", peso: "censo_electoral", pesoDim: { jurisdiccion: "J-A", tier: "1" } });
    expect(p.peso(medida("pct_votos", { jurisdiccion: "J-A", partido: "7" })))
      .toEqual({ pedida: { indicador: "votos_validos", dimensiones: { jurisdiccion: "J-A" } }, indicador: "votos_validos", dimensiones: { jurisdiccion: "J-A" } });
    expect(p.peso(medida("votos"))).toBeNull();
  });

  it("se abren los ejes abiertos que la medida tiene", () => {
    expect(p.desglosables("votos")).toEqual(["partido", "candidatura"]);
    expect(p.desglosables("censo_electoral")).toEqual([]);
  });
});

describe("proveedor electoral · las elecciones como periodos", () => {
  it("una edición por fuente, un periodo por elección y nivel; una fecha de dos jurisdicciones solo con la jurisdicción", async () => {
    const d = await p.periodos({ medida: medida("votos"), niveles: [CIRC, MUNI], camino: [] });
    expect(d.frecuencia).toBe("diaria");
    expect(d.valoresPorCelda).toBeUndefined();
    expect(d.ediciones.map((e) => [e.sourceId, e.nombre, e.flags.redistribuible])).toEqual([["fuente_a", "Fuente fuente_a", true]]);
    // La atribución de la edición (P6c): «proveedor · nombre», como la de `/api/procedencia?kind=electoral`.
    expect(d.ediciones[0]!.atribucion).toBe("Proveedor · Fuente fuente_a");
    expect(d.ediciones[0]!.periodos).toEqual([
      { nivel: CIRC, periodo: "2020-01-05", fecha: "2020-01-05" },
      { nivel: MUNI, periodo: "2020-01-05", fecha: "2020-01-05" },
    ]);
    const conJ = await p.periodos({ medida: medida("votos", { jurisdiccion: "J-A" }), niveles: [CIRC], camino: [] });
    expect(conJ.ediciones[0]!.periodos.map((x) => x.periodo)).toEqual(["2020-01-05", "2024-03-10"]);
    const b = await p.periodos({ medida: medida("votos", { jurisdiccion: "J-B" }), niveles: [CIRC], camino: [] });
    expect(b.ediciones.map((e) => e.sourceId)).toEqual(["fuente_b"]);
  });

  it("los escaños, solo en los niveles de las circunscripciones; con desglose, cuántos valores por celda", async () => {
    const d = await p.periodos({ medida: medida("escanos", undefined, ["partido"]), niveles: [CIRC, MUNI], camino: [] });
    expect(d.ediciones[0]!.periodos.map((x) => x.nivel)).toEqual([CIRC]);
    expect(d.valoresPorCelda).toBe(3);
    const c = await p.periodos({ medida: medida("votos", undefined, ["candidatura"]), niveles: [MUNI], camino: [] });
    expect(c.valoresPorCelda).toBe(4);
  });

  it("una vuelta o un tier que no tiene ninguna elección: sin periodos", async () => {
    const d = await p.periodos({ medida: medida("votos", { vuelta: "2" }), niveles: [CIRC], camino: [] });
    expect(d.ediciones).toEqual([]);
  });

  it("errores: un eje que la medida no tiene (400), un valor mal formado (400), una jurisdicción que no existe (404)", async () => {
    await expect(p.periodos({ medida: medida("censo_electoral", { partido: "7" }), niveles: [CIRC], camino: [] }))
      .rejects.toMatchObject({ estado: 400 });
    await expect(p.periodos({ medida: medida("votos", { vuelta: "primera" }), niveles: [CIRC], camino: [] }))
      .rejects.toMatchObject({ estado: 400 });
    await expect(p.periodos({ medida: medida("votos", { jurisdiccion: "NO-EXISTE" }), niveles: [CIRC], camino: [] }))
      .rejects.toMatchObject({ estado: 404, cuerpo: { error: "not_found" } });
  });
});

describe("proveedor electoral · la lectura en lote", () => {
  it("los votos por partido (el canónico), el total sin desglose y un partido fijado", async () => {
    expect(await leer(medida("votos", undefined, ["partido"]), CIRC, [1, 2])).toEqual([
      { entidad: 1, periodo: "2020-01-05", valor: 30, dimensiones: { partido: "7" } },
      { entidad: 1, periodo: "2020-01-05", valor: 15, dimensiones: { partido: "8" } },
      { entidad: 2, periodo: "2020-01-05", valor: 1, dimensiones: { partido: "7" } },
    ]);
    expect(await leer(medida("votos"), CIRC, [1, 2])).toEqual([
      { entidad: 1, periodo: "2020-01-05", valor: 45 },
      { entidad: 2, periodo: "2020-01-05", valor: 1 },
    ]);
    expect(await leer(medida("votos", { partido: "8" }), CIRC, [1, 2])).toEqual([{ entidad: 1, periodo: "2020-01-05", valor: 15 }]);
    // Los escaños, donde los hay (un municipio no tiene).
    expect(await leer(medida("escanos", undefined, ["partido"]), MUNI, [11])).toEqual([]);
    expect(await leer(medida("escanos_en_juego"), CIRC, [1, 2])).toEqual([
      { entidad: 1, periodo: "2020-01-05", valor: 3 },
      { entidad: 2, periodo: "2020-01-05", valor: 3 },
    ]);
  });

  it("las derivadas, en tanto por ciento: el cociente exacto de su numerador entre su peso del catálogo (sin peso cero)", async () => {
    expect(await leer(medida("participacion"), CIRC, [1, 2])).toEqual([
      { entidad: 1, periodo: "2020-01-05", valor: (100 * 47) / 90 },
      { entidad: 2, periodo: "2020-01-05", valor: (100 * 1) / 3 },
    ]);
    expect(await leer(medida("participacion"), MUNI, [11])).toEqual([]);
    expect(await leer(medida("pct_votos", undefined, ["partido"]), CIRC, [1])).toEqual([
      { entidad: 1, periodo: "2020-01-05", valor: (100 * 30) / 46, dimensiones: { partido: "7" } },
      { entidad: 1, periodo: "2020-01-05", valor: (100 * 15) / 46, dimensiones: { partido: "8" } },
    ]);
  });

  it("solo las entidades del nivel del lote: el ámbito (una circunscripción) que el núcleo añade a los municipios no sale", async () => {
    expect(await leer(medida("votos"), MUNI, [1, 11])).toEqual([{ entidad: 11, periodo: "2020-01-05", valor: 4 }]);
  });

  it("una llamada a cada función de la BD por elección y lote, aunque se lean varias medidas", async () => {
    await leer(medida("censo_electoral"), CIRC, [1, 2]);
    await leer(medida("votantes"), CIRC, [1, 2]);
    await leer(medida("participacion"), CIRC, [1, 2]);
    await leer(medida("votos", undefined, ["partido"]), CIRC, [1, 2]);
    await leer(medida("escanos", undefined, ["partido"]), CIRC, [1, 2]);
    expect(dobles.llamadas.map((l) => l.tipo).sort()).toEqual(["participacion", "resultado"]);
  });

  it("un periodo de otra edición o sin elección no lee nada", async () => {
    expect(await leer(medida("votos"), CIRC, [1], ["2020-01-05"], "fuente_b")).toEqual([]);
    expect(await leer(medida("votos"), CIRC, [1], ["1999-01-01"])).toEqual([]);
  });
});

describe("proveedor electoral · las mesas, fuera de la cartografía", () => {
  it("las de una entidad que las tiene; bajo otra, o en un nivel de circunscripción, no se sirven", async () => {
    expect(await p.entidadesFueraDeCartografia!(MESA, 11)).toEqual([101, 102]);
    expect(await p.entidadesFueraDeCartografia!(MESA, 1)).toBeNull();
    expect(await p.entidadesFueraDeCartografia!(CIRC, 11)).toBeNull();
    expect(await p.entidadesFueraDeCartografia!("nivel_de_nadie", 11)).toBeNull();
  });
});
