/**
 * El catálogo de medidas (docs/nucleo.md § 8): cada `kind` se describe en su descriptor
 * (`DescriptorMedida`, `lib/core/medida.ts`) y lo aportan el núcleo y los dominios registrados.
 *
 * - Ida y vuelta de cada `kind`: `aTexto` → `deTexto` (el `d=` del enlace) y `validar` (lo
 *   persistido) devuelven la misma medida.
 * - Las vistas ofrecen exactamente lo que ofrecían sus listas (`ofrecidaEn`).
 * - Con el dominio electoral apagado sus `kind` son desconocidos: el saneado los descarta.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { conColumnas } from "@/lib/__tests__/_columnas";
import type { Formula } from "@/lib/core/formula";
import {
  catalogo,
  claveMedida,
  crearCatalogo,
  instalarCatalogo,
  kindsOfrecidosEn,
  medidaATexto,
  medidaDeTexto,
  type DescriptorMedida,
  type QueryMetric,
  type VistaQueOfrece,
} from "@/lib/core/medida";
import { MEDIDA_INDICADOR, MEDIDAS_NUCLEO } from "@/lib/core/medidasNucleo";
import { changeKind, escalaDe, getDescriptor, metricLabel, reglaDeAgregacion } from "@/lib/core/metrics";
import { coherenciaDatoLente, metricaCoropleta } from "@/lib/core/datoActivo";
import { cartografiaDe } from "@/lib/core/cartografia";
import { idDominioActivo } from "@/lib/core/dominioActivo";
import { claveCampo, esAlmacenable, metricaDeClave, RELACIONES, relaciones } from "@/lib/core/relaciones";
import { crearRegistro, REGISTRO, TODOS } from "@/lib/dominios/registro";
import type { Dominio } from "@/lib/dominios/tipos";
import { getMetricValue } from "@/lib/query/evaluateQuery";
import { sanearMetrica } from "@/lib/store/workspaceSchema";
import { textoAMetrica } from "@/lib/vista/urlVista";
import type { ResultadoAmbito } from "@/lib/dominios/electoral/tipos";

afterEach(() => {
  instalarCatalogo(REGISTRO.catalogo);
});

const FORMULA: Formula = {
  id: "fx1",
  nombre: "",
  raiz: { tipo: "op", op: "cociente", a: { tipo: "dato", codigo: "pib" }, b: { tipo: "dato", codigo: "poblacion" } },
};

/** Una medida de cada `kind`, con sus parámetros. */
const MUESTRAS: readonly QueryMetric[] = [
  // El resultado electoral entero (fase 2, E5): lo que antes era `metrica: null`.
  { kind: "resultado" },
  { kind: "participacion" },
  { kind: "censo" },
  { kind: "votantes" },
  { kind: "validos" },
  { kind: "blancos" },
  { kind: "nulos" },
  { kind: "escanos_total" },
  { kind: "ganador" },
  { kind: "ganador_bloque", grupos: [{ label: "Izquierda", color: "#c00", siglas: ["PSOE"] }] },
  { kind: "pct_votos", sigla: "PSOE" },
  { kind: "votos_abs", sigla: "PP" },
  { kind: "escanos", sigla: "VOX" },
  { kind: "coalicion_pct", siglas: ["PSOE", "SUMAR"] },
  { kind: "grupo_votos", siglas: ["PP", "VOX"] },
  { kind: "grupo_pct", siglas: [] },
  { kind: "grupo_escanos", siglas: ["ERC"] },
  { kind: "ganador_en", periodo: "generales-2019-11-10" },
  { kind: "delta_pct_votos", sigla: "PSOE", periodo: "generales-2019-11-10" },
  { kind: "delta_participacion", periodo: "generales-2019-11-10" },
  { kind: "flip_vs", periodo: "generales-2019-11-10" },
  { kind: "indicador", codigo: "poblacion" },
  { kind: "formula", formula: FORMULA },
];

/** Los textos de hoy en el `d=`: no cambian al pasar a descriptores. */
const TEXTOS: Partial<Record<QueryMetric["kind"], string | null>> = {
  resultado: "resultado",
  participacion: "participacion",
  ganador: "ganador",
  ganador_bloque: null,
  pct_votos: "pct_votos:PSOE",
  coalicion_pct: "coalicion_pct:PSOE,SUMAR",
  grupo_pct: "grupo_pct:",
  delta_pct_votos: "delta_pct_votos:PSOE:generales-2019-11-10",
  flip_vs: "flip_vs:generales-2019-11-10",
  indicador: "ind:poblacion",
  formula: null,
};

const descriptor = (kind: string): DescriptorMedida => {
  const d = catalogo().medida(kind);
  if (!d) throw new Error(`sin descriptor: ${kind}`);
  return d;
};

describe("catálogo instalado", () => {
  it("describe todos los kind de QueryMetric: 2 del núcleo y 21 electorales (con el resultado)", () => {
    const kinds = catalogo().medidas().map((d) => d.kind);
    expect(new Set(kinds)).toEqual(new Set(MUESTRAS.map((m) => m.kind)));
    expect(kinds).toHaveLength(MUESTRAS.length);
    for (const d of catalogo().medidas()) {
      expect(d.dominio, d.kind).toBe(d.kind === "indicador" || d.kind === "formula" ? null : "electoral");
    }
  });

  it("toda medida electoral declara que no vale sobre fronteras históricas (#51); las del núcleo, sí", () => {
    const historicas = ["openhistoricalmap", "cliopatria", "cshapes_2_0", "historical_basemaps"];
    for (const d of catalogo().medidas()) {
      const vale = (f: string | null) => d.admiteCartografia?.(cartografiaDe(f)) ?? true;
      for (const f of [null, "geoboundaries_cgaz", "natural_earth"]) expect(vale(f), `${d.kind} ${f}`).toBe(true);
      for (const f of historicas) expect(vale(f), `${d.kind} ${f}`).toBe(d.dominio === null);
    }
  });

  it("el núcleo va detrás de las medidas de los dominios", () => {
    expect(catalogo().medidas().slice(-2).map((d) => d.kind)).toEqual(["indicador", "formula"]);
  });
});

describe("ida y vuelta de cada kind", () => {
  it.each(MUESTRAS.map((m) => [m.kind, m] as const))("%s: aTexto → deTexto", (kind, m) => {
    const txt = medidaATexto(m);
    if (kind in TEXTOS) expect(txt).toBe(TEXTOS[kind]);
    if (txt === null) {
      // Lo que no cabe en un enlace no se reconoce por su kind suelto.
      expect(medidaDeTexto(kind)).toBeUndefined();
      return;
    }
    expect(medidaDeTexto(txt)).toEqual(m);
    expect(textoAMetrica(txt)).toEqual(m);
  });

  it.each(MUESTRAS.map((m) => [m.kind, m] as const))("%s: validar y sanearMetrica", (kind, m) => {
    expect(descriptor(kind).validar(m as unknown as Record<string, unknown>)).toEqual(m);
    expect(sanearMetrica(JSON.parse(JSON.stringify(m)))).toEqual(m);
  });

  it("un valor con separador no cabe en un enlace", () => {
    expect(medidaATexto({ kind: "pct_votos", sigla: "A:B" })).toBeNull();
    expect(medidaATexto({ kind: "grupo_pct", siglas: ["A", "B,C"] })).toBeNull();
    expect(medidaATexto({ kind: "flip_vs", periodo: "x:y" })).toBeNull();
    expect(medidaATexto({ kind: "indicador", codigo: "a,b" })).toBeNull();
  });

  it("los textos mal formados no son ninguna medida", () => {
    for (const txt of ["", "pct_votos", "participacion:x", "indicador:pib", "ind:", "delta_pct_votos:PSOE", "delta_pct_votos::e1", "inventado:1", "toString"]) {
      expect(medidaDeTexto(txt), txt).toBeUndefined();
    }
    // Un grupo sin separador no es el grupo vacío.
    expect(medidaDeTexto("grupo_pct")).toBeUndefined();
  });

  it("validar rechaza la forma que no es la del kind", () => {
    for (const raw of [
      { kind: "pct_votos" },
      { kind: "grupo_votos", siglas: "PSOE" },
      { kind: "ganador_bloque" },
      { kind: "delta_pct_votos", sigla: "PSOE" },
      { kind: "indicador", codigo: "" },
      { kind: "formula", formula: { id: "" } },
      { kind: "toString" },
      { kind: 3 },
    ]) {
      expect(sanearMetrica(raw), JSON.stringify(raw)).toBeNull();
    }
  });
});

describe("claveMedida", () => {
  it("indicador con su expresión, fórmula por id y la de dominio por su texto", () => {
    expect(claveMedida({ kind: "indicador", codigo: "pib" })).toBe("ind:pib");
    expect(claveMedida({ kind: "indicador", codigo: "pib" }, { normalizacion: "per_capita" })).toMatch(/^ind:pib#/);
    expect(claveMedida({ kind: "indicador", codigo: "pib", dimensiones: { normalizacion: "per_capita" } }, null)).toBe("ind:pib");
    expect(claveMedida({ kind: "formula", formula: FORMULA })).toBe("fx:fx1");
    expect(claveMedida({ kind: "pct_votos", sigla: "PSOE" })).toBe("pct_votos:PSOE");
    expect(claveMedida({ kind: "censo" })).toBe("censo");
    // Sin texto: su forma entera.
    const bloque = MUESTRAS.find((m) => m.kind === "ganador_bloque")!;
    expect(claveMedida(bloque)).toBe(JSON.stringify(bloque));
  });

  it("los campos de dominio del solver son su clave de medida", () => {
    expect(claveCampo({ kind: "votantes" })).toBe(claveMedida({ kind: "votantes" }));
    expect(metricaDeClave("participacion")).toEqual({ kind: "participacion" });
    expect(esAlmacenable("participacion")).toBe(false);
    expect(esAlmacenable("censo")).toBe(true);
    expect(claveCampo({ kind: "escanos_total" })).toBeNull();
  });

  it("las identidades: las del núcleo y detrás las del dominio; RELACIONES es su vista viva", () => {
    const ids = ["pib_pc", "pib_ppp_pc", "densidad", "participacion", "escrutinio"];
    expect(relaciones().map((r) => r.id)).toEqual(ids);
    expect([...RELACIONES].map((r) => r.id)).toEqual(ids);
    expect(Object.keys(RELACIONES)).toHaveLength(ids.length);
    expect(RELACIONES.find((r) => r.id === "escrutinio")?.op).toBe("suma");
    instalarCatalogo(crearRegistro(TODOS, new Set(["electoral"])).catalogo);
    expect(RELACIONES.map((r) => r.id)).toEqual(ids.slice(0, 3));
  });
});

describe("crear: changeKind y defectos", () => {
  it("la sigla sale de la medida anterior, de las categorías de la vista o del defecto", () => {
    expect(descriptor("pct_votos").crear(null, ["PSOE", "PP"])).toEqual({ kind: "pct_votos", sigla: "PSOE" });
    expect(descriptor("pct_votos").crear({ kind: "votos_abs", sigla: "VOX" }, ["PSOE"])).toEqual({ kind: "pct_votos", sigla: "VOX" });
    expect(descriptor("grupo_pct").crear(null, ["ERC"])).toEqual({ kind: "grupo_pct", siglas: ["ERC"] });
    expect(descriptor("pct_votos").crear(null)).toEqual({ kind: "pct_votos", sigla: "PP" });
  });

  it("a una fórmula no se llega cambiando de kind: se queda la que había", () => {
    expect(changeKind({ kind: "censo" }, "formula")).toEqual({ kind: "censo" });
    const f: QueryMetric = { kind: "formula", formula: FORMULA };
    expect(changeKind(f, "formula")).toBe(f);
  });
});

describe("ofrecidaEn reproduce las listas de cada vista", () => {
  const como = (kinds: readonly string[]) => [...kinds].sort();
  const LISTAS: Record<VistaQueOfrece, string[]> = {
    // El selector de dato (`esMetricaDeDato`), con el resultado electoral (E5).
    dato: ["resultado", "indicador", "formula", "pct_votos", "participacion", "censo", "escanos_total"],
    tabla: [
      "participacion", "censo", "escanos_total", "ganador", "ganador_bloque",
      "pct_votos", "votos_abs", "escanos", "coalicion_pct",
      "grupo_votos", "grupo_pct", "grupo_escanos", "indicador",
    ],
    // Con el indicador (fase 2, E11; UI-20): cualquier par de datos numéricos.
    dispersion: [
      "participacion", "censo", "escanos_total", "pct_votos", "votos_abs", "escanos",
      "coalicion_pct", "delta_pct_votos", "delta_participacion", "flip_vs", "indicador",
    ],
    consulta: [
      "participacion", "censo", "ganador", "escanos_total", "pct_votos", "votos_abs",
      "escanos", "coalicion_pct", "ganador_en", "delta_pct_votos", "delta_participacion", "flip_vs",
      "indicador",
    ],
    inspector: ["participacion", "censo", "votantes", "validos", "blancos", "nulos", "escanos_total", "ganador"],
    operando: [
      "participacion", "censo", "escanos_total", "pct_votos", "votos_abs", "escanos",
      "coalicion_pct", "grupo_pct", "grupo_votos", "grupo_escanos",
      "delta_pct_votos", "delta_participacion", "flip_vs",
    ],
  };

  it.each(Object.entries(LISTAS))("%s", (vista, kinds) => {
    expect(como(kindsOfrecidosEn(vista as VistaQueOfrece))).toEqual(como(kinds));
  });

  it("las listas de las vistas que más se miran conservan su orden", () => {
    expect(kindsOfrecidosEn("tabla")).toEqual(LISTAS.tabla);
    expect(kindsOfrecidosEn("dispersion")).toEqual(LISTAS.dispersion);
    expect(kindsOfrecidosEn("inspector")).toEqual(LISTAS.inspector);
  });
});

describe("con el dominio electoral apagado", () => {
  const item = conColumnas({
    id: 1,
    clave: "28",
    nombre: "Madrid",
    ganador: null,
    partidos: [],
    participacion: { censo: 100, votantes: 70, validos: 60, blancos: 1, nulos: 2, pct: 0.7 },
    indicadores: { poblacion: 7 },
  }) as unknown as ResultadoAmbito;

  it("sus kind son desconocidos: el saneado los descarta y no se leen ni se escriben", () => {
    const r = crearRegistro(TODOS, new Set(["electoral"]));
    instalarCatalogo(r.catalogo);
    expect(sanearMetrica({ kind: "pct_votos", sigla: "PP" })).toBeNull();
    expect(sanearMetrica({ kind: "participacion" })).toBeNull();
    expect(textoAMetrica("pct_votos:PP")).toBeUndefined();
    expect(getMetricValue(item, { kind: "participacion" })).toBeNull();
    expect(claveCampo({ kind: "censo" })).toBeNull();
    expect(kindsOfrecidosEn("dato")).toEqual(["indicador", "formula"]);
    // El núcleo sigue igual.
    expect(sanearMetrica({ kind: "indicador", codigo: "poblacion" })).toEqual({ kind: "indicador", codigo: "poblacion" });
    expect(getMetricValue(item, { kind: "indicador", codigo: "poblacion" })).toBe(7);
  });

  it("una medida electoral rancia no hace lanzar a quien la describe: descriptor neutro (enmienda 11)", () => {
    instalarCatalogo(crearRegistro(TODOS, new Set(["electoral"])).catalogo);
    const rancia: QueryMetric = { kind: "pct_votos", sigla: "PP" };
    expect(() => getDescriptor(rancia)).not.toThrow();
    expect(metricLabel(rancia)).toBe("pct_votos");
    expect(escalaDe(rancia)).toBe("secuencial");
    expect(() => reglaDeAgregacion(rancia)).not.toThrow();
    // Y no es una coropleta ni da dominio: la vista la trata como sin dato.
    expect(metricaCoropleta(rancia)).toBeNull();
    expect(idDominioActivo({ kind: "resultado" }, { kind: "ganador" })).toBeNull();
    expect(coherenciaDatoLente(null, { kind: "ganador" })).toEqual({ kind: "politico" });
  });

  it("encendido, la misma fila se lee", () => {
    expect(getMetricValue(item, { kind: "participacion" })).toBe(0.7);
  });
});

describe("construcción", () => {
  it("sin instalar, el catálogo es solo el núcleo", async () => {
    vi.resetModules();
    const fresco = await import("@/lib/core/medida");
    expect(fresco.catalogo().medidas().map((d) => d.kind)).toEqual(MEDIDAS_NUCLEO.map((d) => d.kind));
    expect(fresco.catalogo().medida("participacion")).toBeNull();
  });

  it("un kind o un prefijo repetido lanza", () => {
    expect(() => crearCatalogo([MEDIDA_INDICADOR, MEDIDA_INDICADOR])).toThrow(/«indicador»/);
    expect(() => crearCatalogo([MEDIDA_INDICADOR, { ...MEDIDA_INDICADOR, kind: "formula" }])).toThrow(/«ind»/);
  });

  it("una medida que declara otro dominio que el que la aporta lanza", () => {
    const ajeno: Dominio = {
      id: "otro",
      claveNombre: "dominios.electoral.nombre",
      estado: "estable",
      rutasApi: [],
      medidas: [catalogo().medida("censo")!],
    };
    expect(() => crearRegistro([ajeno], new Set())).toThrow(/«censo»/);
  });
});
