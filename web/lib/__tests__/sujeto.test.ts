import { describe, expect, it } from "vitest";
import { buildHierarchy } from "@/lib/core/hierarchy";
import {
  claveSujeto,
  CODIGO_MUNDO,
  CODIGO_SUJETO_AMBITO,
  esSujetoAgregado,
  etiquetaSujeto,
  miembrosDeSujeto,
  resolverSujeto,
  sujetoDeClave,
  sujetoDeCodigo,
  sujetosPorDefecto,
  type CtxSujetos,
  type Sujeto,
} from "@/lib/core/sujeto";
import { fusionCode } from "@/lib/core/ambito";
import { esReconstruido } from "@/lib/core/procedencia";
import type { HierarchyData, UbicacionFusionada, VotosPartido } from "@/lib/types";
import { grupo } from "./_fixtures";
import type { ResultadoAmbito } from "@/lib/dominios/electoral/tipos";
import { columnas, conColumnas } from "@/lib/__tests__/_columnas";
import { plana } from "@/lib/__tests__/_bloque";

// Un sujeto es aquello de lo que la Tabla y las Series cuentan un valor. El resolver
// delega en las mismas funciones que componen grupos, fusiones y totales en el resto
// de la app, así que estas pruebas fijan sobre todo que cada tipo cae en su rama y que
// los miembros que se devuelven son los que se agregaron.

function vp(sigla: string, votos: number, escanos: number): VotosPartido {
  return { sigla, color: "#111", votos, pct: 0, escanos };
}
function ubi(codigo: string, votos: number, indicadores?: Record<string, number>): ResultadoAmbito {
  return conColumnas({
    id: Number(codigo) || 0,
    clave: codigo,
    nombre: `Ubi ${codigo}`,
    ganador: vp("PP", votos, 1),
    partidos: [vp("PP", votos, 1)],
    participacion: { censo: votos * 2, votantes: votos, validos: votos, blancos: 0, nulos: 0, pct: 0.5 },
    escanos_circunscripcion: 1,
    ...(indicadores ? { indicadores } : {}),
  }) as ResultadoAmbito;
}

const H = buildHierarchy({
  niveles: [
    { key: "ccaa", depth: 0, entityType: "ca", labelSing: "CCAA", labelPlur: "CCAA" },
    { key: "provincia", depth: 1, entityType: "provincia", labelSing: "Prov", labelPlur: "Provs" },
  ],
  edges: [
    { hijoCodigo: "08", hijoNivel: "provincia", padreCodigo: "09", padreNivel: "ccaa" },
    { hijoCodigo: "17", hijoNivel: "provincia", padreCodigo: "09", padreNivel: "ccaa" },
  ],
  raiz: null,
} as HierarchyData);

const ITEMS = [
  ubi("08", 1000, { poblacion: 10, pib: 100 }),
  ubi("17", 500, { poblacion: 5, pib: 300 }),
  ubi("25", 200, { poblacion: 2, pib: 20 }),
];
const G = grupo({ id: "g1", label: "Grupo", color: "#3b82f6", codigos: ["08", "17"] });
const F: UbicacionFusionada = { id: "f1", label: "Fusión", color: "#f00", nivel: "provincia", codigos: ["17", "25"] };
const CTX: CtxSujetos = {
  grupos: [G], fusiones: [F], hierarchy: H, nivel: "provincia", nombreAmbito: "España",
};

describe("claves", () => {
  it("claveSujeto / sujetoDeClave son inversas", () => {
    const todos: Sujeto[] = [
      { tipo: "ubicacion", codigo: "08" }, { tipo: "grupo", id: "g1" }, { tipo: "fusion", id: "f1" }, { tipo: "ambito" },
    ];
    for (const s of todos) expect(sujetoDeClave(claveSujeto(s))).toEqual(s);
    expect(sujetoDeClave("x:1")).toBeNull();
  });
  it("sujetoDeCodigo reconoce fusión, el ámbito y ubicación", () => {
    expect(sujetoDeCodigo(fusionCode("f1"))).toEqual({ tipo: "fusion", id: "f1" });
    // El ámbito por su clave neutra (fase 3, C9a, NIV-16), que no es la de ninguna ubicación.
    expect(sujetoDeCodigo(CODIGO_SUJETO_AMBITO)).toEqual({ tipo: "ambito" });
    expect(CODIGO_SUJETO_AMBITO).not.toMatch(/:/);
    // España (seleccionada en el mundo, o la nación como una sola unidad) es una ubicación más, por su
    // clave; el ISO-2 de la escalera ya no es el ámbito.
    expect(sujetoDeCodigo("id:281531")).toEqual({ tipo: "ubicacion", codigo: "id:281531" });
    expect(sujetoDeCodigo("ES")).toEqual({ tipo: "ubicacion", codigo: "ES" });
    expect(sujetoDeCodigo("08")).toEqual({ tipo: "ubicacion", codigo: "08" });
  });
  it("esSujetoAgregado: todo menos una ubicación de la BD", () => {
    expect(esSujetoAgregado({ tipo: "ubicacion", codigo: "08" })).toBe(false);
    expect(esSujetoAgregado({ tipo: "ubicacion", codigo: fusionCode("f1") })).toBe(true);
    expect(esSujetoAgregado({ tipo: "grupo", id: "g1" })).toBe(true);
    expect(esSujetoAgregado({ tipo: "ambito" })).toBe(true);
  });
});

describe("resolverSujeto", () => {
  it("una ubicación es su item; una desconocida es null", () => {
    expect(resolverSujeto({ tipo: "ubicacion", codigo: "08" }, ITEMS, CTX)?.clave).toBe("08");
    expect(resolverSujeto({ tipo: "ubicacion", codigo: "99" }, ITEMS, CTX)).toBeNull();
  });
  it("un grupo agrega sus miembros (suma de extensivos) y sale marcado reconstruido", () => {
    const r = resolverSujeto({ tipo: "grupo", id: "g1" }, ITEMS, CTX);
    expect(r?.clave).toBe("g1");
    expect(columnas(r)?.indicadores?.pib).toBe(400);
    expect(esReconstruido(plana(r)?.procedencia)).toBe(true);
  });
  it("una fusión agrega sus miembros bajo su código FUS:", () => {
    const r = resolverSujeto({ tipo: "fusion", id: "f1" }, ITEMS, CTX);
    expect(r?.clave).toBe(fusionCode("f1"));
    expect(columnas(r)?.indicadores?.pib).toBe(320);
    // Por su código también se resuelve (así llega desde `selectedCodigo`).
    expect(columnas(resolverSujeto({ tipo: "ubicacion", codigo: fusionCode("f1") }, ITEMS, CTX))?.indicadores?.pib).toBe(320);
  });
  it("el ámbito es el total de todos los items, con el nombre del contexto", () => {
    const r = resolverSujeto({ tipo: "ambito" }, ITEMS, CTX);
    expect(r?.nombre).toBe("España");
    expect(columnas(r)?.indicadores?.pib).toBe(420);
    expect(columnas(r)?.indicadores?.poblacion).toBe(17);
  });
  it("grupo o fusión que no existen → null", () => {
    expect(resolverSujeto({ tipo: "grupo", id: "nope" }, ITEMS, CTX)).toBeNull();
    expect(resolverSujeto({ tipo: "fusion", id: "nope" }, ITEMS, CTX)).toBeNull();
  });
});

describe("miembrosDeSujeto", () => {
  it("los miembros de un grupo son directos cuando están en los items", () => {
    const m = miembrosDeSujeto({ tipo: "grupo", id: "g1" }, ITEMS, CTX);
    expect(m.map((x) => [x.codigo, x.directo])).toEqual([["08", true], ["17", true]]);
  });
  it("un miembro de otro nivel reconstruido desde sus inferiores NO es directo", () => {
    const gCA = grupo({ id: "g2", label: "CA", color: "#000", miembros: [{ nivel: "ccaa", codigo: "09" }] });
    const m = miembrosDeSujeto({ tipo: "grupo", id: "g2" }, ITEMS, { ...CTX, grupos: [gCA] });
    expect(m).toHaveLength(1);
    expect(columnas(m[0].item)?.indicadores?.pib).toBe(400);
    expect(m[0].directo).toBe(false);
  });
  it("los miembros de una fusión salen de sus códigos; los del ámbito son todos los items", () => {
    expect(miembrosDeSujeto({ tipo: "fusion", id: "f1" }, ITEMS, CTX).map((x) => x.codigo)).toEqual(["17", "25"]);
    expect(miembrosDeSujeto({ tipo: "ambito" }, ITEMS, CTX).map((x) => x.codigo)).toEqual(["08", "17", "25"]);
  });
  it("una ubicación se devuelve a sí misma", () => {
    expect(miembrosDeSujeto({ tipo: "ubicacion", codigo: "25" }, ITEMS, CTX)).toEqual([
      { codigo: "25", item: ITEMS[2], directo: true },
    ]);
  });
});

describe("etiquetaSujeto y sujetosPorDefecto", () => {
  it("rotula con el nombre e identidad de cada cosa", () => {
    expect(etiquetaSujeto({ tipo: "grupo", id: "g1" }, CTX)).toEqual({ nombre: "Grupo", color: "#3b82f6" });
    expect(etiquetaSujeto({ tipo: "fusion", id: "f1" }, CTX)).toEqual({ nombre: "Fusión", color: "#f00" });
    expect(etiquetaSujeto({ tipo: "ambito" }, CTX)).toEqual({ nombre: "España", color: null });
    expect(etiquetaSujeto({ tipo: "ubicacion", codigo: "08" }, CTX, ITEMS)).toEqual({ nombre: "Ubi 08", color: null });
  });
  it("por defecto: ámbito + grupos visibles + fusiones visibles + selección, sin repetir", () => {
    const base = { grupos: [G], fusiones: [F] };
    expect(sujetosPorDefecto({ ...base, selectedCodigo: "25", gruposVisibles: true, fusionesVisibles: true })).toEqual([
      { tipo: "ambito" }, { tipo: "grupo", id: "g1" }, { tipo: "fusion", id: "f1" }, { tipo: "ubicacion", codigo: "25" },
    ]);
    expect(sujetosPorDefecto({ ...base, selectedCodigo: fusionCode("f1"), gruposVisibles: false, fusionesVisibles: true })).toEqual([
      { tipo: "ambito" }, { tipo: "fusion", id: "f1" },
    ]);
    expect(sujetosPorDefecto({ ...base, selectedCodigo: null, gruposVisibles: true, fusionesVisibles: false })).toEqual([
      { tipo: "ambito" }, { tipo: "grupo", id: "g1" },
    ]);
  });
});

describe("el mundo como sujeto (nivel mundo, sin geometría)", () => {
  const MUNDO: Sujeto = { tipo: "mundo" };
  it("tiene clave propia e inversa, y no es un agregado", () => {
    expect(sujetoDeClave(claveSujeto(MUNDO))).toEqual(MUNDO);
    expect(esSujetoAgregado(MUNDO)).toBe(false);
    expect(etiquetaSujeto(MUNDO, CTX).nombre).toBe("Mundo");
  });
  it("no sale de los items del mapa: sin el item WLD es null, y no tiene miembros", () => {
    expect(resolverSujeto(MUNDO, ITEMS, CTX)).toBeNull();
    expect(miembrosDeSujeto(MUNDO, ITEMS, CTX)).toEqual([]);
    const wld = ubi(CODIGO_MUNDO, 0, { precio_petroleo_brent: 80 });
    expect(columnas(resolverSujeto(MUNDO, [...ITEMS, wld], CTX))?.indicadores?.precio_petroleo_brent).toBe(80);
  });
});
