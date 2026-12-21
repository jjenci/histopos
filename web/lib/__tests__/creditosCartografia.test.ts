// @vitest-environment node
//
// LOS CRÉDITOS DE UNA CARTOGRAFÍA SALEN DE SU LICENCIA (generalización, fase 6, H2). Una cartografía
// inventada, que el código no nombra en ningún sitio: su crédito por profundidad sale de su fuente por
// nivel (`fuentes_por_nivel`), de su ficha del registro (`raw.v_fuente`) o de la licencia de la unidad
// del país del ámbito (`raw.v_licencia_efectiva`, `ambito='unidad'`), y la puerta (`decidirCapa`)
// decide por esa licencia: la misma para el catálogo y para `/api/geom`.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const bd = vi.hoisted(() => ({
  consultas: [] as { texto: string; valores: unknown[] }[],
  fuente: null as Record<string, unknown> | null,
  unidad: null as Record<string, unknown> | null,
}));

vi.mock("@/lib/db", () => {
  const sql = (strings: TemplateStringsArray, ...valores: unknown[]) => {
    const texto = strings.join("?");
    return {
      then(ok: (filas: unknown[]) => unknown, mal: (e: unknown) => unknown) {
        bd.consultas.push({ texto, valores });
        let filas: unknown[] = [];
        if (/FROM geo\.v_cartografia c/.test(texto)) filas = bd.fuente ? [bd.fuente] : [];
        else if (/FROM raw\.v_licencia_efectiva l/.test(texto)) filas = bd.unidad ? [bd.unidad] : [];
        else if (/FROM geo\.entidad_codigo/.test(texto)) filas = [{ entidad_id: 9 }];
        return Promise.resolve(filas).then(ok, mal);
      },
    };
  };
  return { sql };
});
vi.mock("@/lib/catalogo/metaDatoServidor", () => ({ asegurarCartografias: async () => {} }));

import { creditoDeCapa, creditoDeFuente, decidirCartografia } from "@/lib/territorios/creditoCapa";
import { LICENCIA_DESCONOCIDA, registrarCartografias, vaciarCartografias, type EntradaCartografia } from "@/lib/core/cartografia";
import { decidirCapa } from "@/lib/datos/licencia";
import { entradasDeFilas, type FilaVCartografia } from "@/lib/catalogo/cartografias";

const ID = "atlas_inventado";
const CACHE = "public, max-age=3600, s-maxage=86400";

/** Su ficha del registro, de `world.source` (versión y URL de licencia propias). */
const FICHA = {
  fuente_id: ID, raw_source_id: "atlas_inventado_raw", origen: "world", nombre: "Atlas inventado", proveedor: "Taller",
  url_oficial: "https://atlas.example", version: "2.1", estado: "active", licencia: "CC-BY 4.0", licencia_spdx: "CC-BY-4.0",
  licencia_url: "https://creativecommons.org/licenses/by/4.0/", atribucion: "Taller, Atlas inventado 2.1",
  atribucion_requerida: true, redistribuible: true, derivable: true, comercial: true, copyleft: false,
  licencia_clasificacion: "inferida",
};

const entrada = (licencia: EntradaCartografia["licencia"]): EntradaCartografia => ({
  id: ID, interpretacion: null, esquemas: [], conFecha: false, nombre: "Atlas inventado", orden: 10, defecto: false, licencia,
});

beforeEach(() => {
  bd.consultas.length = 0;
  bd.fuente = null;
  bd.unidad = null;
  delete process.env.DATAMAPS_PERMITIR_NO_COMERCIAL;
  delete process.env.DATAMAPS_MONETIZA;
});
afterEach(() => {
  vaciarCartografias();
  delete process.env.DATAMAPS_PERMITIR_NO_COMERCIAL;
  delete process.env.DATAMAPS_MONETIZA;
});

describe("el crédito de una cartografía inventada", () => {
  it("una ficha de `world.source`: nombre con versión, licencia con su URL, crédito exigido y sin flags (como antes)", () => {
    expect(creditoDeFuente(FICHA)).toEqual({
      sourceId: ID,
      nombre: "Atlas inventado (2.1)",
      proveedor: "Taller",
      urlOficial: "https://atlas.example",
      estado: null,
      licencia: { texto: "CC-BY 4.0 (https://creativecommons.org/licenses/by/4.0/)", atribucion: "Taller, Atlas inventado 2.1", requerida: true, flags: null },
    });
  });

  it("una fila del registro: «proveedor · nombre» y sus flags", () => {
    const c = creditoDeFuente({ ...FICHA, origen: "raw", atribucion: "Taller · Atlas inventado", licencia_url: null });
    expect(c.licencia).toEqual({
      texto: "CC-BY 4.0",
      atribucion: "Taller · Atlas inventado",
      requerida: true,
      flags: { redistribuible: true, derivable: true, comercial: true, copyleft: false, clasificacion: "inferida" },
    });
    expect(c.estado).toBe("active");
  });

  it("`/api/geom` acredita la fuente de la profundidad pedida, y la consulta va por `fuentes_por_nivel`", async () => {
    registrarCartografias([entrada({ ...LICENCIA_DESCONOCIDA, comercial: true, noComercial: false })]);
    bd.fuente = FICHA;
    const r = await creditoDeCapa(ID, 2, null, CACHE);
    expect(r.credito?.sourceId).toBe(ID);
    expect(r.decision).toEqual({ servir: true, flag: null, cache: CACHE });
    const q = bd.consultas.find((c) => /FROM geo\.v_cartografia c/.test(c.texto));
    expect(q?.texto).toMatch(/fuentes_por_nivel/);
    expect(q?.valores).toEqual(expect.arrayContaining([2, ID]));
  });

  it("una fuente sin licencia propia se acredita por la unidad del país del ámbito, y la puerta decide por ella", async () => {
    registrarCartografias([entrada({ ...LICENCIA_DESCONOCIDA, comercial: true, noComercial: false })]);
    bd.fuente = { ...FICHA, licencia_spdx: null, licencia: "Por unidad" };
    bd.unidad = {
      licencia: "CC BY-NC 4.0", licencia_spdx: null, atribucion: "Gobierno de Ninguna Parte", redistribuible: true,
      derivable: true, comercial: false, copyleft: false, no_comercial: true, licencia_clasificacion: "inferida",
    };
    const apagado = await creditoDeCapa(ID, 3, "iso_3166_1_alpha3:XXX", CACHE);
    expect(apagado.credito?.licencia).toMatchObject({ texto: "CC BY-NC 4.0", atribucion: "Gobierno de Ninguna Parte", flags: { comercial: false } });
    expect(apagado.decision).toEqual({ servir: false, flag: "comercial", cache: "no-store" });
    process.env.DATAMAPS_PERMITIR_NO_COMERCIAL = "true";
    expect((await creditoDeCapa(ID, 3, "iso_3166_1_alpha3:XXX", CACHE)).decision).toEqual({ servir: true, flag: null, cache: "private, max-age=300" });
  });

  it("una fuente con licencia propia no baja a la unidad, aunque la tenga", async () => {
    registrarCartografias([entrada({ ...LICENCIA_DESCONOCIDA, comercial: true, noComercial: false })]);
    bd.fuente = FICHA;
    bd.unidad = { licencia: "otra", atribucion: "otra", comercial: false, no_comercial: true };
    const r = await creditoDeCapa(ID, 1, "id:9", CACHE);
    expect(r.credito?.licencia.texto).toBe("CC-BY 4.0 (https://creativecommons.org/licenses/by/4.0/)");
    expect(bd.consultas.some((c) => /raw\.v_licencia_efectiva/.test(c.texto))).toBe(false);
  });

  it("sin la licencia en el catálogo (BD antes de la 187) no se decide aquí: como antes", async () => {
    registrarCartografias([entrada(undefined)]);
    expect(await decidirCartografia(ID)).toBeNull();
  });
});

describe("la misma puerta para el catálogo y para la capa", () => {
  const fila = (no_comercial: boolean): FilaVCartografia => ({
    id: ID, nombre: "Atlas inventado", orden: 10, defecto: false, dominio: null, con_fecha: false, modo_temporal: null,
    anio_defecto: null, dato: "actual", interpretacion: null, esquemas: null, con_lindes: true, licencia_spdx: "LicenseRef-x",
    redistribuible: true, derivable: true, comercial: !no_comercial, copyleft: false, no_comercial, share_alike: false,
    licencia_clasificacion: "manual",
  });

  it.each([
    [false, false],
    [true, false],
    [false, true],
    [true, true],
  ])("no comercial %s, interruptor %s: el catálogo la ofrece si y solo si la puerta la deja servir", async (noComercial, permite) => {
    const [e] = entradasDeFilas([fila(noComercial)], [], { apagados: new Set(), permiteNoComercial: permite });
    const d = decidirCapa(e!.licencia!, { permiteNoComercial: permite });
    expect(e!.ofrecida).toBe(d.servir);
    expect(d.servir).toBe(!noComercial || permite);
  });

  it("monetizar corta las capas no comerciales aunque el interruptor esté encendido", () => {
    process.env.DATAMAPS_PERMITIR_NO_COMERCIAL = "true";
    expect(decidirCapa({ comercial: false }).servir).toBe(true);
    process.env.DATAMAPS_MONETIZA = "1";
    expect(decidirCapa({ comercial: false })).toEqual({ servir: false, flag: "comercial", cache: "no-store" });
    expect(decidirCapa({ comercial: true }, { cache: CACHE })).toEqual({ servir: true, flag: null, cache: CACHE });
  });

  it("lo que no consta cierra", () => {
    expect(decidirCapa(null).servir).toBe(false);
    expect(decidirCapa({ comercial: null }).servir).toBe(false);
  });
});
