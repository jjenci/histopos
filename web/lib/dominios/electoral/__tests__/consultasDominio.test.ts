import { afterAll, afterEach, beforeAll, describe, it, expect } from "vitest";
import { consultaAplicable, kindsAplicablesEn } from "@/lib/core/dominioActivo";
import { catalogo, instalarCatalogo, medidaPorDefecto, type DescriptorMedida } from "@/lib/core/medida";
import { metricasDeConsulta } from "@/lib/query/evaluateQuery";
import { plantillasDeConsulta, type PlantillaConsulta } from "@/lib/query/queryTemplates";
import { plantillasElectorales } from "@/lib/dominios/electoral/plantillas";
import { consultaDefectoDe, vaciarCatalogoElectoral } from "@/lib/dominios/electoral/catalogo";
import { registrarCatalogoConPlantillas } from "./_catalogoElectoral";
import { INTERFACES, INTERFAZ, crearInterfaz } from "@/lib/dominios/interfaz";
import { crearRegistro, REGISTRO, TODOS } from "@/lib/dominios/registro";
import type { CtxConsulta, Dominio, InterfazDominio } from "@/lib/dominios/tipos";
import type { QueryDef, QueryMetric } from "@/lib/store/types";

// Las consultas por registro de dominios (fase 2, E13): las plantillas electorales viven en su
// módulo (ELL-71, UI-90) y Consultas las pide al registro con la misma regla para todos los
// dominios; la lista de medidas del constructor es una sola, filtrada por lo que se puede leer.
// (Se movió aquí desde `lib/__tests__/` con las plantillas.)

const renta: QueryMetric = { kind: "indicador", codigo: "renta" };
const pp: QueryMetric = { kind: "pct_votos", sigla: "PP" };
const ctx = (medida: QueryMetric | null, nombre?: string): CtxConsulta => ({ medida, nombre, locale: "es" });

const consulta = (p: Partial<QueryDef>): QueryDef => ({
  id: "q",
  label: "q",
  periodo: null,
  nivel: null,
  highlightColor: "#000",
  mode: "match",
  gradientMetric: null,
  root: { kind: "and", children: [] },
  ...p,
});

const TODOS_IDS = TODOS.map((d) => d.id);

afterEach(() => {
  // Las pruebas que instalan otro catálogo lo devuelven al del build.
  instalarCatalogo(REGISTRO.catalogo);
});

describe("consultas · de qué dominio es una consulta", () => {
  it("junta las métricas de todas las condiciones (anidadas y negadas) y la del gradiente", () => {
    const q = consulta({
      mode: "gradient",
      gradientMetric: renta,
      root: {
        kind: "or",
        children: [
          { kind: "leaf", condition: { metric: pp, operator: "gt", value: 0.3 } },
          { kind: "not", child: { kind: "leaf", condition: { metric: { kind: "ganador" }, operator: "eq", value: "PSOE" } } },
        ],
      },
    });
    expect(metricasDeConsulta(q).map((m) => m.kind)).toEqual(["pct_votos", "ganador", "indicador"]);
  });

  it("una métrica electoral basta para que la consulta exija mirar una elección", () => {
    expect(consultaAplicable([renta, pp], "electoral")).toBe(true);
    expect(consultaAplicable([renta, pp], null)).toBe(false);
    expect(consultaAplicable([{ kind: "ganador" }], "historico")).toBe(false);
  });

  it("solo indicadores, o ninguna condición, vale en cualquier dominio y sin dato", () => {
    // Un indicador se pega a las ubicaciones mirando una elección, un dato o nada;
    // y una consulta sin condiciones coincide con todo, donde sea.
    for (const activo of ["electoral", "historico", null]) {
      expect(consultaAplicable([renta], activo)).toBe(true);
      expect(consultaAplicable([], activo)).toBe(true);
    }
  });
});

describe("consultas · una sola lista de medidas", () => {
  it("con una elección, las del dominio y las del núcleo; sin ella, solo las del núcleo", () => {
    const conEleccion = kindsAplicablesEn("consulta", "electoral");
    expect(conEleccion).toContain("participacion");
    expect(conEleccion).toContain("indicador");
    for (const activo of [null, "historico"]) {
      const kinds = kindsAplicablesEn("consulta", activo);
      expect(kinds).toEqual(["indicador"]);
    }
  });

  it("el defecto es lo que se mira o la primera ofrecida, nunca la participación de reserva (UI-12)", () => {
    // Con una elección (el resultado no es una coropleta: no hay medida activa), la primera
    // ofrecida es la participación, como siempre.
    expect(medidaPorDefecto(kindsAplicablesEn("consulta", "electoral"), null)).toEqual({ kind: "participacion" });
    // Mirando un indicador, ese indicador.
    expect(medidaPorDefecto(kindsAplicablesEn("consulta", null), renta)).toBe(renta);
    // Sin dato, «Indicador…».
    expect(medidaPorDefecto(kindsAplicablesEn("consulta", null), null)?.kind).toBe("indicador");
  });
});

// Las plantillas electorales con los valores por defecto de la jurisdicción (P10b): el catálogo de la BD.
const ES = () => plantillasElectorales("es", consultaDefectoDe(null));

describe("consultas · plantillas por dominio", () => {
  beforeAll(registrarCatalogoConPlantillas);
  afterAll(vaciarCatalogoElectoral);

  it("con una elección, las electorales de siempre (del módulo electoral)", () => {
    expect(plantillasDeConsulta(INTERFAZ, "electoral", ctx(null))).toBe(ES());
    // Mirando una medida electoral como dato, también solo las suyas: las del dato son del núcleo.
    expect(plantillasDeConsulta(INTERFAZ, "electoral", ctx({ kind: "participacion" }))).toBe(ES());
  });

  it("con un dato, umbral por encima, por debajo y gradiente del indicador activo", () => {
    const ps = plantillasDeConsulta(INTERFAZ, null, ctx(renta, "Renta media"));
    expect(ps.map((p) => p.label)).toEqual([
      "Renta media por encima de un umbral",
      "Renta media por debajo de un umbral",
      "Renta media (gradiente)",
    ]);
    const umbral = ps[0].build();
    expect(umbral.root).toEqual({ kind: "leaf", condition: { metric: renta, operator: "gte", value: 0 } });
    const gradiente = ps[2].build();
    expect(gradiente.mode).toBe("gradient");
    expect(gradiente.gradientMetric).toEqual(renta);
    // Todas se pueden evaluar mirando el dato.
    for (const p of ps) expect(consultaAplicable(metricasDeConsulta({ id: "x", ...p.build() }), null)).toBe(true);
  });

  it("sin dato, o con un dato que no se consulta (una fórmula), ninguna", () => {
    expect(plantillasDeConsulta(INTERFAZ, null, ctx(null))).toEqual([]);
    const formula = { kind: "formula", formula: { id: "f", nombre: "", raiz: { tipo: "dato", codigo: "pib" } } } as QueryMetric;
    expect(plantillasDeConsulta(INTERFAZ, null, ctx(formula))).toEqual([]);
    // Mirando el Gobierno (histórico): su dominio no registra plantillas.
    expect(plantillasDeConsulta(INTERFAZ, "historico", ctx(null))).toEqual([]);
  });

  it("las electorales llevan sus siglas y su elección de referencia dentro del módulo", () => {
    const kinds = ES().map((p) => metricasDeConsulta({ id: "x", ...p.build() }).map((m) => m.kind));
    expect(kinds.flat()).toContain("coalicion_pct");
    expect(ES()[0].build({ sigla: "VOX" }).label).toBe("Ganadas por VOX");
  });
});

describe("consultas · con el dominio electoral apagado", () => {
  const apagado = crearRegistro(TODOS, new Set(["electoral"]));
  const interfaz = crearInterfaz(apagado, TODOS_IDS);

  it("no hay plantillas, columnas ni editores electorales", () => {
    expect(plantillasDeConsulta(interfaz, "electoral", ctx(null))).toEqual([]);
    expect(interfaz.plantillasConsulta("electoral", ctx(null))).toEqual([]);
    expect(interfaz.tabla("electoral")).toBeNull();
    for (const param of ["sigla", "siglas", "eleccion", "sigla_eleccion"]) {
      expect(interfaz.editorParametro("electoral", param)).toBeNull();
    }
    // Encendido, sí.
    expect(INTERFAZ.editorParametro("electoral", "sigla")).not.toBeNull();
  });

  it("ni el constructor de condiciones ni la Tabla ofrecen medidas electorales", () => {
    instalarCatalogo(apagado.catalogo);
    for (const vista of ["consulta", "tabla"] as const) {
      for (const activo of ["electoral", null]) {
        const kinds = kindsAplicablesEn(vista, activo);
        expect(kinds.every((k) => catalogo().medida(k)?.dominio === null), `${vista} ${activo}`).toBe(true);
      }
    }
  });
});

// Un dominio que no existe: registra una medida, una columna de partida y una plantilla, y salen
// en la Tabla y en Consultas por el registro, sin una línea de código que lo nombre.
describe("consultas · un dominio sintético", () => {
  const KIND = "sintetica";
  const medida = { kind: KIND } as unknown as QueryMetric;
  const descriptor = {
    kind: KIND,
    dominio: "sintetico",
    tipo: "numero",
    agregacion: "suma",
    pintado: "coropleta",
    ofrecidaEn: new Set(["tabla", "consulta"]),
    param: "none",
    label: () => "Medida sintética",
    optionLabel: () => "Medida sintética",
    aTexto: () => KIND,
    deTexto: (resto: string | null) => (resto ? undefined : medida),
    validar: () => medida,
    crear: () => medida,
    leer: () => 1,
  } as unknown as DescriptorMedida;
  const sintetico = {
    id: "sintetico",
    claveNombre: "dominios.historico.nombre",
    estado: "estable",
    rutasApi: [],
    medidas: [descriptor],
  } as Dominio;
  const PLANTILLA: PlantillaConsulta = {
    label: "Sintética > 0",
    description: "Una plantilla de un dominio sintético.",
    build: () => ({
      label: "Sintética > 0", highlightColor: "#000", periodo: null, nivel: null, mode: "match", gradientMetric: null,
      root: { kind: "leaf", condition: { metric: medida, operator: "gt", value: 0 } },
    }),
  };
  const interfazSintetica: InterfazDominio = {
    id: "sintetico",
    tabla: { columnasPartida: () => [medida] },
    plantillasConsulta: () => [PLANTILLA],
  };
  const registro = crearRegistro([...TODOS, sintetico], new Set());
  const interfaz = crearInterfaz(registro, [...TODOS_IDS, "sintetico"], [...INTERFACES, interfazSintetica]);

  it("su columna de partida y su plantilla salen del registro mirando lo suyo", () => {
    instalarCatalogo(registro.catalogo);
    const activo = registro.dominioActivo(medida, { kind: "politico" })?.id ?? null;
    expect(activo).toBe("sintetico");
    expect(interfaz.tabla(activo)?.columnasPartida({ vista: "tabla", nivel: "provincia", filas: [] })).toEqual([medida]);
    expect(plantillasDeConsulta(interfaz, activo, ctx(medida))).toEqual([PLANTILLA]);
    // Y la lista única de medidas la ofrece, sin las electorales.
    expect(kindsAplicablesEn("consulta", activo)).toEqual([KIND, "indicador"]);
    expect(kindsAplicablesEn("tabla", activo)).toEqual([KIND, "indicador"]);
    // Mirando una elección no se cuela.
    expect(plantillasDeConsulta(interfaz, "electoral", ctx(null))).toBe(ES());
  });
});
