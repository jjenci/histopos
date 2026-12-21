// @vitest-environment node
//
// El índice en memoria de la búsqueda (fase 3, S8), sin BD: qué casa y en qué orden
// (`buscarEnIndice`, el mismo criterio que el ORDER BY de la búsqueda en SQL) y cómo se guarda un
// rato (`guardadoUnRato`: vale un rato, luego sirve el viejo mientras se renueva, y un fallo no se
// guarda). Que el índice que construye la BD da lo mismo que la consulta vieja, `busquedaBd.test.ts`.

import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({ sql: () => Promise.resolve([]) }));

import { buscarEnIndice, guardadoUnRato, type Guardado, type IndiceBusqueda, type UnidadIndice } from "@/lib/territorios/indiceBusqueda";

const unidad = (id: number, nombre: string, codigo: string | null, orden: number, profundidad = 3): UnidadIndice => ({
  id, canonica: id + 1000, uuid: `u${id}`, nombre, mostrado: nombre, plegado: nombre.toLowerCase(), codigo, esquema: "x",
  codigoMin: codigo?.toLowerCase() ?? null, profundidad, padre: 1, padreCanonica: 1001, paisId: 1, nHijos: 0, camino: [1, 2],
  orden, ordenNombre: orden,
});

const INDICE: IndiceBusqueda = {
  unidades: [
    unidad(10, "Villamadrid", "28010", 4),
    unidad(11, "Madrid", "28079", 3),
    unidad(12, "Comunidad de Madrid", "13", 1, 1),
    unidad(13, "Madridejos", "45087", 5),
    // El código exacto, el último por orden: tiene que ir primero igual.
    unidad(14, "Getafe", "28", 7, 2),
    unidad(15, "Sin codigo", null, 6),
  ],
  antepasados: new Map([
    [1, { id: 1, nombre: "España", codigo: "ES", esquema: "x", profundidad: 0 }],
    [2, { id: 2, nombre: "Madrid", codigo: "28", esquema: "x", profundidad: 2 }],
  ]),
};
const ids = (q: string, limite = 20) => buscarEnIndice(INDICE, q, limite).map((h) => h.id);

describe("buscarEnIndice", () => {
  it("contiene lo escrito; primero lo que empieza por ello, y por su orden", () => {
    expect(ids("madrid")).toEqual([11, 13, 12, 10]);
  });

  it("por código: empieza por lo escrito, y el exacto antes que nada", () => {
    expect(ids("28")).toEqual([14, 11, 10]);
    expect(ids("28079")).toEqual([11]);
  });

  it("el tope, y el camino resuelto solo en lo que se devuelve", () => {
    const [h] = buscarEnIndice(INDICE, "madrid", 1);
    expect(h.id).toBe(11);
    expect(h.antepasados.map((a) => a.nombre)).toEqual(["España", "Madrid"]);
    expect(ids("madrid", 2)).toEqual([11, 13]);
  });

  it("sin código, solo por nombre", () => {
    expect(ids("codigo")).toEqual([15]);
    expect(ids("zz")).toEqual([]);
  });

  it("sin lo que cuelga de una unidad de fuera (por su camino), y antes del tope (fase 3, C12c)", () => {
    const ix: IndiceBusqueda = {
      ...INDICE,
      unidades: [...INDICE.unidades.slice(0, 2).map((u) => ({ ...u, camino: [9, 1] })), ...INDICE.unidades.slice(2)],
    };
    expect(buscarEnIndice(ix, "madrid", 20, new Set([9])).map((h) => h.id)).toEqual([13, 12]);
    expect(buscarEnIndice(ix, "madrid", 1, new Set([9])).map((h) => h.id)).toEqual([13]);
    expect(buscarEnIndice(ix, "madrid", 20).map((h) => h.id)).toEqual([11, 13, 12, 10]);
  });
});

describe("guardadoUnRato", () => {
  afterEach(() => vi.useRealTimers());

  it("vale un rato; luego sirve el viejo mientras llega el nuevo", async () => {
    vi.useFakeTimers();
    const mapa = new Map<string, Guardado<number>>();
    let n = 0;
    const crear = vi.fn(async () => ++n);
    expect(await guardadoUnRato(mapa, "k", 1000, 4, crear)).toBe(1);
    expect(await guardadoUnRato(mapa, "k", 1000, 4, crear)).toBe(1);
    expect(crear).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1001);
    // Caducado: el viejo, y por detrás el nuevo (una sola vez aunque se pida dos).
    const g = () => guardadoUnRato(mapa, "k", 1000, 4, crear);
    expect(await Promise.all([g(), g()])).toEqual([1, 1]);
    expect(crear).toHaveBeenCalledTimes(2);
    expect(await g()).toBe(2);
  });

  it("un fallo no se guarda; un fallo al renovar deja el viejo y se reintenta", async () => {
    vi.useFakeTimers();
    const mapa = new Map<string, Guardado<number>>();
    const mal = () => Promise.reject(new Error("bd"));
    await expect(guardadoUnRato(mapa, "k", 1000, 4, mal)).rejects.toThrow("bd");
    expect(mapa.size).toBe(0);
    expect(await guardadoUnRato(mapa, "k", 1000, 4, async () => 7)).toBe(7);
    vi.advanceTimersByTime(1001);
    expect(await guardadoUnRato(mapa, "k", 1000, 4, mal)).toBe(7);
    await Promise.resolve();
    expect(await guardadoUnRato(mapa, "k", 1000, 4, async () => 8)).toBe(7);
    await Promise.resolve();
    expect(await guardadoUnRato(mapa, "k", 1000, 4, async () => 9)).toBe(8);
  });

  it("como mucho `max`: se va el más antiguo", async () => {
    const mapa = new Map<string, Guardado<string>>();
    for (const k of ["a", "b", "c"]) await guardadoUnRato(mapa, k, 1000, 2, async () => k);
    expect([...mapa.keys()]).toEqual(["b", "c"]);
  });
});
