/**
 * El contrato de `/api/datos` (`lib/core/datos.ts`, fase 4, D1a): la URL canónica (la misma
 * petición da la misma cadena con cualquier orden de medidas, de claves y de ubicaciones), la ida
 * y vuelta `leerPeticion(urlDatos(p))` = `normalizarPeticion(p)`, los límites, y `celdasDe` sobre
 * las filas largas en columnas paralelas. Las propiedades se prueban con casos generados con una
 * semilla fija.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  anioPorDefecto,
  celdasDe,
  claveDePedida,
  estadoDeMedida,
  fuentesEnUsoDe,
  periodosDelEje,
  serieProcedenciaDe,
  FRECUENCIAS,
  leerPeticion,
  MAX_MEDIDAS,
  MAX_UBICACIONES,
  normalizarPeticion,
  PeticionDatosInvalida,
  textoMedida,
  TOPE_CELDAS,
  urlDatos,
  validarPeticion,
  type EjePedido,
  type MedidaEnNivel,
  type MedidaPedida,
  type MedidaServida,
  type PeticionDatos,
  type RespuestaDatos,
  type SerieServida,
  claveDeUbicacion,
  ubicacionDeFila,
} from "@/lib/core/datos";
import type { FlagsLicencia } from "@/lib/core/licencias";
import { claveMedida } from "@/lib/core/medida";
import { OBSERVADO, reconstruido } from "@/lib/core/procedencia";
import { tiempoDeAnio, tiempoDeInstante, tiempoDePeriodo, TIEMPO_ULTIMO, type Frecuencia } from "@/lib/core/tiempo";

function azar(semilla: number): () => number {
  let a = semilla >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const entre = (r: () => number, a: number, b: number) => a + Math.floor(r() * (b - a + 1));
const elegir = <T,>(r: () => number, xs: readonly T[]): T => xs[entre(r, 0, xs.length - 1)]!;
const barajar = <T,>(r: () => number, xs: readonly T[]): T[] => {
  const out = [...xs];
  for (let i = out.length - 1; i > 0; i--) {
    const j = entre(r, 0, i);
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
};
/** El mismo objeto con sus claves en otro orden de inserción. */
const reordenar = <T extends object>(r: () => number, o: T): T =>
  Object.fromEntries(barajar(r, Object.entries(o))) as T;

const BASE: PeticionDatos = {
  medidas: [{ indicador: "pib", dimensiones: { normalizacion: "per_capita", moneda: "int$" } }],
  ambito: "id:1516670",
  cartografia: "natural_earth",
  nivel: "0",
  eje: { tipo: "corte", tiempo: tiempoDeAnio(2023) },
};

// ─── Generador de peticiones ─────────────────────────────────────────────────

const INDICADORES = ["pib", "poblacion", "renta", "paro_registrado", "esperanza_vida"];
const EJES_DIM: Record<string, string[]> = {
  normalizacion: ["total", "per_capita", "pct_del_pib"],
  moneda: ["EUR", "USD", "int$"],
  sexo: ["total", "hombres", "mujeres"],
  frecuencia: ["anual", "trimestral"],
};
const TOKENS = ["id:1", "id:2", "id:281531", "id:1516670", "iso_3166_1_alpha3:FRA", "un_m49:001", "provincia:28", "pais:id:12"];

function medidaAzar(r: () => number): MedidaPedida {
  const dims: Record<string, string> = {};
  for (const [eje, valores] of Object.entries(EJES_DIM)) if (r() < 0.4) dims[eje] = elegir(r, valores);
  return {
    indicador: elegir(r, INDICADORES),
    ...(r() < 0.6 ? { dimensiones: dims } : {}),
    ...(r() < 0.2 ? { variante: { Sexo: elegir(r, ["Ambos sexos", "Hombres"]), "Tipo de dato": "Valor absoluto" } } : {}),
    ...(r() < 0.2 ? { fuente: elegir(r, ["imf_weo_2026_04", "wb_wdi_2025"]) } : {}),
    ...(r() < 0.2 ? { dataset: elegir(r, ["imf_weo", "wb_wdi"]) } : {}),
    ...(r() < 0.2 ? { frecuencia: elegir(r, FRECUENCIAS) } : {}),
  };
}

function tiempoAzar(r: () => number) {
  const x = r();
  if (x < 0.2) return TIEMPO_ULTIMO;
  let anio = entre(r, -4501, 2030);
  if (anio === 0) anio = 1;
  if (x < 0.7) return tiempoDeAnio(anio);
  const fecha = `${anio < 0 ? "-" : ""}${String(Math.abs(anio)).padStart(4, "0")}-${String(entre(r, 1, 12)).padStart(2, "0")}-${String(entre(r, 1, 28)).padStart(2, "0")}`;
  return tiempoDeInstante(fecha)!;
}

function ejeAzar(r: () => number): EjePedido {
  const x = r();
  if (x < 0.5) return { tipo: "corte", tiempo: tiempoAzar(r) };
  if (x < 0.8) return { tipo: "ventana", hasta: tiempoAzar(r), n: entre(r, 1, 120) };
  const desde = entre(r, -500, 2030);
  return { tipo: "rango", desde, hasta: desde + entre(r, 0, 80) };
}

function peticionAzar(r: () => number): PeticionDatos {
  const medidas = Array.from({ length: entre(r, 1, 5) }, () => medidaAzar(r));
  const ubicaciones = r() < 0.5 ? Array.from({ length: entre(r, 0, 6) }, () => elegir(r, TOKENS)) : undefined;
  const eje = ejeAzar(r);
  return {
    medidas,
    ambito: elegir(r, TOKENS),
    cartografia: elegir(r, ["natural_earth", "openhistoricalmap", "electoral:generales-2023-07-23:1"]),
    ...(r() < 0.7 ? { nivel: elegir(r, ["0", "1", "2", "-1", "municipio"]) } : {}),
    ...(ubicaciones ? { ubicaciones } : {}),
    eje,
    ...(r() < 0.5 ? { completar: r() < 0.7 } : {}),
    // `vigente` solo con un corte.
    ...(r() < 0.4 ? { regla: r() < 0.5 && eje.tipo === "corte" ? ("vigente" as const) : ("exacto" as const) } : {}),
    ...(r() < 0.4 ? { procedencia: r() < 0.5 } : {}),
  };
}

/** La misma petición con todo lo que no importa cambiado: orden de medidas, de claves, de `u`. */
function permutar(r: () => number, p: PeticionDatos): PeticionDatos {
  const medidas = barajar(r, [...p.medidas, ...(r() < 0.3 && p.medidas.length > 0 ? [p.medidas[0]!] : [])]).map((m) =>
    reordenar(r, {
      ...m,
      ...(m.dimensiones ? { dimensiones: reordenar(r, m.dimensiones) } : {}),
      ...(m.variante ? { variante: reordenar(r, m.variante) } : {}),
    }),
  );
  const ubicaciones = p.ubicaciones
    ? barajar(r, [...p.ubicaciones, ...(p.ubicaciones.length > 0 && r() < 0.5 ? [` ${p.ubicaciones[0]}\t`] : [])])
    : r() < 0.5 ? [] : undefined;
  const q: PeticionDatos = {
    ...p,
    medidas,
    ...(ubicaciones !== undefined ? { ubicaciones } : {}),
    // Los valores por defecto, explícitos o no.
    completar: p.completar ?? (r() < 0.5 ? false : undefined),
    regla: p.regla ?? (r() < 0.5 ? "exacto" : undefined),
  };
  return reordenar(r, q);
}

// ─── URL canónica ────────────────────────────────────────────────────────────

describe("urlDatos", () => {
  it("la forma de la URL, escrita", () => {
    const p: PeticionDatos = {
      medidas: [
        { indicador: "renta", dimensiones: { normalizacion: "per_capita" } },
        { indicador: "poblacion" },
      ],
      ambito: "id:281531",
      cartografia: "natural_earth",
      nivel: "2",
      ubicaciones: ["id:9", "id:10", "id:9"],
      eje: { tipo: "corte", tiempo: tiempoDeAnio(2023) },
      completar: true,
      regla: "vigente",
      procedencia: true,
    };
    expect(urlDatos(p)).toBe(
      "/api/datos?m=%7B%22indicador%22:%22poblacion%22%7D" +
        "&m=%7B%22indicador%22:%22renta%22,%22dimensiones%22:%7B%22normalizacion%22:%22per_capita%22%7D%7D" +
        "&ambito=id:281531&cartografia=natural_earth&nivel=2&u=id:10,id:9&t=2023&completar=1&regla=vigente&procedencia=1",
    );
  });

  it("sin los valores por defecto, y cada eje con sus parámetros", () => {
    const sinNada = { ...BASE, eje: { tipo: "corte", tiempo: TIEMPO_ULTIMO } as const, completar: false, regla: "exacto" as const, procedencia: false, ubicaciones: [] };
    expect(urlDatos(sinNada)).toBe(
      "/api/datos?m=%7B%22indicador%22:%22pib%22,%22dimensiones%22:%7B%22moneda%22:%22int%24%22,%22normalizacion%22:%22per_capita%22%7D%7D&ambito=id:1516670&cartografia=natural_earth&nivel=0",
    );
    expect(urlDatos({ ...BASE, eje: { tipo: "ventana", hasta: TIEMPO_ULTIMO, n: 60 } })).toMatch(/&nivel=0&n=60$/);
    expect(urlDatos({ ...BASE, eje: { tipo: "ventana", hasta: tiempoDeInstante("2025-06-30")!, n: 60 } })).toMatch(/&t=2025-06-30&n=60$/);
    expect(urlDatos({ ...BASE, eje: { tipo: "rango", desde: -500, hasta: 1500 } })).toMatch(/&desde=-500&hasta=1500$/);
    expect(urlDatos({ ...BASE, eje: { tipo: "corte", tiempo: tiempoDeAnio(730) } })).toMatch(/&t=730$/);
    expect(urlDatos({ ...BASE, eje: { tipo: "corte", tiempo: tiempoDeInstante("-44-03-15")! } })).toMatch(/&t=-0044-03-15$/);
  });

  it("canónica: la misma petición, permutada de mil maneras, da la misma cadena", () => {
    const r = azar(1);
    for (let caso = 0; caso < 300; caso++) {
      const p = peticionAzar(r);
      const url = urlDatos(p);
      for (let k = 0; k < 5; k++) expect(urlDatos(permutar(r, p))).toBe(url);
      expect(urlDatos(normalizarPeticion(p))).toBe(url);
    }
  });

  it("dos peticiones distintas dan cadenas distintas", () => {
    const r = azar(2);
    const vistas = new Map<string, string>();
    for (let caso = 0; caso < 500; caso++) {
      const p = peticionAzar(r);
      const url = urlDatos(p);
      const canon = JSON.stringify(normalizarPeticion(p));
      const antes = vistas.get(url);
      if (antes !== undefined) expect(antes).toBe(canon);
      vistas.set(url, canon);
    }
  });
});

describe("bbox: las del nivel que tocan un encuadre (fase 5, P6a4)", () => {
  const CON_BBOX: PeticionDatos = { ...BASE, bbox: [-3.71234567, 40.4, -3.6, 40.5] };

  it("va detrás de `nivel` (y de `u`), con cuatro decimales; sin él, la URL de siempre", () => {
    expect(urlDatos(CON_BBOX)).toBe(`${urlDatos(BASE)}`.replace("&nivel=0", "&nivel=0&bbox=-3.7123,40.4000,-3.6000,40.5000"));
    expect(urlDatos(BASE)).not.toContain("bbox");
    // Lo que no cambia la URL no es otra petición: la forma canónica redondea igual.
    expect(normalizarPeticion(CON_BBOX).bbox).toEqual([-3.7123, 40.4, -3.6, 40.5]);
    expect(urlDatos({ ...CON_BBOX, bbox: [-3.71231, 40.4, -3.6, 40.5] })).toBe(urlDatos(CON_BBOX));
  });

  it("ida y vuelta", () => {
    const qs = urlDatos(CON_BBOX).split("?")[1]!;
    const r = leerPeticion(qs);
    expect(r.ok && r.peticion).toEqual(normalizarPeticion(CON_BBOX));
    expect(r.ok && urlDatos(r.peticion)).toBe(urlDatos(CON_BBOX));
  });

  it("los errores: mal escrito, invertido o fuera del mundo; sin nivel, con u= o con completar", () => {
    const qs = urlDatos(BASE).split("?")[1]!;
    const errores = (extra: string) => {
      const r = leerPeticion(`${qs}${extra}`);
      return r.ok ? [] : r.errores.map((e) => `${e.campo}:${e.motivo}`);
    };
    expect(errores("&bbox=1,2,3")).toEqual(["bbox:forma"]);
    expect(errores("&bbox=")).toEqual(["bbox:forma"]);
    expect(errores("&bbox=3,2,1,4")).toEqual(["bbox:forma"]);
    expect(errores("&bbox=-190,2,1,4")).toEqual(["bbox:forma"]);
    expect(errores("&bbox=1,2,3,4&bbox=1,2,3,5")).toEqual(["bbox:repetido"]);
    expect(errores("&bbox=1,2,3,4")).toEqual([]);
    expect(errores("&bbox=1,2,3,4&u=id:9")).toEqual(["bbox:incompatible"]);
    expect(errores("&bbox=1,2,3,4&completar=1")).toEqual(["bbox:incompatible"]);
    const sinNivel = urlDatos({ ...BASE, nivel: undefined }).split("?")[1]!;
    const r = leerPeticion(`${sinNivel}&bbox=1,2,3,4`);
    expect(r.ok ? [] : r.errores.map((e) => `${e.campo}:${e.motivo}`)).toEqual(["bbox:incompatible"]);
    expect(() => urlDatos({ ...BASE, bbox: [1, 2, Number.NaN, 4] })).toThrow(PeticionDatosInvalida);
  });
});

describe("leerPeticion", () => {
  it("ida y vuelta: leerPeticion(urlDatos(p)) = normalizarPeticion(p)", () => {
    const r = azar(3);
    for (let caso = 0; caso < 500; caso++) {
      const p = peticionAzar(r);
      expect(validarPeticion(p)).toEqual([]);
      const leida = leerPeticion(urlDatos(p));
      expect(leida).toEqual({ ok: true, peticion: normalizarPeticion(p) });
      // Con la ruta delante, solo la query o los parámetros ya leídos: lo mismo.
      const qs = urlDatos(p).split("?")[1]!;
      expect(leerPeticion(qs)).toEqual(leida);
      expect(leerPeticion(new URLSearchParams(qs))).toEqual(leida);
    }
  });

  it("lee lo que escribiría otro cliente: escapes distintos, otro orden y ceros delante", () => {
    const leida = leerPeticion(
      "?u=id%3A2,id:1&m=" + encodeURIComponent(JSON.stringify({ dimensiones: { b: "2", a: "1" }, indicador: "pib" })) +
        "&cartografia=natural_earth&ambito=id%3A1&t=0730",
    );
    expect(leida).toEqual({
      ok: true,
      peticion: {
        medidas: [{ indicador: "pib", dimensiones: { a: "1", b: "2" } }],
        ambito: "id:1",
        cartografia: "natural_earth",
        ubicaciones: ["id:1", "id:2"],
        eje: { tipo: "corte", tiempo: { anio: 730, instante: null } },
      },
    });
  });

  it("los errores, por parámetro", () => {
    const qs = urlDatos(BASE).split("?")[1]!;
    const errores = (extra: string, quitar?: string) => {
      const q = new URLSearchParams(qs);
      if (quitar) q.delete(quitar);
      for (const [k, v] of new URLSearchParams(extra)) q.append(k, v);
      const r = leerPeticion(q);
      return r.ok ? [] : r.errores.map((e) => `${e.campo}:${e.motivo}`);
    };
    expect(errores("")).toEqual([]);
    expect(errores("", "m")).toEqual(["m:falta"]);
    expect(errores("", "ambito")).toEqual(["ambito:falta"]);
    expect(errores("", "cartografia")).toEqual(["cartografia:falta"]);
    expect(errores("m=no-es-json")).toEqual(["m[1]:forma"]);
    expect(errores(`m=${encodeURIComponent('{"indicador":"x","dimension":{}}')}`)).toEqual(["m[1]:forma"]);
    expect(errores(`m=${encodeURIComponent('{"dimensiones":{}}')}`)).toEqual(["m[1]:falta"]);
    expect(errores(`m=${encodeURIComponent('{"indicador":"x","dimensiones":{"a":1}}')}`)).toEqual(["m[1]:forma"]);
    expect(errores(`m=${encodeURIComponent('{"indicador":"x","fuente":"a b"}')}`)).toEqual(["m[1]:forma"]);
    expect(errores(`m=${encodeURIComponent("[]")}`)).toEqual(["m[1]:forma"]);
    expect(errores(`m=${"x".repeat(2001)}`)).toEqual(["m[1]:limite"]);
    expect(errores("ambito=id:2")).toEqual(["ambito:repetido"]);
    expect(errores("ambito=id:x", "ambito")).toEqual(["ambito:forma"]);
    expect(errores("cartografia=Mal Formada", "cartografia")).toEqual(["cartografia:forma"]);
    expect(errores("nivel=Ñ", "nivel")).toEqual(["nivel:forma"]);
    expect(errores("u=id:1,nada")).toEqual(["u[1]:forma"]);
    expect(errores("t=0", "t")).toEqual(["t:forma"]);
    expect(errores("t=2023-02-29", "t")).toEqual(["t:forma"]);
    expect(errores("t=2024&t=2023")).toEqual(["t:repetido"]);
    expect(errores("n=0")).toEqual(["n:forma"]);
    expect(errores("n=1.5")).toEqual(["n:forma"]);
    expect(errores(`n=${TOPE_CELDAS + 1}`)).toEqual(["n:forma"]);
    expect(errores("desde=2000", "t")).toEqual(["hasta:falta"]);
    expect(errores("desde=2000&hasta=1999", "t")).toEqual(["desde:incompatible"]);
    expect(errores("desde=2000&hasta=2001")).toEqual(["desde:incompatible"]);
    expect(errores("desde=-10000&hasta=2001", "t")).toEqual(["desde:forma"]);
    expect(errores("completar=2")).toEqual(["completar:forma"]);
    expect(errores("procedencia=si")).toEqual(["procedencia:forma"]);
    expect(errores("regla=cercano")).toEqual(["regla:forma"]);
    expect(errores("desde=0&hasta=2001", "t")).toEqual(["desde:forma"]);
    expect(errores("desde=-5&hasta=0", "t")).toEqual(["hasta:forma"]);
    expect(errores(`m=${encodeURIComponent('{"indicador":"x","dimensiones":{"__proto__":"a","b":"c"}}')}`)).toEqual(["m[1]:forma"]);
    expect(errores(`m=${encodeURIComponent('{"indicador":"x","variante":{"__proto__":"a"}}')}`)).toEqual(["m[1]:forma"]);
    expect(errores(`m=${encodeURIComponent('{"indicador":"x","variante":{"a":"\\ud800"}}')}`)).toEqual(["m[1]:forma"]);
    expect(errores(`m=${encodeURIComponent('{"indicador":"x","dimensiones":{"\\udc00b":"a"}}')}`)).toEqual(["m[1]:forma"]);
    expect(errores(`m=${encodeURIComponent('{"indicador":"x","dimensiones":{"a":"\\ud83d\\ude00 ñ"}}')}`)).toEqual([]);
  });

  it("nada se arregla en silencio: claves repetidas o que no son del contrato en `m`, tokens y niveles con ceros", () => {
    const qs = urlDatos(BASE).split("?")[1]!;
    const errores = (extra: string, quitar?: string) => {
      const q = new URLSearchParams(qs);
      if (quitar) q.delete(quitar);
      for (const [k, v] of new URLSearchParams(extra)) q.append(k, v);
      const r = leerPeticion(q);
      return r.ok ? [] : r.errores.map((e) => `${e.campo}:${e.motivo}`);
    };
    const m = (txt: string) => `m=${encodeURIComponent(txt)}`;
    // Dos claves iguales: JSON.parse se quedaría con la última y serviría otra medida.
    expect(errores(m('{"indicador":"pib","indicador":"renta"}'))).toEqual(["m[1]:forma"]);
    expect(errores(m('{"indicador":"x","dimensiones":{"a":"1", "a" :"2"}}'))).toEqual(["m[1]:forma"]);
    expect(errores(m('{"indicador":"x","variante":{"a":"1"},"variante":{"b":"2"}}'))).toEqual(["m[1]:forma"]);
    // Una clave con comillas o dos puntos escapados dentro no engaña a la cuenta.
    const conComillas = JSON.stringify({ indicador: "x", dimensiones: { 'a":"b': 'c:"d', "e\\": "\\" } });
    expect(conComillas).toContain('\\":\\"');
    expect(errores(m(conComillas))).toEqual([]);
    // `__proto__` y `constructor` arriba no son campos de una medida.
    expect(errores(m('{"indicador":"x","__proto__":{"indicador":"y"}}'))).toEqual(["m[1]:forma"]);
    expect(errores(m('{"indicador":"x","constructor":"y"}'))).toEqual(["m[1]:forma"]);
    // Un id con ceros delante y una profundidad con ceros o `-0`: otra URL de lo mismo.
    expect(errores("ambito=id:01", "ambito")).toEqual(["ambito:forma"]);
    expect(errores("u=id:2,id:007")).toEqual(["u[1]:forma"]);
    for (const nivel of ["01", "-0", "007", "-01"]) expect(errores(`nivel=${nivel}`, "nivel"), nivel).toEqual(["nivel:forma"]);
    for (const nivel of ["0", "-2", "12", "adm1", "municipio"]) expect(errores(`nivel=${nivel}`, "nivel"), nivel).toEqual([]);
    expect(() => urlDatos({ ...BASE, ambito: "id:01" })).toThrow(/ambito:forma/);
    expect(() => urlDatos({ ...BASE, nivel: "-0" })).toThrow(/nivel:forma/);
  });

  it("`constructor`, `toString` y `__proto__` como VALOR sobreviven la ida y vuelta", () => {
    const med: MedidaPedida = { indicador: "pib", dimensiones: { constructor: "a", toString: "b", c: "__proto__" }, variante: { hasOwnProperty: "x" } };
    const r = leerPeticion(urlDatos({ ...BASE, medidas: [med] }));
    expect(r.ok && r.peticion.medidas).toEqual([{ indicador: "pib", dimensiones: { c: "__proto__", constructor: "a", toString: "b" }, variante: { hasOwnProperty: "x" } }]);
  });

  it("un parámetro que no es del contrato es un error, también los de la ruta vieja", () => {
    const qs = urlDatos(BASE).split("?")[1]!;
    for (const extra of ["periodo=2024-M06", "dim=%7B%7D", "fuente=imf_weo", "variante=x", "indicador=pib", "otro=", "_=1"]) {
      const r = leerPeticion(`${qs}&${extra}`);
      expect(r.ok ? [] : r.errores, extra).toEqual([{ campo: extra.split("=")[0], motivo: "desconocido" }]);
    }
  });

  it("completar=0 y procedencia=0 se leen como falso", () => {
    const qs = urlDatos({ ...BASE, completar: true, procedencia: true }).split("?")[1]!;
    const r = leerPeticion(qs.replace("completar=1", "completar=0").replace("procedencia=1", "procedencia=0"));
    expect(r).toEqual({ ok: true, peticion: normalizarPeticion(BASE) });
    expect(r.ok && (r.peticion.completar ?? false)).toBe(false);
    expect(r.ok && (r.peticion.procedencia ?? false)).toBe(false);
  });
});

describe("límites", () => {
  const conMedidas = (n: number): PeticionDatos => ({
    ...BASE,
    medidas: Array.from({ length: n }, (_, i) => ({ indicador: `ind_${i}` })),
  });
  const conUbicaciones = (n: number): PeticionDatos => ({
    ...BASE,
    ubicaciones: Array.from({ length: n }, (_, i) => `id:${i + 1}`),
  });

  it(`de 1 a ${MAX_MEDIDAS} medidas, contadas sin repetir`, () => {
    expect(validarPeticion(conMedidas(1))).toEqual([]);
    expect(validarPeticion(conMedidas(MAX_MEDIDAS))).toEqual([]);
    expect(validarPeticion(conMedidas(0))).toEqual([{ campo: "m", motivo: "falta" }]);
    expect(validarPeticion(conMedidas(MAX_MEDIDAS + 1))).toMatchObject([{ campo: "m", motivo: "limite" }]);
    const doce = conMedidas(MAX_MEDIDAS);
    expect(validarPeticion({ ...doce, medidas: [...doce.medidas, { ...doce.medidas[0]! }] })).toEqual([]);
    expect(leerPeticion(urlDatos(conMedidas(MAX_MEDIDAS))).ok).toBe(true);
  });

  it(`hasta ${MAX_UBICACIONES} ubicaciones, contadas sin repetir`, () => {
    expect(validarPeticion(conUbicaciones(MAX_UBICACIONES))).toEqual([]);
    expect(validarPeticion(conUbicaciones(MAX_UBICACIONES + 1))).toMatchObject([{ campo: "u", motivo: "limite" }]);
    const todas = conUbicaciones(MAX_UBICACIONES);
    expect(validarPeticion({ ...todas, ubicaciones: [...todas.ubicaciones!, "id:1"] })).toEqual([]);
    expect(() => urlDatos(conUbicaciones(MAX_UBICACIONES + 1))).toThrow(PeticionDatosInvalida);
    const leida = leerPeticion(`${urlDatos(BASE)}&u=${conUbicaciones(MAX_UBICACIONES + 1).ubicaciones!.join(",")}`);
    expect(leida.ok ? [] : leida.errores).toMatchObject([{ campo: "u", motivo: "limite" }]);
  });

  it("un tiempo cuyo día no es de su año no vale, aunque la forma canónica lo arreglaría", () => {
    expect(validarPeticion({ ...BASE, eje: { tipo: "corte", tiempo: { anio: 2023, instante: "2024-01-01" } } }))
      .toEqual([{ campo: "t", motivo: "forma" }]);
  });

  it("urlDatos no escribe una petición que no vale (daría la URL de otra válida)", () => {
    expect(() => urlDatos({ ...BASE, eje: { tipo: "corte", tiempo: { anio: 2023, instante: "2024-06-01" } } })).toThrow(PeticionDatosInvalida);
    expect(() => urlDatos({ ...BASE, ubicaciones: ["id:1,id:2"] })).toThrow(/u\[0\]:forma/);
    expect(() => urlDatos({ ...BASE, medidas: [] })).toThrow(/m:falta/);
    expect(() => urlDatos({ ...BASE, eje: { tipo: "rango", desde: 0, hasta: 10 } })).toThrow(/desde:forma/);
  });

  it("una clave que se perdería (`__proto__`) es un error, y la forma canónica es idempotente", () => {
    const med = JSON.parse('{"indicador":"pib","dimensiones":{"__proto__":"x"}}') as MedidaPedida;
    expect(validarPeticion({ ...BASE, medidas: [med] })).toMatchObject([{ campo: "m[0]", motivo: "forma" }]);
    const r = azar(11);
    for (let i = 0; i < 300; i++) {
      const n = normalizarPeticion(peticionAzar(r));
      expect(normalizarPeticion(n)).toEqual(n);
      expect(JSON.stringify(normalizarPeticion(n))).toBe(JSON.stringify(n));
    }
  });

  it("las frecuencias del contrato son las de `fuente_serie.periodicidad`", () => {
    expect([...FRECUENCIAS]).toEqual(["anual", "semestral", "trimestral", "mensual", "semanal", "diaria"]);
  });
});

// ─── Periodos de menos de un año ─────────────────────────────────────────────

describe("periodosDelEje: día → periodo y año → periodo, con cualquier frecuencia", () => {
  const per = (f: Frecuencia) => (periodo: string) => ({ periodo, frecuencia: f });
  // Un paro registrado mensual (sin 2025-M12 todavía) y una EPA trimestral.
  const MES = ["2024-M11", "2024-M12", "2025-M01", "2025-M02", "2025-M06", "2025-M10", "2025-M11"].map(per("mensual"));
  const TRIM = ["2024-T3", "2024-T4", "2025-T1", "2025-T2", "2025-T3"].map(per("trimestral"));
  const ANUAL = ["2019", "2020", "2023"].map(per("anual"));
  const SEMANA = ["2024-12-23", "2024-12-30", "2025-01-06"].map(per("semanal"));
  const corte = (t: ReturnType<typeof tiempoDeAnio>): EjePedido => ({ tipo: "corte", tiempo: t });
  const de = (ps: { periodo: string }[]) => ps.map((p) => p.periodo);

  it("lo último: sin t, el último periodo con dato de cada medida", () => {
    expect(de(periodosDelEje(MES, corte(TIEMPO_ULTIMO)))).toEqual(["2025-M11"]);
    expect(de(periodosDelEje(TRIM, corte(TIEMPO_ULTIMO)))).toEqual(["2025-T3"]);
    expect(de(periodosDelEje(ANUAL, corte(TIEMPO_ULTIMO)))).toEqual(["2023"]);
  });

  it("t=2025: el último periodo con dato de ese año (el mes, el trimestre, el año)", () => {
    expect(de(periodosDelEje(MES, corte(tiempoDeAnio(2025))))).toEqual(["2025-M11"]);
    expect(de(periodosDelEje(MES, corte(tiempoDeAnio(2024))))).toEqual(["2024-M12"]);
    expect(de(periodosDelEje(TRIM, corte(tiempoDeAnio(2025))))).toEqual(["2025-T3"]);
    expect(de(periodosDelEje(ANUAL, corte(tiempoDeAnio(2023))))).toEqual(["2023"]);
    // Exacto: un año sin dato no sirve el anterior; vigente, sí.
    expect(periodosDelEje(ANUAL, corte(tiempoDeAnio(2022)))).toEqual([]);
    expect(de(periodosDelEje(ANUAL, corte(tiempoDeAnio(2022)), "vigente"))).toEqual(["2020"]);
  });

  it("t=2025-06-15: el periodo que contiene ese día", () => {
    const dia = corte(tiempoDeInstante("2025-06-15")!);
    expect(de(periodosDelEje(MES, dia))).toEqual(["2025-M06"]);
    expect(de(periodosDelEje(TRIM, dia))).toEqual(["2025-T2"]);
    expect(de(periodosDelEje(ANUAL, corte(tiempoDeInstante("2023-06-15")!)))).toEqual(["2023"]);
    // Un mes sin dato: exacto no sirve otro; vigente, el último de antes.
    expect(periodosDelEje(MES, corte(tiempoDeInstante("2025-04-15")!))).toEqual([]);
    expect(de(periodosDelEje(MES, corte(tiempoDeInstante("2025-04-15")!), "vigente"))).toEqual(["2025-M02"]);
    // Una semana que cruza el año la contiene su primer día.
    expect(de(periodosDelEje(SEMANA, corte(tiempoDeInstante("2025-01-02")!)))).toEqual(["2024-12-30"]);
  });

  it("este periodo concreto: tiempoDePeriodo lo pide y vuelve él mismo, en todas las frecuencias", () => {
    for (const ps of [MES, TRIM, ANUAL, SEMANA]) {
      for (const p of ps) expect(de(periodosDelEje(ps, corte(tiempoDePeriodo(p.periodo, p.frecuencia)!)))).toEqual([p.periodo]);
    }
    expect(tiempoDePeriodo("2025-T2", "trimestral")).toEqual({ anio: 2025, instante: "2025-04-01" });
    expect(tiempoDePeriodo("2025", "anual")).toEqual({ anio: 2025, instante: null });
    expect(tiempoDePeriodo("2025-T2", "mensual")).toBeNull();
  });

  it("ventana: los n últimos que no son posteriores a `hasta`, en orden, con la regla que sea", () => {
    const v = (hasta: ReturnType<typeof tiempoDeAnio>, n: number): EjePedido => ({ tipo: "ventana", hasta, n });
    expect(de(periodosDelEje(MES, v(TIEMPO_ULTIMO, 3)))).toEqual(["2025-M06", "2025-M10", "2025-M11"]);
    expect(de(periodosDelEje(MES, v(tiempoDeAnio(2024), 60)))).toEqual(["2024-M11", "2024-M12"]);
    expect(de(periodosDelEje(MES, v(tiempoDeInstante("2025-04-15")!, 2)))).toEqual(["2025-M01", "2025-M02"]);
    expect(de(periodosDelEje(MES, v(tiempoDeInstante("2025-06-01")!, 2)))).toEqual(["2025-M02", "2025-M06"]);
    expect(de(periodosDelEje(MES, v(tiempoDeInstante("2025-06-01")!, 2), "vigente"))).toEqual(["2025-M02", "2025-M06"]);
    expect(de(periodosDelEje([...TRIM].reverse(), v(tiempoDeAnio(2025), 2)))).toEqual(["2025-T2", "2025-T3"]);
    expect(periodosDelEje(MES, v(tiempoDeAnio(2023), 5))).toEqual([]);
  });

  it("rango: los que empiezan en esos años, en orden", () => {
    expect(de(periodosDelEje([...MES].reverse(), { tipo: "rango", desde: 2024, hasta: 2024 }))).toEqual(["2024-M11", "2024-M12"]);
    expect(de(periodosDelEje(SEMANA, { tipo: "rango", desde: 2024, hasta: 2024 }))).toEqual(["2024-12-23", "2024-12-30"]);
    expect(de(periodosDelEje(ANUAL, { tipo: "rango", desde: 2020, hasta: 2030 }))).toEqual(["2020", "2023"]);
  });
});

// ─── La respuesta ────────────────────────────────────────────────────────────

const PERMISIVA: FlagsLicencia = { redistribuible: true, derivable: true, comercial: true, copyleft: false, clasificacion: "evidencia" };
const SA: FlagsLicencia = { ...PERMISIVA, copyleft: true };

let siguienteSerie = 100;
function serie(medida: number, sourceId: string, licencia = PERMISIVA): SerieServida {
  return {
    medida, serie: siguienteSerie++, sourceId, dataset: sourceId.replace(/_v\d$/, ""),
    nombre: null, vintage: null, unidad: null, licencia, atribucion: null,
  };
}

function medidaServida(pedida: MedidaPedida, estado: MedidaServida["estado"] = "ok"): MedidaServida {
  return { clave: claveDePedida(pedida), pedida, indicador: pedida.indicador, dimensiones: pedida.dimensiones ?? {}, estado, porNivel: {} };
}

const PIB_PC: MedidaPedida = { indicador: "pib", dimensiones: { normalizacion: "per_capita" } };
const POB: MedidaPedida = { indicador: "poblacion" };
const SIN: MedidaPedida = { indicador: "renta" };

const RESPUESTA: RespuestaDatos = {
  v: 1,
  periodos: [
    { periodo: "2022", fecha: "2022-01-01", anio: 2022, frecuencia: "anual" },
    { periodo: "2023", fecha: "2023-01-01", anio: 2023, frecuencia: "anual" },
  ],
  ubicaciones: [
    { clave: "id:1", entidad: 1, codigo: "ESP", nivel: "pais" },
    { clave: "id:2", entidad: 2, codigo: "FRA", nivel: "pais" },
    { clave: "id:3", entidad: 3, codigo: "28", nivel: "provincia" },
  ],
  series: [serie(0, "wb_v1"), serie(0, "imf_v2", SA), serie(1, "wpp_v1")],
  medidas: [medidaServida(PIB_PC), medidaServida(POB), medidaServida(SIN, "sin_dato")],
  filas: {
    s: [0, 0, 1, 2, 2, 2, 2],
    u: [0, 1, 0, 0, 0, 2, 1],
    p: [1, 1, 0, 0, 1, 1, 1],
    v: [30000.5, 41000, 29000, 47.1e6, 48.6e6, 6.9e6, 68e6],
    o: { 5: reconstruido({ nivelOrigen: "municipio", nHijos: 179, nHijosTotal: 179 }) },
  },
};

describe("celdasDe", () => {
  it("medida → ubicación → periodo, con fuente, serie, licencia y procedencia", () => {
    // Por la red: las claves de `o` llegan como texto.
    const c = celdasDe(JSON.parse(JSON.stringify(RESPUESTA)) as RespuestaDatos);
    expect([...c.keys()]).toEqual([claveDePedida(PIB_PC), claveDePedida(POB), claveDePedida(SIN)]);
    const pib = c.get(claveDePedida(PIB_PC))!;
    expect(pib.get("id:1")?.get("2023")).toEqual({ v: 30000.5, origen: OBSERVADO, fuente: "wb_v1", licencia: PERMISIVA, serie: 0 });
    expect(pib.get("id:1")?.get("2022")).toEqual({ v: 29000, origen: OBSERVADO, fuente: "imf_v2", licencia: SA, serie: 1 });
    expect(pib.get("id:2")?.get("2023")?.v).toBe(41000);
    expect(pib.get("id:3")).toBeUndefined();
    const pob = c.get(claveDePedida(POB))!;
    expect([...pob.get("id:1")!.keys()]).toEqual(["2022", "2023"]);
    expect(pob.get("id:3")?.get("2023")).toEqual({
      v: 6.9e6, origen: { tipo: "reconstruido", nivelOrigen: "municipio", nHijos: 179, nHijosTotal: 179 },
      fuente: "wpp_v1", licencia: PERMISIVA, serie: 2,
    });
    expect(c.get(claveDePedida(SIN))?.size).toBe(0);
  });

  it("respuesta vacía: cada medida con su entrada, sin celdas", () => {
    const vacia: RespuestaDatos = {
      v: 1, periodos: [], ubicaciones: [], series: [],
      medidas: [medidaServida(PIB_PC, "sin_serie_en_nivel"), medidaServida(POB, "bloqueada")],
      filas: { s: [], u: [], p: [], v: [] },
    };
    const c = celdasDe(vacia);
    expect(c.size).toBe(2);
    expect([...c.values()].every((m) => m.size === 0)).toBe(true);
    expect(celdasDe({ ...vacia, medidas: [] }).size).toBe(0);
  });

  it("filas generadas: cada celda es su fila", () => {
    const r = azar(5);
    const nU = 40, nP = 12;
    const s: number[] = [], u: number[] = [], p: number[] = [], v: number[] = [];
    const esperado = new Map<string, number>();
    for (let su = 0; su < 3; su++) for (let iu = 0; iu < nU; iu++) for (let ip = 0; ip < nP; ip++) {
      if (r() < 0.3) continue;
      const valor = Math.round(r() * 1e6) / 100;
      s.push(su); u.push(iu); p.push(ip); v.push(valor);
      esperado.set(`${su}|id:${iu + 1}|${2000 + ip}`, valor);
    }
    const resp: RespuestaDatos = {
      v: 1,
      periodos: Array.from({ length: nP }, (_, i) => ({ periodo: String(2000 + i), fecha: `${2000 + i}-01-01`, anio: 2000 + i, frecuencia: "anual" })),
      ubicaciones: Array.from({ length: nU }, (_, i) => ({ clave: `id:${i + 1}`, entidad: i + 1, codigo: String(i), nivel: "x" })),
      series: [serie(0, "a_v1"), serie(1, "b_v1"), serie(2, "c_v1")],
      medidas: [medidaServida({ indicador: "a" }), medidaServida({ indicador: "b" }), medidaServida({ indicador: "c" })],
      filas: { s, u, p, v },
    };
    const c = celdasDe(JSON.parse(JSON.stringify(resp)) as RespuestaDatos);
    let n = 0;
    resp.medidas.forEach((m, im) => {
      for (const [ub, porPer] of c.get(m.clave)!) for (const [per, celda] of porPer) {
        expect(celda.v).toBe(esperado.get(`${im}|${ub}|${per}`));
        expect(celda.serie).toBe(im);
        n++;
      }
    });
    expect(n).toBe(esperado.size);
  });

  it("UNA fila por celda: dos filas en la misma celda lanzan (también una observada y otra reconstruida)", () => {
    expect(() => celdasDe({ ...RESPUESTA, filas: { s: [0, 1], u: [0, 0], p: [0, 0], v: [1, 2] } })).toThrow(/misma celda/);
    expect(() => celdasDe({
      ...RESPUESTA,
      filas: { s: [0, 1], u: [0, 0], p: [0, 0], v: [90, 100], o: { 0: reconstruido({ nivelOrigen: "x", nHijos: 1, nHijosTotal: 2 }) } },
    })).toThrow(/misma celda/);
  });

  it("una respuesta que no cumple el contrato no se lee a medias", () => {
    const con = (filas: RespuestaDatos["filas"], extra: Partial<RespuestaDatos> = {}) => () => celdasDe({ ...RESPUESTA, ...extra, filas });
    expect(con({ s: [0], u: [0, 1], p: [0], v: [1] })).toThrow(/paralelas/);
    expect(con({ s: [0, 0], u: [0, 1], p: [0, 0], v: [1] })).toThrow(/paralelas/);
    expect(con({ s: [0], u: [0], p: [0], v: [1], k: [] })).toThrow(/paralelas/);
    expect(con({ s: [9], u: [0], p: [0], v: [1] })).toThrow(/fila 0/);
    expect(con({ s: [0], u: [0], p: [7], v: [1] })).toThrow(/fila 0/);
    for (const malo of [Number.NaN, Number.POSITIVE_INFINITY, null, "1"]) {
      expect(con({ s: [0], u: [0], p: [0], v: [malo as number] })).toThrow(/número finito/);
    }
    expect(con({ s: [0], u: [0], p: [0], v: [1], k: [3] }, { capturas: [] })).toThrow(/captura/);
    expect(con({ s: [], u: [], p: [], v: [] }, { medidas: [medidaServida(POB), medidaServida({ indicador: "poblacion" })] })).toThrow(/misma clave|dos medidas/);
    expect(con({ s: [], u: [], p: [], v: [] }, { series: [{ ...RESPUESTA.series[0]!, medida: 7 }] })).toThrow(/serie 0/);
    expect(con({ s: [], u: [], p: [], v: [] }, { ubicaciones: [RESPUESTA.ubicaciones[0]!, { ...RESPUESTA.ubicaciones[0]!, entidad: 9 }] })).toThrow(/ubicaciones repetidas/);
    expect(con({ s: [], u: [], p: [], v: [] }, { periodos: [RESPUESTA.periodos[0]!, RESPUESTA.periodos[0]!] })).toThrow(/periodos repetidos/);
    // Una procedencia de una fila que no está diría de otra celda algo que no es.
    const rec = reconstruido({ nivelOrigen: "x", nHijos: 1, nHijosTotal: 1 });
    expect(con({ s: [0], u: [0], p: [0], v: [1], o: { 1: rec } })).toThrow(/procedencia de una fila/);
    expect(con({ s: [0], u: [0], p: [0], v: [1], o: { [-1]: rec } })).toThrow(/procedencia de una fila/);
    expect(con({ s: [0], u: [0], p: [0], v: [1], o: JSON.parse('{"01":{"tipo":"observado"}}') })).toThrow(/procedencia de una fila/);
    expect(con({ s: [0], u: [0], p: [0], v: [1], o: { 0: rec } })).not.toThrow();
  });

  it("una fila reconstruida va a la entrada de su edición sin serie (`serie: null`)", () => {
    const agregado: SerieServida = { ...serie(1, "wpp_v1"), serie: null };
    const r: RespuestaDatos = {
      ...RESPUESTA,
      series: [...RESPUESTA.series, agregado],
      filas: { s: [2, 3], u: [0, 2], p: [1, 1], v: [48.6e6, 6.9e6], o: { 1: reconstruido({ nivelOrigen: "municipio", nHijos: 179, nHijosTotal: 179 }) } },
    };
    const celda = celdasDe(r).get(claveDePedida(POB))!.get("id:3")!.get("2023")!;
    expect(celda).toMatchObject({ v: 6.9e6, fuente: "wpp_v1", serie: 3, origen: { tipo: "reconstruido" } });
    // Aunque la entrada traiga procedencia y su fuente esté en `fuentes`: no hay UNA serie que enseñar.
    const fuente = { sourceId: "wpp_v1", nombre: "WPP", proveedor: "ONU", urlOficial: null, estado: "active", licencia: { texto: "CC BY 3.0 IGO", atribucion: null, requerida: true, flags: PERMISIVA } };
    const procedencia = { serieNombre: null, serieExterna: null, variante: null, calculo: "observado" as const, derivacion: null, url: null };
    const conTodo: RespuestaDatos = {
      ...r,
      series: r.series.map((se) => ({ ...se, procedencia })),
      medidas: r.medidas.map((m) => ({ ...m, fuentes: [fuente] })),
    };
    expect(serieProcedenciaDe(conTodo, celdasDe(conTodo).get(claveDePedida(POB))!.get("id:3")!.get("2023")!, "id:3", "2023")).toBeNull();
    const observada = celdasDe(conTodo).get(claveDePedida(POB))!.get("id:1")!.get("2023")!;
    expect(serieProcedenciaDe(conTodo, observada, "id:1", "2023")).toMatchObject({ serieId: RESPUESTA.series[2]!.serie, fuente });
  });

  it("con las series AGRUPADAS por edición (sin procedencia): lo observado y lo reconstruido comparten entrada y se distinguen por `filas.o`", () => {
    // Una entrada por edición, sin id de serie ni nombre; las filas observadas y la reconstruida apuntan a ella.
    const grupo: SerieServida = { ...serie(1, "wpp_v1"), serie: null, nombre: null };
    const r: RespuestaDatos = {
      ...RESPUESTA,
      series: [grupo],
      medidas: [medidaServida(POB)],
      filas: { s: [0, 0, 0], u: [0, 2, 1], p: [1, 1, 1], v: [48.6e6, 6.9e6, 68e6], o: { 1: reconstruido({ nivelOrigen: "municipio", nHijos: 179, nHijosTotal: 179 }) } },
    };
    const r2: RespuestaDatos = { ...r, series: [{ ...grupo, medida: 0 }] };
    const c = celdasDe(r2).get(claveDePedida(POB))!;
    expect(c.get("id:1")!.get("2023")).toMatchObject({ v: 48.6e6, origen: OBSERVADO, fuente: "wpp_v1", serie: 0 });
    expect(c.get("id:3")!.get("2023")).toMatchObject({ v: 6.9e6, origen: { tipo: "reconstruido" }, serie: 0 });
    // Sin procedencia no hay ficha de serie que dar.
    expect(serieProcedenciaDe(r2, c.get("id:1")!.get("2023")!, "id:1", "2023")).toBeNull();
    // Y la atribución por edición sale igual (cuenta las entradas: una por grupo).
    const fuente = { sourceId: "wpp_v1", nombre: "WPP", proveedor: "ONU", urlOficial: null, estado: "active", licencia: { texto: "CC BY 3.0 IGO", atribucion: null, requerida: true, flags: PERMISIVA } };
    const conFuentes: RespuestaDatos = { ...r2, medidas: r2.medidas.map((m) => ({ ...m, fuentes: [fuente] })) };
    expect(fuentesEnUsoDe(conFuentes, claveDePedida(POB), "pais")).toEqual([{ ...fuente, nSeries: 1, unidad: grupo.unidad, periodo: null }]);
  });
});

describe("lo que se deduce no viaja: la clave id:<entidad> y el índice de ubicación", () => {
  // Una medida en un periodo: una fila por ubicación, en su orden. Con todo presente…
  const COMPLETA: RespuestaDatos = {
    ...RESPUESTA,
    ubicaciones: [
      { clave: "id:1", entidad: 1, codigo: "ESP", nivel: "pais" },
      { clave: "iso_3166_1_alpha3:FRA", entidad: 2, codigo: "FRA", nivel: "pais" },
      { clave: "id:3", entidad: 3, codigo: "28", nivel: "provincia" },
    ],
    filas: { s: [2, 2, 2], u: [0, 1, 2], p: [1, 1, 1], v: [47.1e6, 68e6, 6.9e6], o: { 2: reconstruido({ nivelOrigen: "municipio", nHijos: 179, nHijosTotal: 179 }) } },
  };
  const sinClave = (r: RespuestaDatos): RespuestaDatos => ({
    ...r,
    ubicaciones: r.ubicaciones.map((u) => (u.clave === `id:${u.entidad}` ? { entidad: u.entidad, codigo: u.codigo, nivel: u.nivel } : u)),
  });
  const sinU = (r: RespuestaDatos): RespuestaDatos => {
    const { u: _u, ...filas } = r.filas;
    void _u;
    return { ...r, filas };
  };
  const enTexto = (c: ReturnType<typeof celdasDe>) => JSON.stringify([...c].map(([m, us]) => [m, [...us].map(([u, ps]) => [u, [...ps]])]));

  it("claveDeUbicacion: la suya si viaja; si no, id:<entidad>", () => {
    expect(claveDeUbicacion({ entidad: 7 })).toBe("id:7");
    expect(claveDeUbicacion({ clave: "ine_provincia:28", entidad: 7 })).toBe("ine_provincia:28");
    expect(ubicacionDeFila({ u: [4, 2] }, 1)).toBe(2);
    expect(ubicacionDeFila({}, 1)).toBe(1);
  });

  it("las cuatro combinaciones (con y sin clave, con y sin u) dan las mismas celdas, la misma procedencia y las mismas fuentes", () => {
    const base = enTexto(celdasDe(COMPLETA));
    const fuente = { sourceId: "wpp_v1", nombre: "WPP", proveedor: "ONU", urlOficial: null, estado: "active", licencia: { texto: "CC BY 3.0 IGO", atribucion: null, requerida: true, flags: PERMISIVA } };
    const procedencia = { serieNombre: "s", serieExterna: null, variante: null, calculo: "observado" as const, derivacion: null, url: null };
    const conProc = (r: RespuestaDatos): RespuestaDatos => ({
      ...r, series: r.series.map((se) => ({ ...se, procedencia })), medidas: r.medidas.map((m) => ({ ...m, fuentes: [fuente] })),
    });
    for (const r of [COMPLETA, sinClave(COMPLETA), sinU(COMPLETA), sinU(sinClave(COMPLETA))]) {
      // Por la red, como llega.
      const leida = JSON.parse(JSON.stringify(r)) as RespuestaDatos;
      expect(enTexto(celdasDe(leida))).toBe(base);
      const c = celdasDe(leida).get(claveDePedida(POB))!;
      expect([...c.keys()]).toEqual(["id:1", "iso_3166_1_alpha3:FRA", "id:3"]);
      expect(c.get("id:3")!.get("2023")!.origen).toMatchObject({ tipo: "reconstruido" });
      const p = conProc(leida);
      expect(serieProcedenciaDe(p, celdasDe(p).get(claveDePedida(POB))!.get("id:1")!.get("2023")!, "id:1", "2023")).toMatchObject({ nivel: "pais", periodo: "2023" });
      expect(fuentesEnUsoDe(p, claveDePedida(POB), "provincia")).toEqual([expect.objectContaining({ sourceId: "wpp_v1", nSeries: 1 })]);
    }
    expect(sinClave(COMPLETA).ubicaciones.map((u) => u.clave)).toEqual([undefined, "iso_3166_1_alpha3:FRA", undefined]);
  });

  it("sin u, tantas filas como ubicaciones; y las demás validaciones siguen valiendo", () => {
    const r = sinU(sinClave(COMPLETA));
    expect(() => celdasDe({ ...r, filas: { ...r.filas, s: [2, 2], p: [1, 1], v: [1, 2] } })).toThrow(/tantas filas como ubicaciones/);
    expect(() => celdasDe({ ...r, filas: { ...r.filas, p: [1, 1] } })).toThrow(/no son paralelas/);
    expect(() => celdasDe({ ...r, filas: { ...r.filas, p: [1, 1, 9] } })).toThrow(/fuera de sus tablas/);
    expect(() => celdasDe({ ...r, filas: { ...r.filas, v: [1, Number.NaN, 2] } })).toThrow(/número finito/);
    // Con u presente y de otra longitud, no son paralelas; una ubicación repetida (por su clave deducida), también.
    expect(() => celdasDe({ ...COMPLETA, filas: { ...COMPLETA.filas, u: [0, 1] } })).toThrow(/no son paralelas/);
    expect(() => celdasDe({ ...r, ubicaciones: [...r.ubicaciones.slice(0, 2), { clave: "id:1", entidad: 9, codigo: "X", nivel: "pais" }] })).toThrow(/ubicaciones repetidas/);
    // Dos filas en la misma celda solo puede pasar con u (con u ausente cada fila es una ubicación).
    expect(() => celdasDe({ ...COMPLETA, filas: { ...COMPLETA.filas, u: [0, 0, 2] } })).toThrow(/misma celda/);
  });
});

describe("estado por nivel", () => {
  const enNivel = (estado: MedidaEnNivel["estado"], periodoServido: string | null): MedidaEnNivel => ({
    estado, frecuencia: periodoServido ? "mensual" : null, anioServido: periodoServido ? Number(periodoServido.slice(0, 4)) : null, periodoServido, resolucion: {}, cobertura: [],
  });

  it("una medida puede estar `ok` en su nivel y `sin_serie_en_nivel` en el de una ubicación de `u=`", () => {
    const porNivel = { provincia: enNivel("ok", "2025-M06"), municipio: enNivel("sin_serie_en_nivel", null) };
    const m: MedidaServida = { ...medidaServida(POB), porNivel, estado: estadoDeMedida(porNivel) };
    expect(m.estado).toBe("ok");
    expect(m.porNivel.municipio!.estado).toBe("sin_serie_en_nivel");
    expect(m.porNivel.provincia!.periodoServido).toBe("2025-M06");
    expect(estadoDeMedida({ municipio: enNivel("sin_serie_en_nivel", null) })).toBe("sin_serie_en_nivel");
  });
});

describe("procedencia=1", () => {
  const FUENTE = {
    sourceId: "ine_v1", nombre: "INE", proveedor: "INE", urlOficial: null, estado: "active",
    licencia: { texto: "CC BY 4.0", atribucion: "INE", requerida: true, flags: PERMISIVA },
  };
  const conProcedencia: RespuestaDatos = {
    v: 1,
    periodos: [{ periodo: "2024-T2", fecha: "2024-04-01", anio: 2024, frecuencia: "trimestral" }],
    ubicaciones: [{ clave: "id:3", entidad: 3, codigo: "28", nivel: "provincia" }],
    series: [{
      ...serie(0, "ine_v1"), serie: 4242, unidad: "personas",
      procedencia: {
        serieNombre: "Población. Madrid", serieExterna: "t20/e245", variante: { Sexo: "Total" },
        calculo: "observado", derivacion: null, url: "https://example.org/serie",
      },
    }],
    medidas: [{ ...medidaServida(POB), fuentes: [FUENTE] }],
    capturas: [{ snapshotId: "s1", fetchedAt: "2026-01-02T00:00:00Z", tipoDato: "Provisional" }],
    filas: { s: [0], u: [0], p: [0], v: [7e6], k: [0] },
  };

  it("cabe todo lo que el Linaje lee de /api/procedencia?kind=indicador", () => {
    const celda = celdasDe(conProcedencia).get(claveDePedida(POB))!.get("id:3")!.get("2024-T2")!;
    expect(celda.captura).toEqual(conProcedencia.capturas![0]);
    expect(serieProcedenciaDe(conProcedencia, celda, "id:3", "2024-T2")).toEqual({
      serieId: 4242, indicador: "poblacion", serieNombre: "Población. Madrid", serieExterna: "t20/e245",
      variante: { Sexo: "Total" }, unidad: "personas", nivel: "provincia", periodo: "2024-T2",
      tipoDato: "Provisional", calculo: "observado", derivacion: null, url: "https://example.org/serie",
      fuente: FUENTE, captura: { snapshotId: "s1", fetchedAt: "2026-01-02T00:00:00Z" },
    });
  });

  it("sin procedencia=1 no hay procedencia de la serie", () => {
    const sin: RespuestaDatos = { ...conProcedencia, series: [{ ...conProcedencia.series[0]!, procedencia: undefined }], capturas: undefined, filas: { s: [0], u: [0], p: [0], v: [7e6] } };
    const celda = celdasDe(sin).get(claveDePedida(POB))!.get("id:3")!.get("2024-T2")!;
    expect(celda.captura).toBeUndefined();
    expect(serieProcedenciaDe(sin, celda, "id:3", "2024-T2")).toBeNull();
  });

  it("las fuentes en uso de un nivel, como las de /api/procedencia?kind=fuentes", () => {
    const FUENTE_B = { ...FUENTE, sourceId: "a_v1", nombre: "A" };
    const r: RespuestaDatos = {
      ...conProcedencia,
      ubicaciones: [...conProcedencia.ubicaciones, { clave: "id:4", entidad: 4, codigo: "08", nivel: "provincia" }, { clave: "id:5", entidad: 5, codigo: "08019", nivel: "municipio" }],
      series: [
        conProcedencia.series[0]!,
        { ...serie(0, "ine_v1"), serie: 4243, unidad: " personas " },
        { ...serie(0, "a_v1"), unidad: "miles" },
        { ...serie(0, "a_v1"), unidad: null },
        { ...serie(0, "b_v1"), unidad: "personas" },
        { ...serie(0, "b_v1"), unidad: "miles" },
      ],
      medidas: [{
        ...medidaServida(POB),
        fuentes: [FUENTE, FUENTE_B, { ...FUENTE, sourceId: "b_v1" }],
        porNivel: { provincia: { estado: "ok", frecuencia: "trimestral", anioServido: 2024, periodoServido: "2024-T2", resolucion: {}, cobertura: [] } },
      }],
      periodos: [...conProcedencia.periodos, { periodo: "2024-T1", fecha: "2024-01-01", anio: 2024, frecuencia: "trimestral" }],
      filas: { s: [0, 1, 2, 3, 4, 5], u: [0, 1, 0, 1, 2, 2], p: [0, 0, 1, 1, 0, 1], v: [1, 2, 3, 4, 5, 6], k: [0, -1, -1, -1, -1, -1] },
    };
    expect(() => celdasDe(r)).not.toThrow();
    expect(fuentesEnUsoDe(r, claveDePedida(POB), "provincia")).toEqual([
      { ...FUENTE_B, nSeries: 2, unidad: "miles", periodo: "2024-T2" },
      { ...FUENTE, nSeries: 2, unidad: "personas", periodo: "2024-T2" },
    ]);
    // Dos series de la edición con unidades distintas: no se afirma ninguna.
    expect(fuentesEnUsoDe(r, claveDePedida(POB), "municipio")).toEqual([{ ...FUENTE, sourceId: "b_v1", nSeries: 2, unidad: null, periodo: null }]);
    expect(fuentesEnUsoDe(r, claveDePedida(SIN), "provincia")).toEqual([]);
    expect(fuentesEnUsoDe({ ...r, medidas: [{ ...r.medidas[0]!, fuentes: undefined }] }, claveDePedida(POB), "provincia")).toEqual([]);
  });

  it("una fila sin captura (−1)", () => {
    const r: RespuestaDatos = { ...conProcedencia, filas: { ...conProcedencia.filas, k: [-1] } };
    const celda = celdasDe(r).get(claveDePedida(POB))!.get("id:3")!.get("2024-T2")!;
    expect(celda.captura).toBeUndefined();
    expect(serieProcedenciaDe(r, celda, "id:3", "2024-T2")?.captura).toBeNull();
  });
  it("una captura con los dos campos nulos no es una captura (pero su tipo de dato sí cuenta)", () => {
    const r: RespuestaDatos = { ...conProcedencia, capturas: [{ snapshotId: null, fetchedAt: null, tipoDato: "Avance" }] };
    const celda = celdasDe(r).get(claveDePedida(POB))!.get("id:3")!.get("2024-T2")!;
    expect(serieProcedenciaDe(r, celda, "id:3", "2024-T2")).toMatchObject({ captura: null, tipoDato: "Avance" });
    const solo = { ...r, capturas: [{ snapshotId: null, fetchedAt: "2026-01-02T00:00:00Z", tipoDato: null }] };
    expect(serieProcedenciaDe(solo, celdasDe(solo).get(claveDePedida(POB))!.get("id:3")!.get("2024-T2")!, "id:3", "2024-T2")?.captura)
      .toEqual({ snapshotId: null, fetchedAt: "2026-01-02T00:00:00Z" });
  });
});

describe("estadoDeMedida", () => {
  it("el más útil de sus niveles", () => {
    expect(estadoDeMedida({})).toBe("sin_serie_en_nivel");
    expect(estadoDeMedida({ a: { estado: "sin_serie_en_nivel" }, b: { estado: "ok" } })).toBe("ok");
    expect(estadoDeMedida({ a: { estado: "sin_dato" }, b: { estado: "bloqueada" } })).toBe("bloqueada");
    expect(estadoDeMedida({ a: { estado: "sin_dato" }, b: { estado: "sin_serie_en_nivel" } })).toBe("sin_dato");
  });
});

describe("claveDePedida", () => {
  it("sin preferencias y con códigos normales, la clave de la medida del cliente", () => {
    expect(claveDePedida(PIB_PC)).toBe(claveMedida({ kind: "indicador", codigo: "pib", dimensiones: { normalizacion: "per_capita" } }));
    expect(claveDePedida(POB)).toBe(claveMedida({ kind: "indicador", codigo: "poblacion" }));
    const r = azar(17);
    for (let i = 0; i < 300; i++) {
      const dims: Record<string, string> = {};
      for (const [eje, valores] of Object.entries(EJES_DIM)) if (r() < 0.5) dims[eje] = elegir(r, valores);
      const m = { indicador: elegir(r, INDICADORES), dimensiones: dims };
      // Salvo la expresión por defecto nombrada entera, que `claveMedida` pliega con el registro.
      const cliente = claveMedida({ kind: "indicador", codigo: m.indicador, dimensiones: dims });
      if (cliente.includes("#") || Object.keys(dims).length === 0) expect(claveDePedida(m)).toBe(cliente);
    }
  });

  it("la expresión por defecto nombrada no se pliega (no depende del registro)", () => {
    const defecto = { moneda: "USD", precios: "corrientes", conversion: "mercado", normalizacion: "total" };
    expect(claveMedida({ kind: "indicador", codigo: "pib", dimensiones: defecto })).toBe("ind:pib");
    expect(claveDePedida({ indicador: "pib", dimensiones: defecto })).not.toBe(claveDePedida({ indicador: "pib" }));
  });

  it("el orden de las claves no cuenta; la preferencia sí", () => {
    const a = claveDePedida({ indicador: "pib", dimensiones: { normalizacion: "total", moneda: "EUR" }, dataset: "imf_weo" });
    const b = claveDePedida({ dataset: "imf_weo", dimensiones: { moneda: "EUR", normalizacion: "total" }, indicador: "pib" });
    expect(a).toBe(b);
    expect(a).not.toBe(claveDePedida({ indicador: "pib", dimensiones: { normalizacion: "total", moneda: "EUR" } }));
    expect(claveDePedida({ indicador: "pib", fuente: "x" })).not.toBe(claveDePedida({ indicador: "pib", dataset: "x" }));
    expect(claveDePedida({ indicador: "pib", variante: { Sexo: "Total" } })).toBe('ind:pib~v{"Sexo":"Total"}');
  });

  it("los casos que antes chocaban", () => {
    const pares: [MedidaPedida, MedidaPedida][] = [
      [{ indicador: "pib", dimensiones: { a: "1,b=2" } }, { indicador: "pib", dimensiones: { a: "1", b: "2" } }],
      [{ indicador: "pib", dimensiones: { a: "x~src:y" } }, { indicador: "pib", dimensiones: { a: "x" }, fuente: "y" }],
      [{ indicador: "pib", dimensiones: { "a=b": "c" } }, { indicador: "pib", dimensiones: { a: "b=c" } }],
      [{ indicador: "pib", variante: { a: "x~ds:y" } }, { indicador: "pib", variante: { a: "x" }, dataset: "y" }],
      [{ indicador: "pib", dimensiones: { a: "%2C" } }, { indicador: "pib", dimensiones: { a: "," } }],
    ];
    for (const [a, b] of pares) expect(claveDePedida(a)).not.toBe(claveDePedida(b));
  });

  it("inyectiva: medidas distintas con valores adversarios nunca comparten clave", () => {
    const ALFABETO = ["a", "b", "1", ",", ":", "=", "#", "~", "%", "%2C", "%7E", "src:", "ds:", "v{", "}", '"', "\\", " ", "ñ", "😀", "__", "constructor"];
    const r = azar(20261125);
    const texto = (min: number) => Array.from({ length: entre(r, min, 4) }, () => elegir(r, ALFABETO)).join("");
    const objeto = () => {
      const o: Record<string, string> = {};
      for (let i = entre(r, 1, 3); i > 0; i--) o[texto(1)] = texto(0);
      return o;
    };
    const porClave = new Map<string, string>();
    let distintas = 0;
    for (let i = 0; i < 20000; i++) {
      const m: MedidaPedida = {
        indicador: elegir(r, ["pib", "x.y-z", "A_1"]),
        ...(r() < 0.7 ? { dimensiones: objeto() } : {}),
        ...(r() < 0.4 ? { variante: objeto() } : {}),
        ...(r() < 0.3 ? { fuente: elegir(r, ["y", "src", "ds", "a.b"]) } : {}),
        ...(r() < 0.3 ? { dataset: elegir(r, ["y", "src", "ds", "a.b", "f"]) } : {}),
        ...(r() < 0.3 ? { frecuencia: elegir(r, FRECUENCIAS) } : {}),
      };
      const canon = textoMedida(m);
      const clave = claveDePedida(m);
      const antes = porClave.get(clave);
      if (antes === undefined) distintas++;
      else expect(antes, clave).toBe(canon);
      porClave.set(clave, canon);
    }
    expect(distintas).toBeGreaterThan(10000);
  });
});

// ─── Ronda 2: «lo último», una frecuencia por medida y nivel, periodos por (etiqueta, frecuencia) ──

describe("anioPorDefecto: «lo último» es el último año de la edición TITULAR", () => {
  // `poblacion` a nivel `pais` en la BD del PC (catalogo_cobertura), en el orden de la política.
  const COBERTURA = [
    { sourceId: "imf_weo_2026_10", dataset: "imf_weo", rangos: [[1980, 2031]] as [number, number][] },
    { sourceId: "imf_weo_2026_04", dataset: "imf_weo", rangos: [[1980, 2031]] as [number, number][] },
    { sourceId: "un_wpp_2024", dataset: "un_wpp", rangos: [[1950, 2100]] as [number, number][] },
    { sourceId: "wb_wdi_2026_07", dataset: "wb_wdi", rangos: [[1960, 2025]] as [number, number][] },
  ];

  it("sin preferencia, el de la primera del orden (2031, el FMI), no el último de todas (2100)", () => {
    expect(anioPorDefecto(COBERTURA)).toBe(2031);
  });

  it("con la edición o el dataset preferidos, el suyo (el Banco Mundial, 2025)", () => {
    expect(anioPorDefecto(COBERTURA, { sourceId: "wb_wdi_2026_07" })).toBe(2025);
    expect(anioPorDefecto(COBERTURA, { dataset: "un_wpp" })).toBe(2100);
    // Una edición que no está: manda la política, como en `elegirFuente`.
    expect(anioPorDefecto(COBERTURA, { sourceId: "retirada_1999" })).toBe(2031);
  });

  it("la titular es la primera CON dato; con tramos, su último año; sin ninguna, null", () => {
    expect(anioPorDefecto([{ sourceId: "a", dataset: "a", rangos: [] }, ...COBERTURA.slice(2)])).toBe(2100);
    expect(anioPorDefecto([{ sourceId: "a", dataset: "a", rangos: [[1990, 1995], [2001, 2003]] }, ...COBERTURA])).toBe(2003);
    expect(anioPorDefecto([{ sourceId: "a", dataset: "a", rangos: [] }])).toBeNull();
    expect(anioPorDefecto([])).toBeNull();
  });
});

describe("una medida en un nivel tiene UNA frecuencia", () => {
  const per = (f: Frecuencia) => (periodo: string) => ({ periodo, frecuencia: f });
  // `tipo_interes` nacional (BdE): series diaria y mensual, misma fuente y expresión.
  const DIARIA = ["2024-07-01", "2024-12-30", "2024-12-31", "2025-12-30"].map(per("diaria"));
  const MENSUAL = ["2024-M07", "2024-M12", "2025-M12"].map(per("mensual"));
  const TRIM = ["2024-T3", "2025-T2"].map(per("trimestral"));
  const corte = (t: ReturnType<typeof tiempoDeAnio>): EjePedido => ({ tipo: "corte", tiempo: t });
  const de = (ps: { periodo: string }[]) => ps.map((p) => p.periodo);

  it("periodosDelEje lanza si le llegan dos frecuencias (fallo del llamante)", () => {
    expect(() => periodosDelEje([...DIARIA, ...MENSUAL], corte(tiempoDeAnio(2025)))).toThrow(/UNA frecuencia/);
    expect(() => periodosDelEje([...MENSUAL, ...DIARIA], { tipo: "rango", desde: 2024, hasta: 2025 })).toThrow(/diaria/);
    expect(periodosDelEje([], corte(TIEMPO_ULTIMO))).toEqual([]);
  });

  it("con la frecuencia elegida, t=2025, t=2024-07-01 y tiempoDePeriodo dejan de ser ambiguos", () => {
    // Hoy: periodo=2025 → 2025-M12 (mensual); la diaria tiene su propio último día.
    expect(de(periodosDelEje(MENSUAL, corte(tiempoDeAnio(2025))))).toEqual(["2025-M12"]);
    expect(de(periodosDelEje(DIARIA, corte(tiempoDeAnio(2025))))).toEqual(["2025-12-30"]);
    // El 1 de julio de 2024 está en `2024-M07` y en el día `2024-07-01`: uno por frecuencia.
    expect(de(periodosDelEje(MENSUAL, corte(tiempoDeInstante("2024-07-01")!)))).toEqual(["2024-M07"]);
    expect(de(periodosDelEje(DIARIA, corte(tiempoDeInstante("2024-07-01")!)))).toEqual(["2024-07-01"]);
    expect(de(periodosDelEje(MENSUAL, corte(tiempoDePeriodo("2024-M07", "mensual")!)))).toEqual(["2024-M07"]);
    expect(de(periodosDelEje(DIARIA, corte(tiempoDePeriodo("2024-07-01", "diaria")!)))).toEqual(["2024-07-01"]);
    expect(de(periodosDelEje(TRIM, corte(tiempoDePeriodo("2024-T3", "trimestral")!)))).toEqual(["2024-T3"]);
  });

  it("`frecuencia` en la medida pedida: gramática, forma canónica, URL y clave", () => {
    const qs = urlDatos(BASE).split("?")[1]!;
    const lee = (m: unknown) => leerPeticion(`${qs.replace(/^m=[^&]*/, "")}&m=${encodeURIComponent(JSON.stringify(m))}`);
    const ok = lee({ frecuencia: "mensual", indicador: "tipo_interes" });
    expect(ok.ok && ok.peticion.medidas).toEqual([{ indicador: "tipo_interes", frecuencia: "mensual" }]);
    for (const mala of ["Mensual", "mes", "", 1, null]) {
      const r = lee({ indicador: "tipo_interes", frecuencia: mala });
      expect(r.ok ? [] : r.errores.map((e) => `${e.campo}:${e.motivo}`), String(mala)).toEqual(["m[0]:forma"]);
    }
    const mensual: MedidaPedida = { indicador: "tipo_interes", frecuencia: "mensual" };
    const diaria: MedidaPedida = { indicador: "tipo_interes", frecuencia: "diaria" };
    expect(textoMedida(mensual)).toBe('{"indicador":"tipo_interes","frecuencia":"mensual"}');
    expect(claveDePedida(mensual)).toBe("ind:tipo_interes~f:mensual");
    expect(new Set([claveDePedida(mensual), claveDePedida(diaria), claveDePedida({ indicador: "tipo_interes" })]).size).toBe(3);
    // Dos frecuencias del mismo indicador son dos medidas en la misma petición.
    const p = leerPeticion(urlDatos({ ...BASE, medidas: [mensual, diaria, { ...mensual }] }));
    expect(p.ok && p.peticion.medidas.length).toBe(2);
    // Una frecuencia en una dimensión no es la frecuencia: otra clave.
    expect(claveDePedida({ indicador: "x", dimensiones: { f: "mensual" } })).not.toBe(claveDePedida({ indicador: "x", frecuencia: "mensual" }));
  });
});

describe("un periodo servido es (etiqueta, frecuencia)", () => {
  const respuesta = (frecuencias: [Frecuencia, Frecuencia], medidas: [number, number]): RespuestaDatos => ({
    v: 1,
    periodos: [
      { periodo: "2014-06-30", fecha: "2014-06-30", anio: 2014, frecuencia: frecuencias[0] },
      { periodo: "2014-06-30", fecha: "2014-06-30", anio: 2014, frecuencia: frecuencias[1] },
    ],
    ubicaciones: [{ clave: "id:1", entidad: 1, codigo: "ES", nivel: "pais" }],
    series: [serie(medidas[0], "bde_v1"), serie(medidas[1], "carburantes_v1")],
    medidas: [medidaServida({ indicador: "tipo_interes", frecuencia: "diaria" }), medidaServida({ indicador: "precio_carburante" })],
    filas: { s: [0, 1], u: [0, 0], p: [0, 1], v: [3.1, 1.52] },
  });
  const INTERES = claveDePedida({ indicador: "tipo_interes", frecuencia: "diaria" });

  it("una diaria y una semanal con la misma etiqueta, de dos medidas: se leen las dos", () => {
    const c = celdasDe(respuesta(["diaria", "semanal"], [0, 1]));
    expect(c.get(INTERES)!.get("id:1")!.get("2014-06-30")!.v).toBe(3.1);
    expect(c.get(claveDePedida({ indicador: "precio_carburante" }))!.get("id:1")!.get("2014-06-30")!.v).toBe(1.52);
  });

  it("el mismo par dos veces sí es repetido", () => {
    expect(() => celdasDe(respuesta(["diaria", "diaria"], [0, 1]))).toThrow(/periodos repetidos/);
  });

  it("una medida con dos frecuencias en un nivel lanza (por eso la etiqueta basta dentro de una medida y una ubicación)", () => {
    // Las dos series a la misma medida: misma ubicación, misma etiqueta, dos frecuencias.
    expect(() => celdasDe(respuesta(["diaria", "semanal"], [0, 0]))).toThrow(/dos frecuencias en el nivel pais/);
    // También en dos ubicaciones distintas del mismo nivel.
    const r = respuesta(["diaria", "semanal"], [0, 0]);
    const otraDelNivel = { clave: "id:3", entidad: 3, codigo: "FR", nivel: "pais" };
    expect(() => celdasDe({ ...r, ubicaciones: [...r.ubicaciones, otraDelNivel], filas: { s: [0, 1], u: [0, 1], p: [0, 1], v: [1, 2] } }))
      .toThrow(/dos frecuencias/);
    // En dos niveles distintos, una frecuencia en cada uno vale.
    const dosNiveles: RespuestaDatos = {
      ...r,
      ubicaciones: [...r.ubicaciones, { clave: "id:2", entidad: 2, codigo: "28", nivel: "provincia" }],
      filas: { s: [0, 1], u: [0, 1], p: [0, 1], v: [1, 2] },
    };
    expect(celdasDe(dosNiveles).get(INTERES)!.size).toBe(2);
  });
});

describe("menores de la ronda 2", () => {
  const qs = urlDatos(BASE).split("?")[1]!;
  const errores = (txt: string) => {
    const r = leerPeticion(txt);
    return r.ok ? [] : r.errores.map((e) => `${e.campo}:${e.motivo}`);
  };

  it("`regla=vigente` solo con un corte: con ventana o rango es error, no otra URL para lo mismo", () => {
    expect(errores(`${qs}&n=5&regla=vigente`)).toEqual(["regla:incompatible"]);
    expect(errores(`${qs.replace("&t=2023", "")}&desde=2000&hasta=2001&regla=vigente`)).toEqual(["regla:incompatible"]);
    expect(errores(`${qs}&regla=vigente`)).toEqual([]);
    expect(errores(`${qs}&n=5&regla=exacto`)).toEqual([]);
    expect(() => urlDatos({ ...BASE, eje: { tipo: "ventana", hasta: TIEMPO_ULTIMO, n: 5 }, regla: "vigente" })).toThrow(/regla:incompatible/);
  });

  it("un `?` en una query sin ruta no se come lo que va delante", () => {
    expect(errores(`periodo=2020?&${qs}`)).toEqual(["periodo:desconocido"]);
    expect(errores(`?${qs}`)).toEqual([]);
    expect(errores(`/api/datos?${qs}`)).toEqual([]);
    expect(errores(`https://ejemplo.org/api/datos?${qs}`)).toEqual([]);
    expect(errores(`/api/datos?periodo=2020?&${qs}`)).toEqual(["periodo:desconocido"]);
    expect(errores("/api/datos")).toEqual(["m:falta", "ambito:falta", "cartografia:falta"]);
  });

  it("los límites exactos: n = 1.000.000 (7 cifras) y m= de 2.000 caracteres valen", () => {
    expect(errores(`${qs}&n=1000000`)).toEqual([]);
    expect(errores(`${qs}&n=1000001`)).toEqual(["n:forma"]);
    expect(errores(`${qs}&n=10000000`)).toEqual(["n:forma"]);
    // Un JSON de medida válido de exactamente 2.000 caracteres, y uno de 2.001.
    const dims: Record<string, string> = {};
    for (let i = 0; i < 9; i++) dims[`k${i}`] = "x".repeat(200);
    const base = JSON.stringify({ indicador: "x", dimensiones: dims });
    const exacto = JSON.stringify({ indicador: "x", dimensiones: { ...dims, z: "y".repeat(2000 - base.length - 7) } });
    expect(exacto.length).toBe(2000);
    expect(errores(`${qs}&m=${encodeURIComponent(exacto)}`)).toEqual([]);
    expect(errores(`${qs}&m=${encodeURIComponent(exacto.replace('"z":"', '"z":"y'))}`)).toEqual(["m[1]:limite"]);
  });

  it("claves repetidas separadas de `:` por tabulador o salto de línea también se cuentan", () => {
    for (const sep of ["\t", "\n", "\r", " \t\n"]) {
      expect(errores(`${qs}&m=${encodeURIComponent(`{"indicador":"x","indicador"${sep}:"y"}`)}`), JSON.stringify(sep)).toEqual(["m[1]:forma"]);
    }
  });

  it("una ventana de n = 0 no sirve nada", () => {
    const ps = [{ periodo: "2024", frecuencia: "anual" as const }];
    expect(periodosDelEje(ps, { tipo: "ventana", hasta: TIEMPO_ULTIMO, n: 0 })).toEqual([]);
    expect(periodosDelEje(ps, { tipo: "ventana", hasta: TIEMPO_ULTIMO, n: 1 })).toEqual(ps);
  });
});

describe("núcleo puro", () => {
  // Lo que cargan en ejecución los tres módulos, siguiendo sus imports (los de solo tipos no cuentan).
  const RAIZ = path.resolve(__dirname, "../..");
  function cargaEnEjecucion(fichero: string, vistos = new Set<string>()): Set<string> {
    if (vistos.has(fichero)) return vistos;
    vistos.add(fichero);
    const src = fs.readFileSync(fichero, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    const re = /^\s*(?:import|export)\s+(type\s+)?([^;]*?)\s+from\s+"([^"]+)"/gm;
    const especificadores: string[] = [];
    for (const m of src.matchAll(re)) {
      if (m[1]) continue;
      const cuerpo = m[2]!.trim();
      if (cuerpo.startsWith("{") && cuerpo.slice(1, -1).split(",").map((x) => x.trim()).filter(Boolean).every((x) => x.startsWith("type "))) continue;
      especificadores.push(m[3]!);
    }
    // Lo que se carga sin nombrar nada (`import "x"`) y lo que se carga a demanda (`import("x")`, `require`).
    for (const m of src.matchAll(/^\s*import\s+"([^"]+)"/gm)) especificadores.push(m[1]!);
    for (const m of src.matchAll(/\b(?:import|require)\s*\(\s*"([^"]+)"/g)) especificadores.push(m[1]!);
    for (const spec of especificadores) {
      if (!spec.startsWith(".") && !spec.startsWith("@/")) {
        vistos.add(`paquete:${spec}`);
        continue;
      }
      const base = spec.startsWith("@/") ? path.join(RAIZ, spec.slice(2)) : path.resolve(path.dirname(fichero), spec);
      const real = [".ts", ".tsx", "/index.ts"].map((e) => base + e).find((f) => fs.existsSync(f));
      if (!real) throw new Error(`no encuentro ${spec} desde ${fichero}`);
      cargaEnEjecucion(real, vistos);
    }
    return vistos;
  }

  it("datos, tiempo y agregacion no cargan React, i18n ni la BD", () => {
    for (const mod of ["datos", "tiempo", "agregacion"]) {
      const carga = [...cargaEnEjecucion(path.join(RAIZ, `lib/core/${mod}.ts`))].map((f) => path.relative(RAIZ, f));
      expect(carga.filter((f) => f.startsWith("paquete:")), mod).toEqual([]);
      expect(carga.filter((f) => !f.startsWith("lib/core/")), mod).toEqual([]);
      // datos.ts: él, tiempo, clave, cartografiaDominio, parametroJson, resolucionFuente (ordenEfectivo),
      // la gramática de las etiquetas de periodo que usa tiempo (etiquetaPeriodo, D11b; pura, sin importar nada)
      // y el bbox del encuadre (bbox, fase 5, P6a4; puro, sin importar nada).
      expect(carga.length, `${mod}: ${carga.join(", ")}`).toBeLessThanOrEqual(8);
      for (const f of carga) expect(fs.readFileSync(path.join(RAIZ, f), "utf8"), f).not.toMatch(/^\s*["']use client["']/);
    }
  });

  it("la cuenta no es vacía: un módulo del núcleo que carga i18n se ve", () => {
    const carga = [...cargaEnEjecucion(path.join(RAIZ, "lib/core/licencias.ts"))].map((f) => path.relative(RAIZ, f));
    expect(carga.some((f) => f.startsWith("lib/i18n/"))).toBe(true);
  });
});
