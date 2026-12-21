// La versión de los territorios entra en las URLs de geometría (`gv=`) para que una
// edición en /admin/territorios no se quede oculta tras la caché HTTP de una hora.
//
// Y entra SIEMPRE que el servidor de versión conteste (fase 5, P13): lo que se pide antes de que
// llegue la espera, para que la URL sea la misma en la primera carga y en la recarga (sin eso, el
// navegador volvía a bajar la geometría en vez de sacarla de su caché). La última versión se
// recuerda en el navegador y el módulo nace con ella: en la recarga nadie espera.

import { act, render, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { VERSION_FORMA_API } from "@/lib/core/versionForma";
import { consultaGeomMundo, consultaGeomNivel, consultaUbicaciones } from "@/lib/query/territorio/nivelServido";
import { pedirJSON } from "@/lib/query/territorio/red";
import {
  CLAVE_VERSION_GEO,
  TOPE_ESPERA_VERSION_MS,
  adoptarVersionGeo,
  arrancarVersionGeo,
  pedirConVersionGeo,
  recargarVersionGeo,
  reiniciarVersionGeo,
  useVersionGeo,
  versionGeoActual,
} from "@/lib/query/versionGeo";

const F = VERSION_FORMA_API;
const VERSION = "/api/territorios/version";

/**
 * Un servidor de mentira: `/api/territorios/version` contesta cuando el test lo dice (cada petición,
 * una entrada de `version`); lo demás, al momento, con una respuesta vacía. Anota lo pedido, en orden.
 */
function servidor() {
  const pedidas: string[] = [];
  const version: Array<{ contestar: (v: number) => void; fallar: (status: number) => void; cortar: () => void }> = [];
  vi.stubGlobal(
    "fetch",
    vi.fn((entrada: RequestInfo | URL) => {
      const url = String(entrada);
      pedidas.push(url);
      if (url !== VERSION) {
        return Promise.resolve(new Response(JSON.stringify({ type: "FeatureCollection", features: [], ubicaciones: [], niveles: [] }), { status: 200 }));
      }
      return new Promise<Response>((res, rej) => {
        version.push({
          contestar: (v) => res(new Response(JSON.stringify({ version: v }), { status: 200 })),
          fallar: (status) => res(new Response("{}", { status })),
          cortar: () => rej(new TypeError("sin red")),
        });
      });
    }),
  );
  return { pedidas, version };
}

/** Deja correr lo que ya puede correr (microtareas y una vuelta del bucle), sin relojes. */
const unaVuelta = () => new Promise<void>((r) => setTimeout(r, 0));

beforeEach(() => {
  reiniciarVersionGeo();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  reiniciarVersionGeo();
});

describe("versionGeo", () => {
  it("sin versión de territorios conocida, la URL no cambia; la primera versión se adopta sin invalidar", () => {
    const s = servidor();
    void pedirConVersionGeo("/api/geom?nivel=ccaa");
    expect(adoptarVersionGeo(5)).toBe(false);
    void pedirConVersionGeo("/api/geom?nivel=ccaa");
    void pedirConVersionGeo("/api/ubicaciones");
    expect(s.pedidas).toEqual(["/api/geom?nivel=ccaa", `/api/geom?nivel=ccaa&gv=${5 + F}`, `/api/ubicaciones?gv=${5 + F}`]);
  });

  it("una versión nueva invalida; la misma no", () => {
    const s = servidor();
    expect(adoptarVersionGeo(5)).toBe(false);
    expect(adoptarVersionGeo(5)).toBe(false);
    expect(adoptarVersionGeo(6)).toBe(true);
    void pedirConVersionGeo("/api/hierarchy");
    expect(s.pedidas).toEqual([`/api/hierarchy?gv=${6 + F}`]);
  });

  it("la versión de forma entra en `gv=` (fase 7, R12): un entero ≥ 1 sumado a la de los territorios", () => {
    const s = servidor();
    expect(Number.isInteger(F) && F >= 1).toBe(true);
    adoptarVersionGeo(6);
    void pedirConVersionGeo("/api/geom?nivel=0");
    const gv = Number(new URL(s.pedidas[0], "http://x").searchParams.get("gv"));
    expect(gv).toBe(6 + F);
  });
});

describe("la primera versión de la carga (fase 5, P13)", () => {
  it("lo que se pide antes de que llegue la versión la espera y sale con `gv=`", async () => {
    const s = servidor();
    arrancarVersionGeo();
    arrancarVersionGeo(); // una sola petición por carga
    // Las maneras de pedir del punto único: a secas, `pedirJSON`, el mundo y un nivel bajo un ámbito.
    const suelta = pedirConVersionGeo("/api/geom/efectiva?ubicacion=id:1");
    const ubicaciones = pedirJSON("/api/ubicaciones?nivel=-1");
    const mundo = consultaGeomMundo(0, { fuente: null, asOf: null }).queryFn();
    const nivel = consultaGeomNivel("1", { nivel: "0", codigo: "id:7" }, { fuente: null, asOf: null }).queryFn({ client: new QueryClient() });
    await unaVuelta();
    expect(s.pedidas).toEqual([VERSION]);

    s.version[0].contestar(7);
    await Promise.all([suelta, ubicaciones, mundo, nivel]);
    expect(s.pedidas.slice(1).sort()).toEqual([
      `/api/geom/efectiva?ubicacion=id:1&gv=${7 + F}`,
      `/api/geom?ambito=id%3A7&nivel=1&gv=${7 + F}`,
      `/api/geom?nivel=0&gv=${7 + F}`,
      `/api/ubicaciones?nivel=-1&gv=${7 + F}`,
    ]);
    expect(s.pedidas.filter((u) => u === VERSION)).toHaveLength(1);
  });

  it("si no hay nada que esperar, se pide en el acto (sin ceder el turno): ya llegó, o nadie la vigila", async () => {
    const s = servidor();
    // Nadie la vigila: ni se espera ni se pide la versión, y la URL va sin `gv=`.
    void pedirConVersionGeo("/api/geom?nivel=0");
    expect(s.pedidas).toEqual(["/api/geom?nivel=0"]);
    // Ya llegó.
    arrancarVersionGeo();
    s.version[0].contestar(7);
    await waitFor(() => expect(versionGeoActual()).toBe(7));
    s.pedidas.length = 0;
    void pedirConVersionGeo("/api/geom?nivel=0");
    void pedirJSON("/api/ubicaciones");
    expect(s.pedidas).toEqual([`/api/geom?nivel=0&gv=${7 + F}`, `/api/ubicaciones?gv=${7 + F}`]);
  });

  it("si el servidor de versión falla (un 5xx, un 4xx, la red), lo que esperaba sale sin `gv=`", async () => {
    for (const fallo of [503, 404, "red"] as const) {
      reiniciarVersionGeo();
      const s = servidor();
      arrancarVersionGeo();
      const pedida = pedirConVersionGeo("/api/geom?nivel=0");
      await unaVuelta();
      expect(s.pedidas).toEqual([VERSION]);
      if (fallo === "red") s.version[0].cortar();
      else s.version[0].fallar(fallo);
      await pedida;
      expect(s.pedidas).toEqual([VERSION, "/api/geom?nivel=0"]);
      expect(versionGeoActual()).toBe(0);
      // Y lo siguiente tampoco espera.
      void pedirConVersionGeo("/api/ubicaciones");
      expect(s.pedidas.at(-1)).toBe("/api/ubicaciones");
    }
  });

  it("si calla, se deja de esperar al tope y no se cuelga; la versión que llegue después se adopta", async () => {
    vi.useFakeTimers();
    const s = servidor();
    arrancarVersionGeo();
    // El tope cuenta desde la primera que espera, no desde el arranque.
    await vi.advanceTimersByTimeAsync(TOPE_ESPERA_VERSION_MS * 3);
    const pedida = pedirConVersionGeo("/api/geom?nivel=0");
    await vi.advanceTimersByTimeAsync(TOPE_ESPERA_VERSION_MS - 1);
    expect(s.pedidas).toEqual([VERSION]);
    await vi.advanceTimersByTimeAsync(1);
    await pedida;
    expect(s.pedidas).toEqual([VERSION, "/api/geom?nivel=0"]);
    // Vencido el tope, nadie más espera…
    void pedirConVersionGeo("/api/ubicaciones");
    expect(s.pedidas.at(-1)).toBe("/api/ubicaciones");
    // …y la versión, cuando llega, vale para lo siguiente.
    vi.useRealTimers();
    s.version[0].contestar(7);
    await waitFor(() => expect(versionGeoActual()).toBe(7));
    void pedirConVersionGeo("/api/ubicaciones");
    expect(s.pedidas.at(-1)).toBe(`/api/ubicaciones?gv=${7 + F}`);
    expect(s.pedidas.filter((u) => u === VERSION)).toHaveLength(1);
  });

  it("una versión 0 (sin cambios de territorios) es «sin versión»: no se espera más y no hay `gv=`", async () => {
    const s = servidor();
    arrancarVersionGeo();
    const pedida = pedirConVersionGeo("/api/geom?nivel=0");
    s.version[0].contestar(0);
    await pedida;
    void pedirConVersionGeo("/api/ubicaciones");
    expect(s.pedidas).toEqual([VERSION, "/api/geom?nivel=0", "/api/ubicaciones"]);
  });
});

describe("la versión recordada en el navegador (fase 5, P13)", () => {
  const recordada = () => localStorage.getItem(CLAVE_VERSION_GEO);

  it("el módulo nace de lo recordado: con la versión en camino nadie espera y la URL lleva su `gv=`", async () => {
    localStorage.setItem(CLAVE_VERSION_GEO, "8");
    // El módulo de verdad, recién cargado: lee lo recordado al nacer.
    vi.resetModules();
    const nuevo = await import("@/lib/query/versionGeo");
    expect(nuevo.versionGeoActual()).toBe(8);
    const s = servidor();
    nuevo.arrancarVersionGeo();
    void nuevo.pedirConVersionGeo("/api/geom?nivel=0");
    // En el acto: sin ceder el turno y sin que la versión haya contestado.
    expect(s.pedidas).toEqual([VERSION, `/api/geom?nivel=0&gv=${8 + F}`]);
    nuevo.reiniciarVersionGeo();

    // Y lo mismo por los caminos de pedir de la app, tras una «recarga» del módulo de este fichero.
    localStorage.setItem(CLAVE_VERSION_GEO, "8");
    recargarVersionGeo();
    s.pedidas.length = 0;
    arrancarVersionGeo();
    void pedirJSON("/api/ubicaciones?nivel=-1");
    void consultaGeomMundo(0, { fuente: null, asOf: null }).queryFn();
    expect(s.pedidas).toEqual([VERSION, `/api/ubicaciones?nivel=-1&gv=${8 + F}`, `/api/geom?nivel=0&gv=${8 + F}`]);
  });

  it("cada versión que llega del servidor se recuerda; una 0 (sin versión) borra la recordada", async () => {
    const s = servidor();
    expect(recordada()).toBeNull();
    arrancarVersionGeo();
    s.version[0].contestar(7);
    await waitFor(() => expect(versionGeoActual()).toBe(7));
    expect(recordada()).toBe("7");
    // La carga siguiente nace con ella.
    recargarVersionGeo();
    expect(versionGeoActual()).toBe(7);
    // Lo que adopta la vigilancia también.
    expect(adoptarVersionGeo(9)).toBe(true);
    expect(recordada()).toBe("9");
    adoptarVersionGeo(0);
    expect(recordada()).toBeNull();
  });

  it("lo recordado que no es un entero positivo es como nada: se espera a la versión", async () => {
    for (const crudo of ["", "0", "-3", "1.5", "7 ", "1e3", "abc", "null", "99999999999999999999"]) {
      localStorage.setItem(CLAVE_VERSION_GEO, crudo);
      recargarVersionGeo();
      expect(versionGeoActual(), `«${crudo}»`).toBe(0);
    }
    const s = servidor();
    arrancarVersionGeo();
    const pedida = pedirConVersionGeo("/api/geom?nivel=0");
    await unaVuelta();
    expect(s.pedidas).toEqual([VERSION]);
    s.version[0].contestar(7);
    await pedida;
    expect(s.pedidas).toEqual([VERSION, `/api/geom?nivel=0&gv=${7 + F}`]);
    expect(recordada()).toBe("7");
  });

  it("con el almacenamiento apagado (lanza al tocarlo) no rompe: espera a la versión y la guarda en memoria", async () => {
    const lanza = () => {
      throw new DOMException("apagado", "SecurityError");
    };
    const espias = (["getItem", "setItem", "removeItem"] as const).map((m) => vi.spyOn(Storage.prototype, m).mockImplementation(lanza));
    try {
      expect(() => recargarVersionGeo()).not.toThrow();
      expect(versionGeoActual()).toBe(0);
      const s = servidor();
      arrancarVersionGeo();
      const pedida = pedirConVersionGeo("/api/geom?nivel=0");
      await unaVuelta();
      expect(s.pedidas).toEqual([VERSION]);
      s.version[0].contestar(7);
      await pedida;
      expect(s.pedidas).toEqual([VERSION, `/api/geom?nivel=0&gv=${7 + F}`]);
      expect(() => adoptarVersionGeo(8)).not.toThrow();
      expect(versionGeoActual()).toBe(8);
      expect(() => reiniciarVersionGeo()).not.toThrow();
      expect(espias.every((e) => e.mock.calls.length > 0)).toBe(true);
    } finally {
      for (const e of espias) e.mockRestore();
    }
    expect(recordada()).toBeNull();
  });
});

describe("la vigilancia (`useVersionGeo`)", () => {
  let qc: QueryClient;

  /** El shell con la vigilancia y un hijo que pide territorio al montarse (su efecto corre ANTES que el del shell). */
  function montar() {
    const Hijo = () => {
      useQuery(consultaUbicaciones(null, null, "es"));
      return null;
    };
    const Shell = () => {
      useVersionGeo();
      return createElement(Hijo);
    };
    return render(createElement(QueryClientProvider, { client: qc }, createElement(Shell)));
  }

  /** Vuelve a consultar la versión (como al volver a la pestaña) y la contesta con `v`. */
  async function reconsultar(s: ReturnType<typeof servidor>, v: number) {
    const n = s.version.length;
    let vuelta!: Promise<void>;
    act(() => {
      vuelta = qc.refetchQueries({ queryKey: ["territorios-version"] });
    });
    await waitFor(() => expect(s.version).toHaveLength(n + 1));
    await act(async () => {
      s.version[n].contestar(v);
      await vuelta;
    });
  }

  const invalidada = (clave: readonly unknown[]) => qc.getQueryState(clave)?.isInvalidated;

  beforeEach(() => {
    qc = new QueryClient({ defaultOptions: { queries: { retryDelay: 1 } } });
  });

  afterEach(() => {
    qc.clear();
  });

  it("pide la versión una vez y antes que nadie: lo que piden sus hijos al montarse lleva `gv=`", async () => {
    const s = servidor();
    montar();
    await unaVuelta();
    // El hijo ya ha lanzado su consulta, pero su petición espera a la versión.
    expect(s.pedidas).toEqual([VERSION]);
    await act(async () => s.version[0].contestar(5));
    await waitFor(() => expect(s.pedidas).toEqual([VERSION, `/api/ubicaciones?gv=${5 + F}`]));
    expect(versionGeoActual()).toBe(5);
    await waitFor(() => expect(qc.getQueryData(["territorios-version"])).toBe(5));
    // La consulta de la vigilancia ha tomado la petición de arranque: no hay una segunda.
    expect(s.version).toHaveLength(1);
    // La primera versión solo se adopta: nada se invalida.
    expect(invalidada(consultaUbicaciones(null, null, "es").queryKey)).toBe(false);
  });

  it("una versión distinta después invalida las consultas de territorio, y solo esas; la misma, nada", async () => {
    const s = servidor();
    montar();
    await act(async () => s.version[0].contestar(5));
    await waitFor(() => expect(qc.getQueryData(["territorios-version"])).toBe(5));
    qc.setQueryData(["geom", "x"], 1);
    qc.setQueryData(["ubicaciones", "x"], 1);
    qc.setQueryData(["otra"], 1);

    await reconsultar(s, 5);
    expect([invalidada(["geom", "x"]), invalidada(["ubicaciones", "x"]), invalidada(["otra"])]).toEqual([false, false, false]);

    await reconsultar(s, 6);
    await waitFor(() => expect(invalidada(["geom", "x"])).toBe(true));
    expect([invalidada(["ubicaciones", "x"]), invalidada(["otra"])]).toEqual([true, false]);
    expect(versionGeoActual()).toBe(6);
    // La consulta del hijo (activa) se vuelve a pedir con la URL nueva.
    await waitFor(() => expect(s.pedidas).toContain(`/api/ubicaciones?gv=${6 + F}`));
  });

  it("recordada y distinta de la del servidor: lo pedido con la `gv=` vieja se invalida y se vuelve a pedir", async () => {
    localStorage.setItem(CLAVE_VERSION_GEO, "5");
    recargarVersionGeo();
    const s = servidor();
    montar();
    await unaVuelta();
    // El hijo no espera: sale con la recordada mientras la versión sigue en camino.
    expect(s.pedidas).toEqual([VERSION, `/api/ubicaciones?gv=${5 + F}`]);
    qc.setQueryData(["geom", "x"], 1);
    qc.setQueryData(["otra"], 1);

    await act(async () => s.version[0].contestar(6));
    await waitFor(() => expect(s.pedidas).toContain(`/api/ubicaciones?gv=${6 + F}`));
    expect([invalidada(["geom", "x"]), invalidada(["otra"])]).toEqual([true, false]);
    expect(versionGeoActual()).toBe(6);
    expect(localStorage.getItem(CLAVE_VERSION_GEO)).toBe("6");
    expect(s.version).toHaveLength(1);
  });

  it("recordada e igual a la del servidor: nadie espera, nada se invalida y nada se pide dos veces", async () => {
    localStorage.setItem(CLAVE_VERSION_GEO, "5");
    recargarVersionGeo();
    const s = servidor();
    montar();
    await unaVuelta();
    expect(s.pedidas).toEqual([VERSION, `/api/ubicaciones?gv=${5 + F}`]);
    await act(async () => s.version[0].contestar(5));
    await waitFor(() => expect(qc.getQueryData(["territorios-version"])).toBe(5));
    await unaVuelta();
    expect(invalidada(consultaUbicaciones(null, null, "es").queryKey)).toBe(false);
    expect(s.pedidas).toEqual([VERSION, `/api/ubicaciones?gv=${5 + F}`]);
  });

  it("recordada y el servidor de versión caído: lo recordado sigue valiendo y no se borra", async () => {
    localStorage.setItem(CLAVE_VERSION_GEO, "5");
    recargarVersionGeo();
    const s = servidor();
    montar();
    await unaVuelta();
    await act(async () => s.version[0].fallar(404));
    await unaVuelta();
    void pedirConVersionGeo("/api/geom?nivel=0");
    expect(s.pedidas).toEqual([VERSION, `/api/ubicaciones?gv=${5 + F}`, `/api/geom?nivel=0&gv=${5 + F}`]);
    expect(localStorage.getItem(CLAVE_VERSION_GEO)).toBe("5");
  });

  it("un 5xx pasajero se reintenta: lo que esperaba sale sin `gv=`; lo de después, con ella y sin invalidar", async () => {
    const s = servidor();
    montar();
    await unaVuelta();
    await act(async () => s.version[0].fallar(503));
    await waitFor(() => expect(s.pedidas).toContain("/api/ubicaciones"));
    await waitFor(() => expect(s.version).toHaveLength(2));
    await act(async () => s.version[1].contestar(5));
    await waitFor(() => expect(versionGeoActual()).toBe(5));
    void pedirConVersionGeo("/api/geom?nivel=0");
    expect(s.pedidas.at(-1)).toBe(`/api/geom?nivel=0&gv=${5 + F}`);
    expect(invalidada(consultaUbicaciones(null, null, "es").queryKey)).toBe(false);
  });
});
