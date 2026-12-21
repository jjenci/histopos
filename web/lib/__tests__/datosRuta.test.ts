// @vitest-environment node
//
// `GET /api/datos` (fase 4, D2) con la BD DOBLADA: un mundo pequeño (el Mundo, un país con dos
// comunidades y tres provincias, una región M49) con su catálogo, su orden de fuentes y sus
// observaciones, y la ruta entera por encima (`servirDatos`, `leerContexto`, el resolvedor, la
// lectura, la reconstrucción, la licencia y el tope). Lo que fija:
//   · niveles mezclados con `u=`: cada ubicación con la fuente y el periodo de SU nivel, y la
//     resolución del nivel pedido no depende de `u=`;
//   · «lo último» es el último año de la TITULAR, no el de cualquier edición;
//   · la regla del 451 (todo bloqueado, algo, nada);
//   · el tope (400 `demasiadas_celdas`) y el semáforo de las grandes;
//   · `completar` cierra con la regla de la BD (`cerrar`): lo observado con peso es v·w/w, y sin
//     ningún peso la media es la de las hojas, como hoy;
//   · 503 con `Retry-After` ante un `statement_timeout`;
//   · periodos no anuales (un mes, un trimestre) y la ventana.
// El SQL de verdad lo fijan los tests con BD (`datosBd.test.ts`).

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import fixture from "./fixtures/metaDato.json";
import type { MetaDato } from "@/lib/core/metaDato";
import {
  celdasDe, claveDePedida, claveDeUbicacion, fuentesEnUsoDe, serieProcedenciaDe, ubicacionDeFila, urlDatos,
  type PeticionDatos, type RespuestaDatos,
} from "@/lib/core/datos";
import { REINTENTAR_TRAS_S } from "@/lib/errorBd";
import { intervaloDePeriodo, type Frecuencia } from "@/lib/core/tiempo";

interface Consulta {
  texto: string;
  valores: unknown[];
}

const bd = vi.hoisted(() => ({
  consultas: [] as { texto: string; valores: unknown[] }[],
  error: null as null | { code: string; en: RegExp },
  /** Unidades del nivel que cuenta el tope. */
  unidades: 3,
  /** Flags de las series de cada edición. */
  flags: {} as Record<string, { redistribuible: boolean | null; derivable: boolean | null }>,
  rollup: [] as unknown[][],
  /** El orden comodín de hoy (herencia `completarPorComodin`) por indicador. */
  comodin: {} as Record<string, string[]>,
  /** El orden de hoy de un (indicador, nivel) para la resolución (herencia `resolucionComoHoy`). */
  hoy: {} as Record<string, string[]>,
  /** Las entidades con dato fuera de la jerarquía (herencia `entidadesFueraDeLaJerarquia`). */
  fuera: [] as number[],
  /** Flags de licencia de una serie (por id) distintos de los de defecto. */
  licenciaSerie: {} as Record<number, Partial<Record<"redistribuible" | "derivable" | "comercial" | "copyleft", boolean>>>,
  /** El primer día de un periodo en el catálogo (`fechas`), por `edición|periodo`, si no es el de su etiqueta. */
  fechas: {} as Record<string, string>,
}));

vi.mock("@/lib/catalogo/metaDatoServidor", () => ({
  asegurarMetaDato: async () => fixture as unknown as MetaDato,
}));

// ─── El mundo doblado ────────────────────────────────────────────────────────

const MUNDO = 1;
const PAIS = 10;
const REGION = 150;
const C1 = 21;
const C2 = 22;
const P1 = 101;
const P2 = 102;
const P3 = 103;

const NIVELES = [
  { nivel: "mundo", esquema: "agregado_bm", alias_de: null, prioridad: 80, entidad_fija_id: null },
  { nivel: "pais", esquema: "iso_3166_1_alpha3", alias_de: null, prioridad: 70, entidad_fija_id: null },
  { nivel: "nacional", esquema: "iso_3166_1_alpha2", alias_de: "pais", prioridad: 90, entidad_fija_id: null },
  // Como en la BD: `nacion` es un nivel del esquema (sin observaciones), no un alias.
  { nivel: "nacion", esquema: "iso_3166_1_alpha2", alias_de: null, prioridad: 10, entidad_fija_id: null },
  { nivel: "ccaa", esquema: "ine_ccaa", alias_de: null, prioridad: 20, entidad_fija_id: null },
  { nivel: "provincia", esquema: "ine_provincia", alias_de: null, prioridad: 30, entidad_fija_id: null },
  { nivel: "region", esquema: "un_m49", alias_de: null, prioridad: 85, entidad_fija_id: null },
  { nivel: "subregion", esquema: "un_m49", alias_de: null, prioridad: 86, entidad_fija_id: null },
  { nivel: "adm1", esquema: "iso_3166_2", alias_de: null, prioridad: 40, entidad_fija_id: null },
];
const LOCALES = [
  { ambito: MUNDO, cartografia: "m49", rel: 1, profundidad: -2, nivel: "region" },
  { ambito: MUNDO, cartografia: "m49", rel: 2, profundidad: -1, nivel: "subregion" },
  { ambito: MUNDO, cartografia: "m49", rel: 3, profundidad: 0, nivel: "pais" },
  // Una cartografía del mundo con un nivel por debajo del país que no es la escalera de hoy (como `cgaz`).
  { ambito: MUNDO, cartografia: "cgaz", rel: 1, profundidad: -2, nivel: "region" },
  { ambito: MUNDO, cartografia: "cgaz", rel: 2, profundidad: -1, nivel: "subregion" },
  { ambito: MUNDO, cartografia: "cgaz", rel: 3, profundidad: 0, nivel: "pais" },
  { ambito: MUNDO, cartografia: "cgaz", rel: 4, profundidad: 1, nivel: "adm1" },
  { ambito: PAIS, cartografia: "ign", rel: 1, profundidad: 1, nivel: "ccaa" },
  { ambito: PAIS, cartografia: "ign", rel: 2, profundidad: 2, nivel: "provincia" },
];
const TOKENS: Record<string, { entidad: number | null; profundidad: number | null; camino: number[] | null; codigos: Record<string, string> }> = {
  "id:1": { entidad: MUNDO, profundidad: -3, camino: null, codigos: { agregado_bm: "WLD", un_m49: "001" } },
  "id:10": { entidad: PAIS, profundidad: 0, camino: [REGION, 39], codigos: { iso_3166_1_alpha3: "ESP", iso_3166_1_alpha2: "ES" } },
  "nacional:ES": { entidad: PAIS, profundidad: 0, camino: [REGION, 39], codigos: { iso_3166_1_alpha3: "ESP", iso_3166_1_alpha2: "ES" } },
  "id:102": { entidad: P2, profundidad: 2, camino: [REGION, 39, PAIS, C2], codigos: { ine_provincia: "02" } },
  "ine_provincia:02": { entidad: P2, profundidad: 2, camino: [REGION, 39, PAIS, C2], codigos: { ine_provincia: "02" } },
  "subregion:150": { entidad: REGION, profundidad: -2, camino: [], codigos: { un_m49: "150" } },
  "region:150": { entidad: REGION, profundidad: -2, camino: [], codigos: { un_m49: "150" } },
  "id:101": { entidad: P1, profundidad: 2, camino: [REGION, 39, PAIS, C1], codigos: { ine_provincia: "01" } },
  "id:21": { entidad: C1, profundidad: 1, camino: [REGION, 39, PAIS], codigos: { ine_ccaa: "01" } },
  "nacion:ES": { entidad: PAIS, profundidad: 0, camino: [REGION, 39], codigos: { iso_3166_1_alpha3: "ESP", iso_3166_1_alpha2: "ES" } },
  "id:404": { entidad: null, profundidad: null, camino: null, codigos: {} },
  // Una entidad a una profundidad sin nivel del dato (debajo de las provincias) nombrada como provincia.
  "provincia:99": { entidad: 999, profundidad: 3, camino: [REGION, 39, PAIS, C2, P2], codigos: { ine_provincia: "99" } },
};

type Celda = { indicador: string; metadata: object; dimensiones: object; nivel: string; source_id: string; periodos: string[] };
const CATALOGO: Celda[] = [
  // La población provincial: la titular (A) llega a 2021; la otra (B), a 2025.
  { indicador: "poblacion", metadata: {}, dimensiones: { normalizacion: "total" }, nivel: "provincia", source_id: "pobA", periodos: ["2020", "2021"] },
  { indicador: "poblacion", metadata: {}, dimensiones: { normalizacion: "total" }, nivel: "provincia", source_id: "pobB", periodos: ["2020", "2021", "2022", "2023", "2024", "2025"] },
  { indicador: "poblacion", metadata: {}, dimensiones: { normalizacion: "total" }, nivel: "mundo", source_id: "pobM", periodos: ["2022", "2023"] },
  // Las comunidades: una edición propia (la de su preferencia) hasta 2025; con `completar`, hoy manda
  // la del comodín (pobA, provincial, hasta 2021).
  { indicador: "poblacion", metadata: {}, dimensiones: { normalizacion: "total" }, nivel: "ccaa", source_id: "pobE", periodos: ["2024", "2025"] },
  // La renta, solo provincial: se reconstruye en las comunidades.
  { indicador: "renta", metadata: {}, dimensiones: { normalizacion: "per_capita" }, nivel: "provincia", source_id: "rentaA", periodos: ["2023"] },
  { indicador: "poblacion", metadata: {}, dimensiones: { normalizacion: "total" }, nivel: "provincia", source_id: "rentaA", periodos: ["2023"] },
  // Un mensual y un trimestral provinciales.
  { indicador: "paro_registrado", metadata: {}, dimensiones: { normalizacion: "total" }, nivel: "provincia", source_id: "paroA", periodos: ["2025-M05", "2025-M06", "2025-M07"] },
  // Y comunidades hasta 2024: con `completar` en comunidades, «lo último» es el de las comunidades.
  { indicador: "paro_registrado", metadata: {}, dimensiones: { normalizacion: "total" }, nivel: "ccaa", source_id: "paroA", periodos: ["2024-M11", "2024-M12"] },
  { indicador: "epa_tasa_paro", metadata: {}, dimensiones: {}, nivel: "provincia", source_id: "epaA", periodos: ["2024-T1", "2024-T2", "2024-T3", "2025-T1"] },
  // Los países: la edición de países llega a 2025; la de las series nacionales (el alias), a 2030.
  { indicador: "poblacion", metadata: {}, dimensiones: { normalizacion: "total" }, nivel: "pais", source_id: "pobP", periodos: ["2024", "2025"] },
  { indicador: "poblacion", metadata: {}, dimensiones: { normalizacion: "total" }, nivel: "nacional", source_id: "pobN", periodos: ["2029", "2030"] },
  // Y las dos publican también por debajo del país (en `adm1`, como `bea_regional`).
  { indicador: "poblacion", metadata: {}, dimensiones: { normalizacion: "total" }, nivel: "adm1", source_id: "pobN", periodos: ["2030"] },
  { indicador: "poblacion", metadata: {}, dimensiones: { normalizacion: "total" }, nivel: "adm1", source_id: "pobP", periodos: ["2025"] },
  // Una edición retirada (no está en `orden_fuentes`): solo se sirve fijada con `fuente=`.
  { indicador: "poblacion", metadata: {}, dimensiones: { normalizacion: "total" }, nivel: "provincia", source_id: "pobR", periodos: ["2020", "2021"] },
  // Un tipo de interés con una mensual ({}, desde 1980) y una diaria ({frecuencia: diaria}, 1985 y 2025).
  { indicador: "tipo_interes", metadata: {}, dimensiones: {}, nivel: "provincia", source_id: "tiA", periodos: ["1980-M01", "2024-M12", "2025-M12"] },
  { indicador: "tipo_interes", metadata: { frecuencia: "diaria" }, dimensiones: {}, nivel: "provincia", source_id: "tiA", periodos: ["1985-12-31", "2025-12-31"] },
  // Y una anual de 2024: con `t=2024` gana la etiqueta del año tal cual (`2024`), no la mayor (`2024-M12`).
  { indicador: "tipo_interes", metadata: { frecuencia: "anual" }, dimensiones: {}, nivel: "provincia", source_id: "tiA", periodos: ["2024"] },
  // Y una diaria a largo plazo (otra variante): pedida, solo cuentan sus series.
  { indicador: "tipo_interes", metadata: { frecuencia: "diaria", plazo: "largo" }, dimensiones: {}, nivel: "provincia", source_id: "tiA", periodos: ["2025-06-30"] },
  // Un diario y un semanal de la misma edición, con etiquetas de la misma forma: la variante por
  // defecto ({}, la «más total») es la diaria, y la semanal no se cuela en sus periodos.
  { indicador: "ipc", metadata: {}, dimensiones: {}, nivel: "provincia", source_id: "ipcA", periodos: ["2025-12-29", "2025-12-30"] },
  { indicador: "ipc", metadata: { frecuencia: "semanal" }, dimensiones: {}, nivel: "provincia", source_id: "ipcA", periodos: ["2025-12-24", "2025-12-31"] },
];
const EDICIONES = ["pobA", "pobB", "pobM", "rentaA", "paroA", "epaA", "pobP", "pobN", "ipcA", "pobE", "tiA", "pobR"].map((s) => ({
  source_id: s, dataset: `ds_${s}`, nombre: `Dataset ${s}`, vintage: "v1", estado: s === "pobR" ? "retirada" : "vigente",
}));
const FRECUENCIA: Record<string, string> = { paroA: "mensual", epaA: "trimestral", ipcA: "diaria", tiA: "mensual" };
/** La frecuencia de un grupo de series: la de su edición, o diaria si su metadata lo dice. */
const frecuenciaDe = (c: Celda) => ((c.metadata as Record<string, string>).frecuencia ?? FRECUENCIA[c.source_id] ?? "anual");
const ORDEN: Record<string, string[]> = {
  "poblacion provincia": ["pobA", "pobB"],
  "poblacion mundo": ["pobM"],
  "renta provincia": ["rentaA"],
  "paro_registrado provincia": ["paroA"],
  "paro_registrado ccaa": ["paroA"],
  "epa_tasa_paro provincia": ["epaA"],
  // Como la 175: el alias (las series nacionales) detrás de las ediciones del nivel.
  "poblacion pais": ["pobP", "pobN"],
  "poblacion ccaa": ["pobE"],
  "poblacion nacional": ["pobN"],
  "ipc provincia": ["ipcA"],
  "tipo_interes provincia": ["tiA"],
};

/** [entidad, código, periodo, valor, serie, cálculo, obs, snapshot, tipo] por (indicador, edición, nivel). */
type Obs = { indicador: string; source: string; nivel: string; entidad: number; codigo: string; periodo: string; valor: number; serie: number };
const OBS: Obs[] = [
  ...[2020, 2021].flatMap((a) => [P1, P2, P3].map((e, i) => ({
    indicador: "poblacion", source: "pobA", nivel: "provincia", entidad: e, codigo: `0${i + 1}`, periodo: String(a), valor: 1000 * (i + 1) + a, serie: 500 + i,
  }))),
  ...[2022, 2025].flatMap((a) => [P1, P2, P3].map((e, i) => ({
    indicador: "poblacion", source: "pobB", nivel: "provincia", entidad: e, codigo: `0${i + 1}`, periodo: String(a), valor: 2000 * (i + 1) + a, serie: 600,
  }))),
  ...["2022", "2023"].map((p) => ({ indicador: "poblacion", source: "pobM", nivel: "mundo", entidad: MUNDO, codigo: "WLD", periodo: p, valor: 8e9, serie: 700 })),
  ...["2025-M05", "2025-M06", "2025-M07"].flatMap((p, k) => [P1, P2].map((e, i) => ({
    indicador: "paro_registrado", source: "paroA", nivel: "provincia", entidad: e, codigo: `0${i + 1}`, periodo: p, valor: 10 * (k + 1) + i, serie: 800,
  }))),
  ...["2024-T2", "2024-T3"].map((p, k) => ({ indicador: "epa_tasa_paro", source: "epaA", nivel: "provincia", entidad: P1, codigo: "01", periodo: p, valor: 9 + k, serie: 900 })),
  ...["2024", "2025"].map((p) => ({ indicador: "poblacion", source: "pobP", nivel: "pais", entidad: PAIS, codigo: "ESP", periodo: p, valor: 47e6, serie: 1000 })),
  ...["2029", "2030"].map((p) => ({ indicador: "poblacion", source: "pobN", nivel: "nacional", entidad: PAIS, codigo: "ES", periodo: p, valor: 48e6, serie: 1100 })),
  ...[P1, P2, P3].map((e, i) => ({ indicador: "poblacion", source: "pobR", nivel: "provincia", entidad: e, codigo: `0${i + 1}`, periodo: "2021", valor: 7 + i, serie: 1400 })),
  ...[["1980-M01", 15], ["2024-M12", 3.2], ["2025-M12", 3.14], ["1985-12-31", 11.81], ["2025-12-31", 2.15], ["2024", 3], ["2025-06-30", 4.4]].map(([p, v]) => ({
    indicador: "tipo_interes", source: "tiA", nivel: "provincia", entidad: P1, codigo: "01", periodo: p as string, valor: v as number, serie: 1300,
  })),
  ...["2025-12-29", "2025-12-30", "2025-12-24", "2025-12-31"].map((p) => ({ indicador: "ipc", source: "ipcA", nivel: "provincia", entidad: P1, codigo: "01", periodo: p, valor: 110, serie: 1200 })),
];

// ─── El doble de postgres.js ─────────────────────────────────────────────────

const esFrag = (v: unknown): v is { __fragmento: Consulta } => !!v && typeof v === "object" && "__fragmento" in v;

function aplanar(strings: readonly string[], valores: unknown[]): Consulta {
  let texto = strings[0]!;
  const out: unknown[] = [];
  valores.forEach((v, i) => {
    if (esFrag(v)) {
      texto += v.__fragmento.texto;
      out.push(...v.__fragmento.valores);
    } else if (v && typeof v === "object" && "__json" in v) {
      texto += "?";
      out.push((v as { __json: unknown }).__json);
    } else {
      texto += "?";
      out.push(v);
    }
    texto += strings[i + 1];
  });
  return { texto: texto.replace(/--.*$/gm, ""), valores: out };
}

function filasDe(c: Consulta): unknown[] {
  const t = c.texto;
  const v = c.valores;
  if (/FROM indicadores\.nivel_esquema ne\s*$/.test(t.trim())) return NIVELES;
  if (/FROM indicadores\.nivel_esquema ne\s+JOIN geo\.entidad_codigo k/.test(t)) return bd.fuera.map((id) => ({ id }));
  if (/WITH declarado AS/.test(t)) {
    return [{ hay_nivel_dato: true, ambito: PAIS, cartografia: "ign", profundidad: 0, rel: [1, 2], niveles: ["ccaa", "provincia"], propios: ["nacion", "nacional"] }];
  }
  if (/FROM geo\.nivel_local l/.test(t)) return LOCALES;
  if (/WITH pedido AS/.test(t)) {
    const tokens = v[0] as string[];
    const cart = v[1] as string;
    const ok = cart === "ign" || cart === "m49" || cart === "cgaz";
    return tokens.map((tk, i) => {
      const x = TOKENS[tk] ?? { entidad: null, profundidad: null, camino: null, codigos: {} };
      const enCarto = x.entidad === MUNDO ? "m49" : x.entidad === REGION ? "m49" : "ign";
      return {
        i: i + 1, entidad: x.entidad, unidad: x.entidad, cartografia: x.entidad === null ? null : i === 0 ? (ok ? cart : "ign") : enCarto,
        cartografia_ok: ok, profundidad: x.profundidad, camino: x.camino, codigos: x.codigos,
      };
    });
  }
  if (/FROM indicadores\.catalogo_cobertura c\s+WHERE c\.indicador = \?\s*$/.test(t)) {
    // Con las columnas tipadas de la 177: la frecuencia de la celda, el primer día de cada periodo, sus
    // observaciones (las del doble) y el puesto de su metadata como texto.
    const celdas = CATALOGO.filter((c) => c.indicador === v[0]);
    const textos = [...new Set(celdas.map((c) => JSON.stringify(c.metadata)))].sort();
    return celdas.map((c) => ({
      ...c,
      frecuencia: frecuenciaDe(c),
      fechas: c.periodos.map((p) => bd.fechas[`${c.source_id}|${p}`] ?? intervaloDePeriodo(p, frecuenciaDe(c) as Frecuencia)?.inicio ?? null),
      n_obs: OBS.filter((o) => o.indicador === c.indicador && o.source === c.source_id && o.nivel === c.nivel && c.periodos.includes(o.periodo)).length,
      orden_metadata: textos.indexOf(JSON.stringify(c.metadata)) + 1,
    }));
  }
  if (/GROUP BY fs\.source_id, fs\.metadata, fs\.dimensiones, fs\.frecuencia/.test(t)) {
    const vistos = new Map<string, Celda>();
    for (const c of CATALOGO) if (c.indicador === v[0]) vistos.set(`${c.source_id} ${JSON.stringify(c.metadata)} ${JSON.stringify(c.dimensiones)}`, c);
    return [...vistos.values()].map((c) => ({
      source_id: c.source_id, metadata: c.metadata, dimensiones: c.dimensiones, frecuencia: frecuenciaDe(c), n: 3,
      unidades: ["personas"], redistribuible: bd.flags[c.source_id] ? bd.flags[c.source_id]!.redistribuible : true,
      derivable: bd.flags[c.source_id] ? bd.flags[c.source_id]!.derivable : true, comercial: true, copyleft: false, clasificacion: "evidencia",
    }));
  }
  if (/FROM indicadores\.dataset_version dv/.test(t)) return EDICIONES;
  if (/WITH pref AS \(/.test(t) && /p\.nivel = '\*'/.test(t)) {
    // El orden de hoy: con nivel '*' (completar), el comodín; con un nivel, el de ese nivel y detrás
    // las demás ediciones del indicador (las que no publican en él).
    const [ind, nivel] = v as [string, string];
    if (nivel === "*") return (bd.comodin[ind] ?? []).map((x) => ({ source_id: x }));
    const delNivel = ORDEN[`${ind} ${nivel}`] ?? [];
    const resto = [...new Set(CATALOGO.filter((c) => c.indicador === ind).map((c) => c.source_id))].filter((x) => !delNivel.includes(x));
    return [...(bd.hoy[`${ind} ${nivel}`] ?? [...delNivel, ...resto])].map((x) => ({ source_id: x }));
  }
  if (/indicadores\.orden_fuentes\(/.test(t)) {
    return (ORDEN[`${v[0]} ${v[1]}`] ?? []).map((s, i) => ({ source_id: s, orden: i }));
  }
  if (/count\(\*\)::float8 AS n FROM geo\.ubicacion_nivel/.test(t)) return [{ n: bd.unidades }];
  if (/count\(DISTINCT k\.entidad_id\)::float8 AS n FROM geo\.entidad_codigo/.test(t)) return [{ n: 1 }];
  if (/SELECT DISTINCT ON \(o\.entidad_id/.test(t) || /SELECT DISTINCT ON \(x\.entidad\)/.test(t)) {
    // La de `vigente` (D13b, ronda 1) lleva los periodos delante (el puesto de cada uno, en la barrera).
    const vig = /SELECT DISTINCT ON \(x\.entidad\)/.test(t);
    const [indicador, source, , nivel, periodos] = (vig ? [v[1], v[2], v[3], v[4], v[0]] : v) as [string, string, string, string, string[]];
    // El filtro de `u=` (entidades sueltas); el del ámbito (anclas) aquí deja pasar todo.
    const soloEntidades = !/FROM geo\.ubicacion_nivel u/.test(t) && /o\.entidad_id = ANY\(/.test(t)
      ? (v.find((x, i) => i > 4 && Array.isArray(x) && x.every((y) => typeof y === "number")) as number[] | undefined)
      : undefined;
    return OBS.filter((o) => o.indicador === indicador && o.source === source && o.nivel === nivel && periodos.includes(o.periodo)
      && (!soloEntidades || soloEntidades.includes(o.entidad)))
      .map((o) => [o.entidad, o.codigo, o.periodo, o.valor, o.serie, null, `${o.serie}-${o.periodo}-${o.entidad}`, null, null]);
  }
  if (/WITH obs_ind AS/.test(t)) return bd.rollup;
  // La herencia `datasetQueNoAplicaSinFiltro` (D3): la lectura `todas` (una fila por código, la serie de
  // menor id de cualquier edición). La variante y el periodo sin fuente salen del catálogo (D11a).
  if (/SELECT DISTINCT ON \(o\.codigo_ine\)/.test(t)) {
    const [indicador, nivel, periodos] = v as [string, string, string[]];
    const porCodigo = new Map<string, Obs>();
    for (const o of OBS) {
      if (o.indicador !== indicador || o.nivel !== nivel || !periodos.includes(o.periodo)) continue;
      const y = porCodigo.get(o.codigo);
      if (!y || o.serie < y.serie) porCodigo.set(o.codigo, o);
    }
    return [...porCodigo.values()].sort((a, b) => (a.codigo < b.codigo ? -1 : 1))
      .map((o) => [o.entidad, o.codigo, o.periodo, o.valor, o.serie, null, `${o.serie}-${o.periodo}-${o.entidad}`, null, null]);
  }
  if (/FROM raw\.raw_sources rs WHERE rs\.source_id = ANY/.test(t)) {
    return (v[0] as string[]).map((id) => ({
      source_id: id, name: `Fuente ${id}`, provider: "Proveedor", official_url: null, ingestion_status: "active",
      license: "CC BY 4.0", attribution_required: true,
    }));
  }
  if (/WHERE fs\.id = ANY/.test(t)) {
    return (v[0] as number[]).map((id) => ({
      id, unidad: "personas", atribucion: null, nombre: `serie ${id}`, serie_externa: null, metadata: {}, calculo: null,
      derivacion: {}, url: null, redistribuible: true, derivable: true, comercial: true, copyleft: false, clasificacion: "evidencia",
      ...bd.licenciaSerie[id],
    }));
  }
  return [];
}

vi.mock("@/lib/db", () => {
  const consulta = (c: Consulta) => {
    const ejecutar = () => {
      bd.consultas.push(c);
      if (bd.error && bd.error.en.test(c.texto)) {
        return Promise.reject(Object.assign(new Error(`error ${bd.error.code}`), { code: bd.error.code }));
      }
      return Promise.resolve(filasDe(c));
    };
    const q = {
      __fragmento: c,
      values: () => q,
      then: (ok: (f: unknown[]) => unknown, mal: (e: unknown) => unknown) => ejecutar().then(ok, mal),
    };
    return q;
  };
  const sql = (strings: TemplateStringsArray | string | readonly string[], ...valores: unknown[]) => {
    if (typeof strings === "string") return consulta({ texto: `"${strings}"`, valores: [] });
    if (!("raw" in (strings as object))) {
      const lista = strings as readonly string[];
      return consulta({ texto: `(${lista.map(() => "?").join(", ")})`, valores: [...lista] });
    }
    return consulta(aplanar(strings as TemplateStringsArray, valores));
  };
  sql.json = (x: unknown) => ({ __json: x });
  return { sql };
});

import { olvidarDatos } from "@/lib/datos/memoria";
import { servirDatos } from "@/lib/datos/servir";
import { olvidarEscaleras } from "@/lib/territorios/escaleraDato";
import { conTurno, Semaforo, SinTurno, UMBRAL_GRANDE } from "@/lib/datos/tope";
import { anioDeLaEdicionVigente } from "@/lib/datos/resolver";
import { MARGEN_POBLACION_POSTERIOR } from "@/lib/core/puntos";
import { leerPeticion, MAX_MARGEN_VIGENTE, validarPeticion } from "@/lib/core/datos";

async function pedir(p: PeticionDatos | string): Promise<Response> {
  const { GET } = await import("@/app/api/datos/route");
  const url = typeof p === "string" ? p : urlDatos(p);
  return GET(new NextRequest(`http://x${url}`));
}

async function datos(p: PeticionDatos): Promise<RespuestaDatos> {
  const r = await pedir(p);
  expect(r.status, JSON.stringify(await r.clone().json().catch(() => null))).toBe(200);
  return (await r.json()) as RespuestaDatos;
}

const POB = { indicador: "poblacion", dimensiones: { normalizacion: "total" } };
const base = (extra: Partial<PeticionDatos> = {}): PeticionDatos => ({
  medidas: [POB], ambito: "id:10", cartografia: "ign", nivel: "provincia", eje: { tipo: "corte", tiempo: { anio: 2021, instante: null } }, ...extra,
});

/** Las filas de una respuesta como (medida, clave, periodo) → valor. */
function celdas(r: RespuestaDatos): Record<string, number> {
  const out: Record<string, number> = {};
  for (let i = 0; i < r.filas.s.length; i++) {
    const m = r.series[r.filas.s[i]!]!.medida;
    out[`${m} ${claveDeUbicacion(r.ubicaciones[ubicacionDeFila(r.filas, i)]!)} ${r.periodos[r.filas.p[i]!]!.periodo}`] = r.filas.v[i]!;
  }
  return out;
}

beforeEach(() => {
  olvidarDatos();
  olvidarEscaleras();
  bd.comodin = { poblacion: ["pobA", "pobE", "pobB"], renta: ["rentaA"], paro_registrado: ["paroA"] };
  bd.hoy = {};
  bd.fuera = [];
  bd.licenciaSerie = {};
  bd.fechas = {};
  bd.consultas = [];
  bd.error = null;
  bd.unidades = 3;
  bd.flags = {};
  bd.rollup = [];
});
afterEach(() => vi.useRealTimers());

describe("/api/datos · la petición", () => {
  it("una petición que no cumple el contrato: 400 con todos sus errores, sin tocar la BD", async () => {
    const r = await pedir("/api/datos?ambito=id:10&periodo=2020");
    expect(r.status).toBe(400);
    const b = await r.json();
    expect(b.error).toBe("bad_request");
    expect(b.errores.map((e: { campo: string }) => e.campo).sort()).toEqual(["cartografia", "m", "periodo"]);
    expect(bd.consultas).toHaveLength(0);
  });

  it("un ámbito que no existe es un 404; una cartografía que no existe, un 400; un nivel que no es del dato, vacío (herencia)", async () => {
    expect((await pedir(base({ ambito: "id:404" }))).status).toBe(404);
    expect((await pedir(base({ cartografia: "no_existe" }))).status).toBe(400);
    // Herencia `nivelSinDatoComoHoy` (D6a): como hoy en `/api/indicadores`, 200 sin filas (el nivel no
    // tiene series), con la licencia de hoy; el ámbito y la cartografía se validan igual.
    const r = await pedir(base({ nivel: "no_existe" }));
    expect(r.status).toBe(200);
    const d = (await r.json()) as RespuestaDatos;
    expect(d.filas.s).toEqual([]);
    expect(d.medidas[0]!.porNivel.no_existe).toMatchObject({ estado: "sin_serie_en_nivel", periodoServido: null, cobertura: [] });
    expect(d.medidas[0]!.porNivel.no_existe!.hoy).toHaveProperty("licencia");
    expect((await pedir(base({ nivel: "no_existe", ambito: "id:404" }))).status).toBe(404);
    expect((await pedir(base({ nivel: "no_existe", cartografia: "no_existe" }))).status).toBe(400);
    // Sin la herencia, un 400.
    await expect(servirDatos(base({ nivel: "no_existe" }), { herencia: { nivelSinDatoComoHoy: false } }))
      .rejects.toMatchObject({ estado: 400, cuerpo: { message: expect.stringMatching(/nivel del dato desconocido/) } });
  });

  it("un indicador que no existe es un 404", async () => {
    expect((await pedir(base({ medidas: [{ indicador: "no_existe_ni_es_alias" }] }))).status).toBe(404);
  });

  it("un token de otro nivel: la respuesta nombra el nivel real y la URL canónica, el token por lo que es", async () => {
    const pedida = base({ ubicaciones: ["subregion:150", "ine_provincia:02"] });
    const r = await pedir(pedida);
    expect(r.status).toBe(200);
    const d = (await r.json()) as RespuestaDatos;
    expect(Object.keys(d.medidas[0]!.porNivel).sort()).toEqual(["provincia", "region"]);
    // La URL canónica: `urlDatos` de la petición con cada token por lo que es (el que ya lo nombra bien, tal cual).
    expect(r.headers.get("content-location")).toBe(urlDatos({ ...pedida, ubicaciones: ["region:150", "ine_provincia:02"] }));
    expect(r.headers.get("content-location")).not.toMatch(/subregion/);
    // Lo mismo en el ámbito.
    const a = await pedir(base({ ambito: "subregion:150", cartografia: "m49", nivel: "pais", eje: { tipo: "corte", tiempo: { anio: 2025, instante: null } } }));
    expect(a.headers.get("content-location")).toMatch(/[?&]ambito=region(%3A|:)150&/);
    // Bien nombrado, la URL canónica es la de la petición.
    const b = base();
    expect((await pedir(b)).headers.get("content-location")).toBe(urlDatos(b));
    // Con dato (Europa reconstruida desde sus países: sin la herencia `completarSoloEnEscaleraDeHoy`), la
    // ubicación dice su nivel y su clave de verdad.
    bd.rollup = [[REGION, "2025", "150", null, true, 0, 0, 5e8, 1, "pais", 1, 1, null]];
    const conDato = await servirDatos(
      base({ nivel: undefined, ubicaciones: ["subregion:150"], completar: true, eje: { tipo: "corte", tiempo: { anio: 2025, instante: null } } }),
      { herencia: { completarSoloEnEscaleraDeHoy: false } },
    );
    expect(conDato.ubicaciones).toEqual([expect.objectContaining({ entidad: REGION, nivel: "region", clave: "region:150" })]);
    expect(Object.keys(conDato.medidas[0]!.porNivel)).toEqual(["region"]);
    expect(Object.keys(celdas(conDato))).toEqual(["0 region:150 2025"]);
  });

  it("se aceptan los mismos tokens que /api/ubicaciones; uno con otro nivel se sirve en el de su posición, y se dice", async () => {
    // `subregion:150` resuelve la región Europa: se sirve como región (nunca como subregión en silencio).
    const d = await datos(base({ ubicaciones: ["subregion:150"] }));
    expect(d.medidas[0]!.porNivel.region).toBeDefined();
    expect(d.medidas[0]!.porNivel.subregion).toBeUndefined();
    expect((await datos(base({ ubicaciones: ["region:150"] }))).medidas[0]!.porNivel.region).toBeDefined();
    // Un alias del nivel de su posición vale tal cual: las series nacionales del país.
    const alias = await datos(base({ ubicaciones: ["nacional:ES"] }));
    expect(alias.medidas[0]!.porNivel.nacional).toBeDefined();
    expect(alias.medidas[0]!.porNivel.pais).toBeUndefined();
    // Sin nivel del dato en su posición, el que dice el token.
    expect((await datos(base({ ubicaciones: ["provincia:99"] }))).medidas[0]!.porNivel.provincia).toBeDefined();
    // El ámbito, cualquier token que resuelva (solo cuenta su entidad).
    expect((await pedir(base({ ambito: "subregion:150", cartografia: "m49", nivel: "pais" }))).status).toBe(200);
  });

  it("sin nivel ni u no hay nada que servir: 400", async () => {
    const { nivel: _n, ...sinNivel } = base();
    void _n;
    expect((await pedir(sinNivel)).status).toBe(400);
  });
});

describe("/api/datos · lo que se sirve", () => {
  it("un corte con t: la edición del año, la etiqueta, una fila por entidad, ETag y caché", async () => {
    const r = await pedir(base());
    expect(r.headers.get("etag")).toMatch(/^W\//);
    expect(r.headers.get("cache-control")).toBe("public, max-age=300, s-maxage=86400");
    const d = (await r.json()) as RespuestaDatos;
    expect(d.v).toBe(1);
    expect(d.periodos).toEqual([{ periodo: "2021", fecha: "2021-01-01", anio: 2021, frecuencia: "anual" }]);
    // Lo que se deduce no viaja: ni la clave `id:<entidad>` ni `u` (la fila i es la ubicación i).
    expect(d.ubicaciones.every((u) => u.clave === undefined)).toBe(true);
    expect(d.filas.u).toBeUndefined();
    expect(d.ubicaciones.map((u) => [claveDeUbicacion(u), u.codigo, u.nivel])).toEqual([
      ["id:101", "01", "provincia"], ["id:102", "02", "provincia"], ["id:103", "03", "provincia"],
    ]);
    expect(celdas(d)).toEqual({ "0 id:101 2021": 3021, "0 id:102 2021": 4021, "0 id:103 2021": 5021 });
    const m = d.medidas[0]!;
    expect(m.estado).toBe("ok");
    expect(m.porNivel.provincia!.resolucion[2021]!.usada!.sourceId).toBe("pobA");
    expect(m.porNivel.provincia!.periodoServido).toBe("2021");
    expect(m.porNivel.provincia!.cobertura.map((c) => [c.sourceId, c.rangos])).toEqual([
      ["pobA", [[2020, 2021]]], ["pobB", [[2020, 2025]]],
    ]);
    // Sin procedencia, `series` va agrupada por edición: una entrada, sin id de serie ni nombre.
    expect(d.series).toEqual([{
      medida: 0, serie: null, sourceId: "pobA", dataset: "ds_pobA", nombre: null, vintage: "v1", unidad: "personas",
      licencia: { redistribuible: true, derivable: true, comercial: true, copyleft: false, clasificacion: "evidencia" }, atribucion: null,
    }]);
    expect(d.filas.s).toEqual([0, 0, 0]);
  });

  it("`u` y la clave viajan cuando no se deducen: dos medidas, una ventana, un token que no es id:N", async () => {
    const PARO = { indicador: "paro_registrado", dimensiones: { normalizacion: "total" } };
    // Dos medidas: más filas que ubicaciones.
    const dos = await datos(base({ medidas: [POB, PARO], eje: { tipo: "corte", tiempo: { anio: 2025, instante: null } } }));
    expect(dos.filas.u).toBeDefined();
    expect(dos.filas.u!.length).toBe(dos.filas.s.length);
    // Una ventana: varios periodos por ubicación.
    const ventana = await datos(base({ medidas: [PARO], eje: { tipo: "ventana", hasta: { anio: 2025, instante: null }, n: 2 } }));
    expect(ventana.filas.u).toBeDefined();
    // Un token de `u=` que no es `id:N`: su clave viaja (y la de las demás no).
    const token = await datos(base({ ubicaciones: ["ine_provincia:02"] }));
    expect(token.ubicaciones.filter((u) => u.clave !== undefined).map((u) => u.clave)).toEqual(["ine_provincia:02"]);
    // (Aquí cada fila sigue siendo su ubicación, en orden: `u` no viaja.)
    expect(token.filas.u).toBeUndefined();
    expect(celdas(token)["0 ine_provincia:02 2021"]).toBe(4021);
    // Y todas se leen igual por `celdasDe`.
    expect(Object.keys(celdas(dos)).length).toBe(dos.filas.s.length);
  });

  it("con el detalle interno de D3 (`detalleSeries`), una entrada por serie, con su id y sin la procedencia", async () => {
    const d = await servirDatos(base(), { detalleSeries: true });
    expect(d.series.map((s) => s.serie)).toEqual([500, 501, 502]);
    expect(d.series.every((s) => s.procedencia === undefined)).toBe(true);
    expect(celdasDe(d).get(claveDePedida(POB))!.get("id:102")!.get("2021")!.serie).toBe(1);
  });

  it("«lo último» es el último año de la TITULAR (2021), no el de cualquier edición (2025)", async () => {
    const d = await datos(base({ eje: { tipo: "corte", tiempo: { anio: null, instante: null } } }));
    const n = d.medidas[0]!.porNivel.provincia!;
    expect(n.anioServido).toBe(2021);
    expect(n.periodoServido).toBe("2021");
    expect(Object.keys(n.resolucion)).toEqual(["2021"]);
  });

  it("un año que la titular no tiene lo sirve la siguiente, y se dice", async () => {
    const d = await datos(base({ eje: { tipo: "corte", tiempo: { anio: 2025, instante: null } } }));
    const res = d.medidas[0]!.porNivel.provincia!.resolucion[2025]!;
    expect(res.usada!.sourceId).toBe("pobB");
    expect(res.sustitucion).toEqual({ de: expect.objectContaining({ sourceId: "pobA" }), motivo: "no_cubre_anio" });
    expect(celdas(d)["0 id:101 2025"]).toBe(4025);
  });

  it("la fuente pedida es preferencia: con `fuente=pobB` sin t, lo último de pobB; con t, pobB si lo cubre", async () => {
    const d = await datos(base({ medidas: [{ ...POB, fuente: "pobB" }], eje: { tipo: "corte", tiempo: { anio: null, instante: null } } }));
    expect(d.medidas[0]!.porNivel.provincia!.periodoServido).toBe("2025");
    const t = await datos(base({ medidas: [{ ...POB, fuente: "pobB" }] }));
    expect(t.medidas[0]!.porNivel.provincia!.resolucion[2021]).toMatchObject({ usada: { sourceId: "pobB" }, explicita: true });
  });

  it("el ámbito filtra la lectura por el camino (salvo la raíz, que lo tiene todo)", async () => {
    await datos(base());
    const lectura = () => bd.consultas.filter((c) => /SELECT DISTINCT ON \(o\.entidad_id/.test(c.texto)).at(-1)!;
    // España es un país: por su `pais_id`, y solo las unidades de la profundidad del nivel.
    expect(lectura().texto).toMatch(/u\.pais_id = ANY\(\?::bigint\[\]\)/);
    expect(lectura().texto).toMatch(/u\.profundidad = \?::int/);
    expect(lectura().valores).toContainEqual([PAIS]);
    await datos(base({ ambito: "id:1", cartografia: "m49", nivel: "mundo", eje: { tipo: "corte", tiempo: { anio: 2023, instante: null } } }));
    expect(lectura().texto).not.toMatch(/geo\.ubicacion_nivel/);
  });

  it("niveles mezclados: u= el Mundo se sirve con la fuente y el periodo de SU nivel", async () => {
    const d = await datos(base({ ubicaciones: ["id:1"], eje: { tipo: "corte", tiempo: { anio: null, instante: null } } }));
    const m = d.medidas[0]!;
    expect(Object.keys(m.porNivel).sort()).toEqual(["mundo", "provincia"]);
    expect(m.porNivel.mundo!.resolucion[2023]!.usada!.sourceId).toBe("pobM");
    expect(m.porNivel.mundo!.periodoServido).toBe("2023");
    expect(m.porNivel.provincia!.periodoServido).toBe("2021");
    expect(celdas(d)["0 id:1 2023"]).toBe(8e9);
    expect(d.ubicaciones.find((u) => claveDeUbicacion(u) === "id:1")).toEqual({ entidad: MUNDO, codigo: "WLD", nivel: "mundo" });
  });

  it("el año servido y la resolución del nivel no dependen de u=", async () => {
    const sin = await datos(base({ eje: { tipo: "corte", tiempo: { anio: null, instante: null } } }));
    olvidarDatos();
    const con = await datos(base({ ubicaciones: ["id:1", "id:102"], eje: { tipo: "corte", tiempo: { anio: null, instante: null } } }));
    expect(con.medidas[0]!.porNivel.provincia).toEqual(sin.medidas[0]!.porNivel.provincia);
    // La provincia de u= que ya está en el nivel no da dos filas en la misma celda.
    expect(Object.keys(celdas(con)).filter((k) => k.includes("id:102"))).toEqual(["0 id:102 2021"]);
  });

  it("un mes: t=2025-06-15 sirve el mes que lo contiene; t=2025 el último mes con dato", async () => {
    const PARO = { indicador: "paro_registrado", dimensiones: { normalizacion: "total" } };
    const dia = await datos(base({ medidas: [PARO], eje: { tipo: "corte", tiempo: { anio: 2025, instante: "2025-06-15" } } }));
    expect(dia.periodos).toEqual([{ periodo: "2025-M06", fecha: "2025-06-01", anio: 2025, frecuencia: "mensual" }]);
    expect(dia.medidas[0]!.porNivel.provincia!.frecuencia).toBe("mensual");
    const anio = await datos(base({ medidas: [PARO], eje: { tipo: "corte", tiempo: { anio: 2025, instante: null } } }));
    expect(anio.medidas[0]!.porNivel.provincia!.periodoServido).toBe("2025-M07");
  });

  it("un trimestre: t=2024 el último trimestre con dato de 2024; una ventana de 3 cruza el año", async () => {
    const EPA = { indicador: "epa_tasa_paro" };
    const t = await datos(base({ medidas: [EPA], eje: { tipo: "corte", tiempo: { anio: 2024, instante: null } } }));
    expect(t.medidas[0]!.porNivel.provincia!.periodoServido).toBe("2024-T3");
    expect(t.periodos[0]).toEqual({ periodo: "2024-T3", fecha: "2024-07-01", anio: 2024, frecuencia: "trimestral" });
    const v = await datos(base({ medidas: [EPA], eje: { tipo: "ventana", hasta: { anio: 2025, instante: null }, n: 3 } }));
    // Los 3 últimos con dato hasta 2025: 2024-T2, 2024-T3, 2025-T1 (el catálogo los tiene; la BD, los dos de 2024).
    expect(Object.keys(v.medidas[0]!.porNivel.provincia!.resolucion).sort()).toEqual(["2024", "2025"]);
    expect(v.periodos.map((p) => p.periodo).sort()).toEqual(["2024-T2", "2024-T3"]);
  });

  it("el año, el orden y el día de cada periodo salen del catálogo (`fechas`, D11a), no de su etiqueta", async () => {
    // Un catálogo que da otros primeros días que las etiquetas: lo que decide es el catálogo.
    bd.fechas = { "epaA|2024-T2": "2024-09-01", "epaA|2024-T3": "2024-04-01", "epaA|2025-T1": "2023-01-01" };
    const EPA = { indicador: "epa_tasa_paro" };
    const t = await datos(base({ medidas: [EPA], eje: { tipo: "corte", tiempo: { anio: 2024, instante: null } } }));
    expect(t.medidas[0]!.porNivel.provincia!.periodoServido).toBe("2024-T2");
    expect(t.periodos[0]).toEqual({ periodo: "2024-T2", fecha: "2024-09-01", anio: 2024, frecuencia: "trimestral" });
    // Un día: el periodo que lo contiene por su primer día y su frecuencia (septiembre-noviembre).
    const dia = await datos(base({ medidas: [EPA], eje: { tipo: "corte", tiempo: { anio: 2024, instante: "2024-10-15" } } }));
    expect(dia.medidas[0]!.porNivel.provincia!.periodoServido).toBe("2024-T2");
    // «Lo último» es el último año de la titular por esas fechas (2024: el 2025-T1 empieza en 2023).
    const ultimo = await datos(base({ medidas: [EPA], eje: { tipo: "corte", tiempo: { anio: null, instante: null } } }));
    expect(ultimo.medidas[0]!.porNivel.provincia!.anioServido).toBe(2024);
    // Una ventana de 2: los dos últimos por su primer día (T3 y T2; T1 queda fuera), con sus días.
    const v = await datos(base({ medidas: [EPA], eje: { tipo: "ventana", hasta: { anio: 2024, instante: null }, n: 2 } }));
    expect(v.periodos.map((p) => [p.periodo, p.fecha]).sort()).toEqual([["2024-T2", "2024-09-01"], ["2024-T3", "2024-04-01"]]);
    // Lo que se lee va en orden cronológico por su primer día aunque la ventana recorra los años hacia
    // atrás (el orden decide el último de cada ubicación con `regla=vigente`).
    bd.consultas = [];
    olvidarDatos();
    await datos(base({ medidas: [EPA], eje: { tipo: "ventana", hasta: { anio: 2025, instante: null }, n: 4 } }));
    const lectura = bd.consultas.find((c) => /SELECT DISTINCT ON \(o\.entidad_id, o\.periodo\)/.test(c.texto))!;
    expect(lectura.valores.find((x) => Array.isArray(x) && x.includes("2024-T1"))).toEqual(["2025-T1", "2024-T1", "2024-T3", "2024-T2"]);
  });

  it("un año que solo cubre el alias del nivel (las series nacionales) no pinta ese país en el mapa de países", async () => {
    const mundo = (anio: number | null) => base({ ambito: "id:1", cartografia: "m49", nivel: "pais", eje: { tipo: "corte", tiempo: { anio, instante: null } } });
    const d = await datos(mundo(2030));
    expect(d.filas.s).toEqual([]);
    expect(d.medidas[0]!.porNivel.pais!.estado).toBe("sin_dato");
    expect(d.medidas[0]!.porNivel.pais!.cobertura.map((c) => [c.sourceId, c.rangos])).toEqual([["pobP", [[2024, 2025]]], ["pobN", []]]);
    // Y «lo último» es el de la edición del nivel.
    expect((await datos(mundo(null))).medidas[0]!.porNivel.pais!.periodoServido).toBe("2025");
  });

  it("una edición con una serie diaria y otra semanal: una sola frecuencia, la de la variante por defecto", async () => {
    const d = await servirDatos(base({ medidas: [{ indicador: "ipc" }], eje: { tipo: "corte", tiempo: { anio: 2025, instante: null } } }),
      { herencia: { frecuenciaPorUltimoPeriodo: false } });
    const n = d.medidas[0]!.porNivel.provincia!;
    expect(n.frecuencia).toBe("diaria");
    expect(n.periodoServido).toBe("2025-12-30");
    expect(d.periodos.map((p) => p.frecuencia)).toEqual(["diaria"]);
    // Pedida la semanal, la semanal (su última semana de 2025).
    const semanal = await datos(base({ medidas: [{ indicador: "ipc", frecuencia: "semanal" }], eje: { tipo: "corte", tiempo: { anio: 2025, instante: null } } }));
    expect(semanal.medidas[0]!.porNivel.provincia!.frecuencia).toBe("semanal");
    expect(semanal.medidas[0]!.porNivel.provincia!.periodoServido).toBe("2025-12-31");
    const q = bd.consultas.filter((c) => /SELECT DISTINCT ON \(o\.entidad_id/.test(c.texto)).at(-1)!;
    expect(q.valores[2]).toBe("semanal");
  });

  it("una ventana con u= de otro nivel: el Mundo se sirve en los años de la ventana del nivel pedido", async () => {
    // Provincias: los 2 últimos periodos hasta 2022 son 2021 (pobA) y 2022 (pobB); el Mundo tiene 2022 y 2023.
    const d = await datos(base({ ubicaciones: ["id:1"], eje: { tipo: "ventana", hasta: { anio: 2022, instante: null }, n: 2 } }));
    const c = celdas(d);
    expect(Object.keys(c).filter((k) => k.includes("id:1 ")).sort()).toEqual(["0 id:1 2022"]);
    expect(Object.keys(c).filter((k) => k.includes("id:101")).sort()).toEqual(["0 id:101 2021", "0 id:101 2022"]);
  });

  it("un rango: cada año con la edición que lo cubre", async () => {
    const d = await datos(base({ eje: { tipo: "rango", desde: 2020, hasta: 2025 } }));
    const res = d.medidas[0]!.porNivel.provincia!.resolucion;
    expect(Object.fromEntries(Object.entries(res).map(([a, r]) => [a, r.usada!.sourceId]))).toEqual({
      2020: "pobA", 2021: "pobA", 2022: "pobB", 2023: "pobB", 2024: "pobB", 2025: "pobB",
    });
    expect(new Set(d.periodos.map((p) => p.periodo))).toEqual(new Set(["2020", "2021", "2022", "2025"]));
  });
});

describe("/api/datos · herencia (lo de hoy hasta que decida el dueño)", () => {
  const comunidades = (extra: Partial<PeticionDatos> = {}) =>
    base({ nivel: "ccaa", completar: true, eje: { tipo: "corte", tiempo: { anio: null, instante: null } }, ...extra });
  const rollupDe = () => bd.consultas.find((x) => /WITH obs_ind AS/.test(x.texto));

  it("completarPorComodin (true, por defecto): con completar en la escalera de hoy, la del comodín (pobA, 2021, reconstruida)", async () => {
    const d = await datos(comunidades());
    const n = d.medidas[0]!.porNivel.ccaa!;
    expect(Object.keys(n.resolucion)).toEqual(["2021"]);
    expect(n.resolucion[2021]!.usada!.sourceId).toBe("pobA");
    expect(rollupDe()!.valores).toContain("pobA");
    expect(rollupDe()!.valores).toContainEqual(["2021"]);
  });

  it("completarPorComodin=false: la preferencia del nivel (pobE, 2025, propia)", async () => {
    const d = await servirDatos(comunidades(), { herencia: { completarPorComodin: false } });
    const n = d.medidas[0]!.porNivel.ccaa!;
    expect(Object.keys(n.resolucion)).toEqual(["2025"]);
    expect(n.resolucion[2025]!.usada!.sourceId).toBe("pobE");
    expect(rollupDe()!.valores).toContain("pobE");
  });

  it("completarPorComodin: si la primera del comodín no publica en la escalera, hoy no hay dato (0 filas)", async () => {
    bd.comodin = { poblacion: ["pobP", "pobE", "pobA"] };
    const hoy = await datos(comunidades());
    expect(hoy.filas.s).toEqual([]);
    expect(hoy.medidas[0]!.porNivel.ccaa!.estado).toBe("sin_dato");
    // Ni siquiera se resuelve un año: hoy, sin fuente con dato en la escalera, no hay «lo último».
    expect(hoy.medidas[0]!.porNivel.ccaa!.resolucion).toEqual({});
    expect(rollupDe()).toBeUndefined();
    olvidarDatos();
    const nueva = await servirDatos(comunidades(), { herencia: { completarPorComodin: false } });
    expect(Object.keys(nueva.medidas[0]!.porNivel.ccaa!.resolucion)).toEqual(["2025"]);
  });

  it("completarPorComodin no toca lo que hoy no es escalera ni lo que no pide completar", async () => {
    // (Sin `licenciaComoHoy`, que con `completar` pide la licencia de hoy con el comodín: la de la ruta vieja.)
    const sinLicencia = { herencia: { licenciaComoHoy: false } };
    await servirDatos(base({ nivel: "ccaa", eje: { tipo: "corte", tiempo: { anio: null, instante: null } } }), sinLicencia);
    expect(bd.consultas.some((c) => /p\.nivel = '\*'/.test(c.texto) && c.valores[1] === "*")).toBe(false);
    // Ni lo que pide completar en un nivel que hoy no tiene escalera (los países del mundo).
    await servirDatos(base({ ambito: "id:1", cartografia: "m49", nivel: "pais", completar: true, eje: { tipo: "corte", tiempo: { anio: null, instante: null } } }), sinLicencia);
    expect(bd.consultas.some((c) => /p\.nivel = '\*'/.test(c.texto) && c.valores[1] === "*")).toBe(false);
  });

  it("resolucionComoHoy (true): la preferida de hoy puede ser una edición que no publica en el nivel; en false, la titular del nivel", async () => {
    // Hoy, en las provincias, la primera del orden es pobM (solo publica en el Mundo).
    bd.hoy = { "poblacion provincia": ["pobM", "pobA", "pobB"] };
    const hoy = await datos(base());
    expect(hoy.medidas[0]!.porNivel.provincia!.resolucion[2021]).toMatchObject({
      usada: { sourceId: "pobA" }, preferida: { sourceId: "pobM" }, sustitucion: { de: { sourceId: "pobM" }, motivo: "no_cubre_nivel" },
    });
    olvidarDatos();
    const nueva = await servirDatos(base(), { herencia: { resolucionComoHoy: false } });
    expect(nueva.medidas[0]!.porNivel.provincia!.resolucion[2021]).toMatchObject({ usada: { sourceId: "pobA" }, preferida: { sourceId: "pobA" }, sustitucion: null });
    // Las cifras, las mismas.
    expect(celdas(hoy)).toEqual(celdas(nueva));
  });

  it("resolucionComoHoy: donde nadie publica la expresión en el nivel, hoy hay resolución sin dato; en false, ninguna", async () => {
    const enCcaa = base({ medidas: [{ indicador: "renta", dimensiones: { normalizacion: "per_capita" } }], nivel: "ccaa", eje: { tipo: "corte", tiempo: { anio: 2023, instante: null } } });
    const hoy = await datos(enCcaa);
    expect(hoy.medidas[0]!.porNivel.ccaa!.resolucion[2023]).toMatchObject({ sinDato: true, usada: null, preferida: { sourceId: "rentaA" } });
    olvidarDatos();
    const nueva = await servirDatos(enCcaa, { herencia: { resolucionComoHoy: false } });
    expect(nueva.medidas[0]!.porNivel.ccaa!.resolucion).toEqual({});
  });

  it("frecuenciaPorUltimoPeriodo (true): sin año, la frecuencia del periodo más reciente (la semanal, 2025-12-31)", async () => {
    const d = await datos(base({ medidas: [{ indicador: "ipc" }], eje: { tipo: "corte", tiempo: { anio: null, instante: null } } }));
    expect(d.medidas[0]!.porNivel.provincia!.frecuencia).toBe("semanal");
    expect(d.medidas[0]!.porNivel.provincia!.periodoServido).toBe("2025-12-31");
  });

  it("frecuenciaPorUltimoPeriodo=false: la de la variante titular (la diaria); con año, la titular en los dos", async () => {
    const sinAnio = { medidas: [{ indicador: "ipc" }], eje: { tipo: "corte", tiempo: { anio: null, instante: null } } } as const;
    const d = await servirDatos(base(sinAnio), { herencia: { frecuenciaPorUltimoPeriodo: false } });
    expect(d.medidas[0]!.porNivel.provincia!.frecuencia).toBe("diaria");
    expect(d.medidas[0]!.porNivel.provincia!.periodoServido).toBe("2025-12-30");
    const conAnio = await servirDatos(base({ medidas: [{ indicador: "ipc" }], eje: { tipo: "corte", tiempo: { anio: 2025, instante: null } } }),
      { herencia: { frecuenciaPorUltimoPeriodo: false } });
    expect(conAnio.medidas[0]!.porNivel.provincia!.frecuencia).toBe("diaria");
  });

  describe("frecuenciaPorUltimoPeriodo con una mensual (desde 1980) y una diaria (1985 y 2025) en la variante {}", () => {
    const TI = { indicador: "tipo_interes" };
    const corte = (anio: number | null) => base({ medidas: [TI], eje: { tipo: "corte", tiempo: { anio, instante: null } } });
    const servido = (r: RespuestaDatos) => [r.medidas[0]!.porNivel.provincia!.frecuencia, r.medidas[0]!.porNivel.provincia!.periodoServido];

    it("con herencia: sin año, la del periodo más reciente (la diaria); 2025, la etiqueta mayor del año (la mensual); 1985, la diaria", async () => {
      expect(servido(await datos(corte(null)))).toEqual(["diaria", "2025-12-31"]);
      expect(servido(await datos(corte(2025)))).toEqual(["mensual", "2025-M12"]);
      expect(servido(await datos(corte(1985)))).toEqual(["diaria", "1985-12-31"]);
      expect(celdas(await datos(corte(1985)))["0 id:101 1985-12-31"]).toBe(11.81);
      // Con una variante pedida, solo sus series: la diaria a largo plazo de 2025 (no la mensual, que es
      // mayor como texto).
      const largo = await datos(base({ medidas: [{ ...TI, variante: { plazo: "largo" } }], eje: { tipo: "corte", tiempo: { anio: 2025, instante: null } } }));
      expect(servido(largo)).toEqual(["diaria", "2025-06-30"]);
      // Como `etiquetaDeAnio`: la etiqueta igual al año pedido va antes que la mayor.
      expect(servido(await datos(corte(2024)))).toEqual(["anual", "2024"]);
      expect(celdas(await datos(corte(2024)))).toEqual({ "0 id:101 2024": 3 });
    });

    it("sin herencia: la de la variante titular (la mensual) en todos los años; 1985 sin dato", async () => {
      const no = { herencia: { frecuenciaPorUltimoPeriodo: false } };
      expect(servido(await servirDatos(corte(null), no))).toEqual(["mensual", "2025-M12"]);
      const r1985 = await servirDatos(corte(1985), no);
      expect(r1985.medidas[0]!.porNivel.provincia!.estado).toBe("sin_dato");
      expect(r1985.medidas[0]!.porNivel.provincia!.frecuencia).toBe("mensual");
    });
  });
});

describe("/api/datos · procedencia", () => {
  it("con procedencia=1: la de cada serie, las capturas por fila y las fuentes, en la forma que lee hoy el Linaje", async () => {
    const d = await datos(base({ procedencia: true }));
    expect(d.filas.k).toEqual([-1, -1, -1]);
    expect(d.capturas).toEqual([]);
    expect(d.series[0]!.procedencia).toEqual({
      serieNombre: "serie 500", serieExterna: null, variante: null, calculo: "observado", derivacion: null, url: null,
    });
    const m = d.medidas[0]!;
    expect(m.fuentes?.map((f) => [f.sourceId, f.nombre, f.licencia.texto])).toEqual([["pobA", "Fuente pobA", "CC BY 4.0"]]);
    const celdas = celdasDe(d).get(claveDePedida(POB))!;
    const celda = celdas.get("id:101")!.get("2021")!;
    expect(serieProcedenciaDe(d, celda, "id:101", "2021")).toMatchObject({ serieId: 500, indicador: "poblacion", nivel: "provincia", periodo: "2021" });
    expect(fuentesEnUsoDe(d, m.clave, "provincia")).toEqual([expect.objectContaining({ sourceId: "pobA", nSeries: 3, unidad: "personas", periodo: "2021" })]);
  });

  it("sin procedencia=1 no viaja nada de eso", async () => {
    const d = await datos(base());
    expect(d.filas.k).toBeUndefined();
    expect(d.capturas).toBeUndefined();
    expect(d.series[0]!.procedencia).toBeUndefined();
    expect(d.medidas[0]!.fuentes).toBeUndefined();
    // La respuesta cumple el contrato: `celdasDe` la lee sin lanzar.
    expect(celdasDe(d).get(claveDePedida(POB))!.size).toBe(3);
  });
});

describe("/api/datos · licencia (un solo 451)", () => {
  it("todo lo pedido bloqueado: 451 sin caché, con la fuente y el flag", async () => {
    bd.flags.pobA = { redistribuible: false, derivable: true };
    const r = await pedir(base());
    expect(r.status).toBe(451);
    expect(r.headers.get("cache-control")).toBe("no-store");
    const b = await r.json();
    expect(b).toMatchObject({ error: "licencia", flag: "redistribuible", fuente: "pobA" });
    expect(b.bloqueados).toEqual([{ medida: expect.any(String), nivel: "provincia", anio: 2021, fuente: "pobA", flag: "redistribuible" }]);
    expect(bd.consultas.some((c) => /SELECT DISTINCT ON \(o\.entidad_id/.test(c.texto))).toBe(false);
  });

  it("una de dos medidas bloqueada: 200 con lo servible, y la otra dice `bloqueada` y su año", async () => {
    bd.flags.pobA = { redistribuible: false, derivable: true };
    const d = await datos(base({ medidas: [POB, { indicador: "paro_registrado", dimensiones: { normalizacion: "total" } }], eje: { tipo: "corte", tiempo: { anio: null, instante: null } } }));
    const pob = d.medidas.find((m) => m.indicador === "poblacion")!;
    const paro = d.medidas.find((m) => m.indicador === "paro_registrado")!;
    expect(pob.estado).toBe("bloqueada");
    expect(pob.porNivel.provincia!.bloqueados).toEqual({ 2021: "redistribuible" });
    expect(paro.estado).toBe("ok");
  });

  it("un rango con un año bloqueado: 200 con los demás", async () => {
    bd.flags.pobA = { redistribuible: null, derivable: true };
    const d = await datos(base({ eje: { tipo: "rango", desde: 2020, hasta: 2025 } }));
    expect(d.medidas[0]!.porNivel.provincia!.bloqueados).toEqual({ 2020: "redistribuible", 2021: "redistribuible" });
    expect(new Set(d.periodos.map((p) => p.periodo))).toEqual(new Set(["2022", "2025"]));
  });

  it("nada bloqueado: 200 sin `bloqueados`; y vacío (sin dato) no es un 451", async () => {
    const d = await datos(base());
    expect(d.medidas[0]!.porNivel.provincia!.bloqueados).toBeUndefined();
    const vacio = await datos(base({ eje: { tipo: "corte", tiempo: { anio: 1900, instante: null } } }));
    expect(vacio.medidas[0]!.estado).toBe("sin_dato");
    // Con una variante que no casa con ninguna serie, el año pedido se resuelve igual (sin dato).
    const sinVariante = await datos(base({ medidas: [{ ...POB, variante: { sexo: "nadie" } }] }));
    expect(sinVariante.medidas[0]!.porNivel.provincia!.resolucion[2021]).toMatchObject({ sinDato: true, usada: null, preferida: { sourceId: "pobA" } });
    // El año pedido se resuelve igual: nadie lo cubre, y se dice quién lo habría servido.
    expect(vacio.medidas[0]!.porNivel.provincia!.resolucion[1900]).toMatchObject({ sinDato: true, usada: null, preferida: { sourceId: "pobA" } });
  });
});

describe("/api/datos · completar", () => {
  const RENTA = { indicador: "renta", dimensiones: { normalizacion: "per_capita" } };
  // [entidad, periodo, código, serie, reconstruida, wnum, wden, snum, scnt, origen, nHijos, nHijosTotal, coberturaPeso]
  it("cierra con la regla de la BD: lo observado con peso es v·w/w; lo reconstruido, Σv·w/Σw", async () => {
    bd.rollup = [
      [P1, "2023", "01", 1001, false, 30000.1 * 7, 7, 30000.1, 1, null, 0, 0, null],
      [C2, "2023", "08", null, true, 20000 * 3 + 40000 * 1, 4, 60000, 2, "provincia", 2, 2, 1],
    ];
    const d = await datos(base({ medidas: [RENTA], nivel: "ccaa", completar: true, eje: { tipo: "corte", tiempo: { anio: 2023, instante: null } } }));
    const c = celdas(d);
    expect(c["0 id:101 2023"]).toBe((30000.1 * 7) / 7);
    expect(c["0 id:22 2023"]).toBe(25000);
    const i = d.filas.s.findIndex((_, j) => claveDeUbicacion(d.ubicaciones[ubicacionDeFila(d.filas, j)]!) === "id:22");
    expect(d.filas.o?.[i]).toEqual({ tipo: "reconstruido", nivelOrigen: "provincia", nHijos: 2, nHijosTotal: 2, coberturaPeso: 1 });
    // Lo reconstruido va a una serie `null` de su edición.
    expect(d.series[d.filas.s[i]!]).toMatchObject({ serie: null, sourceId: "rentaA", unidad: "personas" });
    expect(d.medidas[0]!.porNivel.ccaa!.completado).toEqual({ hecho: true });
    const q = bd.consultas.find((x) => /WITH obs_ind AS/.test(x.texto))!;
    expect(q.valores).toContain("poblacion");
    // Lo de debajo alimenta solo si es derivable (en lo observado y en su peso), y las sumas van en un
    // orden fijo (el de hoy: los decimales no dependen del plan).
    expect(q.texto.match(/OR COALESCE\(fs\.derivable, rs\.derivable\) IS TRUE\)/g)).toHaveLength(2);
    expect(q.texto).toMatch(/sum\(s\.wnum ORDER BY s\.reconstruida, s\.codigo, s\.hijo\)/);
  });

  it("sin ningún peso, la media es la simple de las hojas (Σv/n), como hoy (decisión 3 del dueño)", async () => {
    // Una comunidad con tres municipios de renta 10, 20 y 60 y ninguna población: 30, no la media
    // de sus provincias. Hoy pasa con la renta por comunidades (Cataluña 41.473,98 €).
    bd.rollup = [[C1, "2023", "07", null, true, 0, 0, 90, 3, "provincia", 3, 3, null]];
    const d = await datos(base({ medidas: [RENTA], nivel: "ccaa", completar: true, eje: { tipo: "corte", tiempo: { anio: 2023, instante: null } } }));
    expect(celdas(d)["0 id:21 2023"]).toBe(30);
  });

  it("«lo último» con completar es el del primer nivel con dato de arriba abajo (el pedido), no el de debajo", async () => {
    bd.rollup = [[C1, "2024-M12", "07", 1300, false, 0, 0, 5, 1, null, 0, 0, null]];
    const d = await datos(base({ medidas: [{ indicador: "paro_registrado", dimensiones: { normalizacion: "total" } }], nivel: "ccaa", completar: true, eje: { tipo: "corte", tiempo: { anio: null, instante: null } } }));
    expect(d.medidas[0]!.porNivel.ccaa!.periodoServido).toBe("2024-M12");
    const q = bd.consultas.find((x) => /WITH obs_ind AS/.test(x.texto))!;
    expect(q.valores).toContainEqual(["2024-M12"]);
    // La cobertura sigue siendo la de todos los niveles.
    expect(d.medidas[0]!.porNivel.ccaa!.cobertura[0]!.rangos).toEqual([[2024, 2025]]);
  });

  it("una medida que no se agrega no se completa, y lo dice", async () => {
    const d = await datos(base({ medidas: [{ indicador: "tipo_interes" }], completar: true }));
    expect(d.medidas[0]!.porNivel.provincia!.completado).toEqual({ hecho: false, motivo: "no_agregable" });
    expect(bd.consultas.some((c) => /WITH obs_ind AS/.test(c.texto))).toBe(false);
  });

  it("una edición que no deja hacer obras derivadas sirve lo observado y no reconstruye", async () => {
    bd.flags.pobA = { redistribuible: true, derivable: false };
    const d = await datos(base({ nivel: "ccaa", completar: true }));
    expect(d.medidas[0]!.porNivel.ccaa!.completado).toEqual({ hecho: false, motivo: "licencia" });
    expect(bd.consultas.some((c) => /WITH obs_ind AS/.test(c.texto))).toBe(false);
    // Y lo que se lee es lo observado de las comunidades (nada), nunca las provincias.
    expect(d.filas.s).toEqual([]);
  });

  it("el nivel más hondo de una cartografía no tiene de dónde: sin_escalera", async () => {
    const d = await datos(base({ completar: true }));
    expect(d.medidas[0]!.porNivel.provincia!.completado).toEqual({ hecho: false, motivo: "sin_escalera" });
  });

  // Movido aquí en D3 (ronda 1) desde `rollupEscalera.test.ts`, donde fijaba `getObservacionesRollup`.
  it("si la consulta del autocompletado agota su tiempo (57014), falla entera: nunca una parte; la ruta da un 503", async () => {
    bd.error = { code: "57014", en: /WITH obs_ind AS/ };
    await expect(servirDatos(base({ nivel: "ccaa", completar: true }))).rejects.toMatchObject({ code: "57014" });
    // Lo de antes (el contexto, la escalera, el catálogo, el orden) sí contestó; la reconstrucción, no.
    expect(bd.consultas.length).toBeGreaterThan(3);
    expect(bd.consultas.at(-1)!.texto).toMatch(/WITH obs_ind AS/);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await pedir(base({ nivel: "ccaa", completar: true }));
    expect(r.status).toBe(503);
    expect(await r.json()).toEqual({ error: "bd_no_disponible" });
    // Y por `/api/indicadores` (su adaptador sobre esta misma ruta general): el mismo 503, sin caché.
    const { GET } = await import("@/app/api/indicadores/route");
    const ind = await GET(new NextRequest('http://x/api/indicadores?indicador=poblacion&nivel=ccaa&completar=1&dim={"normalizacion":"total"}'));
    expect(ind.status).toBe(503);
    expect(ind.headers.get("cache-control")).toBe("no-store");
    expect(await ind.json()).toEqual({ error: "bd_no_disponible" });
    log.mockRestore();
    // Sin el fallo, la misma petición por `/api/indicadores` reconstruye (las comunidades, sin `serieId`).
    bd.error = null;
    olvidarDatos();
    bd.rollup = [[C1, "2021", "07", null, true, 0, 0, 2042, 2, "provincia", 2, 2, null]];
    const ok = await GET(new NextRequest('http://x/api/indicadores?indicador=poblacion&nivel=ccaa&completar=1&dim={"normalizacion":"total"}'));
    expect(ok.status).toBe(200);
    expect(await ok.json()).toMatchObject({ indicador: "poblacion", nivel: "ccaa", periodo: "2021", items: [{ clave: "07", valor: 2042 }] });
  });
});

describe("/api/datos · tope y BD", () => {
  it("más celdas estimadas que el tope: 400 demasiadas_celdas con {maximo, estimadas}, sin leer", async () => {
    bd.unidades = 600_000;
    const r = await pedir(base({ eje: { tipo: "rango", desde: 2020, hasta: 2025 } }));
    expect(r.status).toBe(400);
    expect(await r.json()).toEqual({ error: "demasiadas_celdas", maximo: 1_000_000, estimadas: 600_000 * 6 });
    expect(bd.consultas.some((c) => /SELECT DISTINCT ON \(o\.entidad_id/.test(c.texto))).toBe(false);
  });

  it("un statement_timeout (57014) es un 503 con Retry-After, sin caché y sin filas", async () => {
    bd.error = { code: "57014", en: /SELECT DISTINCT ON \(o\.entidad_id/ };
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await pedir(base());
    expect(r.status).toBe(503);
    expect(r.headers.get("retry-after")).toBe(String(REINTENTAR_TRAS_S));
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(await r.json()).toEqual({ error: "bd_no_disponible" });
    log.mockRestore();
  });

  it("un error de programación sigue siendo un 500 (no se disfraza de reintentable)", async () => {
    bd.error = { code: "42703", en: /SELECT DISTINCT ON \(o\.entidad_id/ };
    await expect(pedir(base())).rejects.toMatchObject({ code: "42703" });
  });
});

describe("semáforo de las peticiones grandes", () => {
  it("dos a la vez; la tercera espera su turno y entra cuando sale una", async () => {
    const s = new Semaforo(2);
    const a = await s.tomar(1000);
    await s.tomar(1000);
    const tercera = s.tomar(1000);
    expect(s.estado()).toEqual({ libres: 0, enCola: 1 });
    a();
    await tercera;
    expect(s.estado()).toEqual({ libres: 0, enCola: 0 });
  });

  it("la tercera que no consigue turno a tiempo: SinTurno (la ruta da 503 con Retry-After)", async () => {
    vi.useFakeTimers();
    const s = new Semaforo(2);
    await s.tomar(1000);
    await s.tomar(1000);
    const tercera = s.tomar(1000);
    const fallo = expect(tercera).rejects.toBeInstanceOf(SinTurno);
    vi.advanceTimersByTime(1001);
    await fallo;
    expect(s.estado()).toEqual({ libres: 0, enCola: 0 });
  });

  it("una petición pequeña no pasa por el semáforo; una grande sí, y lo suelta al acabar (también si falla)", async () => {
    const s = new Semaforo(1);
    await conTurno(UMBRAL_GRANDE, async () => expect(s.estado().libres).toBe(1), s);
    await conTurno(UMBRAL_GRANDE + 1, async () => expect(s.estado().libres).toBe(0), s);
    expect(s.estado().libres).toBe(1);
    await expect(conTurno(UMBRAL_GRANDE + 1, async () => { throw new Error("x"); }, s)).rejects.toThrow("x");
    expect(s.estado().libres).toBe(1);
  });
});

// Los huecos que encontró la verificación de D2 (mutaciones que ningún test mataba).
describe("/api/datos · lo que fija cada pieza (verificación de D2)", () => {
  const lectura = () => bd.consultas.filter((c) => /SELECT DISTINCT ON \(o\.entidad_id/.test(c.texto)).at(-1)!;

  it("una edición fijada con fuente= va delante aunque esté retirada (orden_fuentes no la trae)", async () => {
    const d = await datos(base({ medidas: [{ ...POB, fuente: "pobR" }] }));
    const n = d.medidas[0]!.porNivel.provincia!;
    expect(n.resolucion[2021]!.usada!.sourceId).toBe("pobR");
    expect(n.cobertura[0]!.sourceId).toBe("pobR");
    expect(celdas(d)).toEqual({ "0 id:101 2021": 7, "0 id:102 2021": 8, "0 id:103 2021": 9 });
  });

  it("la variante pedida manda sobre la de por defecto, y la lectura filtra por ella", async () => {
    const corte = { tipo: "corte", tiempo: { anio: 2025, instante: null } } as const;
    const semanal = await datos(base({ medidas: [{ indicador: "ipc", variante: { frecuencia: "semanal" } }], eje: corte }));
    expect(semanal.medidas[0]!.porNivel.provincia!.frecuencia).toBe("semanal");
    expect(lectura().texto).toMatch(/AND fs\.metadata @> \?/);
    expect(lectura().valores).toContainEqual({ frecuencia: "semanal" });
    // Sin variante, la de por defecto ({}): también se filtra (por ella).
    await datos(base({ medidas: [{ indicador: "ipc" }], eje: corte }));
    expect(lectura().texto).toMatch(/AND fs\.metadata @> \?/);
    expect(lectura().valores).toContainEqual({});
  });

  it("el ámbito entra en su propio nivel: una comunidad con nivel=ccaa se pide a sí misma", async () => {
    await datos(base({ ambito: "id:21", nivel: "ccaa", eje: { tipo: "corte", tiempo: { anio: 2025, instante: null } } }));
    expect(lectura().texto).toMatch(/\(o\.entidad_id = ANY\(\?::bigint\[\]\) OR o\.entidad_id IN \(/);
    expect(lectura().valores).toContainEqual([C1]);
  });

  it("el número de hijas de lo reconstruido es el total de la BD (n_hijos_total), no el de las que tienen dato", async () => {
    bd.rollup = [[C2, "2023", "08", null, true, 20000 * 3, 3, 20000, 1, "provincia", 1, 2, 0.5]];
    const d = await datos(base({ medidas: [{ indicador: "renta", dimensiones: { normalizacion: "per_capita" } }], nivel: "ccaa", completar: true,
      eje: { tipo: "corte", tiempo: { anio: 2023, instante: null } } }));
    expect(d.filas.o?.[0]).toEqual({ tipo: "reconstruido", nivelOrigen: "provincia", nHijos: 1, nHijosTotal: 2, coberturaPeso: 0.5 });
  });

  it("el tope con regla=vigente cuenta un periodo por ubicación (no cero, no todos)", async () => {
    bd.unidades = 1_200_000;
    const r = await pedir(base({ medidas: [{ indicador: "paro_registrado", dimensiones: { normalizacion: "total" } }], regla: "vigente",
      eje: { tipo: "corte", tiempo: { anio: 2025, instante: "2025-07-15" } } }));
    expect(r.status).toBe(400);
    expect(await r.json()).toEqual({ error: "demasiadas_celdas", maximo: 1_000_000, estimadas: 1_200_000 });
    bd.unidades = 900_000;
    olvidarDatos();
    expect((await pedir(base({ medidas: [{ indicador: "paro_registrado", dimensiones: { normalizacion: "total" } }], regla: "vigente",
      eje: { tipo: "corte", tiempo: { anio: 2025, instante: "2025-07-15" } } }))).status).toBe(200);
  });

  it("u=nacional:ES (un alias del nivel de su posición) se sirve en el alias, con su edición", async () => {
    const d = await datos(base({ nivel: undefined, ambito: "id:1", cartografia: "m49", ubicaciones: ["nacional:ES"],
      eje: { tipo: "corte", tiempo: { anio: 2030, instante: null } } }));
    expect(Object.keys(d.medidas[0]!.porNivel)).toEqual(["nacional"]);
    expect(d.medidas[0]!.porNivel.nacional!.resolucion[2030]!.usada!.sourceId).toBe("pobN");
    expect(celdas(d)).toEqual({ "0 nacional:ES 2030": 48e6 });
  });

  it("ambito=nacion:ES vale como en /api/ubicaciones (solo cuenta su entidad); u=nacion:ES se sirve como país", async () => {
    const a = await datos(base({ ambito: "nacion:ES" }));
    expect(Object.keys(celdas(a))).toHaveLength(3);
    const u = await datos(base({ nivel: undefined, ambito: "id:1", cartografia: "m49", ubicaciones: ["nacion:ES"],
      eje: { tipo: "corte", tiempo: { anio: 2025, instante: null } } }));
    expect(Object.keys(u.medidas[0]!.porNivel)).toEqual(["pais"]);
    expect(u.ubicaciones[0]).toMatchObject({ entidad: PAIS, nivel: "pais", clave: "pais:ESP" });
  });

  it("sinReconstruirDesdeDebajoDelPais: con completar, el país no se reconstruye desde sus niveles de debajo (como hoy); sin la herencia, sí", async () => {
    const rollup = () => bd.consultas.filter((x) => /WITH obs_ind AS/.test(x.texto));
    const RENTA = { indicador: "renta", dimensiones: { normalizacion: "per_capita" } };
    const pais = base({ ambito: "id:10", nivel: "pais", completar: true, medidas: [RENTA], eje: { tipo: "corte", tiempo: { anio: 2023, instante: null } } });
    const hoy = await datos(pais);
    expect(rollup()).toHaveLength(0);
    // Con la herencia `completarSoloEnEscaleraDeHoy` (D6a) ni se pide: el país no está en la escalera de hoy.
    expect(hoy.medidas[0]!.porNivel.pais!.completado).toBeUndefined();
    olvidarDatos();
    expect((await servirDatos(pais, { herencia: { completarSoloEnEscaleraDeHoy: false } })).medidas[0]!.porNivel.pais!.completado)
      .toEqual({ hecho: false, motivo: "sin_escalera" });
    expect(rollup()).toHaveLength(0);
    olvidarDatos();
    bd.consultas = [];
    bd.rollup = [[PAIS, "2023", "ESP", null, true, 20000 * 3, 3, 20000, 1, "ccaa", 2, 2, 1]];
    const nueva = await servirDatos(pais, { herencia: { sinReconstruirDesdeDebajoDelPais: false, completarSoloEnEscaleraDeHoy: false } });
    expect(rollup()).toHaveLength(1);
    expect(celdas(nueva)).toEqual({ "0 id:10 2023": 20000 });
    // Hacia arriba del país (las regiones y subregiones desde sus países), sí si se pide (sin la herencia
    // `completarSoloEnEscaleraDeHoy`; con ella, como hoy, nada).
    bd.consultas = [];
    const region = base({ ambito: "id:1", cartografia: "m49", nivel: "region", completar: true, eje: { tipo: "corte", tiempo: { anio: 2025, instante: null } } });
    await datos(region);
    expect(rollup()).toHaveLength(0);
    olvidarDatos();
    await servirDatos(region, { herencia: { completarSoloEnEscaleraDeHoy: false } });
    expect(rollup()).toHaveLength(1);
    // Y la escalera de hoy (las comunidades desde sus provincias), tampoco.
    bd.consultas = [];
    await datos(base({ medidas: [RENTA], nivel: "ccaa", completar: true, eje: { tipo: "corte", tiempo: { anio: 2023, instante: null } } }));
    expect(rollup()).toHaveLength(1);
  });

  it("sinReconstruirDesdeDebajoDelPais: solo por la escalera de hoy (en su cartografía) y hacia arriba del país", async () => {
    const rollup = () => bd.consultas.filter((x) => /WITH obs_ind AS/.test(x.texto));
    const enCgaz = (nivel: string, anio = 2030) =>
      base({ ambito: "id:1", cartografia: "cgaz", nivel, completar: true, eje: { tipo: "corte", tiempo: { anio, instante: null } } });
    // `nacional` está en la escalera de hoy, pero en otra cartografía: no se reconstruye desde `adm1`
    // (y sirve lo observado de la primera del comodín, la de las series nacionales).
    bd.comodin = { poblacion: ["pobN", "pobA"] };
    const nacional = await datos(enCgaz("nacional"));
    expect(rollup()).toHaveLength(0);
    expect(nacional.medidas[0]!.porNivel.nacional!.completado).toEqual({ hecho: false, motivo: "sin_escalera" });
    expect(celdas(nacional)).toEqual({ "0 id:10 2030": 48e6 });
    // Ni el país.
    bd.consultas = [];
    await datos(enCgaz("pais", 2025));
    expect(rollup()).toHaveLength(0);
    // Sin la herencia, sí (desde `adm1`).
    olvidarDatos();
    bd.consultas = [];
    await servirDatos(enCgaz("nacional"), { herencia: { sinReconstruirDesdeDebajoDelPais: false } });
    expect(rollup()).toHaveLength(1);
    expect(JSON.stringify(rollup()[0]!.valores)).toContain('"adm1"');
    // Las subregiones, en esa misma cartografía, desde sus países (hasta el país, no más abajo), sin la
    // herencia `completarSoloEnEscaleraDeHoy` (con ella, como hoy, nada).
    olvidarDatos();
    bd.consultas = [];
    await datos(enCgaz("subregion", 2025));
    expect(rollup()).toHaveLength(0);
    olvidarDatos();
    await servirDatos(enCgaz("subregion", 2025), { herencia: { completarSoloEnEscaleraDeHoy: false } });
    expect(rollup()).toHaveLength(1);
    expect(JSON.stringify(rollup()[0]!.valores)).toContain('"pais"');
    expect(JSON.stringify(rollup()[0]!.valores)).not.toContain('"adm1"');
  });

  it("la agrupación de series por edición respeta la licencia: una serie con otros flags no se esconde detrás de otra", async () => {
    bd.licenciaSerie = { 501: { derivable: false, copyleft: true } };
    const d = await datos(base());
    const deA = d.series.filter((x) => x.sourceId === "pobA");
    expect(deA).toHaveLength(2);
    for (let i = 0; i < d.filas.s.length; i++) {
      const u = d.ubicaciones[ubicacionDeFila(d.filas, i)]!;
      const lic = d.series[d.filas.s[i]!]!.licencia;
      expect(lic).toMatchObject(u.entidad === P2 ? { derivable: false, copyleft: true } : { derivable: true, copyleft: false });
    }
  });

  it("entidadesFueraDeLaJerarquia: con la raíz de la escalera de ámbito, las entidades con dato que no cuelgan de nadie entran como sueltas", async () => {
    const HUERFANA = 104;
    bd.fuera = [HUERFANA];
    const fuera = () => bd.consultas.filter((c) => /JOIN geo\.entidad_codigo k/.test(c.texto));
    await datos(base());
    expect(fuera()).toHaveLength(1);
    expect(fuera()[0]!.valores).toEqual(expect.arrayContaining(["provincia", "ign"]));
    // Fuera de la jerarquía VIGENTE de esa cartografía (una fila de otra época no cuenta).
    expect(fuera()[0]!.texto).toMatch(/u\.cartografia_id = \? AND u\.entidad_id = k\.entidad_id AND u\.vigencia @> current_date/);
    expect(lectura().texto).toMatch(/\(o\.entidad_id = ANY\(\?::bigint\[\]\) OR o\.entidad_id IN \(/);
    expect(lectura().valores).toContainEqual([PAIS, HUERFANA]);
    // Sin el interruptor, no se buscan ni entran.
    olvidarDatos();
    bd.consultas = [];
    await servirDatos(base(), { herencia: { entidadesFueraDeLaJerarquia: false } });
    expect(fuera()).toHaveLength(0);
    expect(lectura().valores).toContainEqual([PAIS]);
    // Ni con un ámbito más estrecho (una comunidad: no se sabe de quién cuelgan).
    bd.consultas = [];
    await datos(base({ ambito: "id:21" }));
    expect(fuera()).toHaveLength(0);
    expect(lectura().valores).toContainEqual([C1]);
    // En la raíz de todo no hace falta: el Mundo no filtra.
    bd.consultas = [];
    await datos(base({ ambito: "id:1", cartografia: "m49", nivel: "pais", eje: { tipo: "corte", tiempo: { anio: 2025, instante: null } } }));
    expect(fuera()).toHaveLength(0);
    expect(lectura().texto).not.toMatch(/geo\.ubicacion_nivel/);
    // Con completar entran en lo observado (la lectura del nivel y la de su peso), pero no suben: las
    // aristas de la reconstrucción salen de las anclas (`h.camino && …`), no de las entidades sueltas.
    bd.consultas = [];
    await datos(base({ medidas: [{ indicador: "renta", dimensiones: { normalizacion: "per_capita" } }], nivel: "ccaa", completar: true,
      eje: { tipo: "corte", tiempo: { anio: 2023, instante: null } } }));
    const rollup = bd.consultas.find((x) => /WITH obs_ind AS/.test(x.texto))!;
    expect(rollup.valores.filter((v) => Array.isArray(v) && v.length === 2 && v[0] === PAIS && v[1] === HUERFANA)).toHaveLength(2);
    expect(rollup.valores.some((v) => Array.isArray(v) && v.includes(HUERFANA) && v.length !== 2)).toBe(false);
  });
});

describe("/api/indicadores · un dataset que no aplica (herencia `datasetQueNoAplicaSinFiltro`, D3)", () => {
  const pedirInd = async (qs: string) => {
    const { GET } = await import("@/app/api/indicadores/route");
    return GET(new NextRequest(`http://x/api/indicadores?${qs}`));
  };

  it("sin periodo, sin filtro de fuente como hoy: el último periodo de TODAS las ediciones y la serie de menor id por código", async () => {
    const r = await pedirInd('indicador=poblacion&nivel=provincia&dim={"normalizacion":"total"}&dataset=no_es_de_este_dato');
    expect(r.status).toBe(200);
    // pobB (la que no es la titular) tiene 2025: lo de hoy; la ruta general habría servido la titular (pobA, 2021).
    expect(await r.json()).toEqual({
      indicador: "poblacion", nivel: "provincia", periodo: "2025", fuente: null, dataset: "no_es_de_este_dato",
      items: [{ clave: "01", valor: 4025 }, { clave: "02", valor: 6025 }, { clave: "03", valor: 8025 }],
      licencia: { fuente: null, redistribuible: true, derivable: true, comercial: true, copyleft: false, clasificacion: "evidencia" },
    });
    const lectura = bd.consultas.find((c) => /SELECT DISTINCT ON \(o\.codigo_ine\)/.test(c.texto))!;
    expect(lectura.valores.slice(0, 3)).toEqual(["poblacion", "provincia", ["2025"]]);
    expect(bd.consultas.some((c) => /SELECT DISTINCT ON \(o\.entidad_id/.test(c.texto))).toBe(false);
  });

  it("lo que el contrato no admite y hoy era una fuente, un dataset o una expresión sin datos: el 200 vacío de hoy, nunca un 500", async () => {
    for (const qs of [
      'indicador=poblacion&nivel=provincia&dim={"normalizacion":"total"}&fuente=no existe',
      'indicador=poblacion&nivel=provincia&dim={"normalizacion":"total"}&fuente=no existe&periodo=2021',
      'indicador=poblacion&nivel=provincia&dim={"normalizacion":"total"}&dataset=con espacios&periodo=2021',
      `indicador=poblacion&nivel=provincia&dim={"normalizacion":"${"x".repeat(300)}"}`,
    ]) {
      const r = await pedirInd(qs);
      expect(r.status, qs).toBe(200);
    }
    const b = await (await pedirInd('indicador=poblacion&nivel=provincia&dim={"normalizacion":"total"}&fuente=no existe')).json();
    expect(b).toEqual({ indicador: "poblacion", nivel: "provincia", periodo: null, fuente: "no existe", dataset: null, items: [] });
  });

  it("un dataset que SÍ tiene edición con la expresión filtra (vacío si sirve otra), y con año es una preferencia", async () => {
    const r = await (await pedirInd('indicador=poblacion&nivel=provincia&dim={"normalizacion":"total"}&dataset=ds_pobA')).json();
    expect(r.items.map((x: { valor: number }) => x.valor)).toEqual([3021, 4021, 5021]);
    expect(bd.consultas.some((c) => /SELECT DISTINCT ON \(o\.codigo_ine\)/.test(c.texto))).toBe(false);
    const conAnio = await (await pedirInd('indicador=poblacion&nivel=provincia&dim={"normalizacion":"total"}&dataset=no_es&periodo=2021')).json();
    expect(conAnio.periodo).toBe("2021");
    expect(conAnio.items.map((x: { valor: number }) => x.valor)).toEqual([3021, 4021, 5021]);
  });
});

// ─── La herencia que vivía en el adaptador de `/api/indicadores` (D6a) ────────

describe("/api/datos · herencia de la ruta vieja (D6a: lo que hacía el adaptador, ahora en servirDatos)", () => {
  const PARO = { indicador: "paro_registrado", dimensiones: { normalizacion: "total" } };
  const corte = (anio: number | null, instante: string | null = null) => ({ tipo: "corte" as const, tiempo: { anio, instante } });
  const servido = (d: RespuestaDatos, nivel = "provincia") => d.medidas[0]!.porNivel[nivel]!;

  it("etiquetaComoHoy: un mes que la edición tiene se sirve tal cual; uno que no, el último periodo de su año", async () => {
    const junio = await datos(base({ medidas: [{ ...PARO, frecuencia: "mensual" }], eje: corte(2025, "2025-06-01") }));
    expect(servido(junio).periodoServido).toBe("2025-M06");
    const sept = await datos(base({ medidas: [{ ...PARO, frecuencia: "mensual" }], eje: corte(2025, "2025-09-01") }));
    expect(servido(sept).periodoServido).toBe("2025-M07");
    expect(Object.keys(celdas(sept))).toEqual(["0 id:101 2025-M07", "0 id:102 2025-M07"]);
    // Sin la herencia, la frecuencia es un selector y el mes que no está no se sirve.
    olvidarDatos();
    const nueva = await servirDatos(base({ medidas: [{ ...PARO, frecuencia: "mensual" }], eje: corte(2025, "2025-09-01") }), { herencia: { etiquetaComoHoy: false } });
    expect(nueva.filas.s).toEqual([]);
  });

  it("etiquetaComoHoy: un mes de un dato anual (la población que pondera un dato mensual) es su año, como hoy", async () => {
    const d = await datos(base({ medidas: [{ ...POB, frecuencia: "mensual" }], eje: corte(2021, "2021-06-01") }));
    expect(servido(d).periodoServido).toBe("2021");
    expect(celdas(d)).toEqual({ "0 id:101 2021": 3021, "0 id:102 2021": 4021, "0 id:103 2021": 5021 });
    olvidarDatos();
    const nueva = await servirDatos(base({ medidas: [{ ...POB, frecuencia: "mensual" }], eje: corte(2021, "2021-06-01") }), { herencia: { etiquetaComoHoy: false } });
    expect(nueva.filas.s).toEqual([]);
  });

  it("etiquetaComoHoy: la frecuencia de una etiqueta que no es un día no elige series: la de defecto, y si no la tiene, su año", async () => {
    // La semana del 24 la tiene la serie semanal, pero la de defecto (la diaria) no: por el año, la
    // última de 2025 (la del 31), no la del 24 que elegiría la frecuencia como selector.
    const d = await datos(base({ medidas: [{ indicador: "ipc", frecuencia: "semanal" as const }], eje: corte(2025, "2025-12-24") }));
    expect([servido(d).frecuencia, servido(d).periodoServido]).toEqual(["semanal", "2025-12-31"]);
    // Un mes que la mensual no tiene: su año (la anual de 2024).
    const ti = await datos(base({ medidas: [{ indicador: "tipo_interes", frecuencia: "mensual" as const }], eje: corte(2024, "2024-06-01") }));
    expect([servido(ti).frecuencia, servido(ti).periodoServido]).toEqual(["anual", "2024"]);
  });

  it("etiquetaComoHoy: un día va en la frecuencia de la serie que lo tiene (la semanal), no en la del día", async () => {
    const IPC = { indicador: "ipc", frecuencia: "diaria" as const };
    const d = await datos(base({ medidas: [IPC], eje: corte(2025, "2025-12-31") }));
    expect(servido(d)).toMatchObject({ frecuencia: "semanal", periodoServido: "2025-12-31" });
    const diario = await datos(base({ medidas: [IPC], eje: corte(2025, "2025-12-30") }));
    expect(servido(diario)).toMatchObject({ frecuencia: "diaria", periodoServido: "2025-12-30" });
    // Una semana que no es la última del año: la suya (por el año, sería la del 31).
    const semana = await datos(base({ medidas: [IPC], eje: corte(2025, "2025-12-24") }));
    expect(servido(semana)).toMatchObject({ frecuencia: "semanal", periodoServido: "2025-12-24" });
    olvidarDatos();
    const nueva = await servirDatos(base({ medidas: [IPC], eje: corte(2025, "2025-12-31") }), { herencia: { etiquetaComoHoy: false } });
    expect(nueva.filas.s).toEqual([]);
  });

  it("edicionFijadaSinAnio: sin año, una edición fijada que no publica en el nivel deja la respuesta vacía, con su licencia", async () => {
    const d = await datos(base({ medidas: [{ ...POB, fuente: "pobP" }], eje: corte(null) }));
    expect(d.filas.s).toEqual([]);
    expect(servido(d).hoy).toEqual({ licencia: { fuente: "pobP", redistribuible: true, derivable: true, comercial: true, copyleft: false, clasificacion: "evidencia" } });
    // La de su dataset, igual; y la fijada que sí publica (aunque esté retirada) se sirve.
    expect((await datos(base({ medidas: [{ ...POB, dataset: "ds_pobP" }], eje: corte(null) }))).filas.s).toEqual([]);
    expect(Object.values(celdas(await datos(base({ medidas: [{ ...POB, fuente: "pobR" }], eje: corte(null) }))))).toEqual([7, 8, 9]);
    // Con año es una preferencia (la titular sirve), y sin la herencia, también sin año.
    expect(Object.keys(celdas(await datos(base({ medidas: [{ ...POB, fuente: "pobP" }], eje: corte(2021) }))))).toHaveLength(3);
    olvidarDatos();
    const nueva = await servirDatos(base({ medidas: [{ ...POB, fuente: "pobP" }], eje: corte(null) }), { herencia: { edicionFijadaSinAnio: false } });
    expect(Object.keys(celdas(nueva))).toHaveLength(3);
  });

  it("datasetQueNoAplicaSinFiltro: sin año, un dataset sin ninguna edición con la expresión se sirve sin filtro de fuente, con el periodo y la licencia de hoy", async () => {
    const d = await datos(base({ medidas: [{ ...POB, dataset: "no_es_de_este_dato" }], eje: corte(null) }));
    expect(servido(d).hoy).toMatchObject({ periodo: "2025", licencia: { fuente: null } });
    expect(Object.keys(celdas(d)).length).toBeGreaterThan(0);
    // Lo de hoy sin fuente (`sinFiltroDeFuente.ts`): la variante y el periodo salen del catálogo (D11a,
    // sin contar en `observacion`), y la lectura `todas` solo la hace la herencia.
    const todas = /SELECT DISTINCT ON \(o\.codigo_\w+\)/;
    expect(bd.consultas.some((c) => todas.test(c.texto))).toBe(true);
    expect(bd.consultas.some((c) => /count\(\*\)[\s\S]*FROM indicadores\.observacion|SELECT o\.periodo\s+FROM indicadores\.observacion/.test(c.texto))).toBe(false);
    olvidarDatos();
    bd.consultas = [];
    const sinHerencia = await servirDatos(base({ medidas: [{ ...POB, dataset: "no_es_de_este_dato" }], eje: corte(null) }), { herencia: { datasetQueNoAplicaSinFiltro: false } });
    expect(bd.consultas.some((c) => todas.test(c.texto))).toBe(false);
    // Una preferencia que no aplica: la titular, con sus filas (no la vacía de la edición fijada).
    expect(Object.keys(celdas(sinHerencia))).toHaveLength(3);
  });

  it("nivelDeLaRaizComoUnidad: el nombre de hoy de la raíz como una unidad se sirve con su nivel del dato (el alias)", async () => {
    const d = await datos(base({ nivel: "nacion", eje: corte(2030) }));
    expect(Object.keys(d.medidas[0]!.porNivel)).toEqual(["nacional"]);
    expect(celdas(d)).toEqual({ "0 id:10 2030": 48e6 });
    olvidarDatos();
    const nueva = await servirDatos(base({ nivel: "nacion", eje: corte(2030) }), { herencia: { nivelDeLaRaizComoUnidad: false } });
    expect(nueva.medidas[0]!.porNivel.nacion!.estado).toBe("sin_serie_en_nivel");
  });

  it("licenciaComoHoy: sin año, con filas la de la edición que sirve (no la que hoy habría elegido sin filas)", async () => {
    // La titular de la BD es pobB (lo último, 2025, es suyo); el orden de hoy pone primero pobA (sin
    // derivar), la que hoy se nombraría sin filas. Con filas, la de pobB, la que sirve.
    const orden = ORDEN["poblacion provincia"];
    ORDEN["poblacion provincia"] = ["pobB", "pobA"];
    try {
      bd.hoy = { "poblacion provincia": ["pobA", "pobB"] };
      bd.flags = { pobA: { redistribuible: true, derivable: false } };
      const d = await datos(base({ eje: corte(null) }));
      expect(Object.keys(celdas(d))).toHaveLength(3);
      expect(servido(d).hoy!.licencia).toMatchObject({ fuente: "pobB", derivable: true });
    } finally {
      ORDEN["poblacion provincia"] = orden!;
    }
  });

  it("licenciaComoHoy: la licencia que se declaraba, con filas (la de su edición) y sin ellas (la del año o la titular)", async () => {
    const FL = { redistribuible: true, derivable: true, comercial: true, copyleft: false, clasificacion: "evidencia" };
    expect(servido(await datos(base())).hoy).toEqual({ licencia: { fuente: "pobA", ...FL } });
    // Sin dato en el año: la preferida de la resolución.
    const sin = await datos(base({ eje: corte(2019) }));
    expect(sin.filas.s).toEqual([]);
    expect(servido(sin).hoy).toEqual({ licencia: { fuente: "pobA", ...FL } });
    // Una ventana no la lleva (la forma de hoy es de un corte); sin la herencia, nadie.
    expect(servido(await datos(base({ eje: { tipo: "ventana", hasta: { anio: 2022, instante: null }, n: 2 } }))).hoy).toBeUndefined();
    olvidarDatos();
    expect(servido(await servirDatos(base(), { herencia: { licenciaComoHoy: false } })).hoy).toBeUndefined();
  });

  it("referenciaComoHoy: la sustitución que se dice es la de hoy; dentro de la resolución, la del resolvedor", async () => {
    const d = await datos(base({ medidas: [{ indicador: "poblacion", dimensiones: { normalizacion: "total", referencia: "epoca" } }] }));
    expect(servido(d).referencia).toEqual({ pedida: "epoca", servida: "actual" });
    expect(servido(d).resolucion[2021]!.referencia).toEqual({ pedida: "epoca", servida: "actual" });
    expect(Object.keys(celdas(d))).toHaveLength(3);
  });

  it("completarSoloEnEscaleraDeHoy: las subregiones con `completar` no se reconstruyen (hoy, «Sin datos»); sin la herencia, sí", async () => {
    const rollup = () => bd.consultas.filter((x) => /WITH obs_ind AS/.test(x.texto));
    const sub = base({ ambito: "id:1", cartografia: "m49", nivel: "subregion", completar: true, eje: corte(2025) });
    const hoy = await datos(sub);
    expect(rollup()).toHaveLength(0);
    expect(servido(hoy, "subregion").completado).toBeUndefined();
    olvidarDatos();
    await servirDatos(sub, { herencia: { completarSoloEnEscaleraDeHoy: false } });
    expect(rollup()).toHaveLength(1);
  });
});


describe("/api/datos · regla=vigente (D13b: la población de los puntos)", () => {
  const vigente = (anio: number) => base({ regla: "vigente", eje: { tipo: "corte", tiempo: { anio, instante: null } } });
  /** Con el `margen` de los puntos (lo único que lo pide). */
  const conMargen = (anio: number) => ({ ...vigente(anio), margen: MARGEN_POBLACION_POSTERIOR });
  const lectura = () => bd.consultas.filter((c) => /SELECT DISTINCT ON \(x\.entidad\)/.test(c.texto)).at(-1);
  const plano = (t: string) => t.replace(/\s+/g, " ");
  /** Lo que sigue a «x.pos > ?» y su CASE: el corte (los periodos hasta el tiempo) es el valor de `?`. */
  const ORDEN = "ORDER BY x.entidad, x.pos > ?::int, CASE WHEN x.pos > ?::int THEN x.pos ELSE -x.pos END, x.serie";
  /** Los periodos del plan (el primer valor) y el corte (los dos últimos). */
  const periodosDe = (q: { valores: unknown[] }) => q.valores[0];
  const corteDe = (q: { valores: unknown[] }) => q.valores.slice(-2);

  it("el año de la edición: el más reciente con dato hasta el tiempo; si no hay, el primero dentro del margen", () => {
    expect(anioDeLaEdicionVigente([2020, 2021, 2025], 2030)).toBe(2025);
    expect(anioDeLaEdicionVigente([2020, 2021, 2025], 2021)).toBe(2021);
    expect(anioDeLaEdicionVigente([2025, 2020, 2021], 2024)).toBe(2021);
    expect(anioDeLaEdicionVigente([2020, 2021], 2018)).toBeNull();
    expect(anioDeLaEdicionVigente([2021, 2020], 2018, 25)).toBe(2020);
    // El margen incluye su último año y no más.
    expect(anioDeLaEdicionVigente([2020], 1995, 25)).toBe(2020);
    expect(anioDeLaEdicionVigente([2020], 1994, 25)).toBeNull();
    // Antes de Cristo, la misma cuenta que la consulta de los puntos (sin año 0: −520 + 25 = −495).
    expect(anioDeLaEdicionVigente([-550, -509], -520)).toBe(-550);
    expect(anioDeLaEdicionVigente([-509], -520, 25)).toBe(-509);
    expect(anioDeLaEdicionVigente([], 2000, 25)).toBeNull();
  });

  it("un año que ninguna edición cubre no deja sin dato a quien tiene uno anterior (el contrato: «aunque sea de antes»)", async () => {
    // Provincias en 2030: nadie publica 2030; la última edición con dato hasta 2030 es pobB (2025).
    const d = await datos(vigente(2030));
    const n = d.medidas[0]!.porNivel.provincia!;
    expect(n.estado).toBe("ok");
    expect(n.anioServido).toBe(2030);
    expect(n.resolucion[2030]!.sinDato).toBe(true);
    expect(n.resolucion[2025]!.usada!.sourceId).toBe("pobB");
    const q = lectura()!;
    expect(q.valores[2]).toBe("pobB");
    expect(periodosDe(q)).toEqual(["2020", "2021", "2022", "2023", "2024", "2025"]);
    expect(plano(q.texto)).toContain(ORDEN);
    // Todos hasta el tiempo: el corte es el número de periodos (ninguno posterior).
    expect(corteDe(q)).toEqual([6, 6]);
    expect(new Set(d.periodos.map((p) => p.periodo))).toEqual(new Set(["2022", "2025"]));
  });

  it("con un año cubierto y nada después dentro del margen, la lectura de siempre", async () => {
    await datos(vigente(2021));
    const q = lectura()!;
    expect(q.valores[2]).toBe("pobA");
    expect(periodosDe(q)).toEqual(["2020", "2021"]);
    expect(plano(q.texto)).toContain(ORDEN);
    expect(corteDe(q)).toEqual([2, 2]);
  });

  it("con `margen`: los periodos del margen van detrás y cada ubicación toma el primero solo si no tiene ninguno antes", async () => {
    // 2020: pobA (la titular) cubre 2020 y tiene 2021 dentro del margen.
    await datos(conMargen(2020));
    let q = lectura()!;
    expect(periodosDe(q)).toEqual(["2020", "2021"]);
    expect(plano(q.texto)).toContain(ORDEN);
    // El corte: 1 periodo hasta el tiempo (los demás son posteriores).
    expect(corteDe(q)).toEqual([1, 1]);
    // 2018: nadie tiene nada hasta 2018; dentro del margen, la edición de 2020 (pobA), con sus dos periodos detrás.
    bd.consultas = [];
    const d = await datos(conMargen(2018));
    q = lectura()!;
    expect(q.valores[2]).toBe("pobA");
    expect(periodosDe(q)).toEqual(["2020", "2021"]);
    expect(corteDe(q)).toEqual([0, 0]);
    expect(d.medidas[0]!.porNivel.provincia!.estado).toBe("ok");
    expect(d.medidas[0]!.porNivel.provincia!.anioServido).toBe(2018);
    // Fuera del margen (1990: 2020 queda a 30 años), nada.
    bd.consultas = [];
    const lejos = await datos(conMargen(1990));
    expect(lectura()).toBeUndefined();
    expect(lejos.medidas[0]!.porNivel.provincia!.estado).toBe("sin_dato");
  });

  it("sin `margen`, `vigente` es estricto: nada posterior al tiempo (el margen no es general)", async () => {
    const sin = (anio: number) => datos(vigente(anio));
    const d = await sin(2018);
    expect(lectura()).toBeUndefined();
    expect(d.medidas[0]!.porNivel.provincia!.estado).toBe("sin_dato");
    await sin(2020);
    const q = lectura()!;
    expect(periodosDe(q)).toEqual(["2020"]);
    expect(corteDe(q)).toEqual([1, 1]);
    // Y el año sin edición sigue sirviendo lo anterior (no es herencia: es el contrato).
    bd.consultas = [];
    await sin(2030);
    expect(lectura()!.valores[2]).toBe("pobB");
  });

  it("la lectura con `vigente`: el puesto de cada periodo, una vez y tras una barrera; el periodo no va al índice", async () => {
    await datos(vigente(2020));
    const t = plano(lectura()!.texto);
    expect(t).toMatch(/array_position\(\?::text\[\], o\.periodo\) AS pos FROM indicadores\.observacion o/);
    expect(t).toContain("OFFSET 0) x WHERE x.pos IS NOT NULL");
    expect(t).not.toMatch(/o\.periodo = ANY/);
    expect(t.match(/array_position/g)).toHaveLength(1);
    // El orden entero, sin más: a igual periodo, la serie de id menor (como la lectura de siempre).
    expect(t.trimEnd().endsWith(ORDEN)).toBe(true);
  });

  it("`margen` en el contrato: entero de 1 a MAX_MARGEN_VIGENTE, solo con regla=vigente; va en la URL canónica", async () => {
    expect(urlDatos(conMargen(2020))).toMatch(/&regla=vigente&margen=25$/);
    expect(urlDatos(vigente(2020))).not.toContain("margen");
    const l = leerPeticion(urlDatos(conMargen(2020)));
    expect(l.ok && l.peticion.margen).toBe(25);
    const campos = (p: PeticionDatos) => validarPeticion(p).map((e) => `${e.campo}:${e.motivo}`);
    expect(campos({ ...vigente(2020), margen: 0 })).toEqual(["margen:forma"]);
    expect(campos({ ...vigente(2020), margen: MAX_MARGEN_VIGENTE + 1 })).toEqual(["margen:forma"]);
    expect(campos({ ...vigente(2020), margen: 2.5 })).toEqual(["margen:forma"]);
    expect(campos({ ...vigente(2020), margen: MAX_MARGEN_VIGENTE })).toEqual([]);
    expect(campos({ ...base(), margen: 25 })).toEqual(["margen:incompatible"]);
    const mal = leerPeticion("m=%7B%22indicador%22%3A%22poblacion%22%7D&ambito=id:10&cartografia=ign&t=2020&regla=vigente&margen=x");
    expect(mal.ok ? [] : mal.errores.map((e) => e.campo)).toContain("margen");
    // En la ruta: un 400, no un margen en silencio.
    expect((await pedir(urlDatos(vigente(2020)) + "&margen=0")).status).toBe(400);
    expect((await pedir(urlDatos(base()) + "&margen=25")).status).toBe(400);
    expect(MARGEN_POBLACION_POSTERIOR).toBe(25);
  });
});
