// @vitest-environment node
//
// EL PROVEEDOR DE «QUIÉN GOBIERNA» de `/api/datos` (fase 6, H6), con la BD doblada: lo del módulo en
// `servidor/sql.ts` (las celdas, los días de cambio, las fuentes) y lo del núcleo en el doble de
// `lib/datos` (un país, dos comunidades, tres provincias). Lo que fija:
//   · la medida es la del catálogo: sin ella (sin la 188), el proveedor no la reclama;
//   · los periodos son los días de cambio (frecuencia diaria, una edición: la de sus fuentes, con la
//     licencia combinada de `flagsDeFuentes`);
//   · la lectura en lote: con `regla=vigente`, UNA fecha (la del último cambio hasta el tiempo); sin
//     ella, cada periodo;
//   · la respuesta: una serie categórica (diccionario de partidos y «sin partido», `filas.v` = índice),
//     lo heredado con la clave de la unidad de la que hereda y el detalle del dominio en `filas.d`;
//   · la licencia: con una fuente cerrada, 451 como cualquier serie.
// Sin ningún partido, persona ni entidad de verdad: todo es de este doble.

import { beforeEach, describe, expect, it, vi } from "vitest";
import fixture from "@/lib/__tests__/fixtures/metaDato.json";
import type { MetaDato } from "@/lib/core/metaDato";
import { celdasDe, claveDePedida, leerPeticion, urlDatos, type PeticionDatos } from "@/lib/core/datos";
import type { FlagsLicencia } from "@/lib/core/licencias";
import { C1, P1, P2, P3, SIN_NIVEL } from "@/lib/datos/__tests__/bdDoble";
import type { FilaCeldaGobierno } from "../servidor/sql";

const dobles = vi.hoisted(() => ({
  enCatalogo: true,
  dias: [] as string[],
  fuentes: [] as string[],
  flags: new Map<string, FlagsLicencia>(),
  /** fecha → filas de `hist.gobierno_celdas` (las de las entidades pedidas). */
  celdas: new Map<string, FilaCeldaGobierno[]>(),
  llamadas: [] as { entidades: number[]; fechas: string[]; heredar: boolean; lang?: string }[],
}));

vi.mock("@/lib/db", async () => (await import("@/lib/datos/__tests__/bdDoble")).moduloDb);
vi.mock("@/lib/catalogo/metaDatoServidor", () => ({ asegurarMetaDato: async () => fixture as unknown as MetaDato }));
vi.mock("@/lib/dominios/historico/servidor/sql", () => ({
  indicadorEnCatalogo: async () => dobles.enCatalogo,
  leerDiasDeCambio: async () => dobles.dias,
  leerFuentesGobierno: async () => dobles.fuentes,
  leerCeldasGobierno: async (entidades: readonly number[], fechas: readonly string[], heredar: boolean, lang?: string) => {
    dobles.llamadas.push({ entidades: [...entidades], fechas: [...fechas], heredar, ...(lang ? { lang } : {}) });
    // El doble «traduce» como la BD: con `en`, el nombre común inglés de la persona y del partido.
    const en = (c: FilaCeldaGobierno) => (lang === "en"
      ? { ...c, persona: c.persona && `${c.persona} (en)`, partido: c.partido && `${c.partido} (en)` }
      : c);
    return fechas.flatMap((f) => (dobles.celdas.get(f) ?? []).filter((c) => entidades.includes(c.entidad_id)).map((c) => ({ ...en(c), fecha: f })));
  },
}));
vi.mock("@/lib/datos/licencia", async (original) => ({
  ...(await original<typeof import("@/lib/datos/licencia")>()),
  flagsDeFuentes: async (ids: readonly string[]) => {
    const { combinarFlagsDe } = await import("@/lib/core/licencias");
    return combinarFlagsDe(ids.map((id) => dobles.flags.get(id) ?? null));
  },
}));

import { olvidarDatos } from "@/lib/datos/memoria";
import { servirDatos } from "@/lib/datos/servir";
import type { ProveedorRegistrado } from "@/lib/datos/proveedores";
import { olvidarEscaleras } from "@/lib/territorios/escaleraDato";
import { MEDIDA_GOBIERNO, VALOR_SIN_PARTIDO } from "../medidaGobierno";
import { fechasDelLote, olvidarProveedorGobierno, proveedorGobierno as p } from "../servidor/proveedor";

const REGISTRO: ProveedorRegistrado[] = [{ dominio: "historico", proveedor: p, apagado: false }];
const LIBRE: FlagsLicencia = { redistribuible: true, derivable: true, comercial: true, copyleft: false, clasificacion: "inferida" };
const CERRADA: FlagsLicencia = { ...LIBRE, redistribuible: false };

const PARTIDO_A = "00000000-0000-4000-8000-00000000000a";

function fila(entidad: number, extra: Partial<FilaCeldaGobierno> = {}): FilaCeldaGobierno {
  return {
    fecha: "", entidad_id: entidad, entidad_origen_id: entidad, origen_nombre: `Unidad ${entidad}`, rol: "head_of_government",
    persona: `Persona ${entidad}`, qid_persona: `Q${entidad}`, partido_id: PARTIDO_A, partido: "Partido A", sigla: "PA",
    color_hex: "#123456", posicion: "centro", posicion_label: "Centro", posicion_eje: 0, bloque: "centro",
    desde: "2023-06-01", hasta: null, precision: "day", cierto: true, fuente_mandato: "Fuente", fuente_partido: "Fuente",
    licencias: ["CC0-1.0"], raw_source_ids: ["f_libre"], motivo_partido: "fechado", valor: PARTIDO_A, ...extra,
  };
}

const T = (instante: string) => ({ tipo: "corte", tiempo: { anio: Number(instante.slice(0, 4)), instante } }) as const;
const pedir = (extra: Partial<PeticionDatos> = {}): PeticionDatos => ({
  medidas: [{ indicador: MEDIDA_GOBIERNO }], ambito: "id:10", cartografia: "ign", nivel: "provincia",
  eje: T("2023-07-01"), regla: "vigente", ...extra,
});

beforeEach(() => {
  olvidarDatos();
  olvidarEscaleras();
  olvidarProveedorGobierno();
  dobles.enCatalogo = true;
  dobles.dias = ["2019-01-01", "2023-06-01", "2024-01-01"];
  dobles.fuentes = ["f_libre"];
  dobles.flags = new Map([["f_libre", LIBRE], ["f_cerrada", CERRADA]]);
  dobles.llamadas = [];
  dobles.celdas = new Map([
    ["2019-01-01", [fila(P1, { persona: "Antes" })]],
    ["2023-06-01", [
      fila(P1),
      // P2 hereda el de su comunidad.
      fila(P2, { entidad_origen_id: C1, origen_nombre: "Comunidad 1", persona: "Persona C1" }),
      // P3: mandato sin partido conocido.
      fila(P3, { partido_id: null, partido: null, sigla: null, color_hex: null, posicion: null, posicion_label: null, posicion_eje: null, bloque: null, valor: null, motivo_partido: "ambiguo" }),
    ]],
  ]);
});

describe("gobierno · la medida es la del catálogo", () => {
  it("sin el indicador en el catálogo (sin la 188) no la reclama; con él, solo la suya", async () => {
    dobles.enCatalogo = false;
    await p.preparar!();
    expect(p.sirve(MEDIDA_GOBIERNO)).toBe(false);
    olvidarDatos();
    dobles.enCatalogo = true;
    await p.preparar!();
    expect(p.sirve(MEDIDA_GOBIERNO)).toBe(true);
    expect(p.sirve(MEDIDA_GOBIERNO, "provincia")).toBe(true);
    expect(p.sirve("poblacion")).toBe(false);
    expect(p.regla(MEDIDA_GOBIERNO, undefined)).toEqual({ modo: "no_agregable" });
    expect(p.desglosables(MEDIDA_GOBIERNO)).toEqual([]);
  });

  it("los periodos son los días de cambio, en una edición: la de sus fuentes, con su licencia combinada", async () => {
    dobles.fuentes = ["f_libre", "f_otra"];
    dobles.flags.set("f_otra", { ...LIBRE, copyleft: true });
    const d = await p.periodos({ medida: { pedida: { indicador: MEDIDA_GOBIERNO }, indicador: MEDIDA_GOBIERNO, dimensiones: undefined }, niveles: ["pais", "ccaa"], camino: [] });
    expect(d.frecuencia).toBe("diaria");
    expect(d.ediciones).toHaveLength(1);
    expect(d.ediciones[0]).toMatchObject({ sourceId: "f_libre+f_otra", dataset: MEDIDA_GOBIERNO, flags: { ...LIBRE, copyleft: true } });
    expect(d.ediciones[0]!.periodos).toHaveLength(6);
    expect(d.ediciones[0]!.periodos[0]).toEqual({ nivel: "pais", periodo: "2019-01-01", fecha: "2019-01-01" });
  });

  it("sin fuentes no hay edición (nada que servir)", async () => {
    dobles.fuentes = [];
    const d = await p.periodos({ medida: { pedida: { indicador: MEDIDA_GOBIERNO }, indicador: MEDIDA_GOBIERNO, dimensiones: undefined }, niveles: ["pais"], camino: [] });
    expect(d.ediciones).toEqual([]);
  });

  it("qué fechas se leen de un lote: con vigente, la última no posterior; sin ella, todas", () => {
    const periodos = ["2019-01-01", "2023-06-01", "2024-01-01"];
    expect(fechasDelLote({ periodos })).toEqual(periodos);
    expect(fechasDelLote({ periodos, vigente: true })).toEqual(["2024-01-01"]);
    expect(fechasDelLote({ periodos, vigente: true, posteriores: 1 })).toEqual(["2023-06-01"]);
    expect(fechasDelLote({ periodos: [], vigente: true })).toEqual([]);
  });
});

describe("gobierno · por /api/datos, una medida categórica", () => {
  it("con regla=vigente: una lectura en la fecha del último cambio, el diccionario, lo heredado y el detalle", async () => {
    await p.preparar!();
    const r = await servirDatos(pedir(), { proveedores: REGISTRO });
    // UNA lectura, en el último cambio hasta el 1 de julio de 2023, de las tres provincias, heredando.
    expect(dobles.llamadas).toHaveLength(1);
    expect(dobles.llamadas[0]!.fechas).toEqual(["2023-06-01"]);
    expect(dobles.llamadas[0]!.heredar).toBe(true);
    expect([...dobles.llamadas[0]!.entidades].sort()).toEqual([P1, P2, P3]);

    expect(r.medidas[0]).toMatchObject({ estado: "ok", indicador: MEDIDA_GOBIERNO });
    expect(r.series).toHaveLength(1);
    expect(r.series[0]).toMatchObject({ sourceId: "f_libre", dataset: MEDIDA_GOBIERNO, licencia: LIBRE });
    expect(r.series[0]!.categorias).toEqual([
      { valor: PARTIDO_A, etiqueta: "Partido A", sigla: "PA", color: "#123456", grupo: "centro" },
      { valor: VALOR_SIN_PARTIDO, etiqueta: "sin partido conocido", sigla: null, color: "#9ca3af", grupo: null },
    ]);
    expect(r.ubicaciones.map((u) => u.entidad)).toEqual([P1, P2, P3]);
    expect(r.periodos.map((x) => x.periodo)).toEqual(["2023-06-01"]);
    expect(r.filas.v).toEqual([0, 0, 1]);
    // Lo heredado: la procedencia con la clave de la unidad de la que hereda.
    expect(r.filas.o).toEqual({ 1: { tipo: "heredado", de: `id:${C1}` } });
    // El detalle del dominio, por fila: el mandato menos lo que ya dice la fila.
    expect(r.filas.d?.[0]).toMatchObject({ rol: "head_of_government", persona: `Persona ${P1}`, origen: { id: P1 }, partido: { id: PARTIDO_A, sigla: "PA", posicionLabel: "Centro" } });
    expect(r.filas.d?.[1]).toMatchObject({ persona: "Persona C1", origen: { id: C1, nombre: "Comunidad 1" } });
    expect(r.filas.d?.[2]).toMatchObject({ partido: null, motivoPartido: "ambiguo" });
    expect(r.filas.d?.[0]).not.toHaveProperty("clave");
    expect(r.filas.d?.[0]).not.toHaveProperty("heredado");

    // Lo que lee el cliente (`celdasDe`, H5): el valor de la categoría y la categoría.
    const c = celdasDe(r).get(claveDePedida(r.medidas[0]!.pedida))!;
    expect(c.get(`id:${P2}`)!.get("2023-06-01")).toMatchObject({ v: PARTIDO_A, categoria: { sigla: "PA" } });
    expect(c.get(`id:${P3}`)!.get("2023-06-01")).toMatchObject({ v: VALOR_SIN_PARTIDO });
  });

  it("con regla exacta: el gobierno del día de un cambio; un día sin cambio no tiene periodo", async () => {
    await p.preparar!();
    const r = await servirDatos(pedir({ eje: T("2019-01-01"), regla: undefined }), { proveedores: REGISTRO });
    expect(dobles.llamadas[0]!.fechas).toEqual(["2019-01-01"]);
    expect(r.filas.v).toEqual([0]);
    expect(r.filas.d?.[0]).toMatchObject({ persona: "Antes" });
    expect(r.filas.o).toBeUndefined();
    dobles.llamadas = [];
    const sin = await servirDatos(pedir({ eje: T("2023-07-01"), regla: undefined }), { proveedores: REGISTRO });
    expect(sin.medidas[0]!.estado).toBe("sin_dato");
    expect(dobles.llamadas).toEqual([]);
  });

  it("por `u=`, una entidad sin nivel del dato no tumba la petición: la de gobierno la sirve; otra medida la omite (H7)", async () => {
    await p.preparar!();
    dobles.celdas.get("2023-06-01")!.push(fila(SIN_NIVEL));
    const u = { ubicaciones: [`id:${P1}`, `id:${SIN_NIVEL}`] };
    // Por `u=` solo, sin el nivel del ámbito.
    const porU = (extra: Partial<PeticionDatos>): PeticionDatos => {
      const q = pedir(extra);
      delete q.nivel;
      return q;
    };
    const r = await servirDatos(porU(u), { proveedores: REGISTRO });
    // La de gobierno lee por entidad: las dos, la sin nivel en el nivel `sin_posicion`.
    expect(r.ubicaciones.map((x) => [x.entidad, x.nivel]).sort()).toEqual([[P1, "provincia"], [SIN_NIVEL, "sin_posicion"]]);
    expect(r.filas.v).toEqual([0, 0]);
    expect(celdasDe(r).get(claveDePedida(r.medidas[0]!.pedida))!.get(`id:${SIN_NIVEL}`)!.get("2023-06-01")).toMatchObject({ v: PARTIDO_A });
    // Una medida que no la sabe leer (la de `observacion`), sola o con la de gobierno: 200, lo mismo que
    // sin ella (antes, un 400 para toda la petición).
    const POB = { indicador: "poblacion", dimensiones: { normalizacion: "total" } };
    const T21 = { eje: { tipo: "corte", tiempo: { anio: 2021, instante: null } }, regla: undefined } as const;
    for (const extra of [{ medidas: [POB], ...T21 }, { medidas: [{ indicador: MEDIDA_GOBIERNO }, POB] }]) {
      const con = await servirDatos(porU({ ...u, ...extra }), { proveedores: REGISTRO });
      const sin = await servirDatos(porU({ ...extra, ubicaciones: [`id:${P1}`] }), { proveedores: REGISTRO });
      expect(con.ubicaciones.map((x) => x.entidad)).not.toContain(SIN_NIVEL);
      expect(JSON.stringify(con)).toBe(JSON.stringify(sin));
    }
    // Solo ella y una medida que no la sabe leer: 200 vacío, no un 400.
    const sola = await servirDatos(porU({ ubicaciones: [`id:${SIN_NIVEL}`], medidas: [POB], ...T21 }), { proveedores: REGISTRO });
    expect(sola.ubicaciones).toEqual([]);
  });

  it("una medida que no es categórica no cambia: sin `categorias` ni `filas.d`", async () => {
    await p.preparar!();
    const r = await servirDatos(pedir({ medidas: [{ indicador: "poblacion", dimensiones: { normalizacion: "total" } }], eje: { tipo: "corte", tiempo: { anio: 2021, instante: null } }, regla: undefined }), { proveedores: REGISTRO });
    expect(r.series.every((s) => !("categorias" in s))).toBe(true);
    expect(r.filas).not.toHaveProperty("d");
  });

  it("con una fuente cerrada, la licencia la decide el núcleo: 451", async () => {
    dobles.fuentes = ["f_libre", "f_cerrada"];
    await p.preparar!();
    await expect(servirDatos(pedir(), { proveedores: REGISTRO })).rejects.toMatchObject({ name: "LicenciaDenegada" });
    expect(dobles.llamadas).toEqual([]);
  });
});

describe("gobierno · el idioma (lang)", () => {
  it("lang=en entra en la clave de caché; lang=es, otro valor o ninguno dan la clave de siempre", () => {
    const sin = urlDatos(pedir());
    expect(sin).not.toContain("lang");
    expect(urlDatos(pedir({ lang: "en" }))).toBe(`${sin}&lang=en`);
    const leida = (extra: string) => {
      const r = leerPeticion(`${sin}${extra}`);
      if (!r.ok) throw new Error(JSON.stringify(r.errores));
      return urlDatos(r.peticion);
    };
    expect(leida("")).toBe(sin);
    expect(leida("&lang=es")).toBe(sin);
    expect(leida("&lang=fr")).toBe(sin);
    expect(leida("&lang=en")).toBe(`${sin}&lang=en`);
    expect(leerPeticion(`${sin}&lang=en&lang=es`).ok).toBe(false);
  });

  it("con lang=en, la lectura pide el inglés: nombres de persona y partido, y el rótulo de «sin partido»", async () => {
    await p.preparar!();
    const es = await servirDatos(pedir(), { proveedores: REGISTRO });
    expect(dobles.llamadas[0]!.lang).toBeUndefined();
    dobles.llamadas = [];
    const en = await servirDatos(pedir({ lang: "en" }), { proveedores: REGISTRO });
    expect(dobles.llamadas[0]!.lang).toBe("en");
    expect(en.series[0]!.categorias!.map((c) => c.etiqueta)).toEqual(["Partido A (en)", "no known party"]);
    expect(es.series[0]!.categorias!.map((c) => c.etiqueta)).toEqual(["Partido A", "sin partido conocido"]);
    expect(en.filas.d?.[0]).toMatchObject({ persona: `Persona ${P1} (en)`, partido: { nombre: "Partido A (en)", posicionLabel: "Centro" } });
    // Lo demás, igual: valores, índices, procedencia.
    expect(en.filas.v).toEqual(es.filas.v);
    expect(en.filas.o).toEqual(es.filas.o);
    expect(en.series[0]!.categorias!.map((c) => c.valor)).toEqual(es.series[0]!.categorias!.map((c) => c.valor));
  });
});
