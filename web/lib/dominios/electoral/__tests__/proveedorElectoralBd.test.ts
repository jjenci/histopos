// @vitest-environment node
/**
 * El proveedor electoral de `/api/datos` (fase 5, P2) contra una BD real, OPT-IN: `servirDatos` con el
 * registro de verdad frente a lo que daba `/api/results` (la ruta y sus consultas se borraron en P11: sus
 * respuestas quedan congeladas, grabadas de producción, en `lib/__tests__/fixtures/electoral/`: las
 * provincias del dorado de P0 y los municipios de la provincia 28 en 2023 del último diferencial). Votos y escaños por partido,
 * censo, votantes, válidos, blancos y nulos iguales; participación y porcentaje de voto en tanto por
 * ciento, el cociente de hoy × 100 (a 12 cifras; el porcentaje de hoy va redondeado a 6 decimales de
 * fracción). Solo lee.
 *
 * Receta en el PC: `docker run --rm --cpus 4 --user 1001:1001 --network datamaps_net --env-file
 * <repo>/.env --env-file <repo>/.env.web-prod -e HOME=/tmp -v <checkout>:/repo
 * -w /repo/web node:22-alpine sh -c 'DATABASE_URL_ELECTORAL_TEST="$DATABASE_URL"
 * node_modules/.bin/vitest run lib/dominios/electoral/__tests__/proveedorElectoralBd.test.ts'`.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { describe, expect, it } from "vitest";
import { DIR_ELECTORAL, resultadosGrabados } from "@/lib/__tests__/_doradoElectoral";
import type { ResultadoAmbito } from "../tipos";
import { celdasDe, claveDeDesglose, claveDePedida, claveDeUbicacion, type MedidaPedida, type PeticionDatos, type RespuestaDatos } from "@/lib/core/datos";
import { plana } from "@/lib/__tests__/_bloque";

const url = process.env.DATABASE_URL_ELECTORAL_TEST;
const ESP = "id:281531";
const PROV_28 = "id:283130";
const ELECCIONES = [
  ["generales-1996-03-03", "1996-03-03"],
  ["generales-2015-12-20", "2015-12-20"],
  ["generales-2019-04-28", "2019-04-28"],
  ["generales-2023-07-23", "2023-07-23"],
] as const;

const VOTOS: MedidaPedida = { indicador: "votos", desglose: ["partido"] };
const ESCANOS: MedidaPedida = { indicador: "escanos", desglose: ["partido"] };
const PCT: MedidaPedida = { indicador: "pct_votos", desglose: ["partido"] };
const SIMPLES = ["censo_electoral", "votantes", "votos_validos", "votos_blancos", "votos_nulos", "participacion"] as const;

const cifra = (x: number) => Number(x.toPrecision(12));

describe.skipIf(!url)("proveedor electoral contra la BD (opt-in)", () => {
  async function servir(p: Omit<PeticionDatos, "medidas" | "cartografia" | "eje">, fecha: string, medidas: MedidaPedida[]) {
    const { servirDatos } = await import("@/lib/datos/servir");
    const { proveedoresDeDatos } = await import("@/lib/dominios/servidor");
    return servirDatos(
      { ...p, medidas, cartografia: "ign_es", eje: { tipo: "corte", tiempo: { anio: Number(fecha.slice(0, 4)), instante: fecha } } },
      { proveedores: proveedoresDeDatos() },
    );
  }

  /** Las celdas de una medida por partido: entidad → partido → valor. */
  function porPartido(r: RespuestaDatos, m: MedidaPedida): Map<number, Map<string, number>> {
    const out = new Map<number, Map<string, number>>();
    const celdas = celdasDe(r);
    const entidad = new Map(r.ubicaciones.map((u) => [claveDeUbicacion(u), u.entidad]));
    for (const s of r.series) {
      if (r.medidas[s.medida]!.clave !== claveDePedida(m) || !s.dimensiones) continue;
      const partido = s.dimensiones.partido!;
      for (const [u, porPeriodo] of celdas.get(claveDeDesglose(claveDePedida(m), s.dimensiones)) ?? []) {
        for (const c of porPeriodo.values()) {
          const e = entidad.get(u)!;
          const m2 = out.get(e) ?? new Map<string, number>();
          m2.set(partido, c.v as number);
          out.set(e, m2);
        }
      }
    }
    return out;
  }

  function simple(r: RespuestaDatos, indicador: string): Map<number, number> {
    const out = new Map<number, number>();
    const entidad = new Map(r.ubicaciones.map((u) => [claveDeUbicacion(u), u.entidad]));
    for (const [u, porPeriodo] of celdasDe(r).get(claveDePedida({ indicador })) ?? []) {
      for (const c of porPeriodo.values()) out.set(entidad.get(u)!, c.v as number);
    }
    return out;
  }

  async function siglas(): Promise<Map<string, string>> {
    const { sql } = await import("@/lib/db");
    const filas = await sql<{ id: number; sigla: string }[]>`SELECT id, sigla FROM elections.partido`;
    return new Map(filas.map((f) => [String(f.id), f.sigla]));
  }

  async function comparar(viejos: readonly ResultadoAmbito[], r: RespuestaDatos, conEscanos: boolean) {
    const sigla = await siglas();
    const votos = porPartido(r, VOTOS);
    const escanos = conEscanos ? porPartido(r, ESCANOS) : new Map();
    const pct = porPartido(r, PCT);
    const s = Object.fromEntries(SIMPLES.map((k) => [k, simple(r, k)]));
    let comparadas = 0;
    for (const it of viejos) {
      const e = it.entidad_id!;
      const nuevos = new Map<string, { votos: number; escanos: number; pct: number }>();
      for (const [p, v] of votos.get(e) ?? []) {
        const x = nuevos.get(sigla.get(p)!) ?? { votos: 0, escanos: 0, pct: 0 };
        x.votos += v;
        x.escanos += escanos.get(e)?.get(p) ?? 0;
        x.pct += pct.get(e)?.get(p) ?? 0;
        nuevos.set(sigla.get(p)!, x);
      }
      const hoy = new Map<string, { votos: number; escanos: number; pct: number }>();
      for (const p of plana(it).partidos) {
        const x = hoy.get(p.sigla) ?? { votos: 0, escanos: 0, pct: 0 };
        x.votos += p.votos;
        x.escanos += p.escanos;
        x.pct += p.pct;
        hoy.set(p.sigla, x);
      }
      expect(new Map([...nuevos].map(([k, v]) => [k, [v.votos, v.escanos]])), it.clave)
        .toEqual(new Map([...hoy].map(([k, v]) => [k, [v.votos, v.escanos]])));
      for (const [k, v] of hoy) expect(Math.abs(nuevos.get(k)!.pct - 100 * v.pct), `${it.clave} ${k}`).toBeLessThanOrEqual(5e-5 + 1e-9);
      const pa = plana(it).participacion;
      if (pa) {
        expect([s.censo_electoral!.get(e), s.votantes!.get(e), s.votos_validos!.get(e), s.votos_blancos!.get(e), s.votos_nulos!.get(e)], it.clave)
          .toEqual([pa.censo, pa.votantes, pa.validos, pa.blancos, pa.nulos]);
        expect(cifra(s.participacion!.get(e)! / 100), it.clave).toBe(cifra(pa.pct));
      } else {
        expect(s.censo_electoral!.has(e), it.clave).toBe(false);
      }
      comparadas++;
    }
    return comparadas;
  }

  it.each(ELECCIONES)("%s: provincias, igual que /api/results", async (eleccion, fecha) => {
    const viejos = resultadosGrabados(eleccion).items as unknown as ResultadoAmbito[];
    const r = await servir({ ambito: ESP, nivel: "provincia" }, fecha, [VOTOS, ESCANOS, PCT, ...SIMPLES.map((indicador) => ({ indicador }))]);
    expect(await comparar(viejos, r, true)).toBe(52);
  }, 60_000);

  it("2023: municipios de la provincia 28, igual que /api/results", async () => {
    const gz = path.join(DIR_ELECTORAL, "results__eleccion=generales-2023-07-23__nivel=municipio__provincia=28__entidad=1.json.gz");
    const viejos = (JSON.parse(zlib.gunzipSync(readFileSync(gz)).toString("utf8")) as { items: ResultadoAmbito[] }).items;
    const r = await servir({ ambito: PROV_28, nivel: "municipio" }, "2023-07-23", [VOTOS, PCT, ...SIMPLES.map((indicador) => ({ indicador }))]);
    expect(await comparar(viejos, r, false)).toBe(viejos.length);
  }, 60_000);

  it("el peso de una media del núcleo no puede ser una medida electoral (suma, pero no está en observacion)", async () => {
    const { esPesoSumable } = await import("@/lib/queries");
    const { pesoDelNucleo } = await import("@/app/api/admin/indicadores/pesoDelNucleo");
    expect(await esPesoSumable("censo_electoral")).toBe(true);
    expect(await pesoDelNucleo(esPesoSumable)("censo_electoral")).toBe(false);
    expect(await pesoDelNucleo(esPesoSumable)("poblacion")).toBe(true);
  });
});
