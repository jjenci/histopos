// @vitest-environment node
//
// Fase 4, D4: la licencia de UNA serie del explorador (`/api/agentes/<urn>/datos?serie=`) la decide
// `lib/datos/serie.ts` con `lib/datos/licencia.ts`, y el 451 lo construye `respuestaSerieBloqueada`. Antes
// lo cortaba el proxy sobre la URL cruda y la ruta lo repetía con su propia lectura de los flags.
// Lo que no puede cambiar: el mismo 451 (estado, cuerpo, `no-store`) para todo lo que el proxy
// cortaba, también con un urn, una faceta o un cursor malos (el corte iba antes que todo eso).
// También los destacados de la ficha: la elección por indicador la hace la misma regla.

import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import type { FlagsLicencia } from "@/lib/core/licencias";

const consultas = vi.hoisted(() => [] as { texto: string; valores: unknown[] }[]);
const flagsPorSerie = vi.hoisted(() => new Map<number, Record<string, unknown>>());
const observaciones = vi.hoisted(() => ({ filas: [] as Record<string, unknown>[] }));
const monetiza = vi.hoisted(() => ({ valor: false }));
/** Un fallo de la BD en las consultas de las series de una entidad (`catalogo_entidad_serie`). */
const fallo = vi.hoisted(() => ({ error: null as unknown, en: "catalogo_entidad_serie" }));

vi.mock("@/lib/db", () => {
  const sql = (strings: TemplateStringsArray, ...valores: unknown[]) => {
    const texto = strings.join("?");
    consultas.push({ texto, valores });
    if (texto.includes("FROM indicadores.fuente_serie fs") && texto.includes("WHERE fs.id =")) {
      const f = flagsPorSerie.get(Number(valores[0]));
      return Promise.resolve(f ? [f] : []);
    }
    if (texto.includes("FROM indicadores.observacion o")) return Promise.resolve(observaciones.filas);
    if (fallo.error && texto.includes(fallo.en)) return Promise.reject(fallo.error);
    return Promise.resolve([]);
  };
  return { sql: Object.assign(sql, { unsafe: () => Promise.resolve([]), json: (x: unknown) => x }) };
});
vi.mock("@/lib/licencias", () => ({ monetiza: () => monetiza.valor }));

const FACETAS = [
  { clave: "datos", tipo: "datos", rol: "sujeto" },
  { clave: "hijos", tipo: "hijos", rol: null },
].map((f, i) => ({ ...f, label: f.clave, descripcion: "", orden: i }));
const TIPO = { clave: "entidad", label_sing: "Entidad", label_plur: "Entidades", facetas: FACETAS, pk: "id" };
const AGENTE = { tipo: TIPO, urn: { tipo: "entidad", esquema: "id", codigo: "1" }, urnCanonico: "entidad:id:1", pk: 1 };
const resolverUrn = vi.hoisted(() => vi.fn());

vi.mock("@/lib/agentes/registro", async (original) => ({
  ...(await original<typeof import("@/lib/agentes/registro")>()),
  resolverUrn: (...a: unknown[]) => resolverUrn(...a),
}));

import { codificarCursor } from "@/lib/agentes/cursor";
import { AgenteNoEncontradoError } from "@/lib/agentes/registro";
import { mejorServiblePorIndicador, destacadosSujeto, type DestacadoSujeto } from "@/lib/agentes/facetas";
import { LicenciaDenegada, SerieBloqueada, condServible, respuestaLicencia, respuestaSerieBloqueada } from "@/lib/datos/licencia";
import { abrirSerie, servirSerie, type SerieAbierta } from "@/lib/datos/serie";

const PERMISIVA = { redistribuible: true, derivable: true, comercial: true, copyleft: false, licencia_clasificacion: "evidencia" };

async function faceta(nombre: string, qs: string, urn = "entidad:id:1") {
  const { GET } = await import("@/app/api/agentes/[urn]/[faceta]/route");
  return GET(new NextRequest(`http://x/api/agentes/${urn}/${nombre}?${qs}`), {
    params: Promise.resolve({ urn, faceta: nombre }),
  });
}

const deObservacion = () => consultas.filter((c) => c.texto.includes("FROM indicadores.observacion o"));
const deFlags = () => consultas.filter((c) => c.texto.includes("WHERE fs.id ="));

beforeEach(() => {
  fallo.error = null;
  fallo.en = "catalogo_entidad_serie";
  consultas.length = 0;
  flagsPorSerie.clear();
  observaciones.filas = [];
  monetiza.valor = false;
  resolverUrn.mockReset();
  resolverUrn.mockImplementation(async () => AGENTE);
  flagsPorSerie.set(7, { ...PERMISIVA, redistribuible: false });
  flagsPorSerie.set(8, { redistribuible: null, derivable: null, comercial: null, copyleft: null, licencia_clasificacion: null });
  flagsPorSerie.set(9, { ...PERMISIVA, comercial: false });
  flagsPorSerie.set(10, PERMISIVA);
});

describe("el 451 de una serie: el de siempre, desde la ruta", () => {
  it("no redistribuible → 451 {error, flag, serie}, no-store, sin resolver el urn ni leer valores", async () => {
    const r = await faceta("datos", "serie=7");
    expect(r.status).toBe(451);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(r.headers.get("content-type")).toMatch(/^application\/json/);
    expect(await r.text()).toBe('{"error":"licencia","flag":"redistribuible","serie":7}');
    expect(resolverUrn).not.toHaveBeenCalled();
    expect(deObservacion()).toHaveLength(0);
  });

  it("flags que no constan (NULL cierra) → 451", async () => {
    const r = await faceta("datos", "serie=8");
    expect(r.status).toBe(451);
    expect(await r.json()).toEqual({ error: "licencia", flag: "redistribuible", serie: 8 });
  });

  it("comercial=false: se sirve sin monetizar y corta con `comercial` si se monetiza", async () => {
    expect((await faceta("datos", "serie=9")).status).toBe(200);
    monetiza.valor = true;
    const r = await faceta("datos", "serie=9");
    expect(r.status).toBe(451);
    expect(await r.json()).toEqual({ error: "licencia", flag: "comercial", serie: 9 });
  });

  it("el 451 gana a un urn que no existe, a una faceta de otro rol y a un cursor malo (como en el proxy)", async () => {
    resolverUrn.mockRejectedValue(new AgenteNoEncontradoError("no hay"));
    expect((await faceta("datos", "serie=7", "entidad:id:999")).status).toBe(451);
    expect((await faceta("datos", "serie=10", "entidad:id:999")).status).toBe(404);
    resolverUrn.mockImplementation(async () => AGENTE);
    expect((await faceta("datos", "serie=7&cursor=basura")).status).toBe(451);
    expect((await faceta("datos", "serie=10&cursor=basura")).status).toBe(400);
  });

  it("la faceta llega decodificada a la ruta: `dat%6Fs` es `datos` y corta igual", async () => {
    const { GET } = await import("@/app/api/agentes/[urn]/[faceta]/route");
    const r = await GET(new NextRequest("http://x/api/agentes/entidad%3Aid%3A1/dat%6Fs?serie=7"), {
      params: Promise.resolve({ urn: "entidad:id:1", faceta: "datos" }),
    });
    expect(r.status).toBe(451);
  });

  it("otra faceta con `serie=` no pregunta nada", async () => {
    expect((await faceta("hijos", "serie=7")).status).toBe(200);
    expect(deFlags()).toHaveLength(0);
  });
});

describe("los valores de una serie servible", () => {
  it("permisiva → 200 con sus filas: la lectura es de esa serie y esa entidad", async () => {
    observaciones.filas = [
      { id: 3, anyo: 2020, periodo: "2020", fecha: new Date("2020-01-01T00:00:00Z"), valor: 5, tipo_dato: "Definitivo" },
    ];
    const r = await faceta("datos", "serie=10&desde=2019&hasta=2021&limite=5");
    expect(r.status).toBe(200);
    const body = await r.json();
    expect(body.columnas.map((c: { clave: string }) => c.clave)).toEqual(["periodo", "valor", "tipo_dato"]);
    expect(body.filas).toEqual([{ id: 3, anyo: 2020, periodo: "2020", fecha: "2020-01-01", valor: 5, tipo_dato: "Definitivo" }]);
    const [q] = deObservacion();
    expect(q.texto).toMatch(/o\.entidad_id = \? AND o\.serie_id = \?/);
    expect(q.valores.slice(0, 2)).toEqual([1, 10]);
    expect(q.valores).toContain(6); // limite + 1
    expect(consultas.find((c) => c.texto.includes("AND o.anyo >= "))?.valores).toEqual([2019]);
    expect(consultas.find((c) => c.texto.includes("AND o.anyo <= "))?.valores).toEqual([2021]);
  });

  it("el cursor sigue tras (año, periodo, id) de la última fila", async () => {
    const cursor = codificarCursor({ k: "2020\u001f2020", id: "3" });
    expect((await faceta("datos", `serie=10&cursor=${cursor}`)).status).toBe(200);
    const tras = consultas.find((c) => /\(o\.anyo, o\.periodo, o\.id\) > /.test(c.texto));
    expect(tras?.valores).toEqual([2020, "2020", 3]);
  });

  it("una serie que no existe no tiene nada que negar: 200 vacío", async () => {
    const r = await faceta("datos", "serie=123456");
    expect(r.status).toBe(200);
    expect((await r.json()).filas).toEqual([]);
  });

  it("`serie=` que no es un id: página de valores vacía sin consultar nada", async () => {
    const r = await faceta("datos", "serie=abc");
    expect(r.status).toBe(200);
    const body = await r.json();
    expect(body.filas).toEqual([]);
    expect(body.columnas.map((c: { clave: string }) => c.clave)).toEqual(["periodo", "valor", "tipo_dato"]);
    expect(deFlags()).toHaveLength(0);
    expect(deObservacion()).toHaveLength(0);
  });
});

describe("servirSerie solo lee lo que abrió abrirSerie", () => {
  const pedir = { entidad: 1, desde: null, hasta: null, filas: 2, despues: null };

  it("una serie escrita a mano (sin abrir) no lee nada", async () => {
    const falsa: SerieAbierta = { id: 7, flags: null };
    expect(await servirSerie(falsa, pedir)).toEqual([]);
    expect(await servirSerie(null, pedir)).toEqual([]);
    expect(deObservacion()).toHaveLength(0);
  });

  it("abrir una bloqueada lanza SerieBloqueada con su flag; una servible se lee", async () => {
    await expect(abrirSerie(7)).rejects.toEqual(new SerieBloqueada(7, "redistribuible"));
    const s = await abrirSerie(10);
    expect(s.flags?.redistribuible).toBe(true);
    observaciones.filas = [{ id: 1 }];
    expect(await servirSerie(s, pedir)).toEqual([{ id: 1 }]);
  });

  // Fleco de la verificación de D4: 1.075 series tienen un `comercial` propio distinto del de su
  // fuente; leer solo los de la fuente decidiría por otra licencia. (Contra la BD real, en
  // `exploradorMismaCifra.test.tsx`, opt-in.)
  it("abrirSerie lee los flags EFECTIVOS: los de la serie y, donde no constan, los de su fuente", async () => {
    await abrirSerie(10);
    const q = deFlags().at(-1)!;
    for (const f of ["redistribuible", "derivable", "comercial", "copyleft"]) {
      expect(q.texto).toContain(`COALESCE(fs.${f}, rs.${f})`);
    }
    expect(q.texto).toMatch(/LEFT JOIN raw\.raw_sources rs ON rs\.source_id = fs\.source_id/);
  });
});

describe("los dos 451 de licencia.ts", () => {
  it("el de una serie: {error, flag, serie}, no-store", async () => {
    const r = respuestaSerieBloqueada(new SerieBloqueada(5, "comercial"));
    expect(r.status).toBe(451);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(await r.text()).toBe('{"error":"licencia","flag":"comercial","serie":5}');
  });

  it("la de /api/datos no cambia de forma", async () => {
    const flags: FlagsLicencia = { redistribuible: null, derivable: null, comercial: null, copyleft: null, clasificacion: null };
    const r = respuestaLicencia(
      new LicenciaDenegada([{ medida: "m", nivel: "pais", anio: 2020, sourceId: "s", flags, bloqueo: "redistribuible" }]),
    );
    expect(r.status).toBe(451);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(await r.json()).toEqual({
      error: "licencia",
      flag: "redistribuible",
      fuente: "s",
      licencia: { fuente: "s", ...flags },
      bloqueados: [{ medida: "m", nivel: "pais", anio: 2020, fuente: "s", flag: "redistribuible" }],
    });
  });

  it("condServible es la misma regla en SQL: comercial solo si se monetiza", () => {
    condServible();
    expect(consultas.at(-1)!.texto).toMatch(/COALESCE\(fs\.redistribuible, rs\.redistribuible\) IS TRUE`?$/);
    expect(consultas.at(-1)!.texto).not.toMatch(/comercial/);
    monetiza.valor = true;
    condServible();
    expect(consultas.at(-1)!.texto).toMatch(/COALESCE\(fs\.comercial, rs\.comercial\) IS TRUE/);
  });
});

describe("destacados de la ficha: la licencia la decide la misma regla", () => {
  function d(over: Partial<DestacadoSujeto> & { anyo_hasta_serie?: number }): DestacadoSujeto & { anyo_hasta_serie?: number } {
    return {
      serie_id: 1, indicador: "pib", indicador_nombre: "PIB", serie_nombre: "", source_id: "s", fuente_nombre: "S",
      unidad: "", n_obs: 1, anyo_desde: 2000, anyo_hasta: 2020, redistribuible: true, derivable: true, comercial: true,
      copyleft: false, licencia: "", atribucion: null, atribucion_requerida: false, licencia_clasificacion: "evidencia",
      official_url: null, provider: null, ...over,
    };
  }

  it("una serie cerrada no tapa a otra abierta del mismo indicador; el orden se respeta", () => {
    const filas = [
      d({ serie_id: 1, redistribuible: false, anyo_hasta_serie: 2024 }),
      d({ serie_id: 2, anyo_hasta: 2019, anyo_hasta_serie: 2019 }),
      d({ serie_id: 3, anyo_hasta: 2018 }),
      d({ serie_id: 4, indicador: "poblacion", redistribuible: null }),
      d({ serie_id: 5, indicador: "renta", comercial: false }),
    ];
    const out = mejorServiblePorIndicador(filas);
    expect(out.map((x) => x.serie_id)).toEqual([2, 5]);
    expect(out[0]).not.toHaveProperty("anyo_hasta_serie");
    monetiza.valor = true;
    expect(mejorServiblePorIndicador(filas).map((x) => x.serie_id)).toEqual([2]);
  });

  it("el SQL no filtra por licencia: trae la mejor de cada indicador por combinación de flags", async () => {
    await destacadosSujeto(1, 2025);
    const q = consultas.find((c) => c.texto.includes("DISTINCT ON"))!;
    expect(q.texto).toMatch(
      /DISTINCT ON \(fs\.indicador, COALESCE\(fs\.redistribuible, rs\.redistribuible\), COALESCE\(fs\.comercial, rs\.comercial\)\)/,
    );
    expect(consultas.some((c) => /IS TRUE/.test(c.texto))).toBe(false);
  });

  // Fleco de la verificación de D4: `mejorServiblePorIndicador` se queda con la PRIMERA servible de
  // cada indicador, así que el orden exterior es el que decide cuál se destaca.
  it("el orden exterior es el de siempre: indicador, año (≤ tope) más reciente, el que menos se pasa, más observaciones", async () => {
    await destacadosSujeto(1, 2025);
    const q = consultas.find((c) => c.texto.includes("DISTINCT ON"))!;
    expect(q.texto.replace(/\s+/g, " ")).toMatch(
      /\) x ORDER BY x\.indicador, x\.anyo_hasta DESC, x\.anyo_hasta_serie ASC, x\.n_obs DESC, x\.serie_id\s*$/,
    );
  });
});

// D5, ronda 1: la vista «Dato» contesta lo transitorio de la BD como las rutas de datos
// (`lib/errorBd.ts`): 503 con `Retry-After`, sin caché y sin filas; lo demás, como siempre.
describe("la vista «Dato» con la BD que no contesta", () => {
  const tiempoAgotado = () => Object.assign(new Error("canceling statement due to statement timeout"), { code: "57014" });

  it("un statement_timeout: 503 con Retry-After, no-store y sin filas", async () => {
    fallo.error = tiempoAgotado();
    const r = await faceta("datos", "vista=dato");
    expect(r.status).toBe(503);
    expect(r.headers.get("retry-after")).toBe("5");
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(await r.json()).toEqual({ error: "bd_no_disponible" });
  });

  it("sin conexión (otro transitorio): también 503 con Retry-After", async () => {
    fallo.error = Object.assign(new Error("connect ECONNREFUSED"), { code: "ECONNREFUSED" });
    const r = await faceta("datos", "vista=dato");
    expect(r.status).toBe(503);
    expect(r.headers.get("retry-after")).toBe("5");
  });

  it("sin turno para una petición grande (`SinTurno`): 503 con Retry-After", async () => {
    const { SinTurno } = await import("@/lib/datos/tope");
    fallo.error = new SinTurno();
    const r = await faceta("datos", "vista=dato");
    expect(r.status).toBe(503);
    expect(r.headers.get("retry-after")).toBe("5");
  });

  it("un fallo que no es transitorio sigue siendo un 500", async () => {
    fallo.error = new Error("columna inexistente");
    expect((await faceta("datos", "vista=dato")).status).toBe(500);
  });

  it("el listado de series: su 503 «timeout» de siempre, con Retry-After desde la fase 7 (R09)", async () => {
    fallo.error = tiempoAgotado();
    fallo.en = "ORDER BY fs.indicador, s.serie_id";
    const r = await faceta("datos", "");
    expect(r.status).toBe(503);
    expect(r.headers.get("retry-after")).toBe("5");
    expect((await r.json()).error).toBe("timeout");
  });
});
