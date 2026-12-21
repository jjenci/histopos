// El contrato del cliente del catálogo de cartografías (fase 6, H1): `lib/core/cartografia.ts` y
// `useCartografias()`. Con cartografías inventadas: ningún id de la BD.
//
// 1. Lo que trae hoy el bloque de arranque (id, interpretación, esquemas) se completa con capacidades
//    derivadas que deciden lo de antes (si tiene fecha, si tiene interpretación propia, el año por
//    defecto, la cartografía del modelo).
// 2. Lo que declare el catálogo manda sobre lo derivado.
// 3. Las funciones puras (`fechaDeVista`, `referenciaDe`, `segundaOpinionValida`) y el dominio.
// 4. Un solo registro: lo que entra por la puerta vieja (`cartografias.ts`, `registrarMetaDato`) se ve
//    en la nueva, y el hook se repinta cuando cambia.

import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { act, renderHook } from "@testing-library/react";
import {
  ANIO_DEFECTO_CON_FECHA,
  LICENCIA_DESCONOCIDA,
  anioDefectoDe,
  cartografiaDe,
  cartografiaPorDefecto,
  cartografias,
  codigoCabeEnCartografia,
  fechaDeVista,
  instalarDominioDeCartografia,
  leerCartografia,
  leerCartografias,
  referenciaDe,
  registrarCartografias,
  segundaOpinionValida,
  tieneFecha,
  tieneInterpretacion,
  type EntradaCartografia,
} from "@/lib/core/cartografia";
import * as viejo from "@/lib/core/cartografias";
import * as asOf from "@/lib/core/asOf";
import { fechaDeVista as fechaDeVistaTiempo, tiempoDeAnio, tiempoDeInstante, TIEMPO_ULTIMO } from "@/lib/core/tiempo";
import { metaDatoDe, registrarMetaDato, type MetaDato } from "@/lib/core/metaDato";
import { REGISTRO } from "@/lib/dominios/registro";
import { useCartografia, useCartografias } from "@/lib/query/useCartografias";
import fixture from "./fixtures/metaDato.json";

/** Lo que trae hoy el bloque de arranque: solo las que tienen fecha, en su forma mínima. */
const BLOQUE: EntradaCartografia[] = [
  { id: "atlas_modelo", interpretacion: null, esquemas: [] },
  { id: "atlas_propio", interpretacion: "atlas_propio", esquemas: ["atl"] },
];

/** Lo que servirá el catálogo: la entrada entera. */
const CATALOGO: EntradaCartografia[] = [
  {
    id: "mapa_hoy", interpretacion: null, esquemas: [], nombre: "Mapa de hoy", orden: 10, defecto: true, dominio: null,
    conFecha: false, dato: "actual", niveles: [{ profundidad: 1, etiqueta: "Región", nUnidades: 17 }, { profundidad: 0, etiqueta: "País", nUnidades: 1 }],
    contornoEfectivo: true,
  },
  {
    id: "atlas_instantes", interpretacion: "atlas_instantes", esquemas: ["ins"], nombre: "Atlas de instantes", orden: 20,
    defecto: false, dominio: "dominio_x", conFecha: true, modoTemporal: "instantanea", anioDefecto: -500, dato: "ninguno",
    contornoEfectivo: false,
    licencia: { ...LICENCIA_DESCONOCIDA, spdx: "CC-BY-4.0", redistribuible: true, derivable: true, comercial: true, copyleft: false, noComercial: false, shareAlike: false },
  },
];

let antes: readonly EntradaCartografia[] = [];
const resolverDelRegistro = (id: string) => REGISTRO.dominioDeCartografia(id)?.id ?? null;

beforeAll(() => {
  antes = viejo.cartografiasConFecha();
});
afterEach(() => {
  instalarDominioDeCartografia(resolverDelRegistro);
  registrarCartografias(antes);
});
afterAll(() => {
  registrarCartografias(antes);
});

describe("lo del bloque de arranque, completado: decide lo de antes", () => {
  it("con fecha y sin interpretación propia: dato de época, el año por defecto de siempre", () => {
    registrarCartografias(BLOQUE);
    const c = cartografiaDe("atlas_modelo");
    expect(c).toMatchObject({
      id: "atlas_modelo", nombre: "atlas_modelo", orden: 10, defecto: false, conFecha: true,
      modoTemporal: "intervalo", anioDefecto: ANIO_DEFECTO_CON_FECHA, dato: "epoca", niveles: [],
      contornoEfectivo: false, licencia: LICENCIA_DESCONOCIDA,
    });
    expect(String(anioDefectoDe(c))).toBe(String(ANIO_DEFECTO_CON_FECHA));
    expect(referenciaDe(c)).toBe("epoca");
    expect(tieneInterpretacion(c)).toBe(false);
    expect(viejo.esCartografiaDelModelo("atlas_modelo")).toBe(true);
    expect(viejo.cartografiaDelModelo()).toBe("atlas_modelo");
  });

  it("con interpretación propia: sin dato, y sus códigos solo suyos", () => {
    registrarCartografias(BLOQUE);
    const c = cartografiaDe("atlas_propio");
    expect(c).toMatchObject({ conFecha: true, dato: "ninguno", orden: 20, esquemas: ["atl"] });
    expect(tieneInterpretacion(c)).toBe(true);
    expect(referenciaDe(c)).toBeNull();
    expect(codigoCabeEnCartografia("atl:Reino", "atlas_propio")).toBe(true);
    expect(codigoCabeEnCartografia("atl:Reino", "atlas_modelo")).toBe(false);
  });

  it("cada envoltorio de `asOf` dice lo mismo que la capacidad, para cualquier id", () => {
    registrarCartografias([...BLOQUE, ...CATALOGO]);
    for (const id of [null, undefined, "", "atlas_modelo", "atlas_propio", "mapa_hoy", "atlas_instantes", "otra", "__proto__", "constructor"]) {
      const c = cartografiaDe(id);
      expect(tieneFecha(id)).toBe(c?.conFecha === true);
      expect(tieneFecha(id)).toBe(c?.conFecha === true);
      expect(asOf.esFuenteHistInterpretacion(id)).toBe(c?.conFecha === true && tieneInterpretacion(c));
    }
  });

  it("una que el catálogo no tiene es la de hoy: sin fecha, sin dato de época, sin segunda opinión", () => {
    registrarCartografias(BLOQUE);
    expect(cartografiaDe("no_esta")).toBeNull();
    expect(cartografiaDe(null)).toBeNull();
    expect(fechaDeVista(tiempoDeAnio(1900), null)).toBeNull();
    expect(referenciaDe(null)).toBeNull();
    expect(anioDefectoDe(null)).toBeNull();
    expect(segundaOpinionValida(cartografiaDe("atlas_modelo"), null)).toBe(false);
    expect(cartografiaPorDefecto()).toBeNull();
  });
});

describe("lo que declara el catálogo manda", () => {
  it("la entrada entera llega tal cual; los niveles, de la raíz hacia abajo", () => {
    registrarCartografias(leerCartografias(CATALOGO) ?? []);
    expect(cartografias().map((c) => c.id)).toEqual(["mapa_hoy", "atlas_instantes"]);
    expect(cartografiaPorDefecto()?.id).toBe("mapa_hoy");
    const hoy = cartografiaDe("mapa_hoy");
    expect(hoy).toMatchObject({ nombre: "Mapa de hoy", conFecha: false, modoTemporal: null, anioDefecto: null, dato: "actual", contornoEfectivo: true, dominio: null });
    expect(hoy?.niveles.map((n) => n.profundidad)).toEqual([0, 1]);
    const ins = cartografiaDe("atlas_instantes");
    expect(ins).toMatchObject({ modoTemporal: "instantanea", anioDefecto: -500, dominio: "dominio_x" });
    expect(ins?.licencia).toMatchObject({ spdx: "CC-BY-4.0", comercial: true, noComercial: false });
    // Sin fecha no está en la lista de la fase 4, ni tiene fecha.
    expect(viejo.cartografiasConFecha().map((c) => c.id)).toEqual(["atlas_instantes"]);
    expect(tieneFecha("mapa_hoy")).toBe(false);
  });

  it("sin fecha no hay dato de época aunque se declare (el CHECK de la 187)", () => {
    registrarCartografias([{ id: "rara", interpretacion: null, esquemas: [], conFecha: false, dato: "epoca", anioDefecto: 1800, modoTemporal: "intervalo" }]);
    expect(cartografiaDe("rara")).toMatchObject({ dato: "actual", anioDefecto: null, modoTemporal: null });
  });

  it("la validación conserva la forma mínima y descarta lo mal formado", () => {
    expect(leerCartografia({ id: "a", interpretacion: null, esquemas: ["x"] })).toEqual({ id: "a", interpretacion: null, esquemas: [] });
    expect(leerCartografia({ id: "A" })).toBeUndefined();
    expect(leerCartografia({ id: "b", interpretacion: "b", modoTemporal: "otro", dato: "x", dominio: "Mal Dominio", anioDefecto: 0, orden: 1.5 })).toEqual({
      id: "b", interpretacion: "b", esquemas: [],
    });
    expect(leerCartografia({ id: "c", interpretacion: null, dominio: null })).toEqual({ id: "c", interpretacion: null, esquemas: [], dominio: null });
    expect(leerCartografias([{ id: "a" }, { id: "a", nombre: "otra" }, null])?.map((c) => c.id)).toEqual(["a"]);
    expect(leerCartografias("x")).toBeNull();
  });
});

describe("funciones puras y dominio", () => {
  it("`fechaDeVista` es la de `tiempo.ts` con la capacidad de la cartografía", () => {
    registrarCartografias([...BLOQUE, ...CATALOGO]);
    const ts = [TIEMPO_ULTIMO, tiempoDeAnio(1900), tiempoDeAnio(-44), tiempoDeInstante("1700-09-20")!];
    for (const id of ["atlas_modelo", "atlas_propio", "mapa_hoy", "atlas_instantes", "no_esta"]) {
      const c = cartografiaDe(id);
      for (const t of ts) expect(fechaDeVista(t, c)).toBe(fechaDeVistaTiempo(t, c?.conFecha === true));
    }
    expect(fechaDeVista(tiempoDeAnio(1900), cartografiaDe("atlas_modelo"))).toBe("1900-07-01");
  });

  it("segunda opinión: dos con fecha y distintas", () => {
    registrarCartografias([...BLOQUE, ...CATALOGO]);
    const [m, p, h] = ["atlas_modelo", "atlas_propio", "mapa_hoy"].map(cartografiaDe);
    expect(segundaOpinionValida(m, p)).toBe(true);
    expect(segundaOpinionValida(p, m)).toBe(true);
    expect(segundaOpinionValida(m, m)).toBe(false);
    expect(segundaOpinionValida(h, p)).toBe(false);
    expect(segundaOpinionValida(p, h)).toBe(false);
  });

  it("el dominio: el declarado manda; si no, el del registro de dominios, como hoy", () => {
    registrarCartografias([...BLOQUE, ...CATALOGO]);
    for (const id of ["atlas_modelo", "atlas_propio"]) {
      expect(cartografiaDe(id)?.dominio).toBe(REGISTRO.dominioDeCartografia(id)?.id ?? null);
    }
    expect(cartografiaDe("mapa_hoy")?.dominio).toBeNull();
    instalarDominioDeCartografia((id) => (id === "atlas_propio" ? "dominio_y" : null));
    expect(cartografiaDe("atlas_propio")?.dominio).toBe("dominio_y");
    expect(cartografiaDe("atlas_instantes")?.dominio).toBe("dominio_x");
  });

  it("quien decide el dominio puede preguntar al catálogo sin dar vueltas", () => {
    registrarCartografias(BLOQUE);
    instalarDominioDeCartografia((id) => (cartografiaDe(id)?.conFecha && tieneFecha(id) ? "dominio_z" : null));
    expect(cartografiaDe("atlas_modelo")?.dominio).toBe("dominio_z");
  });
});

describe("un solo registro", () => {
  it("lo que entra por la puerta vieja y por los metadatos se ve en la nueva", () => {
    viejo.registrarCartografias(BLOQUE);
    expect(cartografias().map((c) => c.id)).toEqual(["atlas_modelo", "atlas_propio"]);
    registrarMetaDato(metaDatoDe({ ...fixture, cartografias: [{ id: "atlas_meta", interpretacion: null, esquemas: [] }] }) as MetaDato);
    expect(cartografias().map((c) => c.id)).toEqual(["atlas_meta"]);
    expect(cartografiaDe("atlas_meta")?.dato).toBe("epoca");
    registrarMetaDato(metaDatoDe(fixture) as MetaDato);
  });

  it("`useCartografias()` y `useCartografia(id)` se repintan cuando cambia el registro", () => {
    registrarCartografias(BLOQUE);
    const { result } = renderHook(() => ({ todas: useCartografias(), una: useCartografia("atlas_instantes") }));
    expect(result.current.todas.listo).toBe(true);
    expect(result.current.todas.cartografias.map((c) => c.id)).toEqual(["atlas_modelo", "atlas_propio"]);
    expect(result.current.una).toBeNull();
    const primera = result.current.todas.cartografias;
    act(() => registrarCartografias([...BLOQUE, ...CATALOGO]));
    expect(result.current.todas.cartografias).not.toBe(primera);
    expect(result.current.todas.porDefecto?.id).toBe("mapa_hoy");
    expect(result.current.una?.modoTemporal).toBe("instantanea");
    expect(result.current.todas.cartografiaDe("atlas_propio")?.dato).toBe("ninguno");
  });

  it("la lista es la misma referencia mientras el registro no cambie", () => {
    registrarCartografias(BLOQUE);
    expect(cartografias()).toBe(cartografias());
  });
});
