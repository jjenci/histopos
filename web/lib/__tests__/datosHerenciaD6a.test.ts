// @vitest-environment node
//
// LA HERENCIA DE D6a QUE QUEDÓ SIN TEST (fase 4, D6b; apuntado por el verificador de D6a): tres casos de
// `servirDatos` (`lib/datos/servir.ts`, `resolverConHerencia`) que ningún test distinguía:
//   · `edicionFijadaSinAnio` vacía la respuesta si ALGUNA edición decidida no es la fijada (no si lo
//     son todas);
//   · `datasetQueNoAplicaSinFiltro` solo lee sin filtro de fuente el grupo del nivel PEDIDO, no los de
//     las ubicaciones sueltas (`u=`) de otro nivel;
//   · `referenciaComoHoy` con el interruptor APAGADO.
// En un fichero aparte de `datosRuta.test.ts` (que no se toca en este paso: otro trabajo cambia a la vez
// el resolvedor y la lectura), con una COPIA de su BD doblada: el mismo mundo pequeño, las mismas
// respuestas a las mismas consultas.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import fixture from "./fixtures/metaDato.json";
import type { MetaDato } from "@/lib/core/metaDato";
import { claveDeUbicacion, ubicacionDeFila, urlDatos, type PeticionDatos, type RespuestaDatos } from "@/lib/core/datos";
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
  if (/SELECT DISTINCT ON \(o\.entidad_id/.test(t)) {
    const [indicador, source, , nivel, periodos] = v as [string, string, string, string, string[]];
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

const SIN_ANIO = { tipo: "corte" as const, tiempo: { anio: null, instante: null } };
const servido = (d: RespuestaDatos, nivel = "provincia") => d.medidas[0]!.porNivel[nivel]!;

describe("herencia de D6a: los casos que quedaron sin test", () => {
  it("edicionFijadaSinAnio: la respuesta se vacía si lo decidido no es la edición fijada, y no si lo es", async () => {
    // Fijada `pobP` (una edición de países) en las provincias: lo decidido es otra (la titular, `pobA`): vacía,
    // con la licencia de la fijada. Fijada `pobB` (que sí publica provincias): lo decidido es ella, se sirve.
    const otra = await datos(base({ medidas: [{ ...POB, fuente: "pobP" }], eje: SIN_ANIO }));
    expect(otra.filas.s).toEqual([]);
    expect(servido(otra).hoy?.licencia).toMatchObject({ fuente: "pobP" });
    const ella = await datos(base({ medidas: [{ ...POB, fuente: "pobB" }], eje: SIN_ANIO }));
    expect(celdas(ella)).toEqual({ "0 id:101 2025": 4025, "0 id:102 2025": 6025, "0 id:103 2025": 8025 });
    // En un corte, el resolvedor decide UNA edición por año (`servir` de `resolver.ts`): «alguna no es la
    // fijada» y «ninguna lo es» coinciden, y no hay corte con dos que las distinga (ver el informe de D6b).
  });

  it("datasetQueNoAplicaSinFiltro: solo el nivel pedido se lee sin filtro de fuente; una ubicación suelta de otro nivel, con su titular", async () => {
    // Las comunidades (el nivel pedido) con un dataset que no aplica: sin filtro de fuente. La provincia 01
    // de `u=` se resuelve en su nivel con su titular (`pobA`, «lo último» 2021: 3.021), no sin filtro (que
    // daría el último periodo de cualquier edición, 2025, de `pobB`).
    const d = await datos(base({ nivel: "ccaa", ubicaciones: ["id:101"], medidas: [{ ...POB, dataset: "no_es_de_este_dato" }], eje: SIN_ANIO }));
    expect(celdas(d)).toEqual({ "0 id:101 2021": 3021 });
    expect(servido(d, "ccaa").hoy).toMatchObject({ licencia: { fuente: null } });
    expect(servido(d).hoy?.licencia).toMatchObject({ fuente: "pobA" });
    expect(servido(d).periodoServido).toBe("2021");
  });

  it("referenciaComoHoy apagado: la sustitución que se dice es la del resolvedor; lo servido, lo mismo", async () => {
    const epoca = base({ medidas: [{ indicador: "poblacion", dimensiones: { normalizacion: "total", referencia: "epoca" } }] });
    const con = await datos(epoca);
    olvidarDatos();
    const sin = await servirDatos(epoca, { herencia: { referenciaComoHoy: false } });
    // Sin series de la época, las dos reglas dicen lo mismo (fronteras actuales): el resolvedor la dice
    // dentro de cada `resolucion` y, con el interruptor apagado, también arriba.
    expect(servido(sin).referencia).toEqual({ pedida: "epoca", servida: "actual" });
    expect(servido(sin).resolucion[2021]!.referencia).toEqual({ pedida: "epoca", servida: "actual" });
    expect(servido(con).referencia).toEqual(servido(sin).referencia);
    expect(celdas(sin)).toEqual(celdas(con));
    expect(servido(sin).hoy?.licencia).toEqual(servido(con).hoy?.licencia);
  });
});
