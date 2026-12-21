// @vitest-environment node
//
// `/api/indicadores` cuando la BD no puede contestar (fase 3, S7). Antes, una consulta que agotaba
// el `statement_timeout` salía como un 500 genérico (con la máquina cargada: el e2e de S6, el OHM
// en frío), y sin metadatos del dato el autocompletado salía a medias con un 200. Ahora: un error
// transitorio de la BD (tiempo agotado, sin conexión) es un 503 con `Retry-After`, sin caché y sin
// filas; cualquier otro error sigue siendo un 500.

import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import fixture from "./fixtures/metaDato.json";
import type { MetaDato } from "@/lib/core/metaDato";
import { servirIndicadores } from "@/lib/datos/adaptadorIndicadores";
import { ErrorDatos } from "@/lib/datos/servir";
import { SinTurno } from "@/lib/datos/tope";
import { LicenciaDenegada } from "@/lib/datos/licencia";
import {
  ResultadoRotoBd,
  conBdNoDisponible,
  esErrorTransitorioBd,
  filaUnica,
  filasEnteras,
  REINTENTAR_TRAS_S,
} from "@/lib/errorBd";
import { EscaleraNoDisponibleError } from "@/lib/territorios/escaleraDato";

vi.mock("@/lib/catalogo/metaDatoServidor", () => ({
  asegurarMetaDato: async () => fixture as unknown as MetaDato,
}));

vi.mock("@/lib/queries", () => ({
  getVocabularioDimensiones: vi.fn(async () => []),
  getIndicadoresDisponibles: vi.fn(async () => []),
  getNivelesTerritoriales: vi.fn(async () => []),
}));

// La rama de valores pide a la ruta general por su adaptador (fase 4, D3; reescrito: antes se
// doblaban `esNivelRollup` y `getObservacionesRollup`, que ya no existen). Lo que lanza el adaptador
// (la BD de `servirDatos`, la escalera, el turno) es lo que la ruta convierte en un 503.
vi.mock("@/lib/datos/adaptadorIndicadores", () => ({ servirIndicadores: vi.fn() }));

const COMPLETAR = '?indicador=poblacion&nivel=ccaa&completar=1&dim={"normalizacion":"total"}';

async function pedir(qs: string) {
  const { GET } = await import("@/app/api/indicadores/route");
  return GET(new NextRequest(`http://x/api/indicadores${qs}`));
}

const errorBd = (code: string) => Object.assign(new Error(`error ${code}`), { code });

const vacia = { indicador: "poblacion", nivel: "ccaa", periodo: "2024", fuente: null, dataset: null, items: [] };

beforeEach(() => {
  vi.mocked(servirIndicadores).mockReset();
  vi.mocked(servirIndicadores).mockResolvedValue(vacia);
});

describe("/api/indicadores · la BD no puede contestar", () => {
  it("el autocompletado agota su tiempo (57014): 503 con Retry-After, sin caché y sin filas", async () => {
    vi.mocked(servirIndicadores).mockRejectedValue(errorBd("57014"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await pedir(COMPLETAR);
    expect(r.status).toBe(503);
    expect(r.headers.get("retry-after")).toBe(String(REINTENTAR_TRAS_S));
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(await r.json()).toEqual({ error: "bd_no_disponible" });
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });

  it("también sin conexión, sin metadatos en la ruta general o con demasiadas grandes a la vez", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(servirIndicadores).mockRejectedValue(errorBd("CONNECTION_CLOSED"));
    expect((await pedir(COMPLETAR)).status).toBe(503);
    vi.mocked(servirIndicadores).mockRejectedValue(new ErrorDatos(503, { error: "meta_no_disponible" }, true));
    const sinMeta = await pedir(COMPLETAR);
    expect(sinMeta.status).toBe(503);
    expect(sinMeta.headers.get("retry-after")).toBe(String(REINTENTAR_TRAS_S));
    expect(await sinMeta.json()).toEqual({ error: "meta_no_disponible" });
    vi.mocked(servirIndicadores).mockRejectedValue(new SinTurno());
    const turno = await pedir(COMPLETAR);
    expect(turno.status).toBe(503);
    expect(await turno.json()).toEqual({ error: "demasiadas_peticiones_grandes" });
    log.mockRestore();
  });

  it("una BD con niveles del dato y sin escalera: 503 escalera_no_disponible, sin caché y sin Retry-After", async () => {
    vi.mocked(servirIndicadores).mockRejectedValue(new EscaleraNoDisponibleError());
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await pedir(COMPLETAR);
    expect(r.status).toBe(503);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(r.headers.get("retry-after")).toBeNull();
    expect(await r.json()).toEqual({ error: "escalera_no_disponible" });
    expect(log).toHaveBeenCalledWith(expect.stringContaining("sin escalera"), expect.any(EscaleraNoDisponibleError));
    log.mockRestore();
  });

  it("un error que no es de la BD sigue siendo un 500 (no se disfraza de reintentable)", async () => {
    vi.mocked(servirIndicadores).mockRejectedValue(new TypeError("x is undefined"));
    await expect(pedir(COMPLETAR)).rejects.toThrow(TypeError);
    vi.mocked(servirIndicadores).mockRejectedValue(errorBd("42703"));
    await expect(pedir(COMPLETAR)).rejects.toMatchObject({ code: "42703" });
  });

  it("el 451 es el de `lib/datos/licencia.ts`, con el cuerpo de siempre (sin `bloqueados`) y sin caché", async () => {
    const flags = { redistribuible: null, derivable: null, comercial: null, copyleft: null, clasificacion: null };
    vi.mocked(servirIndicadores).mockRejectedValue(new LicenciaDenegada([
      { medida: "ind:efectivos_militares", nivel: "pais", anio: 2019, sourceId: "wmeat_state_gov", flags, bloqueo: "redistribuible" },
    ]));
    const r = await pedir("?indicador=efectivos_militares&nivel=pais");
    expect(r.status).toBe(451);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(await r.text()).toBe(JSON.stringify({
      error: "licencia", flag: "redistribuible", fuente: "wmeat_state_gov", licencia: { fuente: "wmeat_state_gov", ...flags },
    }));
  });

  it("con la BD bien, la respuesta de siempre, con su caché", async () => {
    vi.mocked(servirIndicadores).mockResolvedValue({ ...vacia, items: [{ clave: "01", valor: 10 }] });
    const r = await pedir(COMPLETAR);
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("public, max-age=300, s-maxage=86400");
    expect((await r.json()).items).toEqual([{ clave: "01", valor: 10 }]);
  });
});

describe("esErrorTransitorioBd", () => {
  it("tiempo agotado, servidor parándose, sin recursos, conexión rota, concurrencia y cerrojo", () => {
    for (const code of ["57014", "57P01", "57P03", "53300", "53200", "08000", "08003", "08006", "08001", "40001", "40P01", "55P03",
      "CONNECTION_CLOSED", "CONNECT_TIMEOUT", "ECONNREFUSED", "ECONNRESET", "ENOTFOUND"]) {
      expect(esErrorTransitorioBd(errorBd(code)), code).toBe(true);
    }
  });

  it("no: errores de la consulta, de datos o de programación", () => {
    // 08P01 (parámetros mal casados), 08004 (conexión rechazada), 53100 (disco lleno) y 53400 (límite
    // de configuración) comparten clase con los transitorios, pero reintentar no los arregla.
    for (const e of [errorBd("42703"), errorBd("42P01"), errorBd("22P02"), errorBd("23505"), errorBd("08P01"),
      errorBd("08004"), errorBd("53100"), errorBd("53400"), new Error("x"), null, "57014", { code: 57014 }]) {
      expect(esErrorTransitorioBd(e), String((e as { code?: unknown })?.code ?? e)).toBe(false);
    }
  });
});

describe("un resultado roto de la BD (C9e)", () => {
  /** Como llegaban las filas tras un error a mitad de resultado en postgres.js 3.4.9: huecos delante. */
  const conHuecos = (...filas: unknown[]) => {
    const rotas: unknown[] = [];
    filas.forEach((f, i) => {
      rotas[2 + i] = f;
    });
    return rotas;
  };

  it("filasEnteras: las filas tal cual, o ResultadoRotoBd (transitorio) si llegan con huecos delante", () => {
    const filas = [{ a: 1 }, { a: 2 }];
    expect(filasEnteras(filas, "x")).toBe(filas);
    expect(filasEnteras([], "x")).toEqual([]);
    expect(() => filasEnteras(conHuecos({ a: 1 }), "niveles")).toThrow(ResultadoRotoBd);
    expect(() => filasEnteras(conHuecos({ a: 1 }), "niveles")).toThrow("resultado roto de la BD: niveles");
  });

  it("filaUnica: la única fila; sin ella, con más o con huecos, ResultadoRotoBd", () => {
    expect(filaUnica([{ ok: true }], "x")).toEqual({ ok: true });
    for (const filas of [[], [{ ok: true }, { ok: false }], conHuecos({ ok: true })]) {
      expect(() => filaUnica(filas, "contexto")).toThrow(ResultadoRotoBd);
    }
  });

  it("es transitorio: 503, no un fallo de programación", () => {
    expect(esErrorTransitorioBd(new ResultadoRotoBd("x"))).toBe(true);
    expect(esErrorTransitorioBd(new TypeError("Cannot read properties of undefined (reading 'elegida_ok')"))).toBe(false);
  });

  it("conBdNoDisponible: lo transitorio, 503 con Retry-After y sin caché; lo demás se relanza", async () => {
    const ruta = conBdNoDisponible("bd_no_disponible", async (e: unknown) => {
      if (e) throw e;
      return new Response("ok");
    });
    expect(await (await ruta(null)).text()).toBe("ok");
    for (const e of [errorBd("57014"), new ResultadoRotoBd("x")]) {
      const r = await ruta(e);
      expect(r.status).toBe(503);
      expect(r.headers.get("retry-after")).toBe(String(REINTENTAR_TRAS_S));
      expect(r.headers.get("cache-control")).toBe("no-store");
      expect(await r.json()).toEqual({ error: "bd_no_disponible" });
    }
    await expect(ruta(new TypeError("x"))).rejects.toThrow(TypeError);
  });
});
