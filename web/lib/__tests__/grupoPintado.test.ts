import { describe, expect, it } from "vitest";
import { buildHierarchy } from "../core/hierarchy";
import { pintarPorGrupo, selectGroupAggregate } from "../store/selectors";
import { esReconstruido } from "../core/procedencia";
import type { HierarchyData, SelectionGroup, VotosPartido } from "../types";
import { grupo } from "./_fixtures";
import type { ResultadoAmbito } from "@/lib/dominios/electoral/tipos";
import { columnas, conColumnas } from "@/lib/__tests__/_columnas";
import { plana } from "@/lib/__tests__/_bloque";

// Un grupo VISIBLE se pinta como UNA sola unidad: todos sus miembros llevan el valor
// del grupo (y por tanto su color), no el suyo propio. Aquí se prueba justo eso —que
// el valor sustituido es el MISMO agregado que inspecciona el Inspector, que la
// identidad de cada ubicación se conserva y que sin grupos nada cambia.

// ── Fixtures ──────────────────────────────────────────────────────────────────

function vp(sigla: string, votos: number, escanos = 0): VotosPartido {
  return { sigla, color: sigla === "PP" ? "#1d4ed8" : "#dc2626", votos, pct: 0, escanos };
}

function ubi(
  codigo: string,
  ganador: string,
  votos: number,
  indicadores?: Record<string, number>,
): ResultadoAmbito {
  return conColumnas({
    id: Number(codigo.replace(/\D/g, "")) || 0,
    clave: codigo,
    nombre: `Ubi ${codigo}`,
    ganador: vp(ganador, votos, 1),
    partidos: [vp(ganador, votos, 1)],
    participacion: { censo: votos * 2, votantes: votos, validos: votos, blancos: 0, nulos: 0, pct: 0.5 },
    escanos_circunscripcion: 1,
    ...(indicadores ? { indicadores } : {}),
  }) as ResultadoAmbito;
}

const H_DATA: HierarchyData = {
  niveles: [
    { key: "ccaa", depth: 0, entityType: "ca", labelSing: "CCAA", labelPlur: "CCAA" },
    { key: "provincia", depth: 1, entityType: "provincia", labelSing: "Prov", labelPlur: "Provs" },
  ],
  edges: [
    { hijoCodigo: "08", hijoNivel: "provincia", padreCodigo: "09", padreNivel: "ccaa" },
    { hijoCodigo: "17", hijoNivel: "provincia", padreCodigo: "09", padreNivel: "ccaa" },
  ],
  raiz: null,
};
const H = buildHierarchy(H_DATA);

// 08 y 17 van en el grupo (uno gana PP y el otro PSOE, con poblaciones muy distintas);
// 25 se queda fuera y no debe moverse.
const ITEMS = [
  ubi("08", "PP", 1000, { poblacion: 100 }),
  ubi("17", "PSOE", 300, { poblacion: 20 }),
  ubi("25", "PP", 500, { poblacion: 50 }),
];

const G1: SelectionGroup = grupo({ id: "g1", label: "Nordeste", color: "#3b82f6", codigos: ["08", "17"] });

// ── Sustitución del valor ─────────────────────────────────────────────────────

describe("pintarPorGrupo", () => {
  it("da a TODOS los miembros el valor agregado del grupo, no el suyo", () => {
    const { items } = pintarPorGrupo(ITEMS, [G1]);
    const agg = selectGroupAggregate(ITEMS, G1)!;

    const p08 = items.find((i) => i.clave === "08")!;
    const p17 = items.find((i) => i.clave === "17")!;

    // El mismo valor en los dos → el mismo color en el mapa.
    expect(plana(p08).ganador?.sigla).toBe(plana(agg).ganador?.sigla);
    expect(plana(p17).ganador?.sigla).toBe(plana(agg).ganador?.sigla);
    expect(columnas(p08).indicadores?.poblacion).toBe(120);
    expect(columnas(p17).indicadores?.poblacion).toBe(120);
    expect(plana(p08).participacion).toEqual(plana(agg).participacion);
    expect(plana(p17).participacion).toEqual(plana(agg).participacion);
    // 17 ganaba PSOE por su cuenta; dentro del grupo se lee el ganador del conjunto.
    expect(plana(agg).ganador?.sigla).toBe("PP");
  });

  it("conserva la identidad y la geometría de cada ubicación", () => {
    const { items } = pintarPorGrupo(ITEMS, [G1]);
    const p17 = items.find((i) => i.clave === "17")!;
    expect(p17.id).toBe(17);
    expect(p17.nombre).toBe("Ubi 17");
  });

  it("no toca a quien no está en ningún grupo", () => {
    const { items } = pintarPorGrupo(ITEMS, [G1]);
    const p25 = items.find((i) => i.clave === "25")!;
    expect(p25).toBe(ITEMS[2]);
  });

  it("indexa por código el grupo que pinta cada ubicación", () => {
    const { porCodigo } = pintarPorGrupo(ITEMS, [G1]);
    expect(porCodigo.get("08")?.grupo.label).toBe("Nordeste");
    expect(porCodigo.get("25")).toBeUndefined();
  });

  // ── Casos de borde ──────────────────────────────────────────────────────────

  it("sin grupos devuelve los mismos items (identidad estable)", () => {
    const r = pintarPorGrupo(ITEMS, []);
    expect(r.items).toBe(ITEMS);
    expect(r.porCodigo.size).toBe(0);
  });

  it("un grupo cuyos miembros no están pintados no cambia nada", () => {
    const otroNivel: SelectionGroup = grupo({ ...G1, codigos: ["99", "98"], miembros: undefined });
    const r = pintarPorGrupo(ITEMS, [otroNivel]);
    expect(r.items).toBe(ITEMS);
  });

  it("un grupo vacío se ignora", () => {
    const vacio: SelectionGroup = grupo({ ...G1, codigos: [], miembros: undefined });
    expect(pintarPorGrupo(ITEMS, [vacio]).items).toBe(ITEMS);
  });

  it("en un solapamiento pinta el PRIMER grupo de la lista (empate estable)", () => {
    const g2: SelectionGroup = grupo({ id: "g2", label: "Otro", color: "#f59e0b", codigos: ["17", "25"] });
    const { porCodigo } = pintarPorGrupo(ITEMS, [G1, g2]);
    expect(porCodigo.get("17")?.grupo.id).toBe("g1");
    expect(porCodigo.get("25")?.grupo.id).toBe("g2");
  });

  it("los agregados salen de los items ORIGINALES: el orden de los grupos no altera valores", () => {
    const g2: SelectionGroup = grupo({ id: "g2", label: "Otro", color: "#f59e0b", codigos: ["25"] });
    const a = pintarPorGrupo(ITEMS, [G1, g2]);
    const b = pintarPorGrupo(ITEMS, [g2, G1]);
    const pob = (r: typeof a, cod: string) =>
      columnas(r.items.find((i) => i.clave === cod)!).indicadores?.poblacion;
    expect(pob(a, "08")).toBe(pob(b, "08"));
    expect(pob(a, "25")).toBe(pob(b, "25"));
  });

  it("con el fallback jerárquico marca el valor como reconstruido (el mapa lo raya)", () => {
    // "09" es una CCAA sin dato propio: se reconstruye desde 08 y 17.
    const conCCAA: SelectionGroup = grupo({ ...G1, codigos: ["25", "09"], miembros: undefined });
    const { items: pintados } = pintarPorGrupo(ITEMS, [conCCAA], {
      fallback: { hierarchy: H, nivel: "provincia" },
    });
    const p25 = pintados.find((i) => i.clave === "25")!;
    expect(esReconstruido(plana(p25).procedencia)).toBe(true);
  });
});

// ── Miembros multinivel ───────────────────────────────────────────────────────
//
// Con el nivel guardado en cada miembro, el mapa deja de tener que adivinar contra qué
// se interpreta un código. La prueba que importa es la colisión: la misma cifra en dos
// niveles son dos ubicaciones distintas y sólo una de ellas está en este render.

describe("pintarPorGrupo — miembros con nivel propio", () => {
  it("la CCAA 09 y la provincia 09 no se confunden al pintar provincias", () => {
    // ITEMS trae la provincia "08", "17" y "25"; ninguna se llama "09". La CCAA 09 sólo
    // aparecería colapsada, como "AGG:ccaa:09".
    const g = grupo({
      id: "g1",
      label: "Mixto",
      color: "#3b82f6",
      miembros: [
        { nivel: "provincia", codigo: "25" },
        { nivel: "ccaa", codigo: "09" },
      ],
    });
    const { porCodigo } = pintarPorGrupo(ITEMS, [g], {
      fallback: { hierarchy: H, nivel: "provincia" },
    });

    expect(porCodigo.get("25")?.grupo.id).toBe("g1");
    // La CCAA se nombra como el agregado, no como la provincia homónima.
    expect(porCodigo.has("AGG:ccaa:09")).toBe(true);
    expect(porCodigo.has("09")).toBe(false);
  });

  it("un miembro de un nivel inferior no pinta nada en este render", () => {
    const g = grupo({
      id: "g1",
      label: "Con municipio",
      color: "#3b82f6",
      miembros: [
        { nivel: "provincia", codigo: "08" },
        { nivel: "municipio", codigo: "08019" },
      ],
    });
    const { porCodigo } = pintarPorGrupo(ITEMS, [g], {
      fallback: { hierarchy: H, nivel: "provincia" },
    });

    expect(porCodigo.has("08")).toBe(true);
    expect(porCodigo.has("08019")).toBe(false);
  });

  it("sin jerarquía se cae al espejo plano, como siempre", () => {
    const { porCodigo } = pintarPorGrupo(ITEMS, [G1]);
    expect([...porCodigo.keys()].sort()).toEqual(["08", "17"]);
  });
});
