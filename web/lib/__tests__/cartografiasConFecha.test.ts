// Las cartografías con fecha las declara la BD (fase 4, D9: `lib/core/cartografias.ts`).
//
// 1. Lo de antes, regla a regla: con la foto de la BD (`fixtures/metaDato.json`, `cartografias`), cada
//    regla que antes miraba las dos listas escritas a mano (`fixtures/tiempoHoy/asOfHoy.ts`, la copia de
//    `asOf.ts` antes de D9) decide lo mismo para cualquier `fr=`: las cuatro con fecha, las de hoy, la
//    que tiene fecha en la BD pero no lindes (ChronoAtlas), una desconocida y las trampas del prototipo.
// 2. La fecha que se pide sale de un sitio (`asOfEfectivo`) y es el mismo día que `fechaDeVista`.
// 3. El caso de mañana: una cartografía nueva con fecha declarada en la BD funciona sin tocar código
//    (tiene fecha, mueve su año con la cinta, entra en la clave de caché y en la URL); una sin fecha, no.
//    Que el catálogo de fronteras la ofrezca lo prueba `fronterasHistRutas.test.ts` con la BD doblada.

import { afterEach, describe, expect, it, vi } from "vitest";
import { createStore } from "zustand";
import fixture from "./fixtures/metaDato.json";
import * as hoy from "./fixtures/tiempoHoy/asOfHoy";
import { dimensionesParaMapa as dimensionesHoy } from "./fixtures/tiempoHoy/referenciaHoy";
import { segundaOpinionValida as segundaHoy, nivelAdmiteFuente as nivelHoy } from "./fixtures/tiempoHoy/vistaHistoricaHoy";
import * as ahora from "@/lib/core/asOf";
import {
  adoptarCartografiasGlobal,
  cartografiaDelModelo,
  cartografiasConFecha,
  cartografiasConFechaDe,
  cartografiasRegistradas,
  esCartografiaDelModelo,
  registrarCartografias,
  codigoCabeEnCartografia,
  tieneFecha,
  type CartografiaConFecha,
} from "@/lib/core/cartografias";
import { ANIO_DEFECTO_CON_FECHA } from "@/lib/core/cartografia";
import { metaDatoDe, registrarMetaDato, type MetaDato } from "@/lib/core/metaDato";
import { dimensionesParaMapa } from "@/lib/core/referencia";
import { nivelAdmiteFuente, segundaOpinionValida } from "@/lib/core/vistaHistorica";
import { lineasDeFronteras, type CreditoFronteras } from "@/lib/dominios/historico/atribucionFronteras";
import { anioDeHueco, enlaceMapaHueco } from "@/lib/dominios/historico/huecosOhm";
import { fechaDeVista, normalizarFecha, tiempoDeAnio, tiempoDeInstante } from "@/lib/core/tiempo";
import { consultaGeomMundo } from "@/lib/query/territorio/nivelServido";
import { createViewSlice } from "@/lib/store/viewSlice";
import { createTiempoSlice } from "@/lib/store/tiempoSlice";
import { createContextoSlice } from "@/lib/store/contextoSlice";
import { vistaAParams } from "@/lib/vista/urlVista";
import type { AppState } from "@/lib/store/types";
import type { Dimensiones } from "@/lib/core/claveIndicador";
import type { QueryMetric } from "@/lib/store/types";

const FOTO = (fixture as { cartografias: CartografiaConFecha[] }).cartografias;

afterEach(() => {
  registrarCartografias(FOTO);
});

/** Toda `fr=` que puede llegar: las de la BD, la de defecto, una desconocida y las trampas. */
const FUENTES: (string | null | undefined)[] = [
  null, undefined, "", "openhistoricalmap", "cliopatria", "cshapes_2_0", "historical_basemaps", "chronoatlas",
  "geoboundaries_cgaz", "natural_earth", "ign_es", "un_m49", "atlantis", "OPENHISTORICALMAP", "Cliopatria",
  "__proto__", "constructor", "toString", "hasOwnProperty",
];
const CODIGOS = [
  "cliopatria:Roman Empire", "cshapes_gw:355", "hbm_name:Rome", "chronoatlas:X", "ESP", "id:281531", "hist_polity:123",
  "hist_territory:9", "Q2277", "ohm:1", "cliopatria", "cliopatria:", "hbm_name", "", "entidad:id:281531",
];
const ASOF: (string | null | undefined)[] = [null, undefined, "", "1900", "1700-09-20", "-44", "-0044", "0", "0044", "6", "9999", "1700-13-45", "ayer"];

describe("con la foto de la BD, cada regla decide lo de antes (las listas escritas a mano)", () => {
  it("la foto es la de la BD del PC: las cuatro con lindes, ChronoAtlas no", () => {
    expect(cartografiasRegistradas()).toBe(true);
    expect(cartografiasConFecha().map((c) => c.id)).toEqual(["openhistoricalmap", "cliopatria", "cshapes_2_0", "historical_basemaps"]);
    expect(cartografiaDelModelo()).toBe("openhistoricalmap");
  });

  it("con fecha, con interpretación propia, y el año que se pide (`asOf`, clave de caché, query string)", () => {
    for (const f of FUENTES) {
      expect(tieneFecha(f), String(f)).toBe(hoy.esFuenteHistorica(f));
      expect(ahora.esFuenteHistInterpretacion(f), String(f)).toBe(hoy.esFuenteHistInterpretacion(f));
      for (const a of ASOF) {
        expect(ahora.asOfEfectivo(f, a), `${f} ${a}`).toBe(hoy.asOfEfectivo(f, a));
        expect(ahora.asOfQS(f, a), `${f} ${a}`).toBe(hoy.asOfQS(f, a));
        expect(ahora.claveGeom(["geom", "pais", null], f, a)).toEqual(hoy.claveGeom(["geom", "pais", null], f, a));
      }
    }
  });

  it("los códigos de cada interpretación: los que caben en cada cartografía y los que no reconoce nadie", () => {
    for (const c of CODIGOS) {
      expect(ahora.esCodigoDeInterpretacion(c), c).toBe(hoy.esCodigoDeInterpretacion(c));
      for (const f of FUENTES) expect(codigoCabeEnCartografia(c, f), `${c} en ${f}`).toBe(hoy.seleccionCabeEnFuente(c, f));
    }
  });

  it("las reglas de la cartografía del modelo: reparto a la época, cobertura anual, códigos viejos, créditos", () => {
    const metricas: (QueryMetric | null)[] = [
      { kind: "indicador", codigo: "pib" }, { kind: "resultado" } as QueryMetric, null,
    ];
    const dims: (Dimensiones | null)[] = [null, {}, { referencia: "epoca" }, { referencia: "actual" }, { normalizacion: "total" },
      { normalizacion: "total", referencia: "epoca" }];
    for (const f of FUENTES) {
      // Antes: `fuenteFronteras === FUENTE_FRONTERAS_HIST` (useHistorico, useVistaUrl, créditos).
      expect(esCartografiaDelModelo(f), String(f)).toBe(f === hoy.FUENTE_FRONTERAS_HIST);
      for (const m of metricas) for (const d of dims) {
        expect(dimensionesParaMapa(d, f, m), `${f} ${JSON.stringify(d)}`).toEqual(dimensionesHoy(d, f, m));
      }
      for (const g of FUENTES) {
        expect(segundaOpinionValida(g, f)).toBe(segundaHoy(g, f));
      }
      for (const nivel of ["pais", "subregion", "ccaa"]) expect(nivelAdmiteFuente(nivel, f)).toBe(nivelHoy(nivel, f));
      const credito = (rol: "principal" | "segunda"): CreditoFronteras => ({
        sourceId: String(f), nombre: "x", rol, atribucion: `texto ${f} ${rol}`, licencia: "", licenciaUrl: null, origenUrl: null,
        codigoUrl: null, aviso: null, noComercial: false, shareAlike: false, copyleft: false, instantanea: null,
      });
      const antes = (cs: CreditoFronteras[]) =>
        cs.filter((c) => !(c.rol === "principal" && c.sourceId === hoy.FUENTE_FRONTERAS_HIST)).map((c) => c.atribucion);
      for (const cs of [[credito("principal")], [credito("segunda")], [credito("principal"), credito("segunda")]]) {
        expect(lineasDeFronteras(cs)).toEqual(antes(cs));
      }
    }
  });

  it("el enlace de un hueco abre la cartografía del modelo en su año, como antes", () => {
    for (const v of ["[1900-01-01,1950-01-01)", "[1492-10-12,)", "(,1800-01-01)", null, "basura"]) {
      if (v === "[1900-01-01,1950-01-01)") expect(enlaceMapaHueco(v)).toBe("/?n=pais&fr=openhistoricalmap&as=1900");
      const y = anioDeHueco(v);
      const antes = y === null ? null : `/?n=pais&fr=${hoy.FUENTE_FRONTERAS_HIST}&as=${y}`;
      expect(enlaceMapaHueco(v)).toBe(antes);
    }
  });
});

describe("la fecha que se pide sale de un sitio y es el día de `fechaDeVista`", () => {
  it("cada año que escribe la cinta, de −4800 a 9999: el servidor lee el mismo día", () => {
    for (let a = -4800; a <= 9999; a++) {
      if (a === 0) continue;
      const asOf = ahora.asOfDeAnio(a);
      for (const f of ["openhistoricalmap", "cliopatria", "natural_earth", null]) {
        const pedida = ahora.asOfEfectivo(f, asOf);
        const conFecha = tieneFecha(f);
        const dia = fechaDeVista(tiempoDeAnio(a), conFecha);
        if (!conFecha) {
          expect(pedida).toBeNull();
          expect(dia).toBeNull();
          continue;
        }
        expect(pedida).toBe(asOf);
        // `fechaDeAsOf` es lo que hace el servidor con lo pedido (`… BC` en los años a. C.).
        expect(normalizarFecha(ahora.fechaDeAsOf(pedida)), String(a)).toBe(dia);
      }
    }
  });

  it("un día del enlace (`as=1700-09-20`) también, y lo que no es una fecha no se pide", () => {
    for (const d of ["1700-09-20", "1914-06-28", "0476-09-04", "2024-02-29"]) {
      expect(normalizarFecha(ahora.fechaDeAsOf(ahora.asOfEfectivo("cliopatria", d)))).toBe(
        fechaDeVista(tiempoDeInstante(d)!, true),
      );
    }
    for (const x of ["0", "1700-13-45", "ayer", ""]) expect(ahora.asOfEfectivo("openhistoricalmap", x)).toBeNull();
  });

  it("`/api/geom` y `/api/ubicaciones` escriben el mismo parámetro", () => {
    expect(ahora.asOfQS("cliopatria", "1500")).toBe(`&${ahora.parametroAsOf("1500")}`);
    expect(ahora.parametroAsOf("-44")).toBe("asOf=-44");
  });
});

describe("el caso de mañana: una cartografía con fecha nueva, declarada en la BD, sin tocar código", () => {
  const NUEVA: CartografiaConFecha = { id: "atlas_nuevo", interpretacion: "atlas_nuevo", esquemas: ["atlas"] };
  /** La URL que pide una consulta (con `fetch` doblado). */
  const urlPedida = async (queryFn: () => Promise<unknown>) => {
    const urls: string[] = [];
    vi.stubGlobal("fetch", async (u: string) => {
      urls.push(String(u));
      return new Response('{"type":"FeatureCollection","features":[]}');
    });
    try {
      await queryFn();
    } finally {
      vi.unstubAllGlobals();
    }
    return urls[0] ?? "";
  };
  const makeStore = () =>
    createStore<AppState>()((...a) => ({ ...createViewSlice(...a), ...createTiempoSlice(...a), ...createContextoSlice(...a) }) as AppState);

  it("llega en el bloque de arranque y el registro la adopta", () => {
    const g = globalThis as { __DATAMAPS_META__?: unknown };
    const antes = g.__DATAMAPS_META__;
    try {
      g.__DATAMAPS_META__ = { ...fixture, cartografias: [...FOTO, NUEVA, { id: "MAL FORMADA" }] };
      expect(adoptarCartografiasGlobal()).toBe(true);
      expect(tieneFecha("atlas_nuevo")).toBe(true);
      expect(tieneFecha("MAL FORMADA")).toBe(false);
      // Un bloque sin la lista (anterior a D9) no la toca.
      g.__DATAMAPS_META__ = { indicadores: {} };
      expect(adoptarCartografiasGlobal()).toBe(false);
      expect(tieneFecha("atlas_nuevo")).toBe(true);
    } finally {
      g.__DATAMAPS_META__ = antes;
    }
  });

  it("también por `?meta=1` o el catálogo (`registrarMetaDato`); un bloque sin la lista no la borra", () => {
    registrarMetaDato(metaDatoDe({ ...fixture, cartografias: [...FOTO, NUEVA] }) as MetaDato);
    expect(tieneFecha("atlas_nuevo")).toBe(true);
    registrarMetaDato(metaDatoDe({ ...fixture, cartografias: undefined }) as MetaDato);
    expect(tieneFecha("atlas_nuevo")).toBe(true);
    registrarMetaDato(metaDatoDe(fixture) as MetaDato);
    expect(tieneFecha("atlas_nuevo")).toBe(false);
  });

  it("tiene fecha: año por defecto al entrar, la cinta lo mueve, la clave de caché, la URL y la petición", async () => {
    registrarCartografias([...FOTO, NUEVA]);
    const s = makeStore();
    s.getState().setFuenteFronteras("atlas_nuevo");
    expect(s.getState().asOf).toBe(String(ANIO_DEFECTO_CON_FECHA));
    s.getState().setTiempo({
      tipo: "cinta", anio: 1500,
      ctx: { historicoActivo: true, periodo: null, asOf: s.getState().asOf, anioEje: null, dominio: null },
    });
    expect(s.getState().asOf).toBe("1500");
    expect(ahora.claveGeom(["geom", "pais", null], "atlas_nuevo", "1500")).toEqual(["geom", "pais", null, "atlas_nuevo", "1500"]);
    expect(vistaAParams(s.getState()).get("as")).toBe("1500");
    const q = consultaGeomMundo(0, { fuente: "atlas_nuevo", asOf: "1500" });
    expect(q.queryKey).toEqual(["geom", "0", null, "atlas_nuevo", "1500"]);
    expect(await urlPedida(q.queryFn)).toMatch(/^\/api\/geom\?nivel=0&cartografia=atlas_nuevo&asOf=1500(&|$)/);
    // Sus códigos son solo suyos, como los de cualquier interpretación.
    expect(codigoCabeEnCartografia("atlas:Imperio", "atlas_nuevo")).toBe(true);
    expect(codigoCabeEnCartografia("ESP", "atlas_nuevo")).toBe(false);
    expect(codigoCabeEnCartografia("atlas:Imperio", "openhistoricalmap")).toBe(false);
  });

  it("una sin fecha (o no declarada) no: ni año, ni clave con año, ni `as=`", async () => {
    registrarCartografias([...FOTO, NUEVA]);
    const s = makeStore();
    s.getState().setFuenteFronteras("atlas_sin_fecha");
    expect(s.getState().asOf).toBeNull();
    expect(ahora.claveGeom(["geom", "pais", null], "atlas_sin_fecha", "1500")).toEqual(["geom", "pais", null, "atlas_sin_fecha", null]);
    expect(vistaAParams(s.getState()).get("as")).toBeNull();
    const q = consultaGeomMundo(0, { fuente: "atlas_sin_fecha", asOf: "1500" });
    expect(q.queryKey).toEqual(["geom", "0", null, "atlas_sin_fecha", null]);
    expect(await urlPedida(q.queryFn)).toMatch(/^\/api\/geom\?nivel=0&cartografia=atlas_sin_fecha(&gv=|$)/);
  });

  it("si la BD deja de declararla, deja de tener fecha (nada la recuerda en el código)", () => {
    registrarCartografias(FOTO.filter((c) => c.id !== "cliopatria"));
    expect(tieneFecha("cliopatria")).toBe(false);
    expect(ahora.esFuenteHistInterpretacion("cliopatria")).toBe(false);
    expect(ahora.esCodigoDeInterpretacion("cliopatria:Roman Empire")).toBe(false);
  });

  it("la validación descarta lo mal formado y los repetidos", () => {
    expect(cartografiasConFechaDe("x")).toBeNull();
    expect(
      cartografiasConFechaDe([
        { id: "a", interpretacion: null, esquemas: ["no_vale_sin_interpretacion"] },
        { id: "a", interpretacion: "a" },
        { id: "b", interpretacion: "b", esquemas: ["b", "B mal", 3] },
        { id: "C" },
        null,
      ]),
    ).toEqual([
      { id: "a", interpretacion: null, esquemas: [] },
      { id: "b", interpretacion: "b", esquemas: ["b"] },
    ]);
  });
});
