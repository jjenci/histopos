// @vitest-environment node
// Red de la ruta de datos (generalización, fase 4, D0, ronda 1): la lógica de red de
// `paridad.mjs cruzar` y de `tiempos.mjs`, sin la red de verdad: un `fetch` de juguete inyectado
// (`cruzarPeticiones`, `pedir`) o una tirada de juguete (`medirCruzado`), y dos servidores locales de
// unos milisegundos para los guiones enteros (que el informe salga entero por una tubería y que el
// código de salida diga lo que pasó). Nada puede dar «igual» sin haberse comparado.

import { spawn } from "node:child_process";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  comprobarForma,
  cruzarPeticiones,
  formaEsperada,
  FORMA_JSON_200,
  informeCruzado,
  leerPeticiones,
  pedir,
  pedirConReintentos,
  resumir,
} from "../../scripts/nucleo/paridad.mjs";
import { medirCruzado, tirada } from "../../scripts/nucleo/tiempos.mjs";

interface Diferencia {
  peticion: string;
  clave: string;
  columna: string;
  antes: string;
  despues: string;
}
type Resp = { status: number; tipo?: string; cuerpo?: string } | "cuelga";

const WEB = path.resolve(__dirname, "../..");
const A = "http://a.test";
const B = "http://b.test";
const JSON_T = "application/json";
const HTML = "text/html; charset=utf-8";
const P = { id: "p", ruta: "/api/indicadores?indicador=x&nivel=y" };
interface Forma {
  estado: number;
  tipo: string;
  json: boolean;
  filas: boolean | null;
  indicador?: string;
  nivel?: string;
  minFilas?: number;
}
const CON_FILAS: Forma = { estado: 200, tipo: JSON_T, json: true, filas: true, indicador: "x", nivel: "y", minFilas: 0 };
const valores = (items: unknown[], indicador = "x", nivel = "y") => JSON.stringify({ indicador, nivel, periodo: "2020", items });
const UNA = valores([{ clave: "01", valor: 1 }]);

/** Un `fetch` de juguete: `responder(base, ruta, n)` da la respuesta de la llamada n-ésima a esa base. */
function fetchDe(responder: (base: string, ruta: string, n: number) => Resp) {
  const llamadas: string[] = [];
  const falso = (url: URL, init: { signal: AbortSignal }) => {
    const base = url.origin;
    const n = llamadas.filter((x) => x === base).length;
    llamadas.push(base);
    const r = responder(base, url.pathname + url.search, n);
    if (r === "cuelga") {
      return new Promise((_, rechazar) => init.signal.addEventListener("abort", () => rechazar(init.signal.reason)));
    }
    return Promise.resolve({
      status: r.status,
      headers: new Headers(r.tipo ? { "content-type": r.tipo } : {}),
      text: async () => r.cuerpo ?? "",
    });
  };
  return { fetchFn: falso as unknown as typeof fetch, llamadas };
}

const cruzarCon = async (
  responder: (base: string, ruta: string, n: number) => Resp,
  { esperada = CON_FILAS as Forma, peticiones = [P] as { id: string; ruta: string }[], byteABytes = [] as string[], esperaMs = 1000 } = {},
) => {
  const { fetchFn, llamadas } = fetchDe(responder);
  const log: string[] = [];
  const porPeticion = (await cruzarPeticiones(peticiones, A, B, {
    fetchFn, esperaMs, esperada: () => esperada, byteABytes, log: (t: string) => log.push(t),
  })) as [string, Diferencia[]][];
  return { porPeticion, llamadas, log, informe: informeCruzado(porPeticion, []) };
};
const sinComparar = (ds: Diferencia[]) => ds.filter((d) => d.columna === "sin-comparar");

describe("cruzar: nada es «igual» sin la forma esperada", () => {
  it("dos respuestas buenas e iguales: «=»; distintas: la diferencia", async () => {
    const igual = await cruzarCon(() => ({ status: 200, tipo: JSON_T, cuerpo: UNA }));
    expect(igual.porPeticion).toEqual([["p", []]]);
    expect(igual.informe.pendientes).toEqual([]);
    const otra = await cruzarCon((base) => ({ status: 200, tipo: JSON_T, cuerpo: base === A ? UNA : valores([{ clave: "01", valor: 2 }]) }));
    expect(otra.porPeticion[0][1].map((d) => `${d.clave}·${d.columna}`)).toEqual(["items/01·resto.valor"]);
  });

  it.each([
    ["los dos con 404", { status: 404, tipo: "text/plain", cuerpo: "not found" }, /estado 404, se espera 200/],
    ["los dos con 200 y HTML", { status: 200, tipo: "text/html", cuerpo: "<html></html>" }, /content-type «text\/html»/],
    ["los dos con 200 y cuerpo vacío", { status: 200, tipo: JSON_T, cuerpo: "" }, /no es JSON/],
    ["los dos con 200 sin filas", { status: 200, tipo: JSON_T, cuerpo: valores([]) }, /sin filas/],
    ["los dos con 200 sin items", { status: 200, tipo: JSON_T, cuerpo: "{}" }, /items/],
    ["los dos con 500", { status: 500, tipo: "text/plain", cuerpo: "Internal Server Error" }, /estado 500/],
  ] as const)("%s: sin comparar, sin aprobar", async (_n, r, motivo) => {
    const { porPeticion, informe } = await cruzarCon(() => r);
    const sc = sinComparar(porPeticion[0][1]);
    expect(sc).toHaveLength(1);
    expect(sc[0].antes).toMatch(motivo);
    expect(sc[0].despues).toMatch(motivo);
    expect(informe.pendientes.length).toBeGreaterThan(0);
    expect(informe.texto).toMatch(/1 sin comparar/);
  });

  it("los dos con un 200 JSON válido pero de OTRA petición (otro indicador u otro nivel): sin comparar", async () => {
    for (const cuerpo of [valores([{ clave: "01", valor: 1 }], "otro"), valores([{ clave: "01", valor: 1 }], "x", "otro")]) {
      const { porPeticion, informe } = await cruzarCon(() => ({ status: 200, tipo: JSON_T, cuerpo }));
      const sc = sinComparar(porPeticion[0][1]);
      expect(sc).toHaveLength(1);
      expect(sc[0].antes).toMatch(/el cuerpo es de otra petición: (indicador|nivel) «otro»/);
      expect(sc[0].despues).toMatch(/el cuerpo es de otra petición/);
      expect(informe.pendientes.length).toBeGreaterThan(0);
    }
  });

  it("los dos con una sola fila donde nuevo/ tiene cientos: sin comparar; con la mitad, comparable", async () => {
    const cientos = { ...CON_FILAS, minFilas: 95 };
    const una = await cruzarCon(() => ({ status: 200, tipo: JSON_T, cuerpo: UNA }), { esperada: cientos });
    expect(sinComparar(una.porPeticion[0][1])[0]?.antes).toMatch(/1 filas, se esperan al menos 95/);
    const filas = (n: number) => valores(Array.from({ length: n }, (_, i) => ({ clave: `c${i}`, valor: i })));
    expect((await cruzarCon(() => ({ status: 200, tipo: JSON_T, cuerpo: filas(94) }), { esperada: cientos })).porPeticion[0][1]).toHaveLength(1);
    expect((await cruzarCon(() => ({ status: 200, tipo: JSON_T, cuerpo: filas(95) }), { esperada: cientos })).porPeticion).toEqual([["p", []]]);
  });

  it("un 404 (o un 200 sin filas) donde se espera, sí es comparable", async () => {
    const r404 = await cruzarCon(() => ({ status: 404, tipo: HTML, cuerpo: "<html>no</html>" }), {
      esperada: { estado: 404, tipo: "text/html", json: false, filas: null },
    });
    expect(r404.porPeticion).toEqual([["p", []]]);
    const vacia = await cruzarCon(() => ({ status: 200, tipo: JSON_T, cuerpo: valores([]) }), { esperada: { ...CON_FILAS, filas: false } });
    expect(vacia.porPeticion).toEqual([["p", []]]);
  });

  it("un 5xx en UN lado (A o B) también es sin comparar", async () => {
    for (const malo of [A, B]) {
      const { porPeticion } = await cruzarCon((base) =>
        base === malo ? { status: 500, tipo: "text/plain", cuerpo: "x" } : { status: 200, tipo: JSON_T, cuerpo: UNA },
      );
      const sc = sinComparar(porPeticion[0][1]);
      expect(sc, malo).toHaveLength(1);
      expect(malo === A ? sc[0].antes : sc[0].despues).toMatch(/estado 500/);
      expect(malo === A ? sc[0].despues : sc[0].antes).toMatch(/bien/);
    }
  });

  it("un 503 se reintenta dos veces: si se cura, se compara; si no, sin comparar", async () => {
    const cura = await cruzarCon((base, _r, n) => (base === A && n === 0 ? { status: 503, tipo: JSON_T, cuerpo: "{}" } : { status: 200, tipo: JSON_T, cuerpo: UNA }));
    expect(cura.porPeticion).toEqual([["p", []]]);
    expect(cura.llamadas).toEqual([A, A, B]);
    const sigue = await cruzarCon(() => ({ status: 503, tipo: JSON_T, cuerpo: '{"error":"bd_no_disponible"}' }));
    expect(sigue.llamadas).toEqual([A, A, A, B, B, B]);
    expect(sinComparar(sigue.porPeticion[0][1])).toHaveLength(1);
  });

  it("ningún otro estado se reintenta (un 400 o un 404, una sola vez)", async () => {
    for (const status of [400, 404, 451, 500]) {
      const { llamadas } = await cruzarCon(() => ({ status, tipo: JSON_T, cuerpo: "{}" }));
      expect(llamadas, String(status)).toEqual([A, B]);
    }
  });

  it("un tiempo agotado dice la petición y el lado, es sin comparar, y la pasada sigue", async () => {
    const q = { id: "q", ruta: "/api/indicadores?indicador=z&nivel=y" };
    const { porPeticion, log } = await cruzarCon(
      (base, ruta) => (base === B && ruta.includes("indicador=x") ? "cuelga" : { status: 200, tipo: JSON_T, cuerpo: UNA }),
      { peticiones: [P, q], esperaMs: 30 },
    );
    expect(sinComparar(porPeticion[0][1])[0].despues).toMatch(/B: tiempo agotado/);
    expect(log.some((t) => t.startsWith("p: lado B (http://b.test): tiempo agotado"))).toBe(true);
    expect(porPeticion[1]).toEqual(["q", []]);
  });

  it("las de /api/ubicaciones byte a byte: reintentan el 503 y, si no son 200 y JSON, sin comparar", async () => {
    const ruta = "/api/ubicaciones?nivel=-1";
    const json = JSON.stringify([{ clave: "id:1", nombre: "x" }]);
    const ok = await cruzarCon(() => ({ status: 200, tipo: JSON_T, cuerpo: json }), { peticiones: [], byteABytes: [ruta] });
    expect(ok.porPeticion[0][1]).toEqual([]);
    const otra = await cruzarCon((base) => ({ status: 200, tipo: JSON_T, cuerpo: base === A ? json : "[]" }), { peticiones: [], byteABytes: [ruta] });
    expect(otra.porPeticion[0][1].map((d) => d.columna)).toEqual(["bytes"]);
    const dos503 = await cruzarCon(() => ({ status: 503, tipo: JSON_T, cuerpo: "{}" }), { peticiones: [], byteABytes: [ruta] });
    expect(dos503.llamadas).toHaveLength(6);
    expect(sinComparar(dos503.porPeticion[0][1])).toHaveLength(1);
    const html = await cruzarCon(() => ({ status: 200, tipo: "text/html", cuerpo: "<html></html>" }), { peticiones: [], byteABytes: [ruta] });
    expect(sinComparar(html.porPeticion[0][1])).toHaveLength(1);
  });

  it("dos HTML distintos más allá de los 2.000 primeros caracteres se ven (huella del texto entero)", async () => {
    const pagina = (fin: string) => `<html>${"x".repeat(3000)}${fin}</html>`;
    const { porPeticion } = await cruzarCon((base) => ({ status: 404, tipo: HTML, cuerpo: pagina(base === A ? "a" : "b") }), {
      esperada: { estado: 404, tipo: "text/html", json: false, filas: null },
    });
    expect(porPeticion[0][1].length).toBeGreaterThan(0);
  });
});

describe("el resumen del catálogo", () => {
  const ficha = (cobertura: unknown[], expresiones: unknown[], periodos: string[]) => ({
    indicadores: [{
      codigo: "x", variantes: [{ clave: "{}", niveles: [{ nivel: "pais", periodos }] }],
      fuentes: [{ sourceId: "a", expresiones }], cobertura,
    }],
  });
  const texto = (cuerpo: unknown) => resumir({ id: "c", ruta: "/api/indicadores", estado: 200, cabeceras: {}, cuerpo });
  const A = { sourceId: "a", nivel: "pais", orden: 0 };
  const B = { sourceId: "b", nivel: "pais", orden: 1 };

  it("el orden de `cobertura` y de las expresiones de cada fuente no cuenta (no es contenido); su contenido, sí", () => {
    expect(texto(ficha([A, B], ["{}", "{\"n\":1}"], ["2020", "2021"]))).toBe(texto(ficha([B, A], ["{\"n\":1}", "{}"], ["2020", "2021"])));
    expect(texto(ficha([A, B], ["{}"], ["2020"]))).not.toBe(texto(ficha([A, { ...B, orden: 2 }], ["{}"], ["2020"])));
  });

  it("los periodos de una variante y un nivel (los que leen Series y el Gestor), con su orden y su contenido", () => {
    expect(texto(ficha([A], [], ["2020", "2021"]))).not.toBe(texto(ficha([A], [], ["2021", "2020"])));
    expect(texto(ficha([A], [], ["2020", "2021"]))).not.toBe(texto(ficha([A], [], ["2020"])));
  });
});

describe("la forma esperada de cada petición", () => {
  it("sale de nuevo/: estado, tipo y filas (salvo `sin-filas`)", () => {
    const n = (estado: number, tipo: string) => `# peticion\tx\n# estado\t${estado}\n# content-type\t${tipo}\n`;
    expect(formaEsperada(P, n(200, "application/json"))).toEqual(CON_FILAS);
    expect(formaEsperada({ ...P, opciones: ["sin-filas"] }, n(200, "application/json"))).toEqual({ ...CON_FILAS, filas: false });
    // Sin filas en viejo/ y con ellas en nuevo/ (un cambio aprobado): en `cruzar` el lado A no las trae.
    expect(formaEsperada(P, n(451, "application/json"))).toEqual({ estado: 451, tipo: JSON_T, json: true, filas: null });
    expect(formaEsperada({ id: "g", ruta: "/api/hierarchy" }, n(404, HTML))).toEqual({ estado: 404, tipo: "text/html", json: false, filas: null });
    expect(formaEsperada(P, null)).toBeNull();
    expect(comprobarForma({ estado: 200 }, null)).toMatch(/sin forma esperada/);
  });

  it("el indicador, el nivel y el mínimo de filas salen de nuevo/ (el indicador vivo de un alias), o de la ruta", () => {
    const alias = { id: "a", ruta: "/api/indicadores?indicador=pib_ppp&nivel=pais" };
    const dato = "# peticion\ta\n# resumen\tdato\n# estado\t200\n# content-type\tapplication/json\n"
      + '# dato.indicador\t"pib"\n# dato.nivel\t"pais"\n## items\t189\n';
    expect(formaEsperada(alias, dato)).toMatchObject({ indicador: "pib", nivel: "pais", minFilas: 95 });
    const deAntes = "# peticion\ta\n# estado\t200\n# content-type\tapplication/json\n"
      + '# cuerpo\t{"indicador":"pib","nivel":"pais","periodo":"2031"}\n## items\t3\n';
    expect(formaEsperada(alias, deAntes)).toMatchObject({ indicador: "pib", nivel: "pais", minFilas: 2 });
    const sinNada = "# peticion\ta\n# estado\t200\n# content-type\tapplication/json\n# cuerpo\tsha1:0123456789ab\n";
    expect(formaEsperada(alias, sinNada)).toMatchObject({ indicador: "pib_ppp", nivel: "pais", minFilas: 0 });
  });

  it("toda petición de la red tiene su forma (su nuevo/); `sin-filas` solo en peticiones de valores", () => {
    for (const p of leerPeticiones()) {
      const f = formaEsperada(p);
      expect(f, p.id).not.toBeNull();
      if (p.opciones?.includes("sin-filas")) expect(f!.filas, p.id).toBe(false);
    }
  });

  it("comprobarForma: cada motivo", () => {
    const r = (estado: number, tipo: string, cuerpo: unknown, json = true) => ({ estado, cabeceras: new Headers({ "content-type": tipo }), cuerpo, json });
    expect(comprobarForma(r(200, "application/json; charset=utf-8", { indicador: "x", nivel: "y", items: [1] }), CON_FILAS)).toBeNull();
    expect(comprobarForma({ estado: 0, error: "tiempo agotado tras 3 s" }, CON_FILAS)).toBe("tiempo agotado tras 3 s");
    expect(comprobarForma(r(200, "text/plain", { items: [1] }), CON_FILAS)).toMatch(/content-type/);
    expect(comprobarForma(r(200, "application/json", { "(texto)": "" }, false), CON_FILAS)).toMatch(/no es JSON/);
    expect(comprobarForma(r(200, "application/json", [1, 2]), FORMA_JSON_200)).toBeNull();
  });
});

describe("pedir nunca lanza", () => {
  it("un cuerpo que no es JSON: json falso y la huella del texto entero; sin respuesta: estado 0 y por qué", async () => {
    const { fetchFn } = fetchDe(() => ({ status: 200, tipo: "text/html", cuerpo: "<html>" }));
    const r = await pedir(A, P, { fetchFn });
    expect(r).toMatchObject({ estado: 200, json: false, huellaTexto: expect.stringMatching(/^sha1:/) });
    const cuelga = fetchDe(() => "cuelga");
    expect(await pedir(A, P, { fetchFn: cuelga.fetchFn, esperaMs: 20 })).toMatchObject({ estado: 0, error: expect.stringMatching(/tiempo agotado/) });
    const roto = await pedir(A, P, { fetchFn: (() => Promise.reject(new Error("ECONNREFUSED"))) as unknown as typeof fetch });
    expect(roto).toMatchObject({ estado: 0, error: "sin respuesta: ECONNREFUSED" });
    const reintentos = fetchDe(() => ({ status: 503, tipo: JSON_T, cuerpo: "{}" }));
    expect((await pedirConReintentos(A, P, { fetchFn: reintentos.fetchFn, reintentos: 2 })).estado).toBe(503);
    expect(reintentos.llamadas).toHaveLength(3);
  });
});

describe("tiempos: la lógica de red", () => {
  it("una tirada cuenta los cuerpos que no son JSON, las filas y las respuestas perdidas", async () => {
    const vistos: string[] = [];
    const pedirFn = async (url: URL) => {
      vistos.push(url.href);
      const malo = url.searchParams.get("periodo") === "2001";
      return malo
        ? { estado: 0, ms: 5, bytes: 0, bytesGzip: 0, json: false, filas: null, error: "tiempo agotado tras 1 s" }
        : { estado: 200, ms: 10, bytes: 100, bytesGzip: 50, json: true, filas: 3 };
    };
    const log: string[] = [];
    const t = await tirada(A, ["/api/x?periodo=2000", "/api/x?periodo=2001"], { pedirFn, log: (x: string) => log.push(x) });
    expect(t).toEqual({ ms: 15, bytes: 100, bytesGzip: 50, estados: [200, 0], filas: 3, noJson: 1 });
    expect(vistos).toHaveLength(2);
    expect(log).toEqual(["/api/x?periodo=2001 (http://a.test): tiempo agotado tras 1 s"]);
  });

  it("cruzar alterna A y B tirada a tirada, cada lado con sus medidas", async () => {
    const orden: string[] = [];
    const tiradaFn = async (base: string) => {
      orden.push(base === A ? "A" : "B");
      return { ms: base === A ? 10 : 20, bytes: 100, bytesGzip: 50, estados: [200], filas: 1, noJson: 0 };
    };
    const p = { id: "x", ruta: "/api/x?periodo=1" };
    const { a, b } = await medirCruzado(A, B, { tiradas: 3, coincide: () => true }, { peticiones: [p], tiradaFn, carga: () => null, log: () => {} });
    expect(orden.join("")).toBe("ABABABAB");
    const p95 = (m: { peticiones: unknown }) => (m.peticiones as Record<string, { p95_ms: number }>).x.p95_ms;
    expect([p95(a), p95(b)]).toEqual([10, 20]);
  });
});

// ── Los guiones enteros, contra dos servidores locales ──────────────────────

const servidores: http.Server[] = [];
afterEach(() => {
  for (const s of servidores.splice(0)) s.close();
});

async function servidor(responder: (url: string) => { status: number; tipo: string; cuerpo: string }) {
  const s = http.createServer((req, res) => {
    const r = responder(req.url ?? "/");
    res.writeHead(r.status, { "content-type": r.tipo }).end(r.cuerpo);
  });
  servidores.push(s);
  await new Promise<void>((ok) => s.listen(0, "127.0.0.1", () => ok()));
  return `http://127.0.0.1:${(s.address() as AddressInfo).port}`;
}

/** Corre un guion con la salida en una TUBERÍA (como `docker run … > fichero`). */
function correr(guion: string, args: string[]): Promise<{ codigo: number | null; salida: string }> {
  return new Promise((ok) => {
    const h = spawn(process.execPath, [guion, ...args], { cwd: WEB, stdio: ["ignore", "pipe", "pipe"] });
    let salida = "";
    h.stdout.on("data", (t) => (salida += t));
    h.on("close", (codigo) => ok({ codigo, salida }));
  });
}

describe("los guiones enteros", { timeout: 60_000 }, () => {
  it("paridad cruzar: con diferencias, el informe sale ENTERO por una tubería (> 64 KiB) y el código es 1", async () => {
    const filas = (d: number) => valores(Array.from({ length: 3000 }, (_, i) => ({ clave: `c${i}`, entidad_id: i, valor: i + d })), "poblacion", "pais");
    const a = await servidor(() => ({ status: 200, tipo: JSON_T, cuerpo: filas(0) }));
    const b = await servidor(() => ({ status: 200, tipo: JSON_T, cuerpo: filas(1) }));
    const { codigo, salida } = await correr("scripts/nucleo/paridad.mjs", ["cruzar", a, b, "--solo", "ind-d0-poblacion-pais"]);
    expect(salida.length).toBeGreaterThan(64 * 1024);
    expect(salida.trimEnd().split("\n").at(-1)).toMatch(/^cruzar: 1 peticiones, 0 iguales, 1 con diferencias .*3000 sin aprobar$/);
    expect(codigo).toBe(1);
  });

  it("paridad cruzar: los dos iguales y con su forma, código 0; los dos con 404, código 1", async () => {
    // Con el indicador y el nivel de la petición y tantas filas como su nuevo/ (189).
    const cuerpo = valores(Array.from({ length: 189 }, (_, i) => ({ clave: `c${i}`, valor: i })), "poblacion", "pais");
    const buena = await servidor(() => ({ status: 200, tipo: JSON_T, cuerpo }));
    const igual = await correr("scripts/nucleo/paridad.mjs", ["cruzar", buena, buena, "--solo", "ind-d0-poblacion-pais"]);
    expect(igual.salida).toMatch(/^= ind-d0-poblacion-pais$/m);
    expect(igual.codigo).toBe(0);
    const no = await servidor(() => ({ status: 404, tipo: "text/plain", cuerpo: "not found" }));
    const dos404 = await correr("scripts/nucleo/paridad.mjs", ["cruzar", no, no, "--solo", "ind-d0-poblacion-pais"]);
    expect(dos404.salida).toMatch(/1 sin comparar/);
    expect(dos404.codigo).toBe(1);
  });

  it("tiempos cruzar: B con un 200 vacío no es «rápido», es MAL y el código es 1", async () => {
    const a = await servidor(() => ({ status: 200, tipo: JSON_T, cuerpo: UNA }));
    const b = await servidor(() => ({ status: 200, tipo: JSON_T, cuerpo: "" }));
    const { codigo, salida } = await correr("scripts/nucleo/tiempos.mjs", [
      "cruzar", a, b, "--solo", "mundo-pib-pc-2023", "--tiradas", "2", "--carga", "1 1 1",
    ]);
    expect(salida).toMatch(/^MAL mundo-pib-pc-2023: .*no son JSON/m);
    expect(salida.trimEnd().split("\n").at(-1)).toMatch(/^tiempos: 0 de 1 dentro/);
    expect(codigo).toBe(1);
  });
});
