// @vitest-environment node
//
// El SQL de `/api/datos` (fase 4, D2) contra una BD REAL, OPT-IN: `DATABASE_URL_DATOS_TEST=postgres://…`
// (sin ella, se salta, como `ambitoViejo.test.ts`). Solo lee. Son los únicos tests que cazan una
// mutación del SQL de `lib/datos/leer.ts` y `lib/datos/rollup.ts`; el resto de la ruta se prueba con
// la BD doblada (`datosRuta.test.ts`). Lo que fija, con los datos de la BD del PC:
//   · la lectura da UNA fila por entidad y periodo, del nivel y la edición pedidos, y el filtro por
//     ámbito (por el camino de `ubicacion_nivel`) y por entidades sueltas;
//   · `vigente`: cada entidad su último periodo;
//   · la reconstrucción da, entidad a entidad, lo mismo que `getObservacionesRollup` +
//     `combinarRollup` de antes (la renta de las comunidades de 2023, el PIB per cápita de España de
//     2022), y varios periodos a la vez lo mismo que cada uno por separado. Desde la fase 4 (D3) la
//     versión vieja ya no está: su salida va grabada de producción (`fixtures/rollupDeHoy.json`).

import { describe, expect, it, vi } from "vitest";

const urlBd = process.env.DATABASE_URL_DATOS_TEST;

vi.mock("@/lib/db", async (importOriginal) => {
  if (process.env.DATABASE_URL_DATOS_TEST) process.env.DATABASE_URL = process.env.DATABASE_URL_DATOS_TEST;
  return importOriginal();
});

import { sql } from "@/lib/db";
import { indicadorAgg } from "@/lib/core/indicadores";
import { pesoDe } from "@/lib/core/rollup";
import rollupDeHoy from "./fixtures/rollupDeHoy.json";
import { consultaLectura, filasEnLotes, type FilaLectura } from "@/lib/datos/leer";
import { cerrarFila, consultaRollup, nivelesConDato, type FilaRollup } from "@/lib/datos/rollup";
import { fichaIndicador, varianteDefecto } from "@/lib/datos/resolver";
import { leerPeticion, ubicacionDeFila, type RespuestaDatos } from "@/lib/core/datos";
import { servirDatos } from "@/lib/datos/servir";
import type { Herencia } from "@/lib/datos/herencia";
import type { PlanLectura } from "@/lib/datos/resolver";

const plan = (p: Partial<PlanLectura> & Pick<PlanLectura, "sourceId" | "nivelObs" | "periodos">): PlanLectura => ({
  variante: {}, frecuencia: "anual", completar: false, anios: [], flags: null, unidad: null, ...p,
});

async function lectura(q: Parameters<typeof consultaLectura>[0]): Promise<FilaLectura[]> {
  const out: FilaLectura[] = [];
  await filasEnLotes(consultaLectura(q), (f) => out.push(f as FilaLectura));
  return out;
}

async function entidadDe(esquema: string, codigo: string): Promise<number> {
  const [f] = await sql<{ id: number }[]>`
    SELECT k.entidad_id::float8 AS id FROM geo.entidad_codigo k
     WHERE k.esquema = ${esquema} AND k.codigo = ${codigo} AND k.vigencia @> current_date
     ORDER BY k.primario DESC LIMIT 1`;
  return f!.id;
}

describe.skipIf(!urlBd)("SQL de /api/datos contra la BD", () => {
  const POB = { normalizacion: "total" };
  const RENTA = { normalizacion: "per_capita" };

  it("la lectura: una fila por entidad y periodo, del nivel y la edición pedidos", { timeout: 60_000 }, async () => {
    const filas = await lectura({
      indicador: "poblacion", dimensiones: POB, vigente: false, filtro: { tipo: "todo" },
      plan: plan({ sourceId: "ine_datos_abiertos", nivelObs: "provincia", periodos: ["2020", "2021"], variante: {} }),
    });
    const claves = filas.map((f) => `${f[0]} ${f[2]}`);
    expect(new Set(claves).size).toBe(claves.length);
    expect(filas.length).toBe(104);
    expect(new Set(filas.map((f) => f[2]))).toEqual(new Set(["2020", "2021"]));
    // La serie de menor id gana entre las que dan la misma entidad (DISTINCT ON … fs.id).
    for (const f of filas) expect(typeof f[4]).toBe("number");
  });

  it("el filtro por ámbito (camino de ubicacion_nivel) y por entidades sueltas", { timeout: 60_000 }, async () => {
    const espana = await entidadDe("iso_3166_1_alpha3", "ESP");
    const madrid = await entidadDe("ine_provincia", "28");
    const ambito = await lectura({
      indicador: "poblacion", dimensiones: POB, vigente: false,
      filtro: { tipo: "anclas", cartografia: "ign_es", anclas: [espana], entidades: [espana] },
      plan: plan({ sourceId: "ine_datos_abiertos", nivelObs: "provincia", periodos: ["2021"] }),
    });
    expect(ambito.length).toBe(52);
    const sueltas = await lectura({
      indicador: "poblacion", dimensiones: POB, vigente: false, filtro: { tipo: "entidades", entidades: [madrid] },
      plan: plan({ sourceId: "ine_datos_abiertos", nivelObs: "provincia", periodos: ["2021"] }),
    });
    expect(sueltas.map((f) => f[0])).toEqual([madrid]);
    // Un ámbito sin esas unidades (Francia en el IGN) no da ninguna.
    const francia = await entidadDe("iso_3166_1_alpha3", "FRA");
    const fuera = await lectura({
      indicador: "poblacion", dimensiones: POB, vigente: false,
      filtro: { tipo: "anclas", cartografia: "ign_es", anclas: [francia], entidades: [francia] },
      plan: plan({ sourceId: "ine_datos_abiertos", nivelObs: "provincia", periodos: ["2021"] }),
    });
    expect(fuera).toEqual([]);
  });

  it("el filtro rápido del ámbito (por país, por profundidad, sin canónicas) da lo mismo; con unidades ajenas, hacen falta las canónicas", { timeout: 60_000 }, async () => {
    const espana = await entidadDe("iso_3166_1_alpha3", "ESP");
    const rapido = await lectura({
      indicador: "poblacion", dimensiones: POB, vigente: false,
      filtro: { tipo: "anclas", cartografia: "ign_es", anclas: [espana], entidades: [espana], porPais: true, profundidad: 2, canonicas: false },
      plan: plan({ sourceId: "ine_datos_abiertos", nivelObs: "provincia", periodos: ["2021"] }),
    });
    expect(rapido.length).toBe(52);
    // Otra profundidad no deja ninguna provincia.
    const otra = await lectura({
      indicador: "poblacion", dimensiones: POB, vigente: false,
      filtro: { tipo: "anclas", cartografia: "ign_es", anclas: [espana], entidades: [espana], porPais: true, profundidad: 3, canonicas: false },
      plan: plan({ sourceId: "ine_datos_abiertos", nivelObs: "provincia", periodos: ["2021"] }),
    });
    expect(otra).toEqual([]);
    // Los estados de EE. UU. en CGAZ son unidades cuya canónica es la de Natural Earth (la del dato).
    const usa = await entidadDe("iso_3166_1_alpha3", "USA");
    const estados = (canonicas: boolean) => lectura({
      indicador: "poblacion", dimensiones: POB, vigente: false,
      filtro: { tipo: "anclas", cartografia: "geoboundaries_cgaz", anclas: [usa], entidades: [usa], porPais: true, profundidad: 1, canonicas },
      plan: plan({ sourceId: "bea_regional", nivelObs: "adm1", periodos: ["2023"] }),
    });
    const con = await estados(true);
    expect(con.length).toBeGreaterThanOrEqual(50);
    expect((await estados(false)).length).toBeLessThan(con.length);
  });

  it("herencia completarPorComodin: Andalucía con completar = INE 2021 reconstruido (8.472.407); sin herencia, Eurostat 2025 (8.676.713)", { timeout: 120_000 }, async () => {
    const espana = await entidadDe("iso_3166_1_alpha3", "ESP");
    const andalucia = await entidadDe("ine_ccaa", "01");
    const pedir = async (herencia?: Partial<Herencia>) => {
      const l = leerPeticion(`m=${JSON.stringify({ indicador: "poblacion", dimensiones: POB })}&ambito=id:${espana}&cartografia=ign_es&nivel=ccaa&completar=1`);
      if (!l.ok) throw new Error(JSON.stringify(l.errores));
      return servirDatos(l.peticion, herencia ? { herencia } : {});
    };
    const valor = (r: RespuestaDatos) => {
      const i = r.filas.s.findIndex((_, j) => r.ubicaciones[ubicacionDeFila(r.filas, j)]!.entidad === andalucia);
      return { v: r.filas.v[i], periodo: r.periodos[r.filas.p[i]!]!.periodo, fuente: r.series[r.filas.s[i]!]!.sourceId, rec: r.filas.o?.[i]?.tipo };
    };
    expect(valor(await pedir())).toEqual({ v: 8472407, periodo: "2021", fuente: "ine_datos_abiertos", rec: "reconstruido" });
    expect(valor(await pedir({ completarPorComodin: false }))).toEqual({ v: 8676713, periodo: "2025", fuente: "eurostat_dissemination", rec: undefined });
  });

  it("herencia frecuenciaPorUltimoPeriodo: tipo_interes nacional sin año = la diaria (2026-09-10); sin herencia, la mensual", { timeout: 60_000 }, async () => {
    const espana = await entidadDe("iso_3166_1_alpha3", "ESP");
    const pedir = async (herencia?: Partial<Herencia>) => {
      const l = leerPeticion(`m={"indicador":"tipo_interes"}&ambito=id:${espana}&cartografia=ign_es&nivel=nacional`);
      if (!l.ok) throw new Error(JSON.stringify(l.errores));
      const r = await servirDatos(l.peticion, herencia ? { herencia } : {});
      const n = r.medidas[0]!.porNivel.nacional!;
      return { frecuencia: n.frecuencia, periodo: n.periodoServido, v: r.filas.v[0] };
    };
    expect(await pedir()).toEqual({ frecuencia: "diaria", periodo: "2026-09-10", v: 2.4 });
    expect(await pedir({ frecuenciaPorUltimoPeriodo: false })).toEqual({ frecuencia: "mensual", periodo: "2026-M07", v: 3.21 });
  });

  it("herencia frecuenciaPorUltimoPeriodo con año: 1985 = la diaria (11,81), 2025 = la mensual (2025-M12, 3,14); sin herencia, 1985 sin dato", { timeout: 60_000 }, async () => {
    const espana = await entidadDe("iso_3166_1_alpha3", "ESP");
    const pedir = async (indicador: string, t: string | null, herencia?: Partial<Herencia>) => {
      const l = leerPeticion(`m={"indicador":"${indicador}"}&ambito=id:${espana}&cartografia=ign_es&nivel=nacional${t ? `&t=${t}` : ""}`);
      if (!l.ok) throw new Error(JSON.stringify(l.errores));
      const r = await servirDatos(l.peticion, herencia ? { herencia } : {});
      const n = r.medidas[0]!.porNivel.nacional!;
      return { estado: n.estado, frecuencia: n.frecuencia, periodo: n.periodoServido, v: r.filas.v[0] };
    };
    // Lo de hoy (`/api/indicadores?indicador=tipo_interes&nivel=nacion&periodo=…`).
    expect(await pedir("tipo_interes", "1985")).toEqual({ estado: "ok", frecuencia: "diaria", periodo: "1985-12-31", v: 11.81 });
    expect(await pedir("tipo_interes", "2025")).toEqual({ estado: "ok", frecuencia: "mensual", periodo: "2025-M12", v: 3.14 });
    expect(await pedir("tipo_interes", "1985", { frecuenciaPorUltimoPeriodo: false })).toMatchObject({ estado: "sin_dato", frecuencia: "mensual", v: undefined });
    // La del ÚLTIMO periodo, no la del primero: en `tipo_cambio` la mensual empieza en 1979 y la diaria en 1999.
    expect(await pedir("tipo_cambio", null)).toEqual({ estado: "ok", frecuencia: "diaria", periodo: "2026-09-10", v: 1.1616 });
  });

  it("herencia entidadesFueraDeLaJerarquia: renta municipal de 2015 = 6.762 con Cerdedo y Cotobade (también con completar); sin herencia, 6.760", { timeout: 120_000 }, async () => {
    const espana = await entidadDe("iso_3166_1_alpha3", "ESP");
    const pedir = async (completar: boolean, herencia?: Partial<Herencia>) => {
      const l = leerPeticion(`m=${JSON.stringify({ indicador: "renta", dimensiones: RENTA })}&ambito=id:${espana}&cartografia=ign_es&nivel=municipio&t=2015${completar ? "&completar=1" : ""}`);
      if (!l.ok) throw new Error(JSON.stringify(l.errores));
      const r = await servirDatos(l.peticion, herencia ? { herencia } : {});
      const v = new Map(r.filas.v.map((x, i) => [r.ubicaciones[ubicacionDeFila(r.filas, i)]!.entidad, x]));
      return { n: r.filas.v.length, cerdedo: v.get(568708), cotobade: v.get(568709) };
    };
    expect(await pedir(false)).toEqual({ n: 6762, cerdedo: 21238, cotobade: 24525 });
    expect(await pedir(true)).toEqual({ n: 6762, cerdedo: 21238, cotobade: 24525 });
    expect(await pedir(false, { entidadesFueraDeLaJerarquia: false })).toEqual({ n: 6760, cerdedo: undefined, cotobade: undefined });
  });

  it("herencia sinReconstruirDesdeDebajoDelPais: por países con completar y la cartografía de defecto, EE. UU. no sale de sus estados (como hoy); sin herencia, sí", { timeout: 120_000 }, async () => {
    const mundo = await entidadDe("agregado_bm", "WLD");
    const usa = await entidadDe("iso_3166_1_alpha3", "USA");
    const PIB = { moneda: "USD", precios: "constantes", anyo_base: "2017", conversion: "mercado", normalizacion: "total" };
    const pedir = async (m: object, t: string | null, herencia?: Partial<Herencia>) => {
      const l = leerPeticion(`m=${JSON.stringify(m)}&ambito=id:${mundo}&cartografia=geoboundaries_cgaz&nivel=pais&completar=1${t ? `&t=${t}` : ""}`);
      if (!l.ok) throw new Error(JSON.stringify(l.errores));
      return servirDatos(l.peticion, herencia ? { herencia } : {});
    };
    const deUsa = (r: RespuestaDatos) => r.filas.v.filter((_, i) => r.ubicaciones[ubicacionDeFila(r.filas, i)]!.entidad === usa);
    // Desde D6a, `completarSoloEnEscaleraDeHoy` también corta aquí (el país no está en la escalera de
    // hoy: `completar` se lee como no pedido). Para ver este interruptor solo, se apaga aquel.
    const SIN_ESE_CORTE = { completarSoloEnEscaleraDeHoy: false };
    const SIN_LOS_DOS = { ...SIN_ESE_CORTE, sinReconstruirDesdeDebajoDelPais: false };
    expect((await pedir({ indicador: "pib", dimensiones: PIB }, null)).filas.v).toEqual([]);
    expect((await pedir({ indicador: "pib", dimensiones: PIB }, null, SIN_ESE_CORTE)).filas.v).toEqual([]);
    expect(deUsa(await pedir({ indicador: "pib", dimensiones: PIB }, null, { sinReconstruirDesdeDebajoDelPais: false }))).toEqual([]);
    expect(deUsa(await pedir({ indicador: "pib", dimensiones: PIB }, null, SIN_LOS_DOS))).toEqual([23817947]);
    // La población de 1950: hoy, 236 países del WPP; con la reconstrucción desde debajo, solo EE. UU.
    expect((await pedir({ indicador: "poblacion", dimensiones: POB }, "1950")).filas.v).toHaveLength(236);
    expect((await pedir({ indicador: "poblacion", dimensiones: POB }, "1950", SIN_ESE_CORTE)).filas.v).toHaveLength(236);
    expect((await pedir({ indicador: "poblacion", dimensiones: POB }, "1950", SIN_LOS_DOS)).filas.v).toHaveLength(1);
  });

  it("herencia sinReconstruirDesdeDebajoDelPais: EE. UU. no sale reconstruido en nacional ni en pais en ninguna cartografía; España sí, por la escalera de hoy; las subregiones y regiones, desde sus países", { timeout: 300_000 }, async () => {
    const mundo = await entidadDe("agregado_bm", "WLD");
    const usa = await entidadDe("iso_3166_1_alpha3", "USA");
    const PIB = { moneda: "USD", precios: "constantes", anyo_base: "2017", conversion: "mercado", normalizacion: "total" };
    const servir = async (q: string, herencia?: Partial<Herencia>) => {
      const l = leerPeticion(q);
      if (!l.ok) throw new Error(JSON.stringify(l.errores));
      return servirDatos(l.peticion, herencia ? { herencia } : {});
    };
    const reconstruidas = (r: RespuestaDatos) => r.filas.v.flatMap((v, i) =>
      r.filas.o?.[i]?.tipo === "reconstruido" ? [`${r.ubicaciones[ubicacionDeFila(r.filas, i)]!.codigo}=${v}`] : []);
    // Con lo de hoy y sin `completarSoloEnEscaleraDeHoy` (D6a), que si no ya corta fuera de la escalera de hoy.
    for (const herencia of [undefined, { completarSoloEnEscaleraDeHoy: false }]) for (const carto of ["geoboundaries_cgaz", "natural_earth", "un_m49", "ign_es"]) {
      for (const nivel of ["nacional", "pais"]) {
        for (const [m, t] of [[{ indicador: "poblacion", dimensiones: POB }, "2024"], [{ indicador: "pib", dimensiones: PIB }, null]] as const) {
          const r = await servir(`m=${JSON.stringify(m)}&ambito=id:${mundo}&cartografia=${carto}&nivel=${nivel}&completar=1${t ? `&t=${t}` : ""}`, herencia);
          const caso = `${carto} ${nivel} ${m.indicador} ${t} ${JSON.stringify(herencia ?? {})}`;
          expect(r.filas.v.some((_, i) => r.ubicaciones[ubicacionDeFila(r.filas, i)]!.entidad === usa && r.filas.o?.[i]?.tipo === "reconstruido"), caso)
            .toBe(false);
          // Lo único reconstruido, si algo: España en `nacional` por la escalera de hoy (en `ign_es`, como hoy).
          expect(reconstruidas(r), caso).toEqual(carto === "ign_es" && nivel === "nacional" && t === "2024" ? ["ES=48619695"] : []);
        }
      }
    }
    // Las subregiones y regiones, en `cgaz` también, desde sus países (sumas por SQL: 14 y 42 países del FMI, 2031).
    // Solo sin `completarSoloEnEscaleraDeHoy` (D6a, decisión 12 del dueño): con ella, como hoy, la vista por
    // subregiones sigue «Sin datos».
    const porSub = (nivel: string, herencia?: Partial<Herencia>) =>
      servir(`m=${JSON.stringify({ indicador: "poblacion", dimensiones: POB })}&ambito=id:${mundo}&cartografia=geoboundaries_cgaz&nivel=${nivel}&completar=1`, herencia);
    expect((await porSub("subregion")).filas.v).toEqual([]);
    const sub = await porSub("subregion", { completarSoloEnEscaleraDeHoy: false });
    const reg = await porSub("region", { completarSoloEnEscaleraDeHoy: false });
    const de = (r: RespuestaDatos, codigo: string) => r.filas.v.find((_, i) => r.ubicaciones[ubicacionDeFila(r.filas, i)]!.codigo === codigo);
    expect(de(sub, "039")).toBe(152343500);
    expect(de(reg, "150")).toBe(739275138);
  });

  it("una edición fijada retirada va delante (poblacion por países, fuente=imf_weo_2026_04, 2020: 193 países como hoy)", { timeout: 60_000 }, async () => {
    const mundo = await entidadDe("agregado_bm", "WLD");
    const l = leerPeticion(`m={"indicador":"poblacion","fuente":"imf_weo_2026_04"}&ambito=id:${mundo}&cartografia=un_m49&nivel=pais&t=2020`);
    if (!l.ok) throw new Error(JSON.stringify(l.errores));
    const r = await servirDatos(l.peticion);
    expect(r.medidas[0]!.porNivel.pais!.resolucion[2020]!.usada!.sourceId).toBe("imf_weo_2026_04");
    expect(r.filas.v).toHaveLength(193);
    const espana = await entidadDe("iso_3166_1_alpha3", "ESP");
    const i = r.filas.v.findIndex((_, j) => r.ubicaciones[ubicacionDeFila(r.filas, j)]!.entidad === espana);
    expect(r.filas.v[i]).toBe(47400798);
  });

  it("el ámbito entra en su propio nivel: Andalucía con nivel=ccaa es Andalucía (poblacion 2021, 8.484.804 como hoy)", { timeout: 60_000 }, async () => {
    const andalucia = await entidadDe("ine_ccaa", "01");
    const l = leerPeticion(`m=${JSON.stringify({ indicador: "poblacion", dimensiones: POB })}&ambito=id:${andalucia}&cartografia=ign_es&nivel=ccaa&t=2021`);
    if (!l.ok) throw new Error(JSON.stringify(l.errores));
    const r = await servirDatos(l.peticion);
    expect(r.ubicaciones.map((u) => u.entidad)).toEqual([andalucia]);
    expect(r.filas.v).toEqual([8484804]);
  });

  it("vigente: cada entidad su ÚLTIMO periodo de los del plan", { timeout: 60_000 }, async () => {
    const filas = await lectura({
      indicador: "poblacion", dimensiones: POB, vigente: true, filtro: { tipo: "todo" },
      plan: plan({ sourceId: "ine_datos_abiertos", nivelObs: "provincia", periodos: ["2019", "2020", "2021"] }),
    });
    expect(filas.length).toBe(52);
    expect(new Set(filas.map((f) => f[2]))).toEqual(new Set(["2021"]));
  });

  it("la reconstrucción de la renta por comunidades (2023) es la de hoy, entidad a entidad", { timeout: 120_000 }, async () => {
    const espana = await entidadDe("iso_3166_1_alpha3", "ESP");
    // Lo de la versión vieja (`getObservacionesRollup("renta", "ccaa", {periodo 2023, fuente INE, peso})`).
    const viejo = rollupDeHoy["renta-ccaa-2023"].items as { entidad_id: number; valor: number; procedencia?: unknown }[];
    const filas: FilaRollup[] = [];
    // La variante y los pisos con dato, como los resuelve la ruta (la de defecto de la edición en el
    // primer nivel con dato, y del catálogo).
    const ficha = await fichaIndicador("renta");
    const variante = (await varianteDefecto(ficha, "municipio", "ine_datos_abiertos"))!;
    const p = plan({ sourceId: "ine_datos_abiertos", nivelObs: "ccaa", periodos: ["2023"], completar: true, variante });
    const conDato = nivelesConDato(ficha, p, RENTA, "renta", ["provincia", "municipio", "seccion"]);
    expect(conDato.has("municipio")).toBe(true);
    const q = consultaRollup({
      indicador: "renta", dimensiones: RENTA,
      plan: p,
      nivel: { nivel: "ccaa", profundidad: 1, esquema: "ine_ccaa" },
      escalera: [
        { nivel: "provincia", profundidad: 2, esquema: "ine_provincia", conMiembros: false },
        { nivel: "municipio", profundidad: 3, esquema: "ine_municipio", conMiembros: false },
        { nivel: "seccion", profundidad: 4, esquema: "ine_seccion", conMiembros: false },
      ],
      conDato,
      cartografia: "ign_es",
      canonicas: false,
      filtro: { tipo: "anclas", cartografia: "ign_es", anclas: [espana], entidades: [espana] },
      salida: null,
      peso: pesoDe("renta", RENTA),
    })!;
    await filasEnLotes(q, (f) => filas.push(f as FilaRollup));
    const regla = indicadorAgg("renta", RENTA);
    const nuevo = new Map(filas.map((f) => [f[0], cerrarFila(f, regla)!]));
    expect(viejo.length).toBeGreaterThan(15);
    for (const v of viejo) {
      const n = nuevo.get(v.entidad_id!);
      expect(n, `entidad ${v.entidad_id}`).toBeDefined();
      expect(Math.abs(n!.valor - v.valor)).toBeLessThanOrEqual(1e-12 * Math.abs(v.valor));
      // Y su procedencia: de dónde, cuántas hijas y la cobertura del peso (el peso, de la misma edición).
      expect(n!.procedencia ?? undefined, `procedencia de ${v.entidad_id}`).toEqual(v.procedencia);
    }
    expect(nuevo.size).toBe(viejo.length);
    // Cataluña: la media simple de sus municipios (sin población municipal), como hoy.
    const cataluna = await entidadDe("ine_ccaa", "09");
    expect(nuevo.get(cataluna)!.valor).toBeCloseTo(41473.98, 1);
  });

  it("una media PONDERADA reconstruida (el PIB per cápita de España desde sus comunidades, Eurostat) es la de hoy", { timeout: 120_000 }, async () => {
    const PIB = { conversion: "ninguna", moneda: "EUR", normalizacion: "per_capita", precios: "corrientes" };
    const espana = await entidadDe("iso_3166_1_alpha3", "ESP");
    const peso = pesoDe("pib", PIB);
    expect(peso).not.toBeNull();
    // Lo de la versión vieja (`getObservacionesRollup("pib", "nacion", {periodo 2022, Eurostat, peso})`).
    const viejo = (rollupDeHoy["pib-nacion-2022"].items as { entidad_id: number; valor: number; procedencia?: { tipo: string } }[])
      .find((x) => x.entidad_id === espana);
    expect(viejo?.procedencia?.tipo).toBe("reconstruido");
    const ficha = await fichaIndicador("pib");
    const variante = (await varianteDefecto(ficha, "ccaa", "eurostat_dissemination"))!;
    const p = plan({ sourceId: "eurostat_dissemination", nivelObs: "nacional", periodos: ["2022"], completar: true, variante });
    const escalera = [
      { nivel: "ccaa", profundidad: 1, esquema: "ine_ccaa", conMiembros: true },
      { nivel: "provincia", profundidad: 2, esquema: "ine_provincia", conMiembros: false },
    ];
    const q = consultaRollup({
      indicador: "pib", dimensiones: PIB, plan: p,
      nivel: { nivel: "nacional", profundidad: 0, esquema: "iso_3166_1_alpha2" },
      escalera,
      conDato: nivelesConDato(ficha, p, PIB, "pib", escalera.map((x) => x.nivel)),
      cartografia: "ign_es",
      canonicas: false,
      filtro: { tipo: "anclas", cartografia: "ign_es", anclas: [espana], entidades: [espana] },
      salida: [espana],
      peso,
    })!;
    const filas: FilaRollup[] = [];
    await filasEnLotes(q, (f) => filas.push(f as FilaRollup));
    expect(filas).toHaveLength(1);
    const n = cerrarFila(filas[0]!, indicadorAgg("pib", PIB))!;
    expect(filas[0]![6]).toBeGreaterThan(0);
    expect(Math.abs(n.valor - viejo!.valor)).toBeLessThanOrEqual(1e-12 * Math.abs(viejo!.valor));
    expect(n.procedencia).toEqual(viejo!.procedencia);
  });

  it("varios periodos a la vez dan lo mismo que cada uno por separado (y España completa es la de hoy)", { timeout: 60_000 }, async () => {
    const espana = await entidadDe("iso_3166_1_alpha3", "ESP");
    const entrada = (periodos: string[]) => consultaRollup({
      indicador: "poblacion", dimensiones: POB,
      plan: plan({ sourceId: "ine_datos_abiertos", nivelObs: "nacional", periodos, completar: true }),
      nivel: { nivel: "nacional", profundidad: 0, esquema: "iso_3166_1_alpha2" },
      escalera: [
        { nivel: "ccaa", profundidad: 1, esquema: "ine_ccaa", conMiembros: true },
        { nivel: "provincia", profundidad: 2, esquema: "ine_provincia", conMiembros: false },
      ],
      conDato: new Set(["provincia"]),
      cartografia: "ign_es",
      canonicas: false,
      filtro: { tipo: "anclas", cartografia: "ign_es", anclas: [espana], entidades: [espana] },
      salida: null,
      peso: null,
    })!;
    const leer = async (ps: string[]) => {
      const out = new Map<string, number>();
      await filasEnLotes(entrada(ps), (f) => {
        const x = f as FilaRollup;
        // Lo observado gana: una sola fila por (entidad, periodo), nunca la observada y la reconstruida.
        expect(out.has(`${x[0]} ${x[1]}`), `${x[0]} ${x[1]} repetida`).toBe(false);
        out.set(`${x[0]} ${x[1]}`, cerrarFila(x, { modo: "suma" })!.valor);
      });
      return out;
    };
    const juntos = await leer(["2020", "2021"]);
    const a = await leer(["2020"]);
    const b = await leer(["2021"]);
    expect(juntos).toEqual(new Map([...a, ...b]));
    expect(juntos.get(`${espana} 2021`)).toBe(47385107);
  });
});
