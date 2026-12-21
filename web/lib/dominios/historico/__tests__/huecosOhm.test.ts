// @vitest-environment node
//
// Backlog de huecos de OHM (/api/admin/hist/huecos): tolerancia a BD sin la 154,
// validación, caché, timeout, y los helpers puros de presentación.

import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { anioDeHueco, enlaceMapaHueco, esTipoHueco, etiquetaTipoHueco, type Hueco } from "@/lib/dominios/historico/huecosOhm";

type Plantilla = { texto: string; valores: unknown[] };
const llamadas: Plantilla[] = [];
const tx: Plantilla[] = [];
let existeFuncion = true;
let filas: Partial<Hueco>[] = [];
/** Lo que SQL cuenta del conjunto completo (antes del LIMIT); por defecto, las filas. */
let totalesSql: Record<string, number> | null = null;
let errorTx: Error | null = null;

/** Las filas tal como las devuelve la consulta: cada una con los totales por tipo. */
function filasConTotales() {
  const totales = totalesSql ?? filas.reduce<Record<string, number>>((t, f) => ({ ...t, [f.tipo!]: (t[f.tipo!] ?? 0) + 1 }), {});
  return filas.map((f) => ({ ...f, totales_tipo: totales }));
}

vi.mock("@/lib/db", () => {
  const sql = Object.assign(
    (strings: TemplateStringsArray, ...valores: unknown[]) => {
      llamadas.push({ texto: strings.join("?"), valores });
      return Promise.resolve([{ ok: existeFuncion }]);
    },
    {
      begin: async (fn: (t: unknown) => Promise<unknown>) => {
        const t = (strings: TemplateStringsArray, ...valores: unknown[]) => {
          tx.push({ texto: strings.join("?"), valores });
          return Promise.resolve(filasConTotales());
        };
        if (errorTx) throw errorTx;
        return fn(t);
      },
    },
  );
  return { sql };
});

const h = (tipo: string, puntos: number, extra: Partial<Hueco> = {}): Partial<Hueco> => ({
  tipo, accion: tipo === "nombre_repetido" ? "identidad" : "linde", puntos, nombre: `${tipo}-${puntos}`, ...extra,
});

async function get(qs = "") {
  const { GET } = await import("@/app/api/admin/hist/huecos/route");
  return GET(new NextRequest(`http://x/api/admin/hist/huecos${qs}`));
}

beforeEach(async () => {
  llamadas.length = 0;
  tx.length = 0;
  existeFuncion = true;
  errorTx = null;
  totalesSql = null;
  filas = [h("rechazo", 9), h("cronologia", 7), h("rechazo", 5), h("nombre_repetido", 1)];
  (await import("@/lib/dominios/historico/servidor/huecos")).vaciarCacheHuecos();
});

describe("GET /api/admin/hist/huecos", () => {
  it("sin la 154 responde disponible:false y no lanza huecos_ohm", async () => {
    existeFuncion = false;
    const r = await get();
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ disponible: false, motivo: expect.stringContaining("154") });
    expect(tx).toHaveLength(0);
    expect(llamadas[0].texto).toContain("to_regprocedure('hist.huecos_ohm()')");
  });

  it("con la 154: totales por tipo y filas en el orden de SQL; el timeout se pone con SET LOCAL", async () => {
    const r = await get();
    expect(r.status).toBe(200);
    const j = await r.json();
    expect(j.disponible).toBe(true);
    expect(j.totales).toEqual({ rechazo: 2, cronologia: 1, nombre_repetido: 1 });
    expect(j.total).toBe(4);
    expect(j.huecos.map((x: Hueco) => x.puntos)).toEqual([9, 7, 5, 1]);
    expect(j.cache).toBe(false);
    expect(tx[0].texto).toContain("SET LOCAL statement_timeout = '60s'");
    expect(tx[1].texto).toContain("FROM hist.huecos_ohm()");
    expect(tx[1].texto).toContain("ORDER BY h.puntos DESC");
    // Las filas que se sirven no llevan los totales colgando.
    expect(j.huecos[0]).not.toHaveProperty("totales_tipo");
  });

  it("los totales son los de SQL sobre el conjunto completo, no los de las filas tras el LIMIT", async () => {
    // 7.000 rechazos en la BD, pero solo llegan las filas de más puntos.
    totalesSql = { rechazo: 7000, cronologia: 1, nombre_repetido: 1 };
    const j = await (await get()).json();
    expect(j.totales).toEqual({ rechazo: 7000, cronologia: 1, nombre_repetido: 1 });
    expect(j.total).toBe(7002);
    expect(j.huecos).toHaveLength(4);
    // Se cuentan en la misma consulta, antes del LIMIT y sin llamar dos veces a la función.
    expect(tx[1].texto).toMatch(/WITH h AS MATERIALIZED \(SELECT \* FROM hist\.huecos_ohm\(\)\)/);
    expect(tx[1].texto).toContain("GROUP BY todo.tipo");
    expect(tx[1].texto.match(/huecos_ohm\(\)/g)).toHaveLength(1);
  });

  it("sin ningún hueco: totales vacíos y total 0", async () => {
    filas = [];
    const j = await (await get()).json();
    expect(j).toMatchObject({ disponible: true, totales: {}, total: 0, huecos: [] });
  });

  it("filtra por tipo y recorta al límite, con los totales del cálculo entero", async () => {
    const j = await (await get("?tipo=rechazo&limite=1")).json();
    expect(j.huecos).toHaveLength(1);
    expect(j.huecos[0].tipo).toBe("rechazo");
    expect(j.totales.rechazo).toBe(2);
  });

  it("tipo desconocido, y límite fuera de 1-500 o no entero, son 400 sin tocar la BD", async () => {
    for (const qs of ["?tipo=raro", "?limite=501", "?limite=0", "?limite=abc", "?limite=1.5"]) {
      expect((await get(qs)).status, qs).toBe(400);
    }
    expect(llamadas).toHaveLength(0);
    expect(tx).toHaveLength(0);
  });

  it("la segunda llamada sale de la caché; ?refrescar=1 la salta", async () => {
    await get();
    const j2 = await (await get()).json();
    expect(j2.cache).toBe(true);
    expect(tx.filter((t) => t.texto.includes("huecos_ohm()"))).toHaveLength(1);
    const j3 = await (await get("?refrescar=1")).json();
    expect(j3.cache).toBe(false);
    expect(tx.filter((t) => t.texto.includes("huecos_ohm()"))).toHaveLength(2);
  });

  it("dos peticiones simultáneas comparten un solo cálculo", async () => {
    await Promise.all([get(), get()]);
    expect(tx.filter((t) => t.texto.includes("huecos_ohm()"))).toHaveLength(1);
  });

  it("el statement_timeout de Postgres (57014) es 504 con mensaje legible", async () => {
    errorTx = Object.assign(new Error("canceling statement due to statement timeout"), { code: "57014" });
    const r = await get();
    expect(r.status).toBe(504);
    expect((await r.json()).message).toContain("60 s");
  });

  it("un límite que no es un número cae al de defecto en vez de vaciar la lista", async () => {
    const { getHuecosOhm } = await import("@/lib/dominios/historico/servidor/huecos");
    for (const limite of [Number.NaN, Number.POSITIVE_INFINITY]) {
      const r = await getHuecosOhm({ limite });
      expect(r.disponible && r.huecos.length, String(limite)).toBe(4);
    }
    const r = await getHuecosOhm({ limite: 2.7 });
    expect(r.disponible && r.huecos.length).toBe(2);
  });

  it("otros errores de la BD no se disfrazan", async () => {
    errorTx = Object.assign(new Error("permission denied"), { code: "42501" });
    await expect(get()).rejects.toThrow("permission denied");
  });
});

describe("helpers de presentación", () => {
  it("tipos", () => {
    expect(esTipoHueco("rechazo")).toBe(true);
    expect(esTipoHueco("otro")).toBe(false);
    expect(esTipoHueco(null)).toBe(false);
    expect(etiquetaTipoHueco("sin_linde")).toBe("Entidad sin linde");
    expect(etiquetaTipoHueco("raro")).toBe("raro");
  });
  it("el año del hueco es el primero de su vigencia; sin inicio, el final", () => {
    expect(anioDeHueco("[1890-01-01,1900-01-01)")).toBe(1890);
    expect(anioDeHueco("(,1900-01-01)")).toBe(1900);
    expect(anioDeHueco("empty")).toBeNull();
    expect(anioDeHueco(null)).toBeNull();
    expect(anioDeHueco("[0044-01-01 BC,0043-01-01 BC)")).toBeNull();
  });
  it("el enlace al mapa histórico lleva fuente y año", () => {
    expect(enlaceMapaHueco("[1890-01-01,1900-01-01)")).toBe("/?n=pais&fr=openhistoricalmap&as=1890");
    expect(enlaceMapaHueco(null)).toBeNull();
  });
});
