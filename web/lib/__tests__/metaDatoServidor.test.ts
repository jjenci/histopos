// @vitest-environment node
//
// El lector de servidor de los metadatos del dato (`lib/catalogo/metaDatoServidor.ts`) contra una
// BD simulada: sin las migraciones 161–163 (columnas nuevas ausentes: `to_jsonb` da NULL; tablas
// nuevas ausentes: error 42P01) y con ellas. La SQL de verdad la ejercen
// `scripts/volcar-meta-dato.ts` (BD del PC) y la prueba en transacción con las columnas nuevas.

import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fixture from "./fixtures/metaDato.json";
import { metaDatoActual, metaDatoDe, registrarMetaDato, type MetaDato } from "@/lib/core/metaDato";

type Respuesta = readonly unknown[] | { error: unknown } | "colgada";
type Escenario = Record<
  "indicador" | "dimension_valor" | "regla_agregacion_expresion" | "indicador_alias" | "expresion_destacada" |
  "dimension" | "cartografia",
  Respuesta
>;

let escenario: Escenario;
const consultas = vi.fn<(texto: string) => void>();

/** Qué tabla consulta un texto SQL (la de su FROM principal). */
function tabla(texto: string): keyof Escenario {
  for (const t of ["regla_agregacion_expresion", "expresion_destacada", "indicador_alias", "dimension_valor"] as const) {
    if (texto.includes(`indicadores.${t}`)) return t;
  }
  if (texto.includes("FROM indicadores.dimension")) return "dimension";
  if (texto.includes("FROM geo.cartografia")) return "cartografia";
  return "indicador";
}

/** Un `sql` de postgres.js de mentira: una plantilla etiquetada que responde según la tabla. */
const falsaSql = (partes: TemplateStringsArray) => {
  const texto = partes.join("?");
  consultas(texto);
  // El catálogo de cartografías de la 187 (`geo.v_cartografia`): estos escenarios son de antes de
  // ella, y el bloque cae a la lista de la fase 4 (`FROM geo.cartografia`). Lo de después lo prueba
  // `cartografias.test.ts`.
  if (texto.includes("geo.v_cartografia")) return Promise.reject(NO_EXISTE.error);
  const r = escenario[tabla(texto)];
  if (r === "colgada") return new Promise(() => {});
  if ("error" in (r as object)) return Promise.reject((r as { error: unknown }).error);
  return Promise.resolve(r);
};

vi.mock("@/lib/db", () => ({ sql: (partes: TemplateStringsArray) => falsaSql(partes) }));

const NO_EXISTE = { error: Object.assign(new Error("relation does not exist"), { code: "42P01" }) };
const SIN_PERMISO = { error: Object.assign(new Error("permission denied"), { code: "42501" }) };

/** Una fila de `indicador` como la devuelve la consulta en una BD sin la 161. */
const filaSinRegla = (codigo: string, expresion_defecto: Record<string, string | null> = {}) => ({
  codigo, expresion_defecto, con_regla: false,
  magnitud: null, agregacion: null, peso_indicador: null, peso_dimensiones: null, peso_hereda: null,
  orden_destacado: null,
});

const BD_160: Escenario = {
  indicador: [
    filaSinRegla("exportaciones", { normalizacion: "pct_del_pib" }),
    filaSinRegla("gini"),
    filaSinRegla("poblacion", { normalizacion: "total", zona: null }),
  ],
  dimension_valor: [],
  regla_agregacion_expresion: NO_EXISTE,
  indicador_alias: [{ codigo_viejo: "densidad", codigo: "poblacion", dimensiones: { normalizacion: "por_km2" } }],
  expresion_destacada: NO_EXISTE,
  dimension: [{ clave: "normalizacion", orden: 1 }, { clave: "sexo", orden: 6 }],
  // Sin `hist.*` (antes de la 160): ninguna cartografía tiene fecha.
  cartografia: NO_EXISTE,
};

/** Como la devuelve la BD con las 161–163 (comprobado contra la BD del PC en una transacción). */
const BD_163: Escenario = {
  indicador: [
    { ...filaSinRegla("exportaciones", { normalizacion: "pct_del_pib" }), con_regla: true,
      magnitud: "intensiva", agregacion: "media_ponderada", peso_indicador: "pib",
      peso_dimensiones: {}, peso_hereda: ["frecuencia"] },
    { ...filaSinRegla("gini"), con_regla: true, peso_dimensiones: {}, peso_hereda: [] },
    { ...filaSinRegla("poblacion", { normalizacion: "total" }), con_regla: true,
      magnitud: "extensiva", agregacion: "suma", peso_dimensiones: {}, peso_hereda: [], orden_destacado: 1 },
  ],
  dimension_valor: [
    { eje: "normalizacion", valor: "per_capita", orden_eje: 1, magnitud: "intensiva", agregacion: "media_ponderada",
      peso_indicador: "poblacion", peso_dimensiones: {}, peso_hereda: [] },
    { eje: "moneda", valor: "LCU", orden_eje: 5, magnitud: null, agregacion: "no_agregable",
      peso_indicador: null, peso_dimensiones: {}, peso_hereda: [] },
  ],
  regla_agregacion_expresion: [
    { fila: { orden: 2, cuando: { sexo: "hombres" }, indicador: "esperanza_vida", agregacion: "media_ponderada",
      peso_hereda: [], peso_indicador: "poblacion",
      // Como lo da un `jsonb`: claves cortas primero.
      peso_dimensiones: { sexo: "hombres", normalizacion: "total" } } },
    { fila: { orden: 1, cuando: { umbral_pobreza: "nacional" }, indicador: "tasa_pobreza", agregacion: "no_agregable",
      peso_hereda: [], peso_indicador: null, peso_dimensiones: {} } },
  ],
  indicador_alias: [],
  expresion_destacada: [
    { fila: { id: "rnb_total", ayuda: "", orden: 2, rotulo: "RNB", indicador: "rnb", dimensiones: { normalizacion: "total" } } },
    { fila: { id: "rnb_pc", ayuda: "Atlas", orden: 1, rotulo: "RNB per cápita", indicador: "rnb",
      // Como lo da un `jsonb`: claves cortas primero.
      dimensiones: { sexo: "total", normalizacion: "per_capita" } } },
  ],
  dimension: [{ clave: "normalizacion", orden: 1 }, { clave: "sexo", orden: 6 }],
  // Como la da la BD del PC (fase 4, D9): la del modelo sin esquemas, las interpretaciones con los suyos.
  cartografia: [
    { id: "openhistoricalmap", interpretacion: null, esquemas: null },
    { id: "cliopatria", interpretacion: "cliopatria", esquemas: ["cliopatria"] },
  ],
};

const servidor = () => import("@/lib/catalogo/metaDatoServidor");

beforeEach(() => {
  escenario = BD_160;
  consultas.mockClear();
});

afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  (await servidor()).olvidarMetaDatoServidor();
});

afterAll(() => {
  registrarMetaDato(metaDatoDe(fixture) as MetaDato);
});

describe("leerMetaDato", () => {
  it("con una BD sin las 161–163: sin reglas, con alias y expresiones por defecto", async () => {
    const meta = await (await servidor()).leerMetaDato();
    expect(meta).toEqual({
      reglasEnBd: false,
      indicadores: {
        exportaciones: { expresionDefecto: { normalizacion: "pct_del_pib" } },
        poblacion: { expresionDefecto: { normalizacion: "total", zona: null } },
      },
      ejes: [],
      expresiones: [],
      alias: { densidad: { codigo: "poblacion", dimensiones: { normalizacion: "por_km2" } } },
      destacadas: null,
      cartografias: [],
    });
    // Siete, y la de `geo.v_cartografia` (187) que falta y cae a la de la fase 4.
    expect(consultas).toHaveBeenCalledTimes(8);
  });

  it("con las 161–163: reglas de los tres niveles, magnitud, orden y destacadas ordenadas", async () => {
    escenario = BD_163;
    const meta = await (await servidor()).leerMetaDato();
    expect(meta.reglasEnBd).toBe(true);
    expect(meta.indicadores).toEqual({
      exportaciones: {
        magnitud: "intensiva",
        regla: { agregacion: "media_ponderada", pesoIndicador: "pib", pesoHereda: ["frecuencia"] },
        expresionDefecto: { normalizacion: "pct_del_pib" },
      },
      poblacion: {
        magnitud: "extensiva", regla: { agregacion: "suma" },
        expresionDefecto: { normalizacion: "total" }, ordenDestacado: 1,
      },
    });
    expect(meta.ejes).toEqual([
      { eje: "normalizacion", valor: "per_capita", ordenEje: 1, magnitud: "intensiva",
        regla: { agregacion: "media_ponderada", pesoIndicador: "poblacion" } },
      { eje: "moneda", valor: "LCU", ordenEje: 5, regla: { agregacion: "no_agregable" } },
    ]);
    expect(meta.expresiones).toEqual([
      { indicador: "esperanza_vida", cuando: { sexo: "hombres" }, orden: 2,
        regla: { agregacion: "media_ponderada", pesoIndicador: "poblacion",
          pesoDimensiones: { normalizacion: "total", sexo: "hombres" } } },
      { indicador: "tasa_pobreza", cuando: { umbral_pobreza: "nacional" }, orden: 1, regla: { agregacion: "no_agregable" } },
    ]);
    expect(meta.destacadas?.map((d) => d.id)).toEqual(["rnb_pc", "rnb_total"]);
    // La expresión del atajo, también en el orden de los ejes: es la que va a la URL.
    expect(Object.keys(meta.destacadas?.[0].dimensiones ?? {})).toEqual(["normalizacion", "sexo"]);
    // La expresión del peso, en el orden de los ejes (`dimension.orden`), no en el del `jsonb`.
    expect(Object.keys(meta.expresiones[0].regla.pesoDimensiones ?? {})).toEqual(["normalizacion", "sexo"]);
    // Las cartografías con fecha (fase 4, D9), en el orden de la BD; sin esquemas, una lista vacía.
    expect(meta.cartografias).toEqual([
      { id: "openhistoricalmap", interpretacion: null, esquemas: [] },
      { id: "cliopatria", interpretacion: "cliopatria", esquemas: ["cliopatria"] },
    ]);
  });

  it("las cartografías con fecha se registran al leer los metadatos, también en el servidor", async () => {
    const { tieneFecha, tieneInterpretacionPropia, cartografiaDelModelo } = await import("@/lib/core/cartografias");
    escenario = BD_163;
    const { asegurarMetaDato } = await servidor();
    await asegurarMetaDato();
    expect(tieneFecha("cliopatria")).toBe(true);
    expect(tieneInterpretacionPropia("cliopatria")).toBe(true);
    expect(cartografiaDelModelo()).toBe("openhistoricalmap");
    // Sin `hist.*`, la lista vacía: ninguna tiene fecha.
    (await servidor()).olvidarMetaDatoServidor();
    escenario = BD_160;
    await asegurarMetaDato();
    expect(tieneFecha("openhistoricalmap")).toBe(false);
    expect(cartografiaDelModelo()).toBeNull();
  });

  it("`asegurarCartografias`: sin registro espera a leer; con él, no vuelve a la BD", async () => {
    const { tieneFecha, vaciarCartografias } = await import("@/lib/core/cartografias");
    escenario = BD_163;
    vaciarCartografias();
    const { asegurarCartografias } = await servidor();
    await asegurarCartografias();
    expect(tieneFecha("cliopatria")).toBe(true);
    consultas.mockClear();
    await asegurarCartografias();
    expect(consultas).not.toHaveBeenCalled();
  });

  it("una tabla nueva vacía no es una tabla ausente", async () => {
    escenario = { ...BD_160, regla_agregacion_expresion: [], expresion_destacada: [] };
    const meta = await (await servidor()).leerMetaDato();
    expect(meta.destacadas).toEqual([]);
  });

  it("cualquier otro error sube: un fallo de verdad no parece una BD sin migrar", async () => {
    escenario = { ...BD_160, expresion_destacada: SIN_PERMISO };
    await expect((await servidor()).leerMetaDato()).rejects.toThrow("permission denied");
  });
});

describe("asegurarMetaDato", () => {
  it("lee, registra y no vuelve a la BD mientras está vigente", async () => {
    const { asegurarMetaDato } = await servidor();
    const meta = await asegurarMetaDato();
    expect(meta?.alias.densidad?.codigo).toBe("poblacion");
    expect(metaDatoActual()).toEqual(meta);
    consultas.mockClear();
    expect(await asegurarMetaDato()).toBe(meta);
    expect(consultas).not.toHaveBeenCalled();
  });

  it("vencido, devuelve el que tiene y refresca por detrás", async () => {
    const { asegurarMetaDato, VIGENCIA_MS } = await servidor();
    const ahora = Date.now();
    const reloj = vi.spyOn(Date, "now").mockReturnValue(ahora);
    const viejo = await asegurarMetaDato();
    reloj.mockReturnValue(ahora + VIGENCIA_MS + 1);
    escenario = { ...BD_160, indicador: "colgada" };
    expect(await asegurarMetaDato()).toBe(viejo);
    expect(consultas).toHaveBeenCalled();
  });

  it("con la BD caída devuelve null, lo dice en el log y no la martillea", async () => {
    const { asegurarMetaDato } = await servidor();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    escenario = { ...BD_160, indicador: SIN_PERMISO };
    expect(await asegurarMetaDato()).toBeNull();
    expect(log).toHaveBeenCalledTimes(1);
    consultas.mockClear();
    expect(await asegurarMetaDato()).toBeNull();
    expect(consultas).not.toHaveBeenCalled();
  });

  it("invalidado (tras guardar una regla en /admin), vuelve a la BD sin esperar a que venza", async () => {
    const { asegurarMetaDato, invalidarMetaDato } = await servidor();
    const viejo = await asegurarMetaDato();
    expect(viejo?.reglasEnBd).toBe(false);
    escenario = BD_163;
    // Vigente: sin invalidar no se entera.
    expect(await asegurarMetaDato()).toBe(viejo);
    await invalidarMetaDato();
    const nuevo = await asegurarMetaDato();
    expect(nuevo).not.toBe(viejo);
    expect(nuevo?.indicadores.exportaciones?.regla?.pesoIndicador).toBe("pib");
    expect(metaDatoActual()).toEqual(nuevo);
  });

  it("sin nada leído, espera a la BD como mucho `esperaMaxMs`", async () => {
    vi.useFakeTimers();
    const { asegurarMetaDato } = await servidor();
    escenario = { ...BD_160, indicador: "colgada" };
    const p = asegurarMetaDato(2000);
    await vi.advanceTimersByTimeAsync(2000);
    expect(await p).toBeNull();
  });
});
