// El re-reparto de lo que cambia una reasignación (generalización, fase 5, P7c): las circunscripciones
// ajustadas por las piezas movidas, la virtual de 0 escaños y el re-reparto en «Real» de las afectadas.
// Eran de `lib/core/reasignacion.ts` y sus tests de `lib/__tests__/reasignacion.test.ts`: se mudan con
// ellas al módulo, iguales, con el nivel de las circunscripciones explícito («provincia»), y con el mundo
// mínimo de aquel fichero.
import { describe, it, expect } from "vitest";
import { aplicarReasignaciones, SIN_AFECTADOS, VIRTUAL_COLORS } from "@/lib/core/reasignacion";
import { buildHierarchy } from "@/lib/core/hierarchy";
import { conDivisiones } from "@/lib/__tests__/_nivelesServidos";
import { conPadresServidos, municipiosDe } from "@/lib/__tests__/_padresServidos";
import type { CircunscripcionBase, HierarchyData, Miembro, UbicacionReasignada, UbicacionVirtual } from "@/lib/types";
import { repartidor } from "../escenario";
import { ajustarCircunscripciones, circunscripcionesVirtuales, reapportionarAfectadas } from "../rereparto";
import type { ResultadoAmbito } from "../tipos";
import { conBloque, plana } from "@/lib/__tests__/_bloque";

// Mundo mínimo: España (raíz, por su clave: aquí `ESP`) con cuatro comunidades, Portugal y Francia.
const RAW: HierarchyData = {
  niveles: [
    { key: "subregion", depth: -2, entityType: "subregion", labelSing: "Subregión", labelPlur: "Subregiones" },
    { key: "nacion", depth: -1, entityType: "nacion", labelSing: "País", labelPlur: "Países" },
    { key: "ccaa", depth: 0, entityType: "ca", labelSing: "CCAA", labelPlur: "CCAA" },
    { key: "provincia", depth: 1, entityType: "provincia", labelSing: "Prov", labelPlur: "Provs" },
    { key: "municipio", depth: 2, entityType: "municipio", labelSing: "Muni", labelPlur: "Munis" },
  ],
  edges: [
    { hijoCodigo: "09", hijoNivel: "provincia", padreCodigo: "08", padreNivel: "ccaa" },
    { hijoCodigo: "24", hijoNivel: "provincia", padreCodigo: "08", padreNivel: "ccaa" },
    { hijoCodigo: "26", hijoNivel: "provincia", padreCodigo: "17", padreNivel: "ccaa" },
    { hijoCodigo: "08", hijoNivel: "provincia", padreCodigo: "09", padreNivel: "ccaa" },
    { hijoCodigo: "01", hijoNivel: "provincia", padreCodigo: "16", padreNivel: "ccaa" },
    { hijoCodigo: "08", hijoNivel: "ccaa", padreCodigo: "ESP", padreNivel: "nacion" },
    { hijoCodigo: "09", hijoNivel: "ccaa", padreCodigo: "ESP", padreNivel: "nacion" },
    { hijoCodigo: "16", hijoNivel: "ccaa", padreCodigo: "ESP", padreNivel: "nacion" },
    { hijoCodigo: "17", hijoNivel: "ccaa", padreCodigo: "ESP", padreNivel: "nacion" },
    { hijoCodigo: "ESP", hijoNivel: "pais", padreCodigo: "039", padreNivel: "subregion" },
    { hijoCodigo: "PRT", hijoNivel: "pais", padreCodigo: "039", padreNivel: "subregion" },
    { hijoCodigo: "FRA", hijoNivel: "pais", padreCodigo: "155", padreNivel: "subregion" },
  ],
  raiz: { codigo: "ESP", nombre: "España", nivel: "nacion" },
};
const DATA = conPadresServidos(
  conDivisiones(RAW)!,
  municipiosDe([["01001", "01"], ["09001", "09"], ["09002", "09"], ["24089", "24"], ["26001", "26"]]),
);
const BASE = buildHierarchy(DATA);

const LEON: UbicacionVirtual = { id: "leon", nivel: "ccaa", label: "Región Leonesa", color: VIRTUAL_COLORS[0], padre: { nivel: "pais", codigo: "ESP" } };
const CAT: UbicacionVirtual = { id: "cat", nivel: "pais", label: "Cataluña", color: VIRTUAL_COLORS[1], padre: { nivel: "subregion", codigo: "039" } };

let n = 0;
const reas = (hijo: Miembro, padre: Miembro, extra: Partial<UbicacionReasignada> = {}): UbicacionReasignada => ({
  id: `r${++n}`,
  hijo,
  padre,
  ...extra,
});
const prov = (codigo: string): Miembro => ({ nivel: "provincia", codigo });
const ccaa = (codigo: string): Miembro => ({ nivel: "ccaa", codigo });

function aplicar(
  reasignaciones: UbicacionReasignada[],
  opts: { virtuales?: UbicacionVirtual[]; anio?: number | null } = {},
) {
  const out = aplicarReasignaciones({
    data: DATA,
    base: BASE,
    reasignaciones,
    virtuales: opts.virtuales ?? [],
    anio: opts.anio === undefined ? null : opts.anio,
  });
  const h = buildHierarchy(out.data);
  return { ...out, h };
}

const item = (
  codigo: string,
  votos: Record<string, number>,
  extra: Partial<ResultadoAmbito> = {},
): ResultadoAmbito => {
  const partidos = Object.entries(votos).map(([sigla, v]) => ({ sigla, color: `#${sigla}`, votos: v, pct: 0, escanos: 0 }));
  const validos = Object.values(votos).reduce((s, x) => s + x, 0);
  return conBloque({
    id: 0,
    clave: codigo,
    nombre: codigo,
    ganador: partidos[0] ?? null,
    partidos,
    participacion: { censo: validos * 2, votantes: validos + 10, validos, blancos: 6, nulos: 4, pct: 0 },
    ...extra,
  });
};

describe("electoral/rereparto · circunscripciones", () => {
  const muni: Miembro = { nivel: "municipio", codigo: "09001" };
  const { afectados } = aplicar([reas(muni, prov("01"))]);
  const circ: CircunscripcionBase[] = [
    { clave: "09", nombre: "Burgos", escanos: 4, votos_validos: 1000, votos_por_partido: { A: 600, B: 400 }, censo: 2000, votantes: 1020, blancos: 10, nulos: 10 },
    { clave: "01", nombre: "Álava", escanos: 4, votos_validos: 900, votos_por_partido: { A: 300, B: 600 }, censo: 1800, votantes: 920 },
    { clave: "24", nombre: "León", escanos: 4, votos_validos: 500, votos_por_partido: { A: 250, B: 250 } },
  ];
  const items = new Map([["municipio:09001", item("09001", { A: 300, C: 50 })]]);

  it("aplica el delta solo a las provincias tocadas, con escaños intactos", () => {
    const out = ajustarCircunscripciones(circ, afectados, items, "provincia");
    expect(out[0]).toMatchObject({ escanos: 4, votos_validos: 650, votos_por_partido: { A: 300, B: 400 }, censo: 1300, votantes: 660, blancos: 4, nulos: 6 });
    expect(out[1]).toMatchObject({ escanos: 4, votos_validos: 1250, votos_por_partido: { A: 600, B: 600, C: 50 }, censo: 2500, votantes: 1280 });
    expect(out[1].blancos).toBeUndefined();
    expect(out[2]).toBe(circ[2]);
    // Σ de votos válidos conservada.
    expect(out.reduce((s, c) => s + c.votos_validos, 0)).toBe(circ.reduce((s, c) => s + c.votos_validos, 0));
  });

  it("sin el item del movido no se toca nada (ni origen ni destino)", () => {
    expect(ajustarCircunscripciones(circ, afectados, new Map(), "provincia")).toBe(circ);
    expect(ajustarCircunscripciones(circ, SIN_AFECTADOS, items, "provincia")).toBe(circ);
  });

  it("reapportionarAfectadas re-reparte solo las afectadas y conserva la Σ de escaños", () => {
    const ajustadas = ajustarCircunscripciones(circ, afectados, items, "provincia");
    const provItems = circ.map((c) => {
      const it = plana(item(c.clave, c.votos_por_partido));
      // Reparto oficial cualquiera que sume la capacidad.
      return conBloque({ ...it, partidos: it.partidos.map((p, k) => ({ ...p, escanos: k === 0 ? c.escanos : 0 })), escanos_circunscripcion: c.escanos });
    });
    const codigos = afectados.porNivel.get("provincia")!;
    const out = reapportionarAfectadas(provItems, ajustadas, codigos, repartidor("dhondt", 0.03), "provincia", afectados);
    const suma = (xs: ResultadoAmbito[]) => xs.reduce((s, it) => s + plana(it).partidos.reduce((t, p) => t + p.escanos, 0), 0);
    expect(suma(out)).toBe(suma(provItems));
    expect(out[2]).toBe(provItems[2]);
    const burgos = new Map(plana(out[0]).partidos.map((p) => [p.sigla, p]));
    expect(burgos.get("A")!.escanos + burgos.get("B")!.escanos).toBe(4);
    expect(burgos.get("A")!.pct).toBeCloseTo(300 / 650);
    expect(plana(out[0]).participacion).toMatchObject({ censo: 1300, votantes: 660, validos: 650 });
    expect(out[0].reasignacion).toEqual({ entradas: [], salidas: [muni] });
    expect(out[1].reasignacion).toEqual({ entradas: [muni], salidas: [] });
    expect(new Map(plana(out[1]).partidos.map((p) => [p.sigla, p])).get("C")!.color).toBe("#888");
    expect(reapportionarAfectadas(provItems, ajustadas, new Set(), repartidor("dhondt", 0.03), "provincia")).toBe(provItems);
  });
});

describe("electoral/rereparto · circunscripciones virtuales (F4-b)", () => {
  const muni: Miembro = { nivel: "municipio", codigo: "09001" };
  const ENCLAVE: UbicacionVirtual = { id: "v1", nivel: "provincia", label: "Enclave", color: "#000", padre: ccaa("16") };
  const circ: CircunscripcionBase[] = [
    { clave: "09", nombre: "Burgos", escanos: 4, votos_validos: 1000, votos_por_partido: { A: 600, B: 400 }, censo: 2000, votantes: 1020 },
    { clave: "01", nombre: "Álava", escanos: 4, votos_validos: 900, votos_por_partido: { A: 300, B: 600 } },
  ];
  const items = new Map([["municipio:09001", item("09001", { A: 300, C: 50 })]]);

  it("inyecta una de 0 escaños por provincia virtual viva bajo la raíz; la misma lista si no hay", () => {
    const { h, afectados } = aplicar([reas(muni, prov("VIR:v1"))], { virtuales: [ENCLAVE] });
    const con = circunscripcionesVirtuales(circ, afectados.virtualesVivas, h, "provincia", (v) => `Prov. ${v.label}`);
    expect(con.slice(0, 2)).toEqual(circ);
    // Censo y votantes a 0 porque la baseline los trae; blancos y nulos no.
    expect(con[2]).toEqual({ clave: "VIR:v1", nombre: "Prov. Enclave", escanos: 0, votos_validos: 0, votos_por_partido: {}, censo: 0, votantes: 0 });
    // Idempotente: no se duplica.
    expect(circunscripcionesVirtuales(con, afectados.virtualesVivas, h, "provincia")).toBe(con);
    expect(circunscripcionesVirtuales(circ, [], h, "provincia")).toBe(circ);
    expect(circunscripcionesVirtuales(circ, [LEON], h, "provincia")).toBe(circ); // no es de nivel provincia
  });

  it("el municipio sale de Burgos y entra en la virtual: la Σ de votos se conserva", () => {
    const { h, afectados } = aplicar([reas(muni, prov("VIR:v1"))], { virtuales: [ENCLAVE] });
    const con = circunscripcionesVirtuales(circ, afectados.virtualesVivas, h, "provincia");
    const out = ajustarCircunscripciones(con, afectados, items, "provincia");
    expect(out[0]).toMatchObject({ escanos: 4, votos_validos: 650, votos_por_partido: { A: 300, B: 400 }, censo: 1300, votantes: 660 });
    expect(out[1]).toBe(con[1]);
    expect(out[2]).toMatchObject({ clave: "VIR:v1", escanos: 0, votos_validos: 350, votos_por_partido: { A: 300, C: 50 }, censo: 700, votantes: 360 });
    const suma = (cs: CircunscripcionBase[]) => cs.reduce((s, c) => s + c.votos_validos, 0);
    expect(suma(out)).toBe(suma(circ));
    // Sin la virtual inyectada, la pieza sale de Burgos y no entra en ninguna.
    const sin = ajustarCircunscripciones(circ, afectados, items, "provincia");
    expect(sin[0].votos_validos).toBe(650);
    expect(sin).toHaveLength(2);
  });

  it("una provincia virtual fuera de la raíz no es circunscripción", () => {
    const LEON_CAT: UbicacionVirtual = { ...LEON, id: "leon2", padre: { nivel: "pais", codigo: "VIR:cat" } };
    const FUERA: UbicacionVirtual = { ...ENCLAVE, id: "fuera", padre: ccaa("VIR:leon2") };
    const { h, afectados } = aplicar([reas(muni, prov("VIR:fuera"))], { virtuales: [FUERA, LEON_CAT, CAT] });
    expect(afectados.virtualesVivas.map((v) => v.id).sort()).toEqual(["cat", "fuera", "leon2"]);
    expect(circunscripcionesVirtuales(circ, afectados.virtualesVivas, h, "provincia")).toBe(circ);
  });
});

