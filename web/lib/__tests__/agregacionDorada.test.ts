/**
 * Tabla dorada de agregación (generalización, fase 0, P1; fase 1, A2 y A6).
 *
 * Fija CÓMO se agrega cada indicador del catálogo, en cada expresión que el catálogo
 * sirve. Por cada (código, expresión) se anota la salida de las funciones públicas que
 * deciden la agregación: `indicadorAgg` (modo, peso y expresión del peso),
 * `esAutocompletable`, `pesosRequeridos` y el `pesoDe` del rollup del servidor
 * (`lib/core/rollup.ts`). La columna `porDefecto` dice si la regla es el último recurso
 * (`sin_regla`), que desde A2 ya no suma: no agrega.
 *
 * Las reglas salen del registro de metadatos del dato que `vitest.setup.ts` carga de
 * `fixtures/metaDato.json` (la BD del PC en la 162, volcada con
 * `scripts/volcar-meta-dato.ts`). El universo sale de la foto comiteada del catálogo
 * (`fixtures/catalogo-indicadores.json`, el CI no tiene BD) más las claves de la tabla
 * vieja `INDICADOR_AGG` (borrada en A6; sus códigos, congelados en
 * `fixtures/indicadorAggFase0.json` para que el universo no cambie), los alias del registro
 * (los de la vieja `ALIAS_INDICADOR`, también borrada), un código desconocido y unas sondas
 * sintéticas para las reglas por expresión. La cabecera del dorado conserva esos nombres.
 *
 * Regenerar el dorado (solo tras revisar que el cambio es el que se quiere):
 *   vitest run -u lib/__tests__/agregacionDorada.test.ts
 * Con `CI=1` vitest no escribe: un dorado ausente o distinto falla.
 * Regenerar la foto del catálogo: `scripts/nucleo/foto-catalogo.mjs` (cabecera del JSON).
 */
import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, it, expect, vi } from "vitest";
import {
  esAutocompletable,
  indicadorAgg,
  pesosRequeridos,
  reglaEfectiva,
  type IndicadorAgg,
} from "@/lib/core/indicadores";
import { pesoDe } from "@/lib/core/rollup";
import { hayDimensiones, type Dimensiones } from "@/lib/core/claveIndicador";
import {
  META_VACIO,
  metaDatoDe,
  registrarMetaDato,
  resolverAlias,
  type MetaDato,
} from "@/lib/core/metaDato";
import fixture from "./fixtures/metaDato.json";
import aggFase0 from "./fixtures/indicadorAggFase0.json";

type Foto = {
  cabecera: { migracion: number | null; fecha: string; regenerar: string };
  alias: Record<string, { codigo: string; dimensiones: Dimensiones }>;
  indicadores: Record<
    string,
    { expresion_defecto: Record<string, string | null> | null; expresiones: Dimensiones[] }
  >;
  normalizacion: string[];
};

const FOTO: Foto = JSON.parse(
  fs.readFileSync(path.join(__dirname, "fixtures/catalogo-indicadores.json"), "utf8"),
);
const DORADO = "./__dorados__/agregacion.tsv";
const META_BD = metaDatoDe(fixture) as MetaDato;
/** Los códigos de la vieja `INDICADOR_AGG` (126 indicadores y `censo`, que no lo es). */
const CODIGOS_AGG_FASE0: readonly string[] = aggFase0.codigos;
/** Los alias de la BD, que son los de la vieja `ALIAS_INDICADOR`. */
const ALIAS_BD: readonly string[] = Object.keys(META_BD.alias);

/**
 * Los 21 indicadores que hasta la fase 1 caían a la SUMA por defecto sin ser un total
 * (decisión 4 del informe de generalización; enmienda 1 del plan de la fase 1). Su regla
 * nueva es la de la migración 162; antes, pedidos sin expresión, todos sumaban. Los otros
 * 14 que caían a la suma son totales y siguen sumando, ahora con regla explícita.
 */
const POND_PIB: IndicadorAgg = { modo: "media_ponderada", peso: "pib" };
const POND_POBLACION: IndicadorAgg = { modo: "media_ponderada", peso: "poblacion" };
const NO_AGREGABLE: IndicadorAgg = { modo: "no_agregable" };
const CORREGIDOS: Record<string, IndicadorAgg> = {
  gasto_asuntos_economicos_pct_pib: POND_PIB,
  gasto_medio_ambiente_pct_pib: POND_PIB,
  gasto_ocio_cultura_pct_pib: POND_PIB,
  gasto_orden_publico_pct_pib: POND_PIB,
  gasto_proteccion_social_pct_pib: POND_PIB,
  gasto_servicios_generales_pct_pib: POND_PIB,
  gasto_vivienda_pct_pib: POND_PIB,
  depositos_bancarios_pct_pib: POND_PIB,
  prestamos_bancarios_pct_pib: POND_PIB,
  gasto_militar_pib_est: POND_PIB,
  ingresos_tributarios: POND_PIB,
  saldo_cuenta_corriente: POND_PIB,
  democracia_deliberativa_vdem: NO_AGREGABLE,
  democracia_electoral_vdem: NO_AGREGABLE,
  democracia_igualitaria_vdem: NO_AGREGABLE,
  democracia_liberal_vdem: NO_AGREGABLE,
  democracia_participativa_vdem: NO_AGREGABLE,
  competitividad: NO_AGREGABLE,
  edad_mediana: NO_AGREGABLE,
  tipo_cambio: NO_AGREGABLE,
  cuna_fiscal: POND_POBLACION,
};

/** Código que no existe en ningún sitio: lo que le pasa a un indicador nuevo sin regla. */
const DESCONOCIDO = "__codigo_desconocido__";

/**
 * Sondas de las reglas por expresión que el catálogo de hoy no ejercita (o no en
 * ese código): cada valor de `normalizacion` sobre un código sin regla, la moneda
 * local, un % del PIB trimestral, Maddison, la deuda PDE en % del PIB, la pobreza
 * a umbral nacional, la esperanza de vida por sexo y las expresiones de los pesos.
 */
function sondas(): Array<{ codigo: string; dims: Dimensiones }> {
  return [
    ...FOTO.normalizacion.map((normalizacion) => ({ codigo: DESCONOCIDO, dims: { normalizacion } })),
    ...FOTO.normalizacion.map((normalizacion) => ({ codigo: "pib", dims: { normalizacion } })),
    { codigo: DESCONOCIDO, dims: { moneda: "LCU" } },
    { codigo: "pib", dims: { normalizacion: "total", moneda: "LCU" } },
    { codigo: "pib", dims: { normalizacion: "per_capita", moneda: "LCU" } },
    { codigo: "deuda_publica_bruta", dims: { normalizacion: "pct_del_pib", frecuencia: "trimestral" } },
    { codigo: DESCONOCIDO, dims: { normalizacion: "pct_del_pib", frecuencia: "trimestral" } },
    { codigo: "pib", dims: { normalizacion: "per_capita", frecuencia: "trimestral" } },
    {
      codigo: "pib",
      dims: { normalizacion: "per_capita", conversion: "ppa", precios: "constantes", anyo_base: "2011", moneda: "int$" },
    },
    { codigo: "pib", dims: { normalizacion: "per_capita", conversion: "ppa", precios: "constantes", anyo_base: "2011" } },
    { codigo: "poblacion", dims: { normalizacion: "total", metodo: "estimacion_historica" } },
    { codigo: "pib", dims: { normalizacion: "total", conversion: "ninguna", precios: "corrientes", moneda: "EUR" } },
    { codigo: "deuda_pde_pib", dims: { normalizacion: "pct_del_pib" } },
    { codigo: "deuda_pde_pib", dims: { normalizacion: "pct_del_pib", frecuencia: "trimestral" } },
    { codigo: "tasa_pobreza", dims: { normalizacion: "pct_de_poblacion", umbral_pobreza: "nacional" } },
    { codigo: "tasa_pobreza", dims: { umbral_pobreza: "nacional" } },
    { codigo: "esperanza_vida", dims: { sexo: "mujeres" } },
    { codigo: "esperanza_vida", dims: { sexo: "hombres" } },
    { codigo: "esperanza_vida", dims: { sexo: "total" } },
    { codigo: "poblacion", dims: { normalizacion: "total", sexo: "mujeres" } },
  ];
}

/** Expresión en una forma estable: `-` si no hay, si no `eje=valor` ordenados por eje. */
function expr(dims?: Readonly<Record<string, string | null>> | null): string {
  if (!dims) return "-";
  const pares = Object.keys(dims)
    .filter((k) => dims[k] !== null)
    .sort()
    .map((k) => `${k}=${dims[k]}`);
  return pares.length ? pares.join(",") : "-";
}

/** `(código, expresión)` como texto: `pib[normalizacion=total]` o `poblacion`. */
function ref(r: { codigo: string; dimensiones?: Dimensiones | null } | null): string {
  if (!r) return "-";
  const e = expr(r.dimensiones);
  return e === "-" ? r.codigo : `${r.codigo}[${e}]`;
}

/** Quita los ejes a `null` (piden ausencia): lo que queda es la expresión que se sirve. */
function sinNulos(d: Readonly<Record<string, string | null>> | null): Dimensiones | null {
  if (!d) return null;
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(d)) if (v !== null) out[k] = v;
  return hayDimensiones(out) ? out : null;
}

/** ¿La regla es el último recurso de la cascada (`sin_regla`, que no agrega)? */
function porDefecto(codigo: string, dims: Dimensiones | null): boolean {
  return reglaEfectiva(codigo, dims).origen === "sin_regla";
}

type Caso = { codigo: string; dims: Dimensiones | null; origen: Set<string> };

function universo(): Caso[] {
  const casos = new Map<string, Caso>();
  const anadir = (codigo: string, dims: Dimensiones | null, origen: string) => {
    const d = hayDimensiones(dims) ? dims : null;
    const k = `${codigo}\t${expr(d)}`;
    const c = casos.get(k) ?? { codigo, dims: d, origen: new Set<string>() };
    c.origen.add(origen);
    casos.set(k, c);
  };
  for (const [codigo, ind] of Object.entries(FOTO.indicadores)) {
    anadir(codigo, null, "catalogo");
    const defecto = sinNulos(ind.expresion_defecto);
    if (defecto) anadir(codigo, defecto, "defecto");
    for (const e of ind.expresiones) anadir(codigo, e, "catalogo");
  }
  for (const codigo of CODIGOS_AGG_FASE0) anadir(codigo, null, "agg");
  for (const codigo of new Set([...ALIAS_BD, ...Object.keys(FOTO.alias)])) {
    anadir(codigo, null, "alias");
    const r = resolverAlias(codigo);
    anadir(r.codigo, r.dimensiones, "alias_resuelto");
  }
  anadir(DESCONOCIDO, null, "sonda");
  for (const s of sondas()) anadir(s.codigo, s.dims, "sonda");
  return [...casos.values()].sort((a, b) => {
    const ka = `${a.codigo}\t${expr(a.dims)}`;
    const kb = `${b.codigo}\t${expr(b.dims)}`;
    return ka < kb ? -1 : ka > kb ? 1 : 0;
  });
}

const COLUMNAS = [
  "codigo",
  "expresion",
  "origen",
  "modo",
  "peso",
  "pesoDim",
  "autocompletable",
  "pesosRequeridos",
  "pesoDe",
  "porDefecto",
];

const sn = (b: boolean) => (b ? "si" : "no");

/** La tabla entera como texto TSV, con cabecera de comentario. */
function tabla(): string {
  const lineas = [
    "# Tabla dorada de agregación. NO editar a mano: la genera lib/__tests__/agregacionDorada.test.ts.",
    "# Regenerar: vitest run -u lib/__tests__/agregacionDorada.test.ts (y revisar el diff).",
    `# Universo: foto del catálogo (migración ${FOTO.cabecera.migracion}) + INDICADOR_AGG + ALIAS_INDICADOR + sondas.`,
    "# Reglas: registro de metadatos del dato (fixtures/metaDato.json).",
    COLUMNAS.join("\t"),
  ];
  for (const c of universo()) {
    const agg = indicadorAgg(c.codigo, c.dims);
    const pond = agg.modo === "media_ponderada" ? agg : null;
    lineas.push(
      [
        c.codigo,
        expr(c.dims),
        [...c.origen].sort().join(","),
        agg.modo,
        pond?.peso ?? "-",
        expr(pond?.pesoDim),
        sn(esAutocompletable(c.codigo, c.dims)),
        pesosRequeridos([{ codigo: c.codigo, dimensiones: c.dims }]).map(ref).join(";") || "-",
        ref(pesoDe(c.codigo, c.dims)),
        sn(porDefecto(c.codigo, c.dims)),
      ].join("\t"),
    );
  }
  return lineas.join("\n") + "\n";
}

/** Las filas de la tabla, con su origen, para las comprobaciones sin el dorado. */
function filas() {
  return universo().map((c) => ({ ...c, ...reglaEfectiva(c.codigo, c.dims) }));
}

describe("agregación dorada", () => {
  afterEach(() => registrarMetaDato(META_BD));

  it("la foto del catálogo está cargada y el registro trae las reglas de la BD", () => {
    expect(Object.keys(FOTO.indicadores).length).toBeGreaterThan(200);
    expect(CODIGOS_AGG_FASE0).toHaveLength(127);
    expect(ALIAS_BD).toHaveLength(19);
    expect(FOTO.normalizacion).toContain("total");
    expect(META_BD.reglasEnBd).toBe(true);
    for (const codigo of Object.keys(FOTO.indicadores)) expect(META_BD.indicadores[codigo]?.regla, codigo).toBeDefined();
  });

  it("la tabla coincide con el dorado", async () => {
    await expect(tabla()).toMatchFileSnapshot(DORADO);
  });

  it("ningún indicador del catálogo cae al último recurso, y el último recurso nunca suma", () => {
    expect(Object.keys(FOTO.indicadores).filter((c) => porDefecto(c, null))).toEqual([]);
    for (const f of filas()) {
      if (f.origen === "sin_regla") expect(f.agg, f.codigo).toEqual(NO_AGREGABLE);
      // Lo que queda sin regla no es un indicador del catálogo (la sonda, `censo`).
      if (f.origen === "sin_regla") expect(Object.hasOwn(FOTO.indicadores, f.codigo), f.codigo).toBe(false);
    }
  });

  it("los 21 que sumaban por error tienen su regla de la 162", () => {
    expect(Object.keys(CORREGIDOS)).toHaveLength(21);
    for (const [codigo, ahora] of Object.entries(CORREGIDOS)) {
      expect(indicadorAgg(codigo), codigo).toEqual(ahora);
      expect(reglaEfectiva(codigo).origen, codigo).toBe("indicador");
      expect(esAutocompletable(codigo), codigo).toBe(ahora.modo !== "no_agregable");
    }
  });

  it("un alias se agrega como su destino", () => {
    for (const viejo of ALIAS_BD) {
      const r = resolverAlias(viejo);
      expect(indicadorAgg(viejo), viejo).toEqual(indicadorAgg(r.codigo, r.dimensiones));
      expect(esAutocompletable(viejo), viejo).toBe(esAutocompletable(r.codigo, r.dimensiones));
    }
  });

  it("sin reglas en el registro (antes del arranque, o la BD sin la 161) ninguna fila se agrega", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      for (const meta of [META_VACIO, { ...META_BD, reglasEnBd: false }]) {
        registrarMetaDato(meta);
        for (const f of filas()) {
          expect(f, `${f.codigo} ${expr(f.dims)}`).toMatchObject({ agg: NO_AGREGABLE, origen: "sin_catalogo" });
          expect(esAutocompletable(f.codigo, f.dims), f.codigo).toBe(false);
        }
      }
      // Se registra el error, una vez por bloque, no una por fila.
      expect(error).toHaveBeenCalledTimes(2);
    } finally {
      error.mockRestore();
    }
  });

  it("es sensible: cambiar la regla de `pib` en el registro cambia la tabla", () => {
    const base = tabla();
    const pib = META_BD.indicadores.pib;
    registrarMetaDato({
      ...META_BD,
      indicadores: {
        ...META_BD.indicadores,
        pib: { ...pib, regla: { agregacion: "media_ponderada", pesoIndicador: "poblacion" } },
      },
    });
    const mutada = tabla();
    registrarMetaDato(META_BD);
    expect(mutada).not.toBe(base);
    const rutaDorado = path.join(__dirname, DORADO);
    if (fs.existsSync(rutaDorado)) expect(mutada).not.toBe(fs.readFileSync(rutaDorado, "utf8"));
    const a = base.split("\n");
    const b = mutada.split("\n");
    expect(b).toHaveLength(a.length);
    const cambiadas = a.filter((l, i) => l !== b[i]);
    expect(cambiadas.length).toBeGreaterThan(0);
    for (const l of cambiadas) expect(l.startsWith("pib\t")).toBe(true);
    // Restaurado, la tabla vuelve a ser la de antes.
    expect(tabla()).toBe(base);
  });
});
