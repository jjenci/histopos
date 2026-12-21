/**
 * `agregar()` partido (generalización, fase 2, E8). El núcleo agrega las columnas generales de la
 * fila (`agregarValores`, `lib/core/agregado.ts`) y cada dominio encendido su bloque
 * (`Dominio.agregar`, en el catálogo como `agregadores()`); `agregar()` (`lib/core/ambito.ts`)
 * compone las dos cosas.
 *
 * - Paridad: con el registro de este build, el agregado es su identidad más el bloque electoral
 *   más las columnas generales, cada parte la de su agregador.
 * - Con el electoral apagado, el agregado de unos resultados electorales no lleva ningún campo
 *   electoral, y los indicadores salen agregados igual (suma, media ponderada, cobertura, fuente,
 *   licencia, fórmulas).
 * - Con el electoral encendido, unas filas sin bloque electoral dan un agregado sin él.
 * - El agregado no lleva opciones de ningún dominio: dice si es un conjunto (`conjunto`) y cada
 *   dominio decide qué cambia (el electoral, los escaños en juego). El re-reparto es una operación
 *   del escenario aparte (fase 5, P7c).
 */
import { afterEach, describe, expect, expectTypeOf, it } from "vitest";
import { agregarValores, type CoberturaAgregado, type OpcionesAgregado } from "@/lib/core/agregado";
import { agregar, agregarPorPadre } from "@/lib/core/ambito";
import { buildHierarchy } from "@/lib/core/hierarchy";
import { agregarEnSusPadres } from "@/lib/core/padres";
import type { Fila } from "@/lib/core/fila";
import { claveOperando, evaluarFormula, type Formula, type OperandoDato } from "@/lib/core/formula";
import { FUENTE_MIXTA } from "@/lib/core/fuentes";
import type { FlagsLicencia } from "@/lib/core/licencias";
import { crearCatalogo, instalarCatalogo } from "@/lib/core/medida";
import { MEDIDAS_NUCLEO } from "@/lib/core/medidasNucleo";
import { agregarElectoral } from "@/lib/dominios/electoral/agregar";
import { esResultado, type ResultadoAmbito } from "@/lib/dominios/electoral/tipos";
import { crearRegistro, REGISTRO, TODOS } from "@/lib/dominios/registro";
import { columnas, conColumnas } from "@/lib/__tests__/_columnas";
import { plana } from "@/lib/__tests__/_bloque";

afterEach(() => {
  instalarCatalogo(REGISTRO.catalogo);
});

const apagarElectoral = () => instalarCatalogo(crearRegistro(TODOS, new Set(["electoral"])).catalogo);

/** Los campos que el bloque electoral pone en una fila. */
const CAMPOS_ELECTORALES = [
  "ganador",
  "partidos",
  "participacion",
  "escanos_circunscripcion",
  "procedencia",
  "votos_no_aditivos",
  "votos_sin_sumar",
] as const;

const sinCamposElectorales = (f: Fila) => {
  for (const campo of CAMPOS_ELECTORALES) expect(f, campo).not.toHaveProperty(campo);
  expect(esResultado(f)).toBe(false);
};

/** Una provincia con resultado electoral e indicadores (`renta` se pondera por `poblacion`). */
function prov(
  codigo: string,
  capacidad: number,
  partidos: Array<[sigla: string, votos: number, escanos: number]>,
  indicadores: { poblacion: number; renta: number },
  fuente: string,
): ResultadoAmbito {
  const ps = partidos.map(([sigla, votos, escanos]) => ({ sigla, color: "#123456", votos, pct: 0, escanos }));
  const validos = ps.reduce((s, p) => s + p.votos, 0);
  return conColumnas({
    id: Number(codigo),
    clave: codigo,
    nombre: codigo,
    ganador: ps[0] ?? null,
    partidos: ps,
    participacion: { censo: validos * 2, votantes: validos + 10, validos, blancos: 6, nulos: 4, pct: 0.5 },
    escanos_circunscripcion: capacidad,
    indicadores,
    indicadoresFuente: { poblacion: fuente, renta: fuente },
  });
}

// 08: capacidad 4, asignados 3; 17: capacidad 2, asignados 2.
const A = prov("08", 4, [["X", 60, 2], ["Y", 40, 1]], { poblacion: 100, renta: 10 }, "ine");
const B = prov("17", 2, [["Y", 90, 2], ["X", 60, 0]], { poblacion: 300, renta: 20 }, "eurostat");
const OPTS: OpcionesAgregado = { id: -2, clave: "AGG:ccaa:09", nombre: "Cataluña", nivelMiembros: "provincia", nMiembrosTotal: 4 };

/** Lo que el agregado de A y B debe llevar en sus columnas generales, con o sin electoral. */
function compruebaValores(agg: Fila) {
  expect(columnas(agg).indicadores).toEqual({ poblacion: 400, renta: 17.5 }); // (100·10 + 300·20) / 400
  expect(columnas(agg).indicadoresFuente).toEqual({ poblacion: FUENTE_MIXTA, renta: FUENTE_MIXTA });
  for (const cod of ["poblacion", "renta"]) {
    expect(columnas(agg).indicadoresProcedencia?.[cod], cod).toMatchObject({
      tipo: "reconstruido", nivelOrigen: "provincia", nHijos: 2, nHijosTotal: 4,
    });
  }
}

describe("agregar() compone el núcleo y los dominios", () => {
  it("paridad: identidad + bloque electoral + columnas generales, cada parte la de su agregador", () => {
    const agg = agregar([A, B], OPTS)!;
    expect(agg).toEqual({
      id: -2,
      clave: "AGG:ccaa:09",
      nombre: "Cataluña",
      ...agregarElectoral([A, B], OPTS),
      ...agregarValores([A, B], OPTS),
    });
    // El bloque: votos y escaños por sigla, % sobre los válidos, participación sumada,
    // escaños de la circunscripción por capacidad (el defecto) y procedencia.
    expect(plana(agg).partidos.map((p) => [p.sigla, p.votos, p.escanos, p.pct])).toEqual([
      ["Y", 130, 3, 130 / 250],
      ["X", 120, 2, 120 / 250],
    ]);
    expect(plana(agg).ganador?.sigla).toBe("Y");
    expect(plana(agg).participacion).toMatchObject({ validos: 250, votantes: 270, censo: 500 });
    expect(plana(agg).escanos_circunscripcion).toBe(6);
    expect(plana(agg).procedencia).toMatchObject({ tipo: "reconstruido", nHijos: 2, nHijosTotal: 4 });
    compruebaValores(agg);
  });

  it("el catálogo trae el agregador electoral solo con el dominio encendido", () => {
    expect(REGISTRO.catalogo.agregadores()).toEqual([agregarElectoral]);
    expect(crearRegistro(TODOS, new Set(["electoral"])).catalogo.agregadores()).toEqual([]);
    expect(crearCatalogo(MEDIDAS_NUCLEO).agregadores()).toEqual([]);
  });

  it("las columnas generales no traen nada electoral", () => {
    const valores = agregarValores([A, B], OPTS);
    // Fase 4 (D6c): todo en las celdas (`valores`); en ellas, valor, origen y fuente.
    expect(Object.keys(valores)).toEqual(["valores"]);
    expect(Object.keys(columnas(valores)).sort()).toEqual(["indicadores", "indicadoresFuente", "indicadoresProcedencia"]);
    compruebaValores({ id: 0, clave: "", nombre: "", ...valores });
  });
});

describe("con el dominio electoral apagado", () => {
  it("el agregado de resultados electorales no lleva campos electorales y agrega bien los indicadores", () => {
    apagarElectoral();
    const agg = agregar([A, B], OPTS)!;
    sinCamposElectorales(agg);
    expect(agg).toEqual({ id: -2, clave: "AGG:ccaa:09", nombre: "Cataluña", ...agregarValores([A, B], OPTS) });
    compruebaValores(agg);
  });

  it("lo mismo por los padres (CCAA, subregiones…): agregarEnSusPadres y agregarPorPadre", () => {
    apagarElectoral();
    // Las provincias de Cataluña, de las aristas (fase 3, C5b: sin `Comunidad.provincias`).
    const h = buildHierarchy({
      niveles: [
        { key: "ccaa", depth: 0, entityType: "ca", labelSing: "CCAA", labelPlur: "CCAA" },
        { key: "provincia", depth: 1, entityType: "provincia", labelSing: "Prov", labelPlur: "Provs" },
      ],
      edges: ["08", "17", "25", "43"].map((p) => ({ hijoCodigo: p, hijoNivel: "provincia", padreCodigo: "09", padreNivel: "ccaa" })),
    });
    const ca = agregarEnSusPadres([A, B], h, { nivelPadre: "ccaa", nombreDe: () => "Cataluña" }).get("09")!;
    sinCamposElectorales(ca);
    compruebaValores(ca);
    const porPadre = agregarPorPadre([A, B], { nivelHijos: "pais", nivelPadre: "subregion", padreDe: () => "155" });
    const subregion = porPadre.get("AGG:subregion:155")!;
    sinCamposElectorales(subregion);
    expect(columnas(subregion).indicadores).toEqual({ poblacion: 400, renta: 17.5 });
  });

  it("obedece la licencia: lo no derivable se omite y su procedencia dice por qué", () => {
    apagarElectoral();
    const noDerivable: FlagsLicencia = {
      redistribuible: true, derivable: false, comercial: true, copyleft: false, clasificacion: "evidencia",
    };
    const agg = agregar([conColumnas({ ...A, licencias: { renta: noDerivable } }), B], OPTS)!;
    sinCamposElectorales(agg);
    expect(columnas(agg).indicadores).toEqual({ poblacion: 400 });
    expect(columnas(agg).indicadoresProcedencia?.renta).toMatchObject({ tipo: "bloqueado", motivo: "licencia" });
    expect(columnas(agg).licencias?.renta).toEqual(noDerivable);
  });

  it("una fórmula sobre el agregado se recompone con los miembros que traen todos sus operandos", () => {
    apagarElectoral();
    const pib: OperandoDato = { tipo: "dato", codigo: "pib" };
    const pob: OperandoDato = { tipo: "dato", codigo: "poblacion" };
    const pibPc: Formula = { id: "f", nombre: "", raiz: { tipo: "op", op: "cociente", a: pib, b: pob } };
    const fila = (codigo: string, indicadores: Record<string, number>): Fila => (conColumnas({ id: 1, clave: codigo, nombre: codigo, indicadores }));
    const g = agregar(
      [fila("A", { [claveOperando(pib)]: 100, [claveOperando(pob)]: 10 }), fila("B", { [claveOperando(pob)]: 10 })],
      OPTS,
    )!;
    sinCamposElectorales(g);
    expect(columnas(g).indicadores?.[claveOperando(pob)]).toBe(20);
    // Solo A trae los dos operandos: 100 / 10, no 100 / 20.
    expect(evaluarFormula(g, pibPc)).toBe(10);
  });
});

describe("con el dominio electoral encendido", () => {
  it("unas filas sin bloque electoral dan un agregado sin él", () => {
    const pais = (codigo: string, poblacion: number, renta: number): Fila => (conColumnas({
      id: 1, clave: codigo, nombre: codigo, indicadores: { poblacion, renta },
    }));
    const agg = agregar([pais("FRA", 100, 10), pais("DEU", 300, 20)], { id: -2, clave: "AGG:subregion:155", nombre: "Europa occidental" })!;
    sinCamposElectorales(agg);
    expect(columnas(agg).indicadores).toEqual({ poblacion: 400, renta: 17.5 });
  });

  it("en una mezcla, el bloque sale de los miembros con resultado y su cobertura cuenta todos", () => {
    const sinBloque: Fila = conColumnas({ id: 9, clave: "99", nombre: "99", indicadores: { poblacion: 50, renta: 30 } });
    const agg = agregar<Fila>([A, sinBloque], { ...OPTS, nMiembrosTotal: undefined })!;
    expect(esResultado(agg)).toBe(true);
    if (!esResultado(agg)) return;
    expect(plana(agg).partidos.map((p) => [p.sigla, p.votos])).toEqual([["X", 60], ["Y", 40]]);
    expect(plana(agg).procedencia).toMatchObject({ nHijos: 1, nHijosTotal: 2 });
    expect(columnas(agg).indicadores?.poblacion).toBe(150);
  });

  it("los escaños de la circunscripción: la capacidad de una unidad y los repartidos de un conjunto", () => {
    expect(plana(agregar([A, B], OPTS)!).escanos_circunscripcion).toBe(6); // capacidad: 4 + 2
    expect(plana(agregar([A, B], { ...OPTS })!).escanos_circunscripcion).toBe(6);
    expect(plana(agregar([A, B], { ...OPTS, conjunto: true })!).escanos_circunscripcion).toBe(5); // 3 + 2
  });

  it("los tipos: ninguna opción de un dominio (fase 5, P7c), el agregado se tipa como sus miembros", () => {
    expectTypeOf<OpcionesAgregado>().toHaveProperty("conjunto");
    expectTypeOf<OpcionesAgregado>().not.toHaveProperty("escanosCirc");
    expectTypeOf<OpcionesAgregado>().not.toHaveProperty("reparto");
    expectTypeOf<CoberturaAgregado>().not.toHaveProperty("conjunto");
    expectTypeOf(agregar([A, B], OPTS)).toEqualTypeOf<ResultadoAmbito | null>();
    expectTypeOf(agregar<Fila>([A, B], OPTS)).toEqualTypeOf<Fila | null>();
  });
});
