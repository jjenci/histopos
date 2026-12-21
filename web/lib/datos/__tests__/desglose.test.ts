// @vitest-environment node
//
// EL DESGLOSE de `/api/datos` (fase 5, P1): una medida pedida con `desglose: [eje]` se sirve como una
// serie por valor del eje (los votos, una por partido), con el proveedor sintético
// (`proveedorSintetico.ts`) y la BD doblada (`bdDoble.ts`). Lo que fija:
//   · una serie por valor del eje, con sus `dimensiones`, y sus celdas en `claveDeDesglose`;
//   · un eje que el proveedor no declara (o una medida de `observacion`, que no declara ninguno) es un
//     400 con JSON claro; la forma del desglose la valida el contrato (`leerPeticion`);
//   · el desglose y la agregación hacia arriba juntos (cada valor del eje se agrega por su lado);
//   · sin desglose, NADA cambia: ni la URL canónica, ni la clave, ni la respuesta de `observacion`.

import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import fixture from "@/lib/__tests__/fixtures/metaDato.json";
import type { MetaDato } from "@/lib/core/metaDato";
import {
  celdasDe,
  claveDeDesglose,
  claveDePedida,
  leerPeticion,
  normalizarMedida,
  urlDatos,
  type MedidaPedida,
  type PeticionDatos,
  type RespuestaDatos,
} from "@/lib/core/datos";
import { C1, C2, P1, P2, P3 } from "./bdDoble";
import { FECHA, olvidarLlamadas, proveedorSintetico } from "./proveedorSintetico";

vi.mock("@/lib/db", async () => (await import("./bdDoble")).moduloDb);
vi.mock("@/lib/catalogo/metaDatoServidor", () => ({ asegurarMetaDato: async () => fixture as unknown as MetaDato }));
vi.mock("@/lib/dominios/servidor", async () => {
  const { proveedorSintetico: p } = await import("./proveedorSintetico");
  return { proveedoresDeDatos: () => [{ dominio: "sintetico", proveedor: p, apagado: false }] };
});

import { olvidarDatos } from "@/lib/datos/memoria";
import { servirDatos } from "@/lib/datos/servir";
import { olvidarEscaleras } from "@/lib/territorios/escaleraDato";
import type { ProveedorRegistrado } from "@/lib/datos/proveedores";

const REGISTRO: ProveedorRegistrado[] = [{ dominio: "sintetico", proveedor: proveedorSintetico, apagado: false }];
const VOTOS: MedidaPedida = { indicador: "sint_votos", desglose: ["partido"] };
const T = { tipo: "corte", tiempo: { anio: 2023, instante: null } } as const;
const base = (extra: Partial<PeticionDatos> = {}): PeticionDatos => ({
  medidas: [VOTOS], ambito: "id:10", cartografia: "ign", nivel: "provincia", eje: T, ...extra,
});

async function pedir(url: string): Promise<Response> {
  const { GET } = await import("@/app/api/datos/route");
  return GET(new NextRequest(`http://x${url}`));
}

/** Las celdas de un valor del eje: token → valor. */
function delValor(r: RespuestaDatos, partido: string, m: MedidaPedida = VOTOS): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [u, porPeriodo] of celdasDe(r).get(claveDeDesglose(claveDePedida(m), { partido })) ?? []) out[u] = porPeriodo.get(FECHA)!.v as number;
  return out;
}

beforeEach(() => {
  olvidarDatos();
  olvidarEscaleras();
  olvidarLlamadas();
});

describe("desglose · una serie por valor del eje", () => {
  it("los votos por partido: una serie por partido con sus `dimensiones`, y sus celdas aparte", async () => {
    const r = await servirDatos(base(), { proveedores: REGISTRO });
    expect(r.series.map((s) => s.dimensiones)).toEqual([{ partido: "A" }, { partido: "B" }]);
    expect(r.series.every((s) => s.medida === 0 && s.sourceId === "sint_v1" && s.serie === null)).toBe(true);
    expect(delValor(r, "A")).toEqual({ [`id:${P1}`]: 10, [`id:${P2}`]: 1, [`id:${P3}`]: 7 });
    expect(delValor(r, "B")).toEqual({ [`id:${P1}`]: 5, [`id:${P2}`]: 4 });
    // La clave de la medida misma no tiene celdas: cada valor va en la suya.
    expect(celdasDe(r).get(claveDePedida(VOTOS))!.size).toBe(0);
    // Varias filas por ubicación: `u` viaja; el orden, por entidad y luego por valor.
    expect(r.filas.u).toEqual([0, 0, 1, 1, 2]);
    expect(r.filas.v).toEqual([10, 5, 1, 4, 7]);
    expect(r.medidas[0]).toMatchObject({ estado: "ok", pedida: { indicador: "sint_votos", desglose: ["partido"] } });
  });

  it("con procedencia=1, una entrada por (edición, valor) igual, con sus fuentes", async () => {
    const r = await servirDatos(base({ procedencia: true }), { proveedores: REGISTRO });
    expect(r.series.map((s) => s.dimensiones)).toEqual([{ partido: "A" }, { partido: "B" }]);
    expect(r.medidas[0]!.fuentes?.map((f) => f.sourceId)).toEqual(["sint_v1"]);
    expect(r.filas.k).toEqual([-1, -1, -1, -1, -1]);
  });

  it("la clave de una medida desglosada es otra que la de sin desglose, y la de cada valor no choca con ninguna", () => {
    const sin = claveDePedida({ indicador: "sint_votos" });
    const con = claveDePedida(VOTOS);
    expect(con).toBe(`${sin}~d:partido`);
    expect(claveDeDesglose(con, { partido: "A" })).toBe(`${sin}~d:partido@partido=A`);
    // Los separadores de un valor van escapados: dos valores distintos no dan la misma clave.
    expect(claveDeDesglose(con, { partido: "A@x" })).not.toBe(claveDeDesglose(con, { partido: "A", x: "" }));
    expect(claveDeDesglose(con, { partido: "A,b=c" })).toBe(`${sin}~d:partido@partido=A%2Cb%3Dc`);
  });
});

describe("desglose · un eje que el proveedor no declara es un 400 con JSON claro", () => {
  it("por la ruta: bad_request con el campo, el motivo y qué admite", async () => {
    const r = await pedir(urlDatos(base({ medidas: [{ indicador: "sint_votos", desglose: ["sexo"] }] })));
    expect(r.status).toBe(400);
    expect(await r.json()).toEqual({
      error: "bad_request",
      errores: [{ campo: "m[0]", motivo: "incompatible", detalle: "desglose: sint_votos no se abre por sexo (admite: partido)" }],
    });
  });

  it("una medida que no se abre por nada, y una de `observacion` (que no declara ninguno), igual", async () => {
    await expect(servirDatos(base({ medidas: [{ indicador: "sint_censo", desglose: ["partido"] }] }), { proveedores: REGISTRO }))
      .rejects.toMatchObject({ estado: 400, cuerpo: { errores: [{ detalle: "desglose: sint_censo no se abre por partido (no admite desglose)" }] } });
    await expect(servirDatos(base({ medidas: [{ indicador: "poblacion", dimensiones: { normalizacion: "total" }, desglose: ["sexo"] }] }), { proveedores: REGISTRO }))
      .rejects.toMatchObject({ estado: 400, cuerpo: { error: "bad_request" } });
  });

  it("la forma la valida el contrato al leer la URL: un eje fijado y abierto, repetido, o que no es un código", () => {
    const leer = (m: unknown) => leerPeticion(`m=${encodeURIComponent(JSON.stringify(m))}&ambito=id:10&cartografia=ign&nivel=provincia&t=2023`);
    expect(leer({ indicador: "x", dimensiones: { partido: "A" }, desglose: ["partido"] })).toMatchObject({ ok: false, errores: [{ motivo: "incompatible" }] });
    expect(leer({ indicador: "x", desglose: ["partido", "partido"] })).toMatchObject({ ok: false, errores: [{ motivo: "repetido" }] });
    expect(leer({ indicador: "x", desglose: "partido" })).toMatchObject({ ok: false, errores: [{ motivo: "forma", detalle: "desglose" }] });
    expect(leer({ indicador: "x", desglose: ["a b"] })).toMatchObject({ ok: false });
    expect(leer({ indicador: "x", desglose: ["a", "b", "c", "d", "e"] })).toMatchObject({ ok: false, errores: [{ motivo: "limite" }] });
    // Otro orden de los ejes es la misma petición: se normaliza.
    const ok = leer({ indicador: "x", desglose: ["b", "a"] });
    expect(ok).toMatchObject({ ok: true });
    expect(ok.ok && ok.peticion.medidas[0]!.desglose).toEqual(["a", "b"]);
  });
});

describe("desglose · con la agregación hacia arriba", () => {
  it("cada valor del eje se agrega por su lado: las comunidades por partido", async () => {
    const r = await servirDatos(base({ nivel: "ccaa", completar: true }), { proveedores: REGISTRO });
    expect(delValor(r, "A")).toEqual({ [`id:${C1}`]: 11, [`id:${C2}`]: 7 });
    expect(delValor(r, "B")).toEqual({ [`id:${C1}`]: 9 });
    expect(r.series.map((s) => s.dimensiones)).toEqual([{ partido: "A" }, { partido: "B" }]);
    // Todas reconstruidas, con cuántas de sus hijas traían ese valor.
    expect(Object.values(r.filas.o ?? {}).map((o) => (o as { nHijos: number }).nHijos)).toEqual([2, 2, 1]);
  });
});

describe("desglose · sin desglose, lo de hoy", () => {
  const POB = { indicador: "poblacion", dimensiones: { normalizacion: "total" } };
  const pob = (extra: Partial<PeticionDatos> = {}): PeticionDatos => ({
    medidas: [POB], ambito: "id:10", cartografia: "ign", nivel: "provincia", eje: { tipo: "corte", tiempo: { anio: 2021, instante: null } }, ...extra,
  });

  it("la URL canónica y la clave no cambian ni un carácter (y `desglose: []` es no pedirlo)", () => {
    const m = encodeURIComponent(JSON.stringify(POB)).replace(/%3A/g, ":").replace(/%2C/g, ",");
    expect(urlDatos(pob())).toBe(`/api/datos?m=${m}&ambito=id:10&cartografia=ign&nivel=provincia&t=2021`);
    expect(urlDatos(pob({ medidas: [{ ...POB, desglose: [] }] }))).toBe(urlDatos(pob()));
    expect(claveDePedida(POB)).toBe("ind:poblacion#normalizacion=total");
    expect(normalizarMedida({ ...POB, desglose: [] })).toEqual(POB);
    expect(JSON.stringify(normalizarMedida({ indicador: "x", frecuencia: "anual", fuente: "f" }))).toBe('{"indicador":"x","fuente":"f","frecuencia":"anual"}');
  });

  it("la respuesta de una medida de `observacion` es la misma con proveedores registrados que sin ellos", async () => {
    const sin = await servirDatos(pob());
    olvidarDatos();
    const con = await servirDatos(pob(), { proveedores: REGISTRO });
    expect(JSON.stringify(con)).toBe(JSON.stringify(sin));
    expect(sin.series.some((s) => "dimensiones" in s)).toBe(false);
    expect(celdasDe(sin).get(claveDePedida(POB))!.get(`id:${P1}`)!.get("2021")!.v).toBe(3021);
  });

  it("y por la ruta: mismo cuerpo y misma ETag", async () => {
    const a = await pedir(urlDatos(pob()));
    olvidarDatos();
    const b = await pedir(urlDatos(pob()));
    expect(a.status).toBe(200);
    expect(await b.text()).toBe(await a.text());
    expect(b.headers.get("ETag")).toBe(a.headers.get("ETag"));
  });
});
