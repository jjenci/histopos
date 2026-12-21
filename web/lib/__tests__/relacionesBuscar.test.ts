// @vitest-environment node
//
// El autocompletado de las relaciones (`buscarEntidades`, fase 3, S8) sin BD: los territorios salen
// del árbol bajo la raíz vieja (`arbolDeLaRaiz`, doblado) con el `tipo` del nivel viejo de su
// profundidad —los valores de siempre—, filtrados por `tipo` y por lo escrito en minúsculas (lo pasa
// la BD), los primeros por nombre; la BD los mezcla con lo demás y ordena. Que da lo mismo que la
// consulta vieja, `busquedaBd.test.ts`.

import { beforeEach, describe, expect, it, vi } from "vitest";

const bd = vi.hoisted(() => ({ consultas: [] as unknown[][] }));
const arbol = vi.hoisted(() => ({ valor: null as unknown }));

vi.mock("@/lib/db", () => ({
  sql: (_s: TemplateStringsArray, ...valores: unknown[]) => {
    bd.consultas.push(valores);
    // `lower(término)`; luego la mezcla: aquí, los territorios que le llegan, tal cual.
    if (valores.length === 1) return Promise.resolve([{ q: String(valores[0]).toLowerCase() }]);
    const [uuids, nombres, tipos] = valores as string[][];
    return Promise.resolve(uuids.map((entity_id, i) => ({ entity_id, nombre: nombres[i], tipo: tipos[i] })));
  },
}));
vi.mock("@/lib/ingesta/queries/territoriosRelaciones", () => ({ arbolDeLaRaiz: async () => arbol.valor }));

import { buscarEntidades } from "@/lib/ingesta/queries/relaciones";

const unidad = (uuid: string, nombre: string, profundidad: number, ordenNombre: number) => ({
  id: ordenNombre, uuid, nombre, mostrado: nombre, plegado: nombre.toLowerCase(), codigo: null, esquema: null,
  codigoMin: null, profundidad, padre: null, nHijos: 0, camino: [], orden: ordenNombre, ordenNombre,
});

beforeEach(() => {
  bd.consultas.length = 0;
  arbol.valor = {
    peldanos: [
      { profundidad: 0, nivel: "pais", escalera: "nacion" },
      { profundidad: 1, nivel: "ccaa", escalera: "ccaa" },
      { profundidad: 2, nivel: "provincia", escalera: "provincia" },
      { profundidad: 3, nivel: "municipio", escalera: "municipio" },
    ],
    indice: {
      unidades: [
        unidad("m1", "Madrid", 3, 4),
        unidad("c1", "Comunidad de Madrid", 1, 1),
        unidad("p1", "Madrid", 2, 3),
        unidad("m2", "Humanes de Madrid", 3, 2),
        unidad("m3", "Getafe", 3, 5),
      ],
      antepasados: new Map(),
    },
  };
});

describe("buscarEntidades", () => {
  it("los tipos de siempre, del nivel viejo de cada profundidad; por nombre", async () => {
    expect(await buscarEntidades("MADRID")).toEqual([
      { entity_id: "c1", nombre: "Comunidad de Madrid", tipo: "ccaa" },
      { entity_id: "m2", nombre: "Humanes de Madrid", tipo: "municipio" },
      { entity_id: "p1", nombre: "Madrid", tipo: "provincia" },
      { entity_id: "m1", nombre: "Madrid", tipo: "municipio" },
    ]);
    // Lo escrito, a minúsculas en la BD; el patrón ILIKE y el tope, a la mezcla.
    expect(bd.consultas[0]).toEqual(["MADRID"]);
    expect(bd.consultas[1]).toContain("%MADRID%");
    expect(bd.consultas[1]).toContain(20);
  });

  it("filtrar por tipo deja solo los de ese nivel", async () => {
    expect((await buscarEntidades("madrid", "ccaa")).map((r) => r.entity_id)).toEqual(["c1"]);
    expect((await buscarEntidades("madrid", "provincia")).map((r) => r.entity_id)).toEqual(["p1"]);
    expect(await buscarEntidades("madrid", "partido")).toEqual([]);
  });

  it("a la mezcla van como mucho 20 territorios, los primeros por nombre", async () => {
    const muchos = Array.from({ length: 30 }, (_, i) => unidad(`x${i}`, `Villa ${30 - i}`, 3, 30 - i));
    (arbol.valor as { indice: { unidades: unknown[] } }).indice.unidades = muchos;
    const r = await buscarEntidades("villa");
    expect(r).toHaveLength(20);
    expect(r[0].nombre).toBe("Villa 1");
    expect(r[19].nombre).toBe("Villa 20");
  });

  it("sin raíz en la BD, ningún territorio (lo demás sigue)", async () => {
    arbol.valor = null;
    expect(await buscarEntidades("madrid")).toEqual([]);
    expect(bd.consultas[1].slice(0, 3)).toEqual([[], [], []]);
  });
});
