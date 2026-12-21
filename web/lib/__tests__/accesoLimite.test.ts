// @vitest-environment node
//
// El freno de fuerza bruta de `POST /api/acceso`. Tres fallos que tenía:
//   1. 50 claves falsas desde cualquier sitio llenaban el contador GLOBAL, y como se
//      miraba antes que la clave, el operador con la buena recibía 429 durante 15 min.
//   2. La comprobación iba antes de una espera de 250 ms y el fallo se apuntaba después:
//      N peticiones simultáneas pasaban todas antes de que contara la primera.
//   3. La IP era el PRIMER salto de `X-Forwarded-For`, que escribe el cliente.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { ipDeCliente } from "@/lib/acceso";

const TOKEN = "clave-buena-de-prueba-con-longitud";

async function cargar() {
  vi.resetModules();
  return (await import("@/app/api/acceso/route")).POST;
}

function intento(clave: string, xff?: string): NextRequest {
  return new NextRequest("http://localhost:3000/api/acceso", {
    method: "POST",
    headers: { "content-type": "application/json", ...(xff ? { "x-forwarded-for": xff } : {}) },
    body: JSON.stringify({ clave }),
  });
}

/** Lanza las peticiones a la vez, deja pasar la espera de 250 ms y devuelve los status. */
async function aLaVez(post: (r: NextRequest) => Promise<Response>, reqs: NextRequest[]): Promise<number[]> {
  const pendientes = reqs.map((r) => post(r));
  await vi.advanceTimersByTimeAsync(300);
  return (await Promise.all(pendientes)).map((r) => r.status);
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv("DATAMAPS_ADMIN_TOKEN", TOKEN);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("POST /api/acceso · límite global", () => {
  it("50 claves falsas rotando IP no dejan fuera al operador con la clave buena", async () => {
    const post = await cargar();
    const falsas = Array.from({ length: 50 }, (_, i) => intento(`mala-${i}`, `10.0.${i >> 8}.${i & 255}`));
    expect(await aLaVez(post, falsas)).toEqual(Array(50).fill(401));
    // El global ya está lleno: otra clave falsa, desde una IP nueva, es 429…
    expect(await aLaVez(post, [intento("otra-mala", "10.9.9.9")])).toEqual([429]);
    // …pero la buena, desde una IP sin fallos, entra.
    const [ok] = await Promise.all([post(intento(TOKEN, "192.0.2.7")), vi.advanceTimersByTimeAsync(300)]);
    expect(ok.status).toBe(200);
    expect(ok.headers.get("set-cookie")).toMatch(/dm_sesion=v2\.\d+\.[0-9a-f]{64};.*Max-Age=2592000/);
  });
});

describe("POST /api/acceso · límite por IP", () => {
  it("peticiones simultáneas: solo pasan las 5 primeras, el resto es 429", async () => {
    const post = await cargar();
    const st = await aLaVez(post, Array.from({ length: 10 }, (_, i) => intento(`mala-${i}`, "203.0.113.5")));
    expect(st.filter((s) => s === 401)).toHaveLength(5);
    expect(st.filter((s) => s === 429)).toHaveLength(5);
  });

  it("la IP bloqueada lo está también con la clave buena; otra IP entra", async () => {
    const post = await cargar();
    await aLaVez(post, Array.from({ length: 5 }, (_, i) => intento(`mala-${i}`, "203.0.113.5")));
    expect(await aLaVez(post, [intento(TOKEN, "203.0.113.5")])).toEqual([429]);
    expect(await aLaVez(post, [intento(TOKEN, "203.0.113.6")])).toEqual([200]);
    // La ventana caduca: pasados 15 minutos, la primera IP vuelve a poder entrar.
    await vi.advanceTimersByTimeAsync(15 * 60 * 1000);
    expect(await aLaVez(post, [intento(TOKEN, "203.0.113.5")])).toEqual([200]);
  });

  it("entrar con la clave buena limpia los fallos de esa IP", async () => {
    const post = await cargar();
    await aLaVez(post, Array.from({ length: 4 }, (_, i) => intento(`mala-${i}`, "203.0.113.8")));
    expect(await aLaVez(post, [intento(TOKEN, "203.0.113.8")])).toEqual([200]);
    expect(await aLaVez(post, Array.from({ length: 4 }, (_, i) => intento(`x-${i}`, "203.0.113.8")))).toEqual(
      Array(4).fill(401),
    );
  });

  it("sin proxy (IP «desconocida», un cubo para todos): 5 fallos ajenos no bloquean la clave buena", async () => {
    const post = await cargar();
    // Cinco fallos de cualquiera sin cabeceras de proxy llenan el cubo compartido…
    expect(await aLaVez(post, Array.from({ length: 5 }, (_, i) => intento(`mala-${i}`)))).toEqual(Array(5).fill(401));
    // …y el siguiente fallo sí se frena…
    expect(await aLaVez(post, [intento("otra-mala")])).toEqual([429]);
    // …pero el operador, que tampoco trae cabeceras, entra con la buena.
    expect(await aLaVez(post, [intento(TOKEN)])).toEqual([200]);
    // Entrar no vacía el cubo compartido: quien probaba claves sigue frenado.
    expect(await aLaVez(post, [intento("otra-mala-mas")])).toEqual([429]);
  });

  it("rotar el PRIMER salto de X-Forwarded-For no estrena IP: cuenta el último (el del proxy)", async () => {
    const post = await cargar();
    const st = await aLaVez(
      post,
      Array.from({ length: 8 }, (_, i) => intento(`mala-${i}`, `198.51.100.${i}, 172.16.0.1`)),
    );
    expect(st.filter((s) => s === 401)).toHaveLength(5);
    expect(st.filter((s) => s === 429)).toHaveLength(3);
  });
});

describe("ipDeCliente", () => {
  const req = (h: Record<string, string>) => new Request("http://x", { headers: h });
  it("el último salto de X-Forwarded-For, sin espacios ni huecos", () => {
    expect(ipDeCliente(req({ "x-forwarded-for": "1.1.1.1, 2.2.2.2 , 3.3.3.3" }))).toBe("3.3.3.3");
    expect(ipDeCliente(req({ "x-forwarded-for": "4.4.4.4" }))).toBe("4.4.4.4");
    expect(ipDeCliente(req({ "x-forwarded-for": "5.5.5.5, " }))).toBe("5.5.5.5");
  });
  it("sin XFF, X-Real-IP; sin nada, «desconocida»", () => {
    expect(ipDeCliente(req({ "x-real-ip": "6.6.6.6" }))).toBe("6.6.6.6");
    expect(ipDeCliente(req({}))).toBe("desconocida");
  });
  it("CF-Connecting-IP solo cuenta con DATAMAPS_PROXY=cloudflare", () => {
    const h = { "cf-connecting-ip": "203.0.113.9", "x-forwarded-for": "203.0.113.9, 172.16.0.1" };
    expect(ipDeCliente(req(h), "cloudflare")).toBe("203.0.113.9");
    expect(ipDeCliente(req(h), undefined)).toBe("172.16.0.1");
    expect(ipDeCliente(req(h), "otro")).toBe("172.16.0.1");
    expect(ipDeCliente(req({ "cf-connecting-ip": "2001:db8::1" }), "cloudflare")).toBe("2001:db8::1");
  });
  it("una CF-Connecting-IP que no es una IP se ignora y se cae a XFF", () => {
    expect(ipDeCliente(req({ "cf-connecting-ip": "abc", "x-forwarded-for": "7.7.7.7" }), "cloudflare")).toBe("7.7.7.7");
    expect(ipDeCliente(req({ "cf-connecting-ip": "" }), "cloudflare")).toBe("desconocida");
  });
});

describe("POST /api/acceso · detrás de Cloudflare", () => {
  it("con DATAMAPS_PROXY=cloudflare cada CF-Connecting-IP tiene su cubo", async () => {
    vi.stubEnv("DATAMAPS_PROXY", "cloudflare");
    const post = await cargar();
    const reqs = Array.from({ length: 6 }, (_, i) =>
      new NextRequest("http://localhost:3000/api/acceso", {
        method: "POST",
        headers: { "content-type": "application/json", "cf-connecting-ip": `203.0.113.${i}` },
        body: JSON.stringify({ clave: `mala-${i}` }),
      }),
    );
    expect(await aLaVez(post, reqs)).toEqual(Array(6).fill(401));
  });
});
