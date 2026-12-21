// @vitest-environment node
//
// El catálogo de cartografías en el servidor (fase 6, H1): el lector (`lib/catalogo/cartografias.ts`)
// con la BD doblada como la deja la migración 187 (`geo.v_cartografia`, `geo.nivel_local`,
// `geo.eje_cartografia`) y como está antes de ella; el bloque de arranque; el tema de `/api/catalogo`
// y los dos adaptadores (`/api/geom/fuentes`, `/api/hist/anios`). Cartografías inventadas.

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  cartografiaDe,
  cartografiasConFecha,
  cartografiasOfrecidas,
  ofrecidaDe,
  registrarCartografias,
  tieneFecha,
  type EntradaCartografia,
} from "@/lib/core/cartografia";
import {
  entradasDeFilas,
  leerCartografiasDeAntes,
  leerCatalogoCartografias,
  leerEjeCartografia,
  type FilaNivelCartografia,
  type FilaVCartografia,
} from "@/lib/catalogo/cartografias";
import { leerCartografiasDelBloque } from "@/lib/catalogo/metaDatoServidor";
import { aniosDeLaCartografiaDelModelo, fuentesOfrecidas, servirTemaCartografias } from "@/lib/catalogo/temaCartografias";
import type { FuenteFronteras } from "@/lib/queries";

const fila = (x: Partial<FilaVCartografia> & { id: string }): FilaVCartografia => ({
  nombre: x.id.toUpperCase(), orden: 10, defecto: false, dominio: null, con_fecha: false, modo_temporal: null,
  anio_defecto: null, dato: "actual", interpretacion: null, esquemas: null, con_lindes: true,
  licencia_spdx: "CC0-1.0", redistribuible: true, derivable: true, comercial: true, copyleft: false,
  no_comercial: false, share_alike: false, licencia_clasificacion: "evidencia",
  ...x,
});

/** `geo.v_cartografia` como la deja la 187, con cartografías inventadas. */
const FILAS: FilaVCartografia[] = [
  fila({ id: "base_hoy", orden: 10, defecto: true }),
  fila({ id: "base_vacia", orden: 15, con_lindes: false }),
  fila({ id: "modelo_x", orden: 20, dominio: "dom_x", con_fecha: true, modo_temporal: "intervalo", anio_defecto: 1900, dato: "epoca" }),
  fila({
    id: "propia_nc", orden: 30, dominio: "dom_x", con_fecha: true, modo_temporal: "instantanea", anio_defecto: 1800,
    dato: "ninguno", interpretacion: "propia_nc", esquemas: ["pnc"], licencia_spdx: "CC-BY-NC-SA-4.0",
    comercial: false, copyleft: true, no_comercial: true, share_alike: true,
  }),
  fila({ id: "con_fecha_sin_lindes", orden: 40, con_fecha: true, modo_temporal: "intervalo", anio_defecto: 1900, dato: "ninguno", con_lindes: false }),
  fila({ id: "apagada", orden: 50, dominio: "dom_off", con_fecha: true, modo_temporal: "intervalo", anio_defecto: 1900, dato: "ninguno", interpretacion: "apagada", esquemas: ["apg"] }),
];
const NIVELES: FilaNivelCartografia[] = [
  { cartografia_id: "base_hoy", profundidad: 2, etiqueta: "Provincia", n_unidades: 50 },
  { cartografia_id: "base_hoy", profundidad: 1, etiqueta: "Región", n_unidades: 17 },
];
const CERRADO = { apagados: new Set(["dom_off"]), permiteNoComercial: false };

const error = (code: string) => Object.assign(new Error(code), { code });

/** Un `sql` de postgres.js de mentira que contesta por la tabla del FROM. */
function bd(r: { vista?: unknown; niveles?: unknown; eje?: unknown; legado?: unknown; antes?: unknown }) {
  const responder = (x: unknown) => (x instanceof Error ? Promise.reject(x) : Promise.resolve(x ?? []));
  return ((partes: TemplateStringsArray) => {
    const t = partes.join("?");
    if (t.includes("geo.v_cartografia")) return responder(r.vista);
    if (t.includes("hist.v_interpretacion_licencia")) return responder(r.antes);
    if (t.includes("geo.nivel_local")) return responder(r.niveles);
    if (t.includes("geo.eje_cartografia")) return responder(r.eje);
    if (t.includes("FROM geo.cartografia")) return responder(r.legado);
    throw new Error(`consulta inesperada: ${t}`);
  }) as never;
}

let antes: readonly EntradaCartografia[] = [];
beforeAll(() => {
  antes = cartografiasConFecha();
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterAll(() => {
  registrarCartografias(antes);
  vi.restoreAllMocks();
});

describe("el lector", () => {
  it("con la 187: las que tienen lindes, con sus capacidades, niveles, licencia y si se ofrecen", async () => {
    const e = await leerCatalogoCartografias(bd({ vista: FILAS, niveles: NIVELES }), CERRADO);
    expect(e?.map((c) => [c.id, c.ofrecida])).toEqual([
      ["base_hoy", true], ["modelo_x", true], ["propia_nc", false], ["apagada", false],
    ]);
    const base = e![0]!;
    expect(base).toMatchObject({ nombre: "BASE_HOY", defecto: true, conFecha: false, dato: "actual", contornoEfectivo: true });
    expect(base.niveles?.map((n) => n.profundidad)).toEqual([1, 2]);
    expect(e![2]).toMatchObject({ modoTemporal: "instantanea", anioDefecto: 1800, esquemas: ["pnc"], dominio: "dom_x" });
    expect(e![2]!.licencia).toEqual({
      spdx: "CC-BY-NC-SA-4.0", redistribuible: true, derivable: true, comercial: false, copyleft: true,
      clasificacion: "evidencia", noComercial: true, shareAlike: true,
    });
  });

  it("la puerta de licencia abierta ofrece las no comerciales; el dominio apagado sigue fuera", () => {
    const e = entradasDeFilas(FILAS, [], { apagados: new Set(["dom_off"]), permiteNoComercial: true });
    expect(e.filter((c) => c.ofrecida).map((c) => c.id)).toEqual(["base_hoy", "modelo_x", "propia_nc"]);
  });

  it("antes de la 187 (sin la vista, sin una columna o sin permiso): null; otro error sube", async () => {
    for (const code of ["42P01", "42703", "42501"]) {
      expect(await leerCatalogoCartografias(bd({ vista: error(code) }), CERRADO)).toBeNull();
    }
    await expect(leerCatalogoCartografias(bd({ vista: error("57014") }), CERRADO)).rejects.toThrow();
  });

  it("el eje: sus filas; sin poblar (55000) vacío; sin la vista null", async () => {
    expect(await leerEjeCartografia("modelo_x", bd({ eje: [{ anio: -500, n_unidades: 3, n_sin_fecha: 1, pct: "1.5" }] }))).toEqual([
      { anio: -500, nUnidades: 3, nSinFecha: 1, pct: 1.5 },
    ]);
    expect(await leerEjeCartografia("modelo_x", bd({ eje: error("55000") }))).toEqual([]);
    expect(await leerEjeCartografia("modelo_x", bd({ eje: error("42P01") }))).toBeNull();
  });
});

describe("el bloque de arranque", () => {
  it("con la 187 lleva el catálogo entero; el registro lo adopta y decide lo de antes", async () => {
    const e = await leerCartografiasDelBloque(bd({ vista: FILAS, niveles: NIVELES }));
    registrarCartografias(e ?? []);
    // Las sin fecha están y deciden lo mismo que no estar; las no ofrecidas siguen teniendo fecha.
    expect(cartografiaDe("base_hoy")?.conFecha).toBe(false);
    expect(tieneFecha("base_hoy")).toBe(false);
    expect(tieneFecha("con_fecha_sin_lindes")).toBe(false);
    expect(tieneFecha("propia_nc")).toBe(true);
    expect(cartografiasConFecha().map((c) => c.id)).toEqual(["modelo_x", "propia_nc", "apagada"]);
    expect(ofrecidaDe("propia_nc")).toBe(process.env.DATAMAPS_PERMITIR_NO_COMERCIAL === "true");
    expect(ofrecidaDe("no_esta")).toBeNull();
    expect(cartografiasOfrecidas().map((c) => c.id)).toContain("base_hoy");
  });

  it("antes de la 187: la lista de la fase 4, tal cual", async () => {
    const legado = [{ id: "modelo_x", interpretacion: null, esquemas: null }];
    expect(await leerCartografiasDelBloque(bd({ vista: error("42P01"), legado }))).toEqual([
      { id: "modelo_x", interpretacion: null, esquemas: [] },
    ]);
  });
});

describe("el tema de /api/catalogo", () => {
  const catalogo = entradasDeFilas(FILAS, NIVELES, CERRADO);
  const fuentes = (c: EntradaCartografia[] | null) => ({
    leerCatalogo: async () => c,
    leerEje: async (id: string) => (id === "modelo_x" ? [{ anio: 1900, nUnidades: 5, nSinFecha: 0, pct: 80 }] : null),
    ofrecidasDeAntes: async () => [{ id: "base_hoy", interpretacion: null, esquemas: [], conFecha: false, nombre: "Base", defecto: true }],
  });

  it("las ofrecidas, completas, en su orden; el eje de una bajo demanda", async () => {
    const r = await servirTemaCartografias(new URLSearchParams("tema=cartografias&eje=modelo_x"), fuentes(catalogo));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.cuerpo.cartografias.map((c) => c.id)).toEqual(["base_hoy", "modelo_x"]);
    expect(r.cuerpo.cartografias[1]).toMatchObject({ conFecha: true, anioDefecto: 1900, dato: "epoca", licencia: { spdx: "CC0-1.0" } });
    expect(r.cuerpo.eje).toEqual([{ anio: 1900, nUnidades: 5, nSinFecha: 0, pct: 80 }]);
    expect(JSON.parse(JSON.stringify(r.cuerpo.cartografias[0]))).not.toHaveProperty("ofrecida");
  });

  it("sin `eje` no lo trae; el de una sin fecha es vacío; el de una no ofrecida es un 400", async () => {
    const sin = await servirTemaCartografias(new URLSearchParams("tema=cartografias"), fuentes(catalogo));
    expect(sin.ok && "eje" in sin.cuerpo).toBe(false);
    const hoy = await servirTemaCartografias(new URLSearchParams("eje=base_hoy"), fuentes(catalogo));
    expect(hoy.ok && hoy.cuerpo.eje).toEqual([]);
    for (const q of ["eje=propia_nc", "eje=no_esta", "eje=a,b", "eje="]) {
      expect((await servirTemaCartografias(new URLSearchParams(q), fuentes(catalogo))).ok).toBe(false);
    }
  });

  it("antes de la 187: `geo.cartografia` con la puerta de licencia de hoy; las con fecha, si tienen lindes", async () => {
    const antes = [
      { id: "base_hoy", nombre: "Base", orden: 10, defecto: true, con_fecha: false, no_comercial: null },
      { id: "modelo_x", nombre: "Modelo", orden: 20, defecto: false, con_fecha: true, no_comercial: null },
      { id: "propia_nc", nombre: "NC", orden: 30, defecto: false, con_fecha: true, no_comercial: true },
      { id: "sin_lindes", nombre: "Sin", orden: 40, defecto: false, con_fecha: true, no_comercial: false },
    ];
    const registro = (id: string) => (["modelo_x", "propia_nc"].includes(id) ? { id, interpretacion: null, esquemas: [] } : null);
    const e = await leerCartografiasDeAntes(registro, bd({ antes }), CERRADO);
    expect(e.map((c) => [c.id, c.ofrecida, c.conFecha ?? true])).toEqual([
      ["base_hoy", true, false], ["modelo_x", true, true], ["propia_nc", false, true],
    ]);
    expect(await leerCartografiasDeAntes(registro, bd({ antes: error("42P01") }), CERRADO)).toEqual([]);
  });

  it("antes de la 187, el tema sirve lo que da el camino de antes", async () => {
    const r = await servirTemaCartografias(new URLSearchParams(""), fuentes(null));
    expect(r.ok && r.cuerpo.cartografias.map((c) => [c.id, c.nombre, c.defecto])).toEqual([["base_hoy", "Base", true]]);
  });
});

describe("los adaptadores", () => {
  const f = (sourceId: string) => ({ sourceId, nombre: sourceId }) as FuenteFronteras;

  it("/api/geom/fuentes: lo de siempre sin las que el catálogo no ofrece; lo que no conoce pasa", () => {
    const cat = { ofrecidaDe: (id: string) => ({ base_hoy: true, propia_nc: false })[id] ?? null, defecto: "base_hoy" };
    const todas = [f("base_hoy"), f("desconocida"), f("propia_nc")];
    expect(fuentesOfrecidas(todas, "base_hoy", cat)).toEqual({ fuentes: [f("base_hoy"), f("desconocida")], porDefecto: "base_hoy" });
    expect(fuentesOfrecidas(todas, "propia_nc", cat).porDefecto).toBe("base_hoy");
    // Antes de la 187 (o con todo ofrecido) el cuerpo es el mismo.
    const nada = { ofrecidaDe: () => null, defecto: null };
    expect(fuentesOfrecidas(todas, "base_hoy", nada)).toEqual({ fuentes: todas, porDefecto: "base_hoy" });
  });

  it("/api/hist/anios: el eje de la cartografía con dato de época, con la forma de siempre; sin él, lo de siempre", async () => {
    registrarCartografias(entradasDeFilas(FILAS, [], CERRADO));
    const siempre = [{ anio: 1, pct: 1, nLindes: 1, nSinFecha: 0 }];
    const deSiempre = async () => siempre;
    const pedidos: string[] = [];
    const eje = async (id: string) => {
      pedidos.push(id);
      return [{ anio: -500, nUnidades: 3, nSinFecha: 1, pct: 2.5 }];
    };
    expect(await aniosDeLaCartografiaDelModelo(eje, deSiempre)).toEqual([{ anio: -500, pct: 2.5, nLindes: 3, nSinFecha: 1 }]);
    expect(pedidos).toEqual(["modelo_x"]);
    expect(JSON.stringify((await aniosDeLaCartografiaDelModelo(eje, deSiempre))[0])).toBe('{"anio":-500,"pct":2.5,"nLindes":3,"nSinFecha":1}');
    for (const otro of [null, [], [{ anio: 1, nUnidades: 1, nSinFecha: 0, pct: null }]]) {
      expect(await aniosDeLaCartografiaDelModelo(async () => otro, deSiempre)).toBe(siempre);
    }
  });
});
