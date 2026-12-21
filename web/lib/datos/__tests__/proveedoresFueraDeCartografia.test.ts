// @vitest-environment node
//
// Los dos ganchos del contrato de proveedores que añade la fase 5 (P2), con un proveedor sintético y la
// BD doblada (`bdDoble.ts`):
//   · `preparar`: el núcleo lo espera antes de preguntar `sirve` (las medidas de un dominio son dato de
//     la BD), y no lo llama con el dominio apagado;
//   · `entidadesFueraDeCartografia`: un nivel que no está en la cartografía (las mesas) se sirve con
//     las entidades que el proveedor da bajo el ámbito, y bajo un ámbito donde no las tiene es un 400;
//     el tope las cuenta a ellas, no a todas las del esquema.

import { beforeEach, describe, expect, it, vi } from "vitest";
import fixture from "@/lib/__tests__/fixtures/metaDato.json";
import type { MetaDato } from "@/lib/core/metaDato";
import type { PeticionDatos } from "@/lib/core/datos";
import { M1, M2, P1 } from "./bdDoble";
import { FECHA, proveedorSintetico } from "./proveedorSintetico";

vi.mock("@/lib/db", async () => (await import("./bdDoble")).moduloDb);
vi.mock("@/lib/catalogo/metaDatoServidor", () => ({ asegurarMetaDato: async () => fixture as unknown as MetaDato }));

import { olvidarDatos } from "@/lib/datos/memoria";
import { servirDatos } from "@/lib/datos/servir";
import { olvidarEscaleras } from "@/lib/territorios/escaleraDato";
import type { LoteLectura, ProveedorDatos, ProveedorRegistrado } from "@/lib/datos/proveedores";

const estado = { preparado: 0, lotes: [] as LoteLectura[], pedidas: [] as [string, number][] };

/** El sintético, con sus medidas solo tras `preparar` y con mesas bajo P1. */
const conMesas: ProveedorDatos = {
  ...proveedorSintetico,
  async preparar() {
    estado.preparado++;
  },
  sirve: (indicador, nivel) => estado.preparado > 0 && proveedorSintetico.sirve(indicador, nivel),
  async periodos(p) {
    const d = await proveedorSintetico.periodos({ ...p, niveles: p.niveles.map((n) => (n === "mesa" ? "provincia" : n)) });
    return { ...d, ediciones: d.ediciones.map((e) => ({ ...e, periodos: e.periodos.map((x) => ({ ...x, nivel: p.niveles[0]! })) })) };
  },
  async leer(l, emitir) {
    estado.lotes.push(l);
    for (const e of l.entidades) emitir({ entidad: e, periodo: FECHA, valor: e - 200 });
  },
  async entidadesFueraDeCartografia(nivel, ambito) {
    estado.pedidas.push([nivel, ambito]);
    return ambito === P1 ? [M1, M2] : null;
  },
};

const registro = (apagado = false): ProveedorRegistrado[] => [{ dominio: "sintetico", proveedor: conMesas, apagado }];
const pet = (extra: Partial<PeticionDatos> = {}): PeticionDatos => ({
  medidas: [{ indicador: "sint_votos" }], ambito: "id:101", cartografia: "ign", nivel: "mesa",
  eje: { tipo: "corte", tiempo: { anio: 2023, instante: null } }, ...extra,
});

beforeEach(() => {
  olvidarDatos();
  olvidarEscaleras();
  estado.preparado = 0;
  estado.lotes = [];
  estado.pedidas = [];
});

describe("proveedores · preparar", () => {
  it("se espera antes de elegir proveedor: sin él, la medida no sería de nadie (404)", async () => {
    const r = await servirDatos(pet({ nivel: "provincia", ambito: "id:10" }), { proveedores: registro() });
    expect(estado.preparado).toBe(1);
    expect(r.medidas[0]!.estado).toBe("ok");
  });

  it("con el dominio apagado no se llama: la medida es un 404 sin llegar a su código", async () => {
    await expect(servirDatos(pet({ nivel: "provincia", ambito: "id:10" }), { proveedores: registro(true) })).rejects.toMatchObject({ estado: 404 });
    expect(estado.preparado).toBe(0);
  });
});

describe("proveedores · un nivel fuera de la cartografía", () => {
  it("se sirve con las entidades que el proveedor da bajo el ámbito, con sus códigos", async () => {
    const r = await servirDatos(pet(), { proveedores: registro() });
    expect(estado.pedidas).toEqual([["mesa", P1]]);
    expect(estado.lotes.map((l) => [l.nivel, [...l.entidades]])).toEqual([["mesa", [M1, M2]]]);
    expect(r.ubicaciones.map((u) => [u.entidad, u.codigo, u.nivel])).toEqual([[M1, "01-M1", "mesa"], [M2, "01-M2", "mesa"]]);
    expect(r.filas.v).toEqual([1, 2]);
  });

  it("bajo un ámbito donde el proveedor no las tiene: 400 (no el propio ámbito como si fuera una mesa)", async () => {
    await expect(servirDatos(pet({ ambito: "id:10" }), { proveedores: registro() })).rejects.toMatchObject({ estado: 400 });
    expect(estado.lotes).toEqual([]);
  });

  it("el tope cuenta las entidades del proveedor, no todas las del esquema del nivel", async () => {
    const r = await servirDatos(pet({ medidas: [{ indicador: "sint_votos", desglose: ["partido"] }] }), { proveedores: registro() });
    expect(r.medidas[0]!.estado).toBe("ok");
  });
});

describe("proveedores · un nivel fuera del catálogo de niveles (fase 5, P9)", () => {
  const preguntas: unknown[] = [];
  /** Un proveedor que sirve un nivel que no es de ninguna cartografía (las circunscripciones). */
  const conCirc = (declarado: boolean): ProveedorDatos => ({
    ...conMesas,
    ...(declarado ? { nivelesFueraDelCatalogo: ["circ_sint"] } : {}),
    sirve: (indicador, nivel) => estado.preparado > 0 && proveedorSintetico.sirve(indicador, nivel === "circ_sint" ? "provincia" : nivel),
    async periodos(p) {
      const d = await proveedorSintetico.periodos({ ...p, niveles: p.niveles.map((n) => (n === "circ_sint" ? "provincia" : n)) });
      return { ...d, ediciones: d.ediciones.map((e) => ({ ...e, periodos: e.periodos.map((x) => ({ ...x, nivel: p.niveles[0]! })) })) };
    },
    async entidadesFueraDeCartografia(nivel, ambito, de) {
      estado.pedidas.push([nivel, ambito]);
      preguntas.push(de);
      return ambito === P1 ? [{ entidad: M1, codigo: "C1", nombre: "Circ uno" }, { entidad: M2, codigo: "C2", nombre: "Circ dos" }] : null;
    },
  });
  const reg = (declarado: boolean): ProveedorRegistrado[] => [{ dominio: "sintetico", proveedor: conCirc(declarado), apagado: false }];

  beforeEach(() => {
    preguntas.length = 0;
  });

  it("declarado, se sirve con las unidades del proveedor: su código y su nombre, sin el catálogo", async () => {
    const r = await servirDatos(pet({ nivel: "circ_sint" }), { proveedores: reg(true) });
    expect(estado.pedidas).toEqual([["circ_sint", P1]]);
    expect(r.ubicaciones.map((u) => [u.entidad, u.codigo, u.nivel, u.nombre])).toEqual([
      [M1, "C1", "circ_sint", "Circ uno"],
      [M2, "C2", "circ_sint", "Circ dos"],
    ]);
    // La identidad por dentro es la entidad: ninguna clave `id:N` sale en la respuesta.
    expect(r.ubicaciones.every((u) => u.clave === undefined)).toBe(true);
    expect(r.filas.v).toEqual([1, 2]);
    // El proveedor sabe qué medida y qué periodos se piden (sus unidades dependen de la elección).
    expect(preguntas).toHaveLength(1);
    expect(preguntas[0]).toMatchObject({ medida: { indicador: "sint_votos" } });
    expect((preguntas[0] as { periodos: string[] }).periodos.length).toBeGreaterThan(0);
  });

  it("sin declararlo, lo de hoy con un nivel desconocido (`nivelSinDatoComoHoy`: vacío) y sin preguntar al proveedor", async () => {
    const r = await servirDatos(pet({ nivel: "circ_sint" }), { proveedores: reg(false) });
    expect(r.ubicaciones).toEqual([]);
    expect(r.filas.v).toEqual([]);
    expect(estado.pedidas).toEqual([]);
  });
});
