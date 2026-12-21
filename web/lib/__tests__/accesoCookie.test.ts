// @vitest-environment node
//
// El sello de la cookie de operador (fase 7, A6): `v2.<iat>.<mac>`, con caducidad y
// generación comprobadas en el servidor. Subir `DATAMAPS_SESION_GENERACION` revoca todas
// las sesiones; con la generación "0" el sello v1 de antes se acepta todavía y
// `GET /api/acceso` lo cambia por uno v2.

import { createHmac } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import {
  COOKIE,
  MAX_EDAD,
  MAX_FUTURO,
  cookieDeSesion,
  credencialValida,
  generacionDeSesion,
  sello,
  selloDeCookie,
} from "@/lib/acceso";

const TOKEN = "clave-buena-de-prueba-con-longitud";
const AHORA = 1_800_000_000;

const hmac = (token: string, texto: string) => createHmac("sha256", token).update(texto).digest("hex");
const v1 = (token = TOKEN) => hmac(token, "dm_sesion_v1");
const v2 = (iat: number, generacion = "0", token = TOKEN) =>
  `v2.${iat}.${hmac(token, `dm_sesion_v2\n${generacion}\n${iat}`)}`;

function peticion(cookie?: string, extra: Record<string, string> = {}): NextRequest {
  return new NextRequest("http://localhost:3000/api/acceso", {
    headers: { ...(cookie !== undefined ? { cookie: `${COOKIE}=${cookie}` } : {}), ...extra },
  });
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe("sello v2", () => {
  it("tiene el formato v2.<iat>.<mac> con el mac de la especificación", () => {
    expect(sello(TOKEN, AHORA)).toBe(v2(AHORA));
    expect(sello(TOKEN, AHORA)).toMatch(/^v2\.1800000000\.[0-9a-f]{64}$/);
  });

  it("sin iat, el de ahora en segundos", () => {
    vi.useFakeTimers();
    vi.setSystemTime(AHORA * 1000 + 999);
    expect(sello(TOKEN)).toBe(v2(AHORA));
  });

  it("la generación entra en el mac; vacía o sin poner es \"0\"", () => {
    expect(generacionDeSesion()).toBe("0");
    vi.stubEnv("DATAMAPS_SESION_GENERACION", "");
    expect(generacionDeSesion()).toBe("0");
    vi.stubEnv("DATAMAPS_SESION_GENERACION", "7");
    expect(sello(TOKEN, AHORA)).toBe(v2(AHORA, "7"));
  });

  it("la cookie dura MAX_EDAD (30 días) en el navegador", () => {
    vi.stubEnv("NODE_ENV", "production");
    const c = cookieDeSesion(TOKEN);
    expect(MAX_EDAD).toBe(30 * 24 * 60 * 60);
    expect(c).toMatchObject({ name: COOKIE, httpOnly: true, sameSite: "lax", secure: true, path: "/", maxAge: MAX_EDAD });
    expect(c.value).toMatch(/^v2\.\d+\.[0-9a-f]{64}$/);
  });
});

describe("selloDeCookie", () => {
  it("válida: recién puesta y hasta el último segundo de su vida", () => {
    expect(selloDeCookie(v2(AHORA), TOKEN, AHORA)).toBe("v2");
    expect(selloDeCookie(v2(AHORA - MAX_EDAD + 1), TOKEN, AHORA)).toBe("v2");
  });

  it("caducada: a los 30 días el servidor la rechaza", () => {
    expect(selloDeCookie(v2(AHORA - MAX_EDAD), TOKEN, AHORA)).toBeNull();
    expect(selloDeCookie(v2(AHORA - MAX_EDAD - 3600), TOKEN, AHORA)).toBeNull();
  });

  it("del futuro: hasta 5 minutos de holgura, más no", () => {
    expect(selloDeCookie(v2(AHORA + MAX_FUTURO), TOKEN, AHORA)).toBe("v2");
    expect(selloDeCookie(v2(AHORA + MAX_FUTURO + 1), TOKEN, AHORA)).toBeNull();
    expect(selloDeCookie(v2(AHORA + 365 * 86400), TOKEN, AHORA)).toBeNull();
  });

  it("generación distinta: subirla revoca los sellos de la anterior", () => {
    vi.stubEnv("DATAMAPS_SESION_GENERACION", "1");
    expect(selloDeCookie(v2(AHORA, "0"), TOKEN, AHORA)).toBeNull();
    expect(selloDeCookie(v2(AHORA, "1"), TOKEN, AHORA)).toBe("v2");
    vi.stubEnv("DATAMAPS_SESION_GENERACION", "2");
    expect(selloDeCookie(v2(AHORA, "1"), TOKEN, AHORA)).toBeNull();
  });

  it("mac manipulado, de otro token o con el iat cambiado: no vale", () => {
    const bueno = v2(AHORA);
    const ultimo = bueno.at(-1) === "0" ? "1" : "0";
    expect(selloDeCookie(bueno.slice(0, -1) + ultimo, TOKEN, AHORA)).toBeNull();
    expect(selloDeCookie(v2(AHORA, "0", "otro-token"), TOKEN, AHORA)).toBeNull();
    // El mac de un iat con otro iat (alargar la vida de una cookie robada).
    const mac = bueno.split(".")[2];
    expect(selloDeCookie(`v2.${AHORA + 60}.${mac}`, TOKEN, AHORA)).toBeNull();
  });

  it("v1 con la generación \"0\": se acepta (transición) y se marca para renovar", () => {
    expect(selloDeCookie(v1(), TOKEN, AHORA)).toBe("v1");
    vi.stubEnv("DATAMAPS_SESION_GENERACION", "0");
    expect(selloDeCookie(v1(), TOKEN, AHORA)).toBe("v1");
    expect(selloDeCookie(v1("otro-token"), TOKEN, AHORA)).toBeNull();
  });

  it("v1 con la generación \"1\": ya no vale", () => {
    vi.stubEnv("DATAMAPS_SESION_GENERACION", "1");
    expect(selloDeCookie(v1(), TOKEN, AHORA)).toBeNull();
  });

  it("formatos raros: se rechazan sin llegar a comparar", () => {
    const mac = v2(AHORA).split(".")[2];
    const raros = [
      "",
      "v2",
      "v2..",
      `v2..${mac}`,
      `v2.${AHORA}.`,
      `v2.${AHORA}`,
      `v2.+${AHORA}.${mac}`,
      `v2.-${AHORA}.${mac}`,
      `v2.0${AHORA}.${mac}`,
      `v2.${AHORA}.0.${mac}`,
      `v2.1e9.${mac}`,
      `v2.0x6b49d200.${mac}`,
      `v2. ${AHORA}.${mac}`,
      `v2.${AHORA}.${mac.toUpperCase()}`,
      `v2.${AHORA}.${mac}00`,
      `v2.${AHORA}.${mac.slice(2)}`,
      `v3.${AHORA}.${mac}`,
      `V2.${AHORA}.${mac}`,
      ` ${v2(AHORA)}`,
      `${v2(AHORA)}\n`,
      `v2.${"9".repeat(20)}.${mac}`,
      "falsa",
    ];
    for (const r of raros) expect(selloDeCookie(r, TOKEN, AHORA), JSON.stringify(r)).toBeNull();
    expect(selloDeCookie(undefined, TOKEN, AHORA)).toBeNull();
  });
});

describe("credencialValida", () => {
  it("cookie v2 de ahora: sí; sin token configurado: no", () => {
    vi.stubEnv("DATAMAPS_ADMIN_TOKEN", TOKEN);
    expect(credencialValida(peticion(sello(TOKEN)))).toBe(true);
    expect(credencialValida(peticion(v2(Math.floor(Date.now() / 1000) - MAX_EDAD)))).toBe(false);
    vi.stubEnv("DATAMAPS_ADMIN_TOKEN", "");
    expect(credencialValida(peticion(sello(TOKEN)))).toBe(false);
  });

  it("el Bearer sigue igual, también con otra generación", () => {
    vi.stubEnv("DATAMAPS_ADMIN_TOKEN", TOKEN);
    vi.stubEnv("DATAMAPS_SESION_GENERACION", "5");
    expect(credencialValida(peticion(undefined, { authorization: `Bearer ${TOKEN}` }))).toBe(true);
    expect(credencialValida(peticion(undefined, { authorization: "Bearer otra" }))).toBe(false);
  });
});

describe("GET /api/acceso cambia el sello v1 por uno v2", () => {
  async function get(cookie?: string) {
    vi.resetModules();
    const { GET } = await import("@/app/api/acceso/route");
    return GET(peticion(cookie));
  }

  it("con generación \"0\": autentica con el v1 y devuelve una cookie v2 de 30 días", async () => {
    vi.stubEnv("DATAMAPS_ADMIN_TOKEN", TOKEN);
    const res = await get(v1());
    expect((await res.json()).autenticado).toBe(true);
    const puesta = res.cookies.get(COOKIE);
    expect(puesta?.value).toMatch(/^v2\.\d+\.[0-9a-f]{64}$/);
    expect(puesta?.maxAge).toBe(MAX_EDAD);
    expect(puesta?.httpOnly).toBe(true);
    // Y la nueva vale.
    expect(credencialValida(peticion(puesta!.value))).toBe(true);
  });

  it("con un v2 vigente, sin cookie o con una falsa: no toca la cookie", async () => {
    vi.stubEnv("DATAMAPS_ADMIN_TOKEN", TOKEN);
    for (const c of [sello(TOKEN), undefined, "falsa"]) {
      const res = await get(c);
      expect(res.headers.get("set-cookie"), String(c)).toBeNull();
    }
  });

  it("con otra generación el v1 no autentica ni se renueva", async () => {
    vi.stubEnv("DATAMAPS_ADMIN_TOKEN", TOKEN);
    vi.stubEnv("DATAMAPS_SESION_GENERACION", "1");
    const res = await get(v1());
    expect(await res.json()).toMatchObject({ autenticado: false });
    expect(res.headers.get("set-cookie")).toBeNull();
  });
});
