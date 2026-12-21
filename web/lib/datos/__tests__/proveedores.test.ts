// @vitest-environment node
//
// LOS PROVEEDORES de `/api/datos` (fase 5, P1), con un proveedor sintético registrado en el test
// (`proveedorSintetico.ts`) y la BD doblada (`bdDoble.ts`). Lo que fija:
//   · el servidor de datos le DELEGA la lectura de sus medidas (lote: entidades y periodos), y pone él
//     el orden, las tablas y la forma de la respuesta;
//   · la agregación hacia arriba (`completar`) es la del núcleo, con la regla y el PESO del proveedor;
//   · la licencia (451) y el tope de celdas se le aplican igual que a `observacion`;
//   · con su dominio apagado, sus medidas son un 404, sin llegar a su código;
//   · el registro de `lib/dominios/servidor.ts` dice qué está apagado, y hoy no registra ninguno.

import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import fixture from "@/lib/__tests__/fixtures/metaDato.json";
import type { MetaDato } from "@/lib/core/metaDato";
import { celdasDe, claveDePedida, urlDatos, type PeticionDatos, type RespuestaDatos } from "@/lib/core/datos";
import { C1, C2, P1, P2, P3 } from "./bdDoble";
import { CENSO, FECHA, PART, ajustes, llamadas, olvidarLlamadas, proveedorSintetico } from "./proveedorSintetico";

vi.mock("@/lib/db", async () => (await import("./bdDoble")).moduloDb);
vi.mock("@/lib/catalogo/metaDatoServidor", () => ({ asegurarMetaDato: async () => fixture as unknown as MetaDato }));
// La ruta toma el registro de los dominios: aquí, el sintético (encendido salvo que el test diga).
const registro = vi.hoisted(() => ({ apagado: false }));
vi.mock("@/lib/dominios/servidor", async () => {
  const { proveedorSintetico: p } = await import("./proveedorSintetico");
  return { proveedoresDeDatos: () => [{ dominio: "sintetico", proveedor: p, apagado: registro.apagado }] };
});

import { olvidarDatos } from "@/lib/datos/memoria";
import { servirDatos } from "@/lib/datos/servir";
import { olvidarEscaleras } from "@/lib/territorios/escaleraDato";
import { esDeDominio, PROVEEDOR_OBSERVACION, type ProveedorRegistrado } from "@/lib/datos/proveedores";

const ENCENDIDO: ProveedorRegistrado[] = [{ dominio: "sintetico", proveedor: proveedorSintetico, apagado: false }];
const APAGADO: ProveedorRegistrado[] = [{ dominio: "sintetico", proveedor: proveedorSintetico, apagado: true }];

const T = { tipo: "corte", tiempo: { anio: 2023, instante: null } } as const;
const base = (extra: Partial<PeticionDatos> = {}): PeticionDatos => ({
  medidas: [{ indicador: "sint_votos" }], ambito: "id:10", cartografia: "ign", nivel: "provincia", eje: T, ...extra,
});

async function pedir(p: PeticionDatos): Promise<Response> {
  const { GET } = await import("@/app/api/datos/route");
  return GET(new NextRequest(`http://x${urlDatos(p)}`));
}

/** Las celdas de la primera medida: token → valor (del único periodo). */
function valores(r: RespuestaDatos, m = r.medidas[0]!.pedida): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [u, porPeriodo] of celdasDe(r).get(claveDePedida(m)) ?? []) out[u] = porPeriodo.get(FECHA)!.v as number;
  return out;
}

beforeEach(() => {
  olvidarDatos();
  olvidarEscaleras();
  olvidarLlamadas();
  registro.apagado = false;
});

describe("proveedores · se le delega", () => {
  it("una medida suya la resuelve el núcleo con lo que el proveedor tiene, y la lee en lote del proveedor", async () => {
    const r = await servirDatos(base(), { proveedores: ENCENDIDO });
    expect(valores(r)).toEqual({ [`id:${P1}`]: 15, [`id:${P2}`]: 5, [`id:${P3}`]: 7 });
    // Una lectura en lote: las tres provincias del ámbito y el periodo elegido.
    expect(llamadas.leer).toHaveLength(1);
    expect(llamadas.leer[0]).toMatchObject({ nivel: "provincia", sourceId: "sint_v1", frecuencia: "diaria", periodos: [FECHA] });
    expect([...llamadas.leer[0]!.entidades].sort()).toEqual([P1, P2, P3]);
    // El orden lo pone el núcleo (por entidad), aunque el proveedor emita en otro.
    expect(r.ubicaciones.map((u) => u.entidad)).toEqual([P1, P2, P3]);
    expect(r.ubicaciones.map((u) => u.codigo)).toEqual(["01", "02", "03"]);
    // La forma de siempre: una serie por edición (agrupada: sin nombre), la medida y su nivel.
    expect(r.series).toEqual([{
      medida: 0, serie: null, sourceId: "sint_v1", dataset: "sint", nombre: null, vintage: null, unidad: null,
      licencia: { redistribuible: true, derivable: true, comercial: true, copyleft: false, clasificacion: "evidencia" }, atribucion: null,
    }]);
    expect(r.series[0]).not.toHaveProperty("dimensiones");
    expect(r.periodos).toEqual([{ periodo: FECHA, fecha: FECHA, anio: 2023, frecuencia: "diaria" }]);
    expect(r.medidas[0]).toMatchObject({ estado: "ok", indicador: "sint_votos" });
    expect(r.medidas[0]!.porNivel.provincia).toMatchObject({
      estado: "ok", frecuencia: "diaria", anioServido: 2023, periodoServido: FECHA,
      cobertura: [{ sourceId: "sint_v1", dataset: "sint", rangos: [[2023, 2023]], orden: 0 }],
    });
    // Nada de `observacion` para una medida del proveedor.
    const { bd } = await import("./bdDoble");
    expect(bd.consultas.some((c) => /indicadores\.(observacion|catalogo_cobertura|fuente_serie)/.test(c.texto))).toBe(false);
  });

  it("«lo último» y la ventana son los del núcleo sobre los periodos del proveedor", async () => {
    const ultimo = await servirDatos(base({ eje: { tipo: "corte", tiempo: { anio: null, instante: null } } }), { proveedores: ENCENDIDO });
    expect(ultimo.medidas[0]!.porNivel.provincia).toMatchObject({ anioServido: 2023, periodoServido: FECHA });
    const sinAnio = await servirDatos(base({ eje: { tipo: "corte", tiempo: { anio: 2019, instante: null } } }), { proveedores: ENCENDIDO });
    expect(sinAnio.medidas[0]!.porNivel.provincia!.estado).toBe("sin_dato");
    expect(sinAnio.filas.s).toEqual([]);
  });

  it("u= de otro nivel: cada ubicación en el suyo, con la misma lectura en lote", async () => {
    const r = await servirDatos(base({ nivel: undefined, ubicaciones: ["id:101", "id:103"] }), { proveedores: ENCENDIDO });
    expect(valores(r)).toEqual({ [`id:${P1}`]: 15, [`id:${P3}`]: 7 });
    expect([...llamadas.leer[0]!.entidades].sort()).toEqual([P1, P3]);
  });

  it("una medida de observacion y una del proveedor en la misma petición: cada una por su camino", async () => {
    const pob = { indicador: "poblacion", dimensiones: { normalizacion: "total" } };
    const r = await servirDatos(base({ medidas: [pob, { indicador: "sint_votos" }], eje: { tipo: "corte", tiempo: { anio: 2021, instante: null } } }), { proveedores: ENCENDIDO });
    const c = celdasDe(r);
    expect(c.get(claveDePedida(pob))!.get(`id:${P2}`)!.get("2021")!.v).toBe(4021);
    // 2021 no es año del proveedor: la del proveedor, sin dato.
    expect(r.medidas.find((m) => m.indicador === "sint_votos")!.estado).toBe("sin_dato");
  });

  it("el proveedor por defecto es el de `observacion` y no es de dominio", () => {
    expect(esDeDominio(proveedorSintetico)).toBe(true);
    expect(esDeDominio(PROVEEDOR_OBSERVACION)).toBe(false);
    expect(PROVEEDOR_OBSERVACION.desglosables()).toEqual([]);
  });
});

describe("proveedores · la agregación hacia arriba es la del núcleo, con el peso del proveedor", () => {
  it("una suma: las comunidades desde sus provincias, reconstruidas y dichas", async () => {
    const r = await servirDatos(base({ nivel: "ccaa", completar: true }), { proveedores: ENCENDIDO });
    expect(valores(r)).toEqual({ [`id:${C1}`]: 20, [`id:${C2}`]: 7 });
    expect(r.ubicaciones.map((u) => u.codigo)).toEqual(["01", "02"]);
    expect(r.filas.o?.[0]).toMatchObject({ tipo: "reconstruido", nivelOrigen: "provincia", nHijos: 2, nHijosTotal: 2 });
    expect(r.medidas[0]!.porNivel.ccaa).toMatchObject({ estado: "ok", completado: { hecho: true } });
    // Lee las provincias (no las comunidades, donde no publica).
    expect(llamadas.periodos[0]!.niveles).toEqual(["ccaa", "provincia"]);
  });

  it("una media ponderada: Σv·w/Σw con el peso que da el proveedor (leído de él, misma edición)", async () => {
    const r = await servirDatos(base({ medidas: [{ indicador: "sint_part" }], nivel: "ccaa", completar: true }), { proveedores: ENCENDIDO });
    const c1 = (PART[P1]! * CENSO[P1]! + PART[P2]! * CENSO[P2]!) / (CENSO[P1]! + CENSO[P2]!);
    expect(valores(r)[`id:${C1}`]).toBeCloseTo(c1, 12);
    expect(valores(r)[`id:${C2}`]).toBeCloseTo(PART[P3]!, 12);
    expect(r.filas.o?.[0]).toMatchObject({ tipo: "reconstruido", coberturaPeso: 1 });
    const pesos = llamadas.leer.filter((l) => l.medida.indicador === "sint_censo");
    expect(pesos.length).toBeGreaterThan(0);
    expect(pesos.every((l) => l.sourceId === "sint_v1")).toBe(true);
    expect(pesos.some((l) => l.nivel === "provincia")).toBe(true);
  });

  it("una medida que no se agrega no se completa, y lo dice (la regla del proveedor)", async () => {
    const r = await servirDatos(base({ medidas: [{ indicador: "sint_indice" }], nivel: "ccaa", completar: true }), { proveedores: ENCENDIDO });
    expect(r.filas.s).toEqual([]);
    expect(r.medidas[0]!.porNivel.ccaa).toMatchObject({ estado: "sin_serie_en_nivel", completado: { hecho: false, motivo: "no_agregable" } });
  });
});

describe("proveedores · licencia y tope, los del núcleo", () => {
  it("todo lo pedido con una licencia que no deja servir: 451, como cualquier serie", async () => {
    const r = await pedir(base({ medidas: [{ indicador: "sint_cerrada" }] }));
    expect(r.status).toBe(451);
    expect(r.headers.get("Cache-Control")).toMatch(/no-store/);
    expect(llamadas.leer).toHaveLength(0);
  });

  it("con otra medida servible, 200 y la cerrada dice `bloqueada` con su año", async () => {
    const r = await servirDatos(base({ medidas: [{ indicador: "sint_cerrada" }, { indicador: "sint_votos" }] }), { proveedores: ENCENDIDO });
    const cerrada = r.medidas.find((m) => m.indicador === "sint_cerrada")!;
    expect(cerrada.porNivel.provincia).toMatchObject({ estado: "bloqueada", bloqueados: { 2023: expect.any(String) } });
    expect(llamadas.leer.every((l) => l.medida.indicador === "sint_votos")).toBe(true);
  });

  it("el tope cuenta las filas por celda que dice el proveedor: 400 demasiadas_celdas, sin leer", async () => {
    ajustes.valoresPorCelda = 400_000;
    const r = await pedir(base({ medidas: [{ indicador: "sint_votos", desglose: ["partido"] }] }));
    expect(r.status).toBe(400);
    expect(await r.json()).toEqual({ error: "demasiadas_celdas", maximo: 1_000_000, estimadas: 3 * 400_000 });
    expect(llamadas.leer).toHaveLength(0);
  });

  it("la caché y la URL canónica, las de siempre", async () => {
    const p = base();
    const r = await pedir(p);
    expect(r.status).toBe(200);
    expect(r.headers.get("Content-Location")).toBe(urlDatos(p));
    expect(r.headers.get("ETag")).toBeTruthy();
    expect(r.headers.get("Cache-Control")).toMatch(/max-age/);
  });
});

describe("proveedores · con su dominio apagado, sus medidas no existen", () => {
  it("404 como un indicador desconocido, sin preguntar al proveedor", async () => {
    await expect(servirDatos(base(), { proveedores: APAGADO }))
      .rejects.toMatchObject({ estado: 404, cuerpo: { error: "not_found", message: "indicador desconocido: sint_votos" } });
    registro.apagado = true;
    const r = await pedir(base({ medidas: [{ indicador: "sint_votos", desglose: ["partido"] }] }));
    expect(r.status).toBe(404);
    expect(await r.json()).toEqual({ error: "not_found", message: "indicador desconocido: sint_votos" });
    expect(llamadas.periodos).toHaveLength(0);
    expect(llamadas.leer).toHaveLength(0);
  });

  it("sin registro (el adaptador de /api/indicadores, el SEO), lo de un dominio no existe para el catálogo: 404", async () => {
    await expect(servirDatos(base())).rejects.toMatchObject({ estado: 404 });
  });
});

describe("proveedores · el registro de los dominios", () => {
  it("el electoral (fase 5, P2) y el histórico (fase 6, H6), en ese orden; cada uno dice si su dominio está apagado", async () => {
    const real = await vi.importActual<typeof import("@/lib/dominios/servidor")>("@/lib/dominios/servidor");
    expect(Object.keys(real.PROVEEDORES_DATOS)).toEqual(["electoral", "historico"]);
    expect(real.proveedoresDeDatos(new Set()).map((r) => [r.dominio, r.apagado])).toEqual([["electoral", false], ["historico", false]]);
    expect(real.proveedoresDeDatos(new Set(["electoral"])).map((r) => [r.dominio, r.apagado])).toEqual([["electoral", true], ["historico", false]]);
    const reg = { electoral: proveedorSintetico };
    expect(real.proveedoresDeDatos(new Set(["electoral"]), reg)).toEqual([{ dominio: "electoral", proveedor: proveedorSintetico, apagado: true }]);
    expect(real.proveedoresDeDatos(new Set(), reg)).toEqual([{ dominio: "electoral", proveedor: proveedorSintetico, apagado: false }]);
  });
});

