// El segundo intento de los metadatos del dato en el navegador (`lib/query/metaDatoCliente.ts`):
// si el script de arranque no los dejó, la app los pide a `?meta=1` al montar.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fixture from "./fixtures/metaDato.json";
import { metaDatoDe, metaDatoRegistrado, reglasEnBd, registrarMetaDato, vaciarMetaDato, type MetaDato } from "@/lib/core/metaDato";
import {
  URL_META,
  bloqueDeArranqueRespondido,
  esperaAntesDelIntento,
  esperarCartografias,
  olvidarRespuestaDeArranque,
  pedirMetaDatoSiFalta,
} from "@/lib/query/metaDatoCliente";
import { cartografiasRegistradas, registrarCartografias, tieneFecha, vaciarCartografias, type CartografiaConFecha } from "@/lib/core/cartografias";

const FIXTURE = metaDatoDe(fixture) as MetaDato;
const respuesta = (cuerpo: unknown, status = 200) =>
  Promise.resolve(new Response(JSON.stringify(cuerpo), { status, headers: { "Content-Type": "application/json" } }));

beforeEach(() => olvidarRespuestaDeArranque());

afterEach(() => {
  registrarMetaDato(FIXTURE);
  registrarCartografias((fixture as { cartografias: CartografiaConFecha[] }).cartografias);
});

describe("pedirMetaDatoSiFalta", () => {
  it("con el bloque ya registrado no pide nada", async () => {
    const pedir = vi.fn<typeof fetch>();
    expect(await pedirMetaDatoSiFalta(pedir)).toBe(true);
    expect(pedir).not.toHaveBeenCalled();
  });

  it("sin bloque, lo pide a `?meta=1` y lo registra", async () => {
    vaciarMetaDato();
    const pedir = vi.fn<typeof fetch>(() => respuesta(fixture));
    expect(await pedirMetaDatoSiFalta(pedir)).toBe(true);
    expect(pedir).toHaveBeenCalledWith(URL_META);
    expect(URL_META).toBe("/api/indicadores?meta=1");
    expect(reglasEnBd()).toBe(true);
  });

  it("con el bloque pero sin la lista de cartografías (un script de antes de D9 en la caché), también lo pide", async () => {
    vaciarCartografias();
    const pedir = vi.fn<typeof fetch>(() => respuesta(fixture));
    expect(await pedirMetaDatoSiFalta(pedir)).toBe(true);
    expect(pedir).toHaveBeenCalledWith(URL_META);
    expect(cartografiasRegistradas()).toBe(true);
    expect(tieneFecha("cliopatria")).toBe(true);
  });

  it("un 503, un cuerpo sin forma o la red caída dejan el registro vacío, sin lanzar", async () => {
    for (const pedir of [
      vi.fn<typeof fetch>(() => respuesta({ error: "meta_no_disponible" }, 503)),
      vi.fn<typeof fetch>(() => respuesta({ nada: 1 })),
      vi.fn<typeof fetch>(() => Promise.reject(new TypeError("Failed to fetch"))),
    ]) {
      vaciarMetaDato();
      expect(await pedirMetaDatoSiFalta(pedir)).toBe(false);
      expect(metaDatoRegistrado()).toBe(false);
    }
  });
});

// El bloque sin la lista: lo que contesta un servidor cuya BD no tiene las tablas de cartografía.
const { cartografias: _sinLista, ...SIN_LISTA } = fixture as { cartografias: unknown };
const fallo = () => respuesta({ error: "meta_no_disponible" }, 503);

describe("esperarCartografias (el mapa espera a la lista: fase 4, D9)", () => {
  it("la espera crece: nada antes del primer intento, luego 1, 2, 4, 8 s y después cada 10 s", () => {
    expect([1, 2, 3, 4, 5, 6, 7, 50].map(esperaAntesDelIntento)).toEqual([0, 1000, 2000, 4000, 8000, 10_000, 10_000, 10_000]);
  });

  it("con `?meta=js` y `?meta=1` fallando, vuelve a pedir con la espera creciente hasta que contesta", async () => {
    vaciarCartografias();
    vaciarMetaDato();
    const pedir = vi.fn<typeof fetch>();
    for (let i = 0; i < 6; i++) pedir.mockImplementationOnce(i % 2 ? fallo : () => Promise.reject(new TypeError("Failed to fetch")));
    pedir.mockImplementation(() => respuesta(fixture));
    const esperas: number[] = [];
    await esperarCartografias(pedir, async (ms) => void esperas.push(ms));
    expect(pedir).toHaveBeenCalledTimes(7);
    expect(pedir.mock.calls.every(([u]) => u === URL_META)).toBe(true);
    expect(esperas).toEqual([1000, 2000, 4000, 8000, 10_000, 10_000]);
    expect(cartografiasRegistradas()).toBe(true);
    expect(tieneFecha("openhistoricalmap")).toBe(true);
    expect(bloqueDeArranqueRespondido()).toBe(true);
  });

  it("una respuesta buena sin la lista acaba la espera: una petición y ninguna más, ni ahora ni después", async () => {
    vaciarCartografias();
    vaciarMetaDato();
    const pedir = vi.fn<typeof fetch>(() => respuesta(SIN_LISTA));
    const esperar = vi.fn(async () => {
      throw new Error("no debía volver a pedir");
    });
    await esperarCartografias(pedir, esperar);
    expect(pedir).toHaveBeenCalledTimes(1);
    expect(esperar).not.toHaveBeenCalled();
    expect(cartografiasRegistradas()).toBe(false);
    expect(bloqueDeArranqueRespondido()).toBe(true);
    await esperarCartografias(pedir, esperar);
    expect(pedir).toHaveBeenCalledTimes(1);
  });

  it("con la lista no pide nada; dos esperas a la vez son una sola", async () => {
    const pedir = vi.fn<typeof fetch>();
    await esperarCartografias(pedir);
    expect(pedir).not.toHaveBeenCalled();
    vaciarCartografias();
    let soltar: (r: Response) => void = () => {};
    pedir.mockImplementation(() => new Promise<Response>((r) => (soltar = r)));
    const a = esperarCartografias(pedir);
    const b = esperarCartografias(pedir);
    expect(a).toBe(b);
    soltar(new Response(JSON.stringify(fixture)));
    await a;
    expect(pedir).toHaveBeenCalledTimes(1);
  });
});
