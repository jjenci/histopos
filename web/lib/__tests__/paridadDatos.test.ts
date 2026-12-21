// Red de la ruta de datos (generalización, fase 4, D0), sin red: lo que prometen el arnés de paridad
// (`scripts/nucleo/paridad.mjs`: el resumen del dato y `cruzar`, que compara dos servidores a la vez),
// el proxy mutante con que se prueba (`scripts/nucleo/mutar-dato.mjs`) y la puerta de tiempos
// (`scripts/nucleo/tiempos.mjs`). Las respuestas de ejemplo son respuestas reales de prod recortadas
// (`fixtures/paridad-datos/`: estado, cabeceras y cuerpo).

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  cruzarRespuestas,
  esPeticionDato,
  filtroSolo,
  huellaDiferencias,
  informeCruzado,
  jsonEstable,
  leerAprobadas,
  leerPeticiones,
  leerResumen,
  numeros12,
  resumenDatoPara,
  resumir,
} from "../../scripts/nucleo/paridad.mjs";
import { CLAVE_MUTADA, MUTACIONES, mutar, unidadCifra12 } from "../../scripts/nucleo/mutar-dato.mjs";
import {
  evaluarPuerta,
  filasDe,
  problemasDeBase,
  leerCarga,
  leerPeticionesTiempos,
  percentil,
  resumirTiradas,
  rutasDe,
  SUELO_MS,
  UMBRAL,
} from "../../scripts/nucleo/tiempos.mjs";

interface Respuesta {
  ruta: string;
  estado: number;
  cabeceras: Record<string, string>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  cuerpo: any;
}
interface Diferencia {
  peticion: string;
  clave: string;
  columna: string;
  antes: string;
  despues: string;
}

const DIR = path.join(__dirname, "fixtures", "paridad-datos");
const leer = (nombre: string): Respuesta => JSON.parse(readFileSync(path.join(DIR, `${nombre}.json`), "utf8"));
const peticion = (r: Respuesta) => ({ id: "x", ruta: r.ruta });
const resumenDe = (r: Respuesta) => resumir({ id: "x", ...r }, { dato: true });
const cruzar = (a: Respuesta, b: Respuesta) => cruzarRespuestas(peticion(a), a, b).difs as Diferencia[];
const etiquetas = (ds: Diferencia[]) => ds.map((d) => `${d.clave}·${d.columna}`);

const CON_REFERENCIA = leer("valores-con-referencia");
const REPARTIDOS = leer("valores-repartidos");
const NEGADA = leer("licencia-451");
const MAL_FORMADA = leer("peticion-400");
const CON_FUENTES = leer("valores-con-fuentes");

describe("el resumen del dato conserva lo que D3 tiene que conservar", () => {
  it("las respuestas de ejemplo son lo que dicen ser", () => {
    for (const r of [CON_REFERENCIA, REPARTIDOS, NEGADA, MAL_FORMADA]) expect(esPeticionDato(r.ruta), r.ruta).toBe(true);
    expect(CON_REFERENCIA.cuerpo.resolucion).toBeTruthy();
    expect(CON_REFERENCIA.cuerpo.referencia).toBeTruthy();
    expect(REPARTIDOS.cuerpo.items.some((i: { procedencia?: unknown }) => i.procedencia)).toBe(true);
    expect([NEGADA.estado, MAL_FORMADA.estado]).toEqual([451, 400]);
  });

  it("estado, periodo, fuente, dataset, licencia y referencia, cada uno en su cabecera; la resolución campo a campo", () => {
    const { cabeceras } = leerResumen(resumenDe(CON_REFERENCIA));
    expect(cabeceras.get("resumen")).toBe("dato");
    expect(cabeceras.get("estado")).toBe("200");
    const c = CON_REFERENCIA.cuerpo;
    for (const campo of ["periodo", "fuente", "dataset", "licencia", "referencia"]) {
      expect(campo in c, campo).toBe(true);
      expect(cabeceras.get(`dato.${campo}`), campo).toBe(jsonEstable(c[campo]));
    }
    const subcampos = Object.keys(c.resolucion);
    expect(subcampos).toEqual(expect.arrayContaining(["anio", "usada", "preferida", "sustitucion", "alternativas"]));
    for (const s of subcampos) expect(cabeceras.get(`dato.resolucion.${s}`), s).toBe(jsonEstable(c.resolucion[s]));
    // Nada del cuerpo va en una huella: se lee.
    expect([...cabeceras.values()].some((v: string) => v.startsWith("sha1:"))).toBe(false);
  });

  it("cada fila: su clave y, campo a campo, el valor a 12 cifras, su entidad, su serie y su procedencia", () => {
    for (const r of [CON_REFERENCIA, REPARTIDOS]) {
      const items = leerResumen(resumenDe(r)).listas.get("items");
      expect(items?.n).toBe(r.cuerpo.items.length);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const porClave = new Map<string, any>(items!.filas.map((f: string[]) => [f[0], JSON.parse(f[6])]));
      for (const it of r.cuerpo.items) {
        const { clave, ...resto } = it;
        const fila = porClave.get(clave);
        expect(fila, clave).toEqual(numeros12(resto));
        expect(fila.valor).toBe(Number(it.valor.toPrecision(12)));
        if (it.procedencia) expect(fila.procedencia).toEqual(numeros12(it.procedencia));
      }
    }
  });

  it("el 451 y el 400 se resumen con su estado, su error, su flag y la licencia que niega", () => {
    const { cabeceras } = leerResumen(resumenDe(NEGADA));
    expect(cabeceras.get("estado")).toBe("451");
    expect(cabeceras.get("cache-control")).toBe("no-store");
    expect(cabeceras.get("dato.error")).toBe(jsonEstable(NEGADA.cuerpo.error));
    expect(cabeceras.get("dato.flag")).toBe(jsonEstable(NEGADA.cuerpo.flag));
    expect(cabeceras.get("dato.licencia")).toBe(jsonEstable(NEGADA.cuerpo.licencia));
    const mal = leerResumen(resumenDe(MAL_FORMADA)).cabeceras;
    expect(mal.get("estado")).toBe("400");
    expect(mal.get("dato.error")).toBe(jsonEstable(MAL_FORMADA.cuerpo.error));
    // Un 451 que pasa a servirse (o al revés) es una diferencia.
    const servida = { ...NEGADA, estado: 200 };
    expect(etiquetas(cruzar(NEGADA, servida))).toEqual(["(cabecera)·estado"]);
  });

  it("12 cifras: el mismo dato sumado en otro orden no es una diferencia; la cifra 12, sí", () => {
    const con = (valor: number) => ({
      ...REPARTIDOS,
      cuerpo: { ...REPARTIDOS.cuerpo, items: [{ ...REPARTIDOS.cuerpo.items[0], valor }] },
    });
    expect(cruzar(con(6987690.617000001), con(6987690.617))).toEqual([]);
    expect(cruzar(con(6987690.617), con(6987690.617 + 1e-6))).toEqual([]); // cifra 13
    expect(etiquetas(cruzar(con(6987690.617), con(6987690.617 + unidadCifra12(6987690.617))))).toEqual([
      `items/${REPARTIDOS.cuerpo.items[0].clave}·resto.valor`,
    ]);
    // También dentro de la procedencia (pesos y valores de los orígenes).
    expect(numeros12({ a: [0.1 + 0.2], b: { c: 1 / 3 } })).toEqual({ a: [0.3], b: { c: 0.333333333333 } });
  });
});

describe("cruzar dos servidores", () => {
  const ESPERADAS: Record<string, (r: Respuesta) => string[]> = {
    "valor-cifra-12": (r) => [`items/${r.cuerpo.items[0].clave}·resto.valor`],
    fuente: () => ["(cabecera)·dato.fuente"],
    dataset: () => ["(cabecera)·dato.dataset"],
    periodo: () => ["(cabecera)·dato.periodo"],
    licencia: () => ["(cabecera)·dato.licencia"],
    "fila-de-mas": () => [`items/${CLAVE_MUTADA}·fila`],
    "fila-de-menos": (r) => [`items/${r.cuerpo.items.at(-1).clave}·fila`],
  };

  it("el mismo servidor dos veces: ninguna diferencia, y el informe dice «=»", () => {
    for (const r of [CON_REFERENCIA, REPARTIDOS, NEGADA, MAL_FORMADA]) expect(cruzar(r, r)).toEqual([]);
    const { texto, pendientes } = informeCruzado([["x", []]], []);
    expect(pendientes).toEqual([]);
    expect(texto).toMatch(/^= x$/m);
  });

  it("caza cada mutación del proxy, en la clave y la columna donde está", () => {
    expect(Object.keys(MUTACIONES).sort()).toEqual(Object.keys(ESPERADAS).sort());
    for (const r of [CON_REFERENCIA, REPARTIDOS]) {
      for (const [nombre, esperada] of Object.entries(ESPERADAS)) {
        const b = { ...r, cuerpo: mutar(nombre, r.cuerpo) };
        expect(b.cuerpo, nombre).not.toBe(r.cuerpo);
        expect(etiquetas(cruzar(r, b)), nombre).toEqual(esperada(r));
      }
    }
  });

  it("una diferencia sin aprobar sale con su clave, columna, antes y después, y cuenta", () => {
    const b = { ...CON_REFERENCIA, cuerpo: mutar("valor-cifra-12", CON_REFERENCIA.cuerpo) };
    const difs = cruzar(CON_REFERENCIA, b);
    const { texto, pendientes } = informeCruzado([["x", difs]], []);
    expect(pendientes).toHaveLength(1);
    const d = difs[0];
    expect(texto).toContain(`≠ x: 1 diferencias, 1 sin aprobar`);
    expect(texto).toContain(`${d.clave} · ${d.columna}: «${d.antes}» → «${d.despues}»`);
    expect(texto).toMatch(/1 sin aprobar$/);
  });

  it("con las mismas aprobadas: una regla con su huella aprueba ESA diferencia y no otra", () => {
    const b = { ...CON_REFERENCIA, cuerpo: mutar("licencia", CON_REFERENCIA.cuerpo) };
    const difs = cruzar(CON_REFERENCIA, b);
    const regla = leerAprobadas(`x\t(cabecera)\tdato.licencia\tla licencia se decide sobre las series servidas\t${huellaDiferencias(difs)}\n`);
    expect(informeCruzado([["x", difs]], regla).pendientes).toEqual([]);
    const otra = cruzar(CON_REFERENCIA, { ...CON_REFERENCIA, cuerpo: mutar("fuente", mutar("licencia", CON_REFERENCIA.cuerpo)) });
    expect(informeCruzado([["x", otra]], regla).pendientes.map((x: Diferencia) => x.columna)).toEqual(["dato.fuente"]);
  });
});

describe("cruzar: lo que se compara y cómo", () => {
  it("la lista `fuentes` (procedencia=1) se compara fila a fila", () => {
    const r = CON_FUENTES;
    expect(r.cuerpo.fuentes.length).toBeGreaterThan(0);
    const listas = leerResumen(resumenDe(r)).listas;
    expect(listas.get("fuentes")?.n).toBe(r.cuerpo.fuentes.length);
    const ultima = r.cuerpo.fuentes.at(-1);
    const b = { ...r, cuerpo: { ...r.cuerpo, fuentes: r.cuerpo.fuentes.slice(0, -1) } };
    expect(etiquetas(cruzar(r, b))).toEqual([`fuentes/${ultima.sourceId}·fila`]);
    const otra = { ...r, cuerpo: { ...r.cuerpo, fuentes: r.cuerpo.fuentes.map((f: { estado?: string }, i: number) => (i === 0 ? { ...f, estado: "otro" } : f)) } };
    expect(etiquetas(cruzar(r, otra))).toEqual([`fuentes/${r.cuerpo.fuentes[0].sourceId}·resto.estado`]);
  });

  it("decisión: ni el orden de las filas ni el de las claves cuentan (y un campo de más, sí)", () => {
    const r = CON_REFERENCIA;
    const alReves = (o: unknown): unknown =>
      Array.isArray(o) ? o.map(alReves) : o && typeof o === "object"
        ? Object.fromEntries(Object.keys(o).sort().reverse().map((k) => [k, alReves((o as Record<string, unknown>)[k])]))
        : o;
    const b = { ...r, cuerpo: alReves({ ...r.cuerpo, items: [...r.cuerpo.items].reverse() }) };
    expect(JSON.stringify(b.cuerpo)).not.toBe(JSON.stringify(r.cuerpo));
    expect(cruzar(r, b)).toEqual([]);
    const conCampo = { ...r, cuerpo: { ...r.cuerpo, extra: 1 } };
    expect(etiquetas(cruzar(r, conCampo))).toEqual(["(cabecera)·dato.extra"]);
  });

  it("entre dos servidores no hay forma vieja: una ruta que no es de la forma general compara `resto` entero", () => {
    // `formaGeneral` apagado: el resto de una fila de otra ruta es una columna, no campo a campo.
    const p = { id: "x", ruta: "/api/results?eleccion=e" };
    const r = (votos: number) => ({ estado: 200, cabeceras: {}, cuerpo: { items: [{ clave: "01", votos, otro: 1 }] } });
    expect((cruzarRespuestas(p, r(1), r(2)).difs as Diferencia[]).map((d) => `${d.clave}·${d.columna}`)).toEqual(["items/01·resto"]);
    // La de la forma general, sí campo a campo.
    const g = { id: "g", ruta: "/api/geom?nivel=0", opciones: ["forma-general"] };
    expect((cruzarRespuestas(g, r(1), r(2)).difs as Diferencia[]).map((d) => `${d.clave}·${d.columna}`)).toEqual(["items/01·resto.votos"]);
  });

  it("el informe marca `[aprobada]` solo lo aprobado", () => {
    const difs = cruzar(CON_REFERENCIA, { ...CON_REFERENCIA, cuerpo: mutar("fuente", mutar("licencia", CON_REFERENCIA.cuerpo)) });
    const lic = difs.filter((d) => d.columna === "dato.licencia");
    const regla = leerAprobadas(`x\t(cabecera)\tdato.licencia\tmotivo\t${huellaDiferencias(lic)}\n`);
    const { texto } = informeCruzado([["x", difs]], regla);
    expect(texto).toMatch(/^ {4}\[aprobada\] \(cabecera\) · dato\.licencia: /m);
    expect(texto).toMatch(/^ {4}\(cabecera\) · dato\.fuente: /m);
    expect(texto).toMatch(/1 sin aprobar$/);
  });
});

describe("qué peticiones se resumen como dato", () => {
  it("las de valores de /api/indicadores; no el catálogo, la ficha ni los metadatos", () => {
    expect(esPeticionDato("/api/indicadores?indicador=x&nivel=y")).toBe(true);
    expect(esPeticionDato("/api/indicadores?nivel=y")).toBe(false);
    expect(esPeticionDato("/api/indicadores")).toBe(false);
    expect(esPeticionDato("/api/indicadores?catalogo=1&indicador=x")).toBe(false);
    expect(esPeticionDato("/api/indicadores?indicador=x&meta=1")).toBe(false);
    expect(esPeticionDato("/api/geom?indicador=x")).toBe(false);
  });

  it("las que ya tenían viejo/ en la forma de antes siguen en ella (sus huellas no cambian); las nuevas, en la del dato", () => {
    const p = { id: "x", ruta: "/api/indicadores?indicador=x&nivel=y" };
    const deAntes = resumir({ id: "x", ...CON_REFERENCIA });
    expect(resumenDatoPara(p, deAntes)).toBe(false);
    expect(resumenDatoPara(p, resumenDe(CON_REFERENCIA))).toBe(true);
    expect(resumenDatoPara(p, null)).toBe(true);
    expect(resumenDatoPara({ id: "g", ruta: "/api/geom?nivel=0" }, null)).toBe(false);
    // En la red: todas las de la fase 4 (ind-d0-*) en la del dato, y las de antes que D3 regrabó (las
    // dos que la ruta general cambia: viejo/ y nuevo/ grabados a la vez, de prod y de la build de D3);
    // las demás de antes, en la suya.
    const REGRABADAS_D3 = new Set(["ind-poblacion-pais", "ind-pib-pc-usd-subregion"]);
    const peticiones = leerPeticiones();
    const d0 = peticiones.filter((x: { id: string }) => x.id.startsWith("ind-d0-") || REGRABADAS_D3.has(x.id));
    expect(d0.length).toBeGreaterThanOrEqual(47);
    for (const x of d0) expect(resumenDatoPara(x), x.id).toBe(true);
    for (const x of peticiones.filter((y: { id: string }) => !y.id.startsWith("ind-d0-") && !REGRABADAS_D3.has(y.id))) {
      expect(resumenDatoPara(x), x.id).toBe(false);
    }
  });

  it("--solo admite comodines", () => {
    const f = filtroSolo("ind-*,geom-uno");
    expect(["ind-a", "geom-uno", "geom-dos", "xind-a"].map(f)).toEqual([true, true, false, false]);
    expect(filtroSolo(null)("cualquiera")).toBe(true);
  });
});

describe("la puerta de tiempos", () => {
  const medida = (p95: number, extra: Record<string, unknown> = {}) => ({
    ruta: "/api/x", peticiones: 1, p95_ms: p95, estado: 200, errores: 0, no_json: 0, filas: 10, bytes: 1000, ...extra,
  });
  const conjunto = (peticiones: Record<string, unknown>) => ({ peticiones });

  it("percentiles por rango más cercano: de 20 medidas, el p50 es la décima y el p95 la decimonovena", () => {
    const xs = Array.from({ length: 20 }, (_, i) => 20 - i);
    expect(percentil(xs, 0.5)).toBe(10);
    expect(percentil(xs, 0.95)).toBe(19);
    expect(percentil([7], 0.95)).toBe(7);
    // Cuando k·n no es entero se redondea hacia arriba: de 7 medidas, el p95 es la peor; de 3, el p50 la del medio.
    expect(percentil([5, 1, 7, 3, 2, 6, 4], 0.95)).toBe(7);
    expect(percentil([3, 1, 2], 0.5)).toBe(2);
  });

  it(`acepta hasta max(${UMBRAL} × p95 base, p95 base + ${SUELO_MS} ms) y rechaza por encima`, () => {
    const base = conjunto({ rapida: medida(40), lenta: medida(2000) });
    expect(evaluarPuerta(base, conjunto({ rapida: medida(65), lenta: medida(2200) })).ok).toBe(true);
    // La rápida: el suelo manda (65 ms y no 44); la lenta: el umbral (2.200 ms y no 2.025).
    const r1 = evaluarPuerta(base, conjunto({ rapida: medida(65.1), lenta: medida(2200) }));
    expect(r1.ok).toBe(false);
    expect(r1.filas.filter((f) => !f.ok).map((f) => [f.id, f.limite])).toEqual([["rapida", 65]]);
    const r2 = evaluarPuerta(base, conjunto({ rapida: medida(30), lenta: medida(2200.1) }));
    expect(r2.filas.filter((f) => !f.ok).map((f) => [f.id, f.limite])).toEqual([["lenta", 2200]]);
    // Más rápida que la base: dentro.
    expect(evaluarPuerta(base, conjunto({ rapida: medida(1), lenta: medida(1) })).ok).toBe(true);
    // Umbral y suelo se pueden pedir.
    expect(evaluarPuerta(base, conjunto({ rapida: medida(41), lenta: medida(2000) }), { umbral: 1, sueloMs: 0 }).ok).toBe(false);
  });

  it("rechaza un estado HTTP distinto, una tirada que no es 2xx y una petición que falta en un lado", () => {
    const base = conjunto({ a: medida(100) });
    expect(evaluarPuerta(base, conjunto({ a: medida(10, { estado: 503 }) })).filas[0].motivo).toMatch(/estado 200 → 503/);
    expect(evaluarPuerta(base, conjunto({ a: medida(10, { errores: 1 }) })).ok).toBe(false);
    const falta = evaluarPuerta(base, conjunto({}));
    expect(falta.ok).toBe(false);
    expect(falta.filas[0]).toMatchObject({ ok: false, motivo: expect.stringMatching(/no se midió/) });
    const sobra = evaluarPuerta(conjunto({}), conjunto({ a: medida(10) }));
    expect(sobra.ok).toBe(false);
    expect(sobra.filas[0]).toMatchObject({ ok: false, motivo: expect.stringMatching(/no está en la base/) });
  });

  it("una respuesta vacía, HTML o sin filas no es «rápida»: falla aunque tarde 1 ms", () => {
    const base = conjunto({ a: medida(50) });
    const motivo = (extra: Record<string, unknown>) => evaluarPuerta(base, conjunto({ a: medida(1, extra) })).filas[0];
    expect(motivo({ no_json: 21 })).toMatchObject({ ok: false, motivo: expect.stringMatching(/no son JSON/) });
    expect(motivo({ filas: 0 })).toMatchObject({ ok: false, motivo: expect.stringMatching(/sin filas/) });
    expect(motivo({ filas: null })).toMatchObject({ ok: false, motivo: expect.stringMatching(/sin filas/) });
    expect(motivo({ bytes: 499 })).toMatchObject({ ok: false, motivo: expect.stringMatching(/se desploman/) });
    // La mitad justa de los bytes, y más filas o bytes que la base, sí valen.
    expect(motivo({ bytes: 500, filas: 11 }).ok).toBe(true);
    expect(motivo({ bytes: 5000 }).ok).toBe(true);
  });

  it("las filas de una respuesta: sus `items` o, en una de `/api/datos`, sus valores", () => {
    expect(filasDe({ items: [1, 2, 3] })).toBe(3);
    expect(filasDe({ items: [] })).toBe(0);
    expect(filasDe({ v: 1, filas: { s: [0, 0], u: [0, 1], p: [0, 0], v: [7, 8] } })).toBe(2);
    expect(filasDe({ partidos: [1] })).toBeNull();
    expect(filasDe(null)).toBeNull();
  });

  it("compara el mismo caso: otra ruta u otro número de peticiones por tirada (60 → 1) no pasa", () => {
    const base = conjunto({ s: medida(5000, { ruta: "/api/serie", peticiones: 60 }) });
    expect(evaluarPuerta(base, conjunto({ s: medida(50, { ruta: "/api/serie", peticiones: 1 }) })).filas[0]).toMatchObject({
      ok: false,
      motivo: expect.stringMatching(/otro caso/),
    });
    expect(evaluarPuerta(base, conjunto({ s: medida(50, { ruta: "/api/otra", peticiones: 60 }) })).ok).toBe(false);
    expect(evaluarPuerta(base, conjunto({ s: medida(5000, { ruta: "/api/serie", peticiones: 60 }) })).ok).toBe(true);
  });

  it("grabar no acepta una base con errores, cuerpos que no son JSON o peticiones sin filas", () => {
    expect(problemasDeBase(conjunto({ a: medida(10), b: medida(20) }))).toEqual([]);
    expect(problemasDeBase(conjunto({ a: medida(10, { errores: 2 }) }))).toEqual(["a: 2 respuestas que no son 2xx"]);
    expect(problemasDeBase(conjunto({ a: medida(10, { no_json: 1 }) }))).toEqual(["a: 1 respuestas que no son JSON"]);
    expect(problemasDeBase(conjunto({ a: medida(10, { filas: 0 }) }))).toEqual(["a: sin filas"]);
    expect(problemasDeBase(conjunto({}))).toEqual(["ninguna petición medida"]);
  });

  it("resume las tiradas: p50, p95, mínimo, máximo, bytes, errores y la primera aparte", () => {
    const t = (ms: number, estado = 200) => ({ ms, bytes: 1000, bytesGzip: 300, estados: [estado] });
    const r = resumirTiradas({ ruta: "/api/x", n: 1, primera: t(900), tiradas: Array.from({ length: 20 }, (_, i) => t(i + 1)) });
    expect(r).toMatchObject({ p50_ms: 10, p95_ms: 19, min_ms: 1, max_ms: 20, bytes: 1000, bytes_gzip: 300, primera_ms: 900, errores: 0, estado: 200 });
    const conError = resumirTiradas({ ruta: "/api/x", n: 1, primera: t(1, 503), tiradas: [t(1), t(2, 500)] });
    expect(conError).toMatchObject({ errores: 2, estado: 500 });
    // Sin respuesta (estado 0) es un error; los cuerpos que no son JSON se cuentan en todas, la primera
    // incluida; las filas son las de la última tirada.
    const raro = resumirTiradas({
      ruta: "/api/x", n: 1,
      primera: { ...t(1), noJson: 1, filas: 0 },
      tiradas: [{ ...t(1, 0), noJson: 1, filas: 0 }, { ...t(2), filas: 7 }],
    });
    expect(raro).toMatchObject({ errores: 1, no_json: 2, filas: 7 });
  });

  it("la lista fija: periodo fijado en cada una y la serie mundial como 60 peticiones anuales", () => {
    const ps = leerPeticionesTiempos();
    expect(ps.length).toBeGreaterThanOrEqual(8);
    // Las electorales (fase 5, P0; desde P11 por `/api/datos`) fijan su periodo con la fecha de la elección
    // (`t=`); las demás son de la ruta del dato con `periodo=`.
    const electorales = ps.filter((p) => p.id.startsWith("electoral-"));
    expect(electorales).toHaveLength(4);
    for (const p of electorales) expect(p.ruta, p.id).toMatch(/^\/api\/datos\?.*[?&]t=\d{4}-\d{2}-\d{2}$/);
    for (const p of ps.filter((x) => !electorales.includes(x))) {
      expect(esPeticionDato(p.ruta), p.id).toBe(true);
      expect(p.serie !== undefined || /[?&]periodo=/.test(p.ruta), p.id).toBe(true);
    }
    const series = ps.filter((p) => p.serie);
    expect(series).toHaveLength(1);
    const rutas = rutasDe(series[0]);
    expect(rutas).toHaveLength(60);
    expect(rutas[0]).toMatch(/&periodo=1972$/);
    expect(rutas[59]).toMatch(/&periodo=2031$/);
    expect(() => leerPeticionesTiempos("a\t/api/x\tserie=2031-1972\n")).toThrow(/serie=/);
    expect(() => leerPeticionesTiempos("a\t/api/x?periodo=1\tserie=1972-2031\n")).toThrow(/periodo/);
  });

  it("la carga: tres números del argumento o de un /proc/loadavg", () => {
    expect(leerCarga({ carga: "13.80 15.82 16.69 3/1337 248707" })).toEqual({ "1m": 13.8, "5m": 15.82, "15m": 16.69, origen: "argumento" });
    expect(leerCarga({ carga: "nada" })).toBeNull();
    expect(leerCarga({ loadavg: "/no/existe" })).toBeNull();
  });
});
