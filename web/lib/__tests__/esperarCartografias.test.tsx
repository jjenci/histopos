// Sin la lista de cartografías con fecha el mapa no arranca (fase 4, D9): si el script de arranque falló
// (o llegó uno de la caché sin la lista), `EsperarCartografias` pide `?meta=1` —una sola vez, aunque la app
// la pida a la vez— y suspende hasta tenerla; con la lista, no hace nada; con `?meta=1` caído también, lo
// vuelve a pedir con una espera creciente y monta cuando contesta; si contesta sin la lista, monta sin ella.
import { act, render, screen } from "@testing-library/react";
import { Suspense } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fixture from "./fixtures/metaDato.json";
import { metaDatoDe, registrarMetaDato, type MetaDato } from "@/lib/core/metaDato";
import { registrarCartografias, tieneFecha, vaciarCartografias, type CartografiaConFecha } from "@/lib/core/cartografias";
import { EsperarCartografias } from "@/lib/query/EsperarCartografias";
import { olvidarRespuestaDeArranque, pedirMetaDatoSiFalta, URL_META } from "@/lib/query/metaDatoCliente";

const FOTO = (fixture as { cartografias: CartografiaConFecha[] }).cartografias;

beforeEach(() => olvidarRespuestaDeArranque());

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  registrarMetaDato(metaDatoDe(fixture) as MetaDato);
  registrarCartografias(FOTO);
});

function Hijo() {
  // Lo que lee el mapa al montar: si la cartografía tiene fecha.
  return <p>{tieneFecha("openhistoricalmap") ? "con fecha" : "sin fecha"}</p>;
}

const montar = () =>
  render(
    <Suspense fallback={<p>esperando</p>}>
      <EsperarCartografias>
        <Hijo />
      </EsperarCartografias>
    </Suspense>,
  );

describe("EsperarCartografias", () => {
  it("con la lista del arranque no espera ni pide nada", () => {
    const pedir = vi.fn();
    vi.stubGlobal("fetch", pedir);
    montar();
    expect(screen.getByText("con fecha")).toBeTruthy();
    expect(pedir).not.toHaveBeenCalled();
  });

  it("sin la lista, pide `?meta=1` una sola vez (también si la app lo pide a la vez) y monta con ella", async () => {
    vaciarCartografias();
    let soltar: (r: Response) => void = () => {};
    const pedir = vi.fn(() => new Promise<Response>((r) => (soltar = r)));
    vi.stubGlobal("fetch", pedir);
    montar();
    expect(screen.getByText("esperando")).toBeTruthy();
    void pedirMetaDatoSiFalta();
    expect(pedir).toHaveBeenCalledTimes(1);
    expect(pedir).toHaveBeenCalledWith(URL_META);
    await act(async () => {
      soltar(new Response(JSON.stringify(fixture)));
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(await screen.findByText("con fecha")).toBeTruthy();
    expect(pedir).toHaveBeenCalledTimes(1);
  });

  it("con `?meta=js` y `?meta=1` en 503 un rato, sigue esperando (sin pintar como si fuera de hoy) y monta con la lista cuando contestan", async () => {
    vi.useFakeTimers();
    vaciarCartografias();
    const pedir = vi.fn(() => Promise.resolve(new Response('{"error":"meta_no_disponible"}', { status: 503 })));
    vi.stubGlobal("fetch", pedir);
    montar();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(7_500); // intentos a los 0, 1, 3 y 7 s
    });
    expect(pedir).toHaveBeenCalledTimes(4);
    expect(screen.getByText("esperando")).toBeTruthy();
    expect(screen.queryByText("sin fecha")).toBeNull();
    pedir.mockImplementation(() => Promise.resolve(new Response(JSON.stringify(fixture))));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(8_000); // el siguiente, a los 15 s
    });
    expect(pedir).toHaveBeenCalledTimes(5);
    expect(screen.getByText("con fecha")).toBeTruthy();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(pedir).toHaveBeenCalledTimes(5);
  });

  it("si `?meta=1` contesta bien pero sin la lista, monta sin ella con una sola petición", async () => {
    vaciarCartografias();
    const { cartografias: _sinLista, ...sinLista } = fixture as { cartografias: unknown };
    const pedir = vi.fn(() => Promise.resolve(new Response(JSON.stringify(sinLista))));
    vi.stubGlobal("fetch", pedir);
    montar();
    expect(await screen.findByText("sin fecha")).toBeTruthy();
    await act(async () => {
      await new Promise((r) => setTimeout(r, 100));
    });
    expect(pedir).toHaveBeenCalledTimes(1);
  });
});
