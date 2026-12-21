// La jerarquía sin esperas encadenadas (fase 3, C9c). En C9b la raíz se pedía al saberla (la traía la
// respuesta del mundo) y la jerarquía esperaba a la raíz: dos peticiones en fila antes de pintar la
// portada, que tardaba más que con `/api/hierarchy`. Ahora la raíz y sus dos primeros niveles llegan
// DENTRO de la respuesta del mundo (`/api/ubicaciones?…&propios=2`) y van a la caché con la clave de
// sus consultas: la jerarquía entera sale de las peticiones que van a la vez al montar, y ninguna
// espera a otra. Si vuelve la cascada (una segunda ronda), estos tests fallan.

import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAppStore } from "@/lib/store";
import { useHierarchy } from "@/lib/query/useHierarchy";
import { consultaUbicaciones, consultaUbicacionesDeNivel } from "@/lib/query/territorio/nivelServido";
import type { RespuestaUbicaciones } from "@/lib/territorios/ubicaciones";
import { UBICACIONES_GRABADAS } from "./_jerarquia";

const ESP = UBICACIONES_GRABADAS.raiz.ambito!.clave;

/** El mundo de la jerarquía con la raíz y sus dos primeros niveles dentro (como lo sirve `propios=2`). */
function mundoConRespuestas(): RespuestaUbicaciones {
  const m = UBICACIONES_GRABADAS.mundo;
  return {
    ...m,
    ambitosPropios: (m.ambitosPropios ?? []).map((a) =>
      a.respuestas ? a : { ...a, respuestas: { ambito: UBICACIONES_GRABADAS.raiz, porNivel: { "2": UBICACIONES_GRABADAS.segundo } } },
    ),
  };
}
/** El mismo mundo como lo serviría un servidor sin ellas (`propios=0`). */
function mundoSinRespuestas(): RespuestaUbicaciones {
  const m = mundoConRespuestas();
  return { ...m, ambitosPropios: m.ambitosPropios!.map(({ clave, cartografia }) => ({ clave, cartografia })) };
}

/** Lo que sirve el doble a cada URL de la jerarquía (`null` = no la sabe). */
function respuesta(url: string, mundo: RespuestaUbicaciones): unknown {
  const u = new URL(url, "http://x");
  if (u.pathname !== "/api/ubicaciones") return null;
  const ambito = u.searchParams.get("ambito");
  const nivel = u.searchParams.get("nivel");
  if (!ambito && nivel === "0") return mundo;
  if (!ambito && nivel === "-1") return UBICACIONES_GRABADAS.encima;
  if (ambito === ESP && !nivel) return UBICACIONES_GRABADAS.raiz;
  if (ambito === ESP && nivel === "2") return UBICACIONES_GRABADAS.segundo;
  return null;
}

let qc: QueryClient;
let pedidas: string[];
/** Las respuestas retenidas: la red no contesta hasta que el test la suelta. */
let retenidas: Array<() => void>;
const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;

function doblarRed(mundo: RespuestaUbicaciones) {
  vi.stubGlobal("fetch", vi.fn((url: string) => {
    const u = new URL(url, "http://x");
    u.searchParams.delete("gv");
    pedidas.push(decodeURIComponent(`${u.pathname}${u.search}`));
    const cuerpo = respuesta(url, mundo);
    return new Promise<Response>((ok) =>
      retenidas.push(() => ok(cuerpo ? new Response(JSON.stringify(cuerpo)) : new Response("{}", { status: 404 }))),
    );
  }));
}
/** Suelta las retenidas hasta ahora (una ronda). */
const soltar = () => act(() => retenidas.splice(0).forEach((r) => r()));

beforeEach(() => {
  pedidas = [];
  retenidas = [];
  qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  useAppStore.setState({ reasignaciones: [], virtuales: [], anioVigente: null, fuenteFronteras: null, nivel: "pais", drillPath: [] });
});
afterEach(() => {
  qc.clear();
  vi.unstubAllGlobals();
});

/** La jerarquía montada con la red doblada: la primera ronda pedida, soltada, y lo que se pidió después. */
async function montarYSoltar(mundo: RespuestaUbicaciones) {
  doblarRed(mundo);
  const r = renderHook(() => useHierarchy(), { wrapper });
  await waitFor(() => expect(retenidas.length).toBeGreaterThan(0));
  const primera = [...pedidas].sort();
  soltar();
  return { ...r, primera };
}

describe("la jerarquía sin esperas encadenadas (C9c)", () => {
  it("la portada: el mundo con la raíz dentro y las subregiones, a la vez; la jerarquía entera sin otra ronda", async () => {
    const { result, primera } = await montarYSoltar(mundoConRespuestas());
    expect(primera).toEqual(["/api/ubicaciones?nivel=-1", "/api/ubicaciones?nivel=0&campos=padre&propios=2"]);
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    // Entera: la raíz, su escalera y las aristas de sus dos primeros niveles.
    const h = result.current.hierarchy;
    expect(h.raiz?.codigo).toBe(ESP);
    expect(h.childrenOf(ESP, h.raiz!.nivel).length).toBeGreaterThan(0);
    expect(h.unidadesDe("provincia").length).toBeGreaterThan(0);
    expect(result.current.clavesNivel?.has("provincia")).toBe(true);
    // Y nada más: ni `?ambito=<raíz>` ni su segundo nivel (ya en la caché, con su clave).
    expect([...pedidas].sort()).toEqual(primera);
    expect(retenidas).toEqual([]);
    expect(qc.getQueryData(consultaUbicaciones(ESP, null, "es").queryKey)).toEqual(UBICACIONES_GRABADAS.raiz);
    expect(qc.getQueryData(consultaUbicacionesDeNivel(ESP, 2, null).queryKey)).toEqual(UBICACIONES_GRABADAS.segundo);
  });

  it("un enlace a las provincias (`n=provincia`): sus claves se confirman con la primera ronda", async () => {
    useAppStore.setState({ nivel: "provincia" });
    const { result, primera } = await montarYSoltar(mundoConRespuestas());
    await waitFor(() => expect(result.current.clavesNivel?.has("provincia")).toBe(true));
    expect(result.current.hierarchy.level("provincia")?.labelPlur).toBe("Provincias");
    expect([...pedidas].sort()).toEqual(primera);
  });

  it("un servidor que no las trae: la raíz y su segundo nivel se piden después, como en C9b (la cascada que se quitó)", async () => {
    const { result, primera } = await montarYSoltar(mundoSinRespuestas());
    await waitFor(() => expect(retenidas.length).toBe(2));
    expect(pedidas.filter((p) => !primera.includes(p)).sort()).toEqual([
      `/api/ubicaciones?ambito=${ESP}`,
      `/api/ubicaciones?ambito=${ESP}&nivel=2`,
    ]);
    expect(result.current.isLoading).toBe(true);
    soltar();
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.hierarchy.unidadesDe("provincia").length).toBeGreaterThan(0);
  });
});
