// @vitest-environment node
//
// La raíz de la FORMA VIEJA (`lib/territorios/jerarquiaVieja.ts`, fase 3, S5) con la BD doblada: qué
// raíz y qué anclaje salen (la cartografía de defecto de cada ámbito, la que cubre más pasos de la
// escalera, ninguna con un empate), qué niveles de su escalera se nombran por su clave
// (`nivelesPorClave`, el de la raíz y los cuatro bajo ella), y que la raíz y su escalera se leen una vez
// cada `VIGENCIA_RAIZ_MS` (S4c), sin guardar un error ni la falta de raíz. La usan los adaptadores que
// quedan de la forma vieja (`/api/geom` viejo, el ámbito y la búsqueda viejos, la ficha de los
// agentes). `/api/hierarchy`, que la servía con sus aristas, se fue en C9b (la jerarquía del cliente
// sale de `/api/ubicaciones`); `/api/subregiones` en C4 y `/api/ccaa` en C5b.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

interface Consulta {
  texto: string;
  valores: unknown[];
}

const ESP = 281531;

const bd = vi.hoisted(() => ({
  consultas: [] as Consulta[],
  raices: [] as unknown[],
  escalera: [] as unknown[],
  error: null as null | { code: string; message: string },
}));

function aplanar(strings: readonly string[], valores: unknown[]): Consulta {
  let texto = strings[0];
  const out: unknown[] = [];
  valores.forEach((v, i) => {
    if (v && typeof v === "object" && "__fragmento" in v) {
      const sub = (v as { __fragmento: Consulta }).__fragmento;
      texto += sub.texto;
      out.push(...sub.valores);
    } else {
      texto += "?";
      out.push(v);
    }
    texto += strings[i + 1];
  });
  return { texto: texto.replace(/--.*$/gm, ""), valores: out };
}

function responder({ texto }: Consulta): unknown[] {
  if (bd.error) throw Object.assign(new Error(bd.error.message), { code: bd.error.code });
  if (/JOIN geo\.nivel g ON g\.key = l\.nivel_dato/.test(texto)) return bd.raices;
  if (/AS pasos\s+FROM nivel n/.test(texto)) return bd.escalera;
  return [];
}

vi.mock("@/lib/db", () => {
  const sql = (strings: TemplateStringsArray, ...valores: unknown[]) => {
    const consulta = aplanar(strings, valores);
    return {
      __fragmento: consulta,
      then(ok: (filas: unknown[]) => unknown, mal: (e: unknown) => unknown) {
        bd.consultas.push(consulta);
        try {
          return Promise.resolve(responder(consulta)).then(ok, mal);
        } catch (e) {
          return Promise.reject(e).then(ok, mal);
        }
      },
    };
  };
  return { sql };
});

import {
  VIGENCIA_RAIZ_MS,
  leerEscaleraVieja,
  leerRaizVieja,
  nivelesPorClave,
  olvidarRaizVieja,
} from "@/lib/territorios/jerarquiaVieja";

const consulta = (re: RegExp) => bd.consultas.find((c) => re.test(c.texto));
/** La consulta de la raíz (la de `responder`). */
const RE_RAIZ = /JOIN geo\.nivel g ON g\.key = l\.nivel_dato/;
const lecturasDeRaiz = () => bd.consultas.filter((c) => RE_RAIZ.test(c.texto)).length;

beforeEach(() => {
  // La raíz se guarda en el proceso: cada caso parte sin ella.
  olvidarRaizVieja();
  bd.consultas.length = 0;
  bd.error = null;
  bd.raices = [{ entidad: ESP, cartografia: "ign_es", profundidad: 0, desfase: 1, pasos: 4 }];
  bd.escalera = [];
});

describe("la raíz de la forma vieja", () => {
  it("la de la consulta, sin los pasos", async () => {
    expect(await leerRaizVieja()).toEqual({ entidad: ESP, cartografia: "ign_es", profundidad: 0, desfase: 1 });
  });

  it("se busca en la cartografía de defecto de cada ámbito y por pasos de la escalera", async () => {
    await leerRaizVieja();
    const q = consulta(RE_RAIZ)!;
    expect(q.texto).toMatch(/geo\.cartografia_de\(a\.entidad, NULL::text\) AS defecto/);
    expect(q.texto).toMatch(/p\.defecto = a\.cartografia/);
    expect(q.texto).toMatch(/count\(DISTINCT g\.key\)::int AS pasos/);
    expect(q.texto).toMatch(/ORDER BY a\.pasos DESC\s+LIMIT 2\s*$/);
  });

  it("con dos candidatas, gana la que cubre más pasos (la primera de la consulta)", async () => {
    bd.raices = [
      { entidad: ESP, cartografia: "ign_es", profundidad: 0, desfase: 1, pasos: 4 },
      { entidad: 2, cartografia: "b", profundidad: 0, desfase: 0, pasos: 2 },
    ];
    expect(await leerRaizVieja()).toMatchObject({ entidad: ESP, cartografia: "ign_es" });
  });

  it.each([
    ["ninguna", []],
    [
      "dos empatadas",
      [
        { entidad: 1, cartografia: "a", profundidad: 0, desfase: 1, pasos: 3 },
        { entidad: 2, cartografia: "b", profundidad: 0, desfase: 1, pasos: 3 },
      ],
    ],
  ])("sin una raíz (%s), null (las rutas viejas responden 503)", async (_n, raices) => {
    bd.raices = raices;
    expect(await leerRaizVieja()).toBeNull();
  });

  it("otro error de la BD se relanza", async () => {
    bd.error = { code: "42501", message: "permission denied for table ubicacion_nivel" };
    await expect(leerRaizVieja()).rejects.toThrow(/permission denied/);
  });
});

describe("la raíz guardada en el proceso (S4c)", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("varias lecturas seguidas, y a la vez, leen la raíz una sola vez", async () => {
    await leerRaizVieja();
    await leerRaizVieja();
    await leerRaizVieja();
    expect(lecturasDeRaiz()).toBe(1);
    olvidarRaizVieja();
    const a = await Promise.all([leerRaizVieja(), leerRaizVieja(), leerRaizVieja()]);
    expect(a[0]).toEqual({ entidad: ESP, cartografia: "ign_es", profundidad: 0, desfase: 1 });
    expect(a[1]).toBe(a[0]);
    expect(lecturasDeRaiz()).toBe(2);
  });

  it("pasada la vigencia, se vuelve a leer", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-14T12:00:00Z"));
    await leerRaizVieja();
    vi.setSystemTime(Date.now() + VIGENCIA_RAIZ_MS - 1);
    await leerRaizVieja();
    expect(lecturasDeRaiz()).toBe(1);
    vi.setSystemTime(Date.now() + 2);
    await leerRaizVieja();
    expect(lecturasDeRaiz()).toBe(2);
  });

  it("un error no se guarda: la lectura siguiente vuelve a leer", async () => {
    bd.error = { code: "42P01", message: 'relation "geo.ubicacion_nivel" does not exist' };
    await expect(leerRaizVieja()).rejects.toThrow();
    bd.error = null;
    expect(await leerRaizVieja()).not.toBeNull();
    expect(lecturasDeRaiz()).toBe(2);
  });

  it("la falta de raíz no se guarda: tras un niveles-load se ve en la lectura siguiente", async () => {
    bd.raices = [];
    expect(await leerRaizVieja()).toBeNull();
    bd.raices = [{ entidad: ESP, cartografia: "ign_es", profundidad: 0, desfase: 1, pasos: 4 }];
    expect(await leerRaizVieja()).not.toBeNull();
    expect(await leerRaizVieja()).not.toBeNull();
    expect(lecturasDeRaiz()).toBe(2);
  });

  it("se nombran por su clave el nivel de la raíz (C9a) y los cuatro de la escalera bajo ella (C5a, C6a, C7 y C8); el quinto y los de encima, no", async () => {
    bd.escalera = [{
      reserva: [],
      pasos: [
        { profundidad: -1, nivel: -1, escalera: "s0", esquema: null },
        { profundidad: 0, nivel: 0, escalera: "n", esquema: "e_n" },
        { profundidad: 1, nivel: 1, escalera: "c", esquema: "e_c" },
        { profundidad: 2, nivel: 2, escalera: "q", esquema: "e_q" },
        { profundidad: 3, nivel: 3, escalera: "m", esquema: "e_m" },
        { profundidad: 4, nivel: 4, escalera: "s", esquema: "e_s" },
        { profundidad: 5, nivel: 5, escalera: "x", esquema: "e_x" },
      ],
    }];
    expect(await nivelesPorClave((await leerRaizVieja())!)).toEqual(["n", "c", "q", "m", "s"]);
  });

  it("la escalera de una raíz se lee una vez; la de otra raíz, aparte", async () => {
    const r = (await leerRaizVieja())!;
    await leerEscaleraVieja(r);
    await leerEscaleraVieja(r);
    const escalera = () => bd.consultas.filter((c) => /AS pasos\s+FROM nivel n/.test(c.texto)).length;
    expect(escalera()).toBe(1);
    await leerEscaleraVieja({ ...r, desfase: 2 });
    expect(escalera()).toBe(2);
  });
});
