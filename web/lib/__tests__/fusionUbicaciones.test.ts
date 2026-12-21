import { describe, expect, it } from "vitest";
import { fusionarUbicaciones, miembrosDeFusion, ID_FUSION } from "@/lib/core/fusion";
import { agregar, esFusion, fusionCode } from "@/lib/core/ambito";
import { esReconstruido, cobertura } from "@/lib/core/procedencia";
import { enriquecerConIndicadores } from "@/lib/query/useIndicadorData";
import { createFusionSlice, esUbicacionFusionada, MAX_FUSIONES, sanearFusiones } from "@/lib/store/fusionSlice";
import { createSelectionSlice } from "@/lib/store/selectionSlice";
import type { AppState } from "@/lib/store/types";
import type {
  GeoFeatureCollection,
  UbicacionFusionada,
  VotosPartido,
} from "@/lib/types";
import type { ResultadoAmbito } from "@/lib/dominios/electoral/tipos";
import { columnas, conColumnas } from "@/lib/__tests__/_columnas";
import { plana } from "@/lib/__tests__/_bloque";

type GeoFeature = GeoFeatureCollection["features"][number];

// Fusionar ≠ agrupar: un grupo se superpone a N ubicaciones, una fusión las SUSTITUYE
// por una nueva. Estas pruebas fijan las reglas de esa sustitución (qué desaparece, qué
// aparece, y cuándo NO debe pasar nada) y que el número que sale es exactamente el que
// daría `agregar()`, la misma función que compone la nación, las CCAA y los grupos.

// ── Fixtures ──────────────────────────────────────────────────────────────────

function vp(sigla: string, votos: number, escanos: number): VotosPartido {
  return { sigla, color: "#111", votos, pct: 0, escanos };
}

function ubi(
  codigo: string,
  votos: number,
  escanos: number,
  indicadores?: Record<string, number>,
): ResultadoAmbito {
  return conColumnas({
    id: Number(codigo) || 0,
    clave: codigo,
    nombre: `Ubi ${codigo}`,
    ganador: vp("PP", votos, escanos),
    partidos: [vp("PP", votos, escanos)],
    participacion: {
      censo: votos * 2,
      votantes: votos,
      validos: votos,
      blancos: 0,
      nulos: 0,
      pct: 0.5,
    },
    escanos_circunscripcion: escanos,
    ...(indicadores ? { indicadores } : {}),
  }) as ResultadoAmbito;
}

const cuadrado = (codigo: string, x: number): GeoFeature => ({
  type: "Feature",
  id: codigo,
  properties: { clave: codigo, nombre: `Ubi ${codigo}` },
  geometry: {
    type: "Polygon",
    coordinates: [
      [
        [x, 0],
        [x + 1, 0],
        [x + 1, 1],
        [x, 1],
        [x, 0],
      ],
    ],
  },
});

function fusion(codigos: string[], extra: Partial<UbicacionFusionada> = {}): UbicacionFusionada {
  return {
    id: "f1",
    label: "Centro",
    color: "#0ea5e9",
    nivel: "provincia",
    codigos,
    ...extra,
  };
}

const BASE = {
  features: [cuadrado("08", 0), cuadrado("17", 1), cuadrado("28", 2)],
  items: [
    ubi("08", 100, 3, { poblacion: 1000 }),
    ubi("17", 50, 2, { poblacion: 500 }),
    ubi("28", 70, 4, { poblacion: 700 }),
  ],
};

// ── Sustitución ───────────────────────────────────────────────────────────────

describe("fusionarUbicaciones — sustituye a sus miembros", () => {
  it("los miembros desaparecen y aparece UNA ubicación nueva, en items y en geometría", () => {
    const r = fusionarUbicaciones(BASE, [fusion(["08", "17"])]);

    expect(r.aplicadas).toEqual(["f1"]);
    expect(r.items.map((i) => i.clave).sort()).toEqual(["28", "FUS:f1"]);
    expect(r.features.map((f) => f.properties.clave).sort()).toEqual(["28", "FUS:f1"]);

    const fus = r.items.find((i) => esFusion(i.clave))!;
    expect(fus.nombre).toBe("Centro");
    expect(fus.id).toBe(ID_FUSION);
    // La ubicación fusionada se pinta como UNA pieza.
    expect(r.features.filter((f) => esFusion(f.properties.clave))).toHaveLength(1);
  });

  it("suma los votos y los indicadores extensivos de sus miembros", () => {
    const fus = fusionarUbicaciones(BASE, [fusion(["08", "17"])]).items.find((i) =>
      esFusion(i.clave),
    )!;
    expect(plana(fus).partidos.find((p) => p.sigla === "PP")!.votos).toBe(150);
    expect(columnas(fus).indicadores?.poblacion).toBe(1500);
    expect(plana(fus).participacion?.censo).toBe(300);
  });

  it("da EXACTAMENTE lo mismo que agregar() sobre esos mismos items", () => {
    const fus = fusionarUbicaciones(BASE, [fusion(["08", "17"])]).items.find((i) =>
      esFusion(i.clave),
    )!;
    const esperado = agregar([BASE.items[0], BASE.items[1]], {
      id: ID_FUSION,
      clave: fusionCode("f1"),
      nombre: "Centro",
      nivelMiembros: "provincia",
      nMiembrosTotal: 2,
    });
    expect(fus).toEqual(esperado);
  });

  it("su valor sale marcado como RECONSTRUIDO, con el «N de M» de sus miembros", () => {
    const fus = fusionarUbicaciones(BASE, [fusion(["08", "17"])]).items.find((i) =>
      esFusion(i.clave),
    )!;
    expect(esReconstruido(plana(fus).procedencia)).toBe(true);
    expect(plana(fus).procedencia).toMatchObject({
      tipo: "reconstruido",
      nivelOrigen: "provincia",
      nHijos: 2,
      nHijosTotal: 2,
    });
    expect(cobertura(plana(fus).procedencia)).toBe(1); // 2 de 2
  });

  it("con un miembro sin dato, la cobertura lo dice en vez de callarlo", () => {
    // El miembro «17» existe en la fusión pero su dato no está: la fusión NO se aplica
    // (todo o nada), así que la cobertura parcial solo puede venir de un INDICADOR que
    // falte, no de una ubicación ausente. Se comprueba sobre el agregado directo.
    const agg = agregar([BASE.items[0], BASE.items[1]], {
      id: ID_FUSION,
      clave: fusionCode("f1"),
      nombre: "Centro",
      nivelMiembros: "provincia",
      nMiembrosTotal: 3,
    })!;
    expect(cobertura(plana(agg).procedencia)).toBeCloseTo(2 / 3);
  });

  it("conserva la capacidad de escaños de sus miembros (preserva la Σ)", () => {
    const fus = fusionarUbicaciones(BASE, [fusion(["08", "17"])]).items.find((i) =>
      esFusion(i.clave),
    )!;
    expect(plana(fus).escanos_circunscripcion).toBe(5); // 3 + 2
  });
});

// ── Cuándo NO se aplica ───────────────────────────────────────────────────────

describe("fusionarUbicaciones — todo o nada", () => {
  it("no se aplica si falta algún miembro: pintar media fusión sería mentir", () => {
    const r = fusionarUbicaciones(BASE, [fusion(["08", "99"])]);
    expect(r.aplicadas).toEqual([]);
    expect(r.items).toEqual(BASE.items);
    expect(r.features).toEqual(BASE.features);
  });

  it("sin fusiones no toca nada", () => {
    const r = fusionarUbicaciones(BASE, []);
    expect(r.items).toBe(BASE.items);
    expect(r.aplicadas).toEqual([]);
  });

  it("en un solapamiento gana la primera y la segunda no se aplica", () => {
    const r = fusionarUbicaciones(BASE, [
      fusion(["08", "17"], { id: "a", label: "A" }),
      fusion(["17", "28"], { id: "b", label: "B" }),
    ]);
    expect(r.aplicadas).toEqual(["a"]);
    expect(r.items.map((i) => i.clave).sort()).toEqual(["28", "FUS:a"]);
  });

  it("compone también sin geometría (Tabla/Series), sin inventarse features", () => {
    const r = fusionarUbicaciones({ features: [], items: BASE.items }, [fusion(["08", "17"])]);
    expect(r.aplicadas).toEqual(["f1"]);
    expect(r.features).toEqual([]);
    expect(r.items.map((i) => i.clave).sort()).toEqual(["28", "FUS:f1"]);
  });
});

// ── Miembros ──────────────────────────────────────────────────────────────────

describe("miembrosDeFusion", () => {
  it("los devuelve en el orden en que se añadieron, con null si no hay dato", () => {
    const filas = miembrosDeFusion(fusion(["17", "08", "99"]), BASE.items);
    expect(filas.map((f) => f.codigo)).toEqual(["17", "08", "99"]);
    expect(filas.map((f) => f.item?.clave ?? null)).toEqual(["17", "08", null]);
  });
});

// ── Slice ─────────────────────────────────────────────────────────────────────

function makeStore() {
  const state = {} as AppState;
  const set = (patch: Partial<AppState> | ((s: AppState) => Partial<AppState>)) => {
    Object.assign(state, typeof patch === "function" ? patch(state) : patch);
  };
  const get = () => state;
  Object.assign(
    state,
    createSelectionSlice(set as never, get as never, {} as never),
    createFusionSlice(set as never, get as never, {} as never),
  );
  return state;
}

describe("fusionSlice", () => {
  it("crea una fusión con sus códigos, sin duplicados", () => {
    const s = makeStore();
    const id = s.crearFusion({ nivel: "provincia", codigos: ["08", "17", "08"] })!;
    expect(id).toBeTruthy();
    expect(s.fusiones).toHaveLength(1);
    expect(s.fusiones[0].codigos).toEqual(["08", "17"]);
    expect(s.fusiones[0].nivel).toBe("provincia");
  });

  it("deshacerla suelta la selección si era la que se estaba mirando", () => {
    const s = makeStore();
    const id = s.crearFusion({ nivel: "provincia", codigos: ["08", "17"] })!;
    s.select(fusionCode(id));
    s.borrarFusion(id);
    expect(s.fusiones).toHaveLength(0);
    expect(s.selectedCodigo).toBeNull();
  });

  it("quitar una ubicación la saca; si queda una sola, la fusión se deshace", () => {
    const s = makeStore();
    const id = s.crearFusion({ nivel: "provincia", codigos: ["08", "17", "28"] })!;
    s.quitarDeFusion(id, "17");
    expect(s.fusiones[0].codigos).toEqual(["08", "28"]);
    s.quitarDeFusion(id, "28");
    expect(s.fusiones).toHaveLength(0);
  });

  it("respeta el tope de fusiones y rechaza una selección vacía", () => {
    const s = makeStore();
    for (let i = 0; i < MAX_FUSIONES; i++) {
      expect(s.crearFusion({ nivel: "provincia", codigos: [`0${i}`, `1${i}`] })).toBeTruthy();
    }
    expect(s.crearFusion({ nivel: "provincia", codigos: ["90", "91"] })).toBeNull();
    expect(s.fusiones).toHaveLength(MAX_FUSIONES);

    const t = makeStore();
    expect(t.crearFusion({ nivel: "provincia", codigos: [] })).toBeNull();
  });

  it("no crea una fusión de un solo miembro, tampoco tras quitar los repetidos", () => {
    const s = makeStore();
    expect(s.crearFusion({ nivel: "provincia", codigos: ["08"] })).toBeNull();
    expect(s.crearFusion({ nivel: "provincia", codigos: ["08", "08"] })).toBeNull();
    expect(s.fusiones).toHaveLength(0);
  });

  it("el guard rechaza formas corruptas y fusiones de una sola ubicación", () => {
    expect(esUbicacionFusionada(fusion(["08", "17"]))).toBe(true);
    expect(esUbicacionFusionada(fusion(["08"]))).toBe(false);
    expect(esUbicacionFusionada(fusion(["08", "08"]))).toBe(false);
    expect(esUbicacionFusionada({ ...fusion(["08", "17"]), nivel: undefined })).toBe(false);
    expect(esUbicacionFusionada(null)).toBe(false);
  });

  it("al sanear un payload, los miembros repetidos se quitan", () => {
    const f = fusion(["08", "08", "17"]);
    expect(sanearFusiones([f, fusion(["28", "28"]), 7])).toEqual([{ ...f, codigos: ["08", "17"] }]);
  });
});

describe("fusionarUbicaciones — miembros repetidos", () => {
  it("un miembro repetido cuenta una vez en el agregado", () => {
    const f = { ...fusion(["08", "08", "17"]), id: "f" };
    const out = fusionarUbicaciones(
      { features: [], items: [ubi("08", 100, 3, { poblacion: 10 }), ubi("17", 50, 2, { poblacion: 5 })] },
      [f],
    );
    const fus = out.items.find((i) => i.clave === fusionCode("f"))!;
    expect(columnas(fus).indicadores?.poblacion).toBe(15);
    expect(plana(fus).partidos[0].votos).toBe(150);
    expect(plana(fus).escanos_circunscripcion).toBe(5);
    expect(miembrosDeFusion(f, [ubi("08", 1, 1), ubi("17", 1, 1)]).map((m) => m.codigo)).toEqual(["08", "17"]);
  });
});

// ── El orden importa: enriquecer ANTES de fusionar ────────────────────────────
//
// `FUS:` está deliberadamente fuera de `codigoOficial`, así que un agregado de fusión
// no casa con ningún `clave` de la BD y `enriquecerConIndicadores` no le añade
// nada. Es lo que hace que la ficha del Inspector se quedase congelada en el campo con
// el que se construyó la fusión: cambiar de campo no movía la cifra. La única secuencia
// correcta es enriquecer los MIEMBROS y fusionar después.
describe("fusionarUbicaciones — enriquecer antes vs después", () => {
  const sinIndicador = {
    features: [cuadrado("08", 0), cuadrado("17", 1)],
    items: [ubi("08", 100, 3), ubi("17", 50, 2)],
  };
  // Un campo que la fusión NO llevaba al construirse (el que el usuario acaba de añadir).
  const byCodigo = new Map([
    [
      "paro_registrado",
      new Map([
        ["08", 300],
        ["17", 120],
      ]),
    ],
  ]);

  it("fusionar y DESPUÉS enriquecer deja el agregado sin el campo nuevo", () => {
    const fusionado = fusionarUbicaciones(sinIndicador, [fusion(["08", "17"])]);
    const enriquecido = enriquecerConIndicadores(fusionado.items, byCodigo);
    const fus = enriquecido.find((it) => esFusion(it.clave));

    expect(fus).toBeDefined();
    expect(columnas(fus)?.indicadores?.paro_registrado).toBeUndefined();
  });

  it("enriquecer y DESPUÉS fusionar compone el campo sobre los miembros", () => {
    const enriquecido = enriquecerConIndicadores(sinIndicador.items, byCodigo);
    const fusionado = fusionarUbicaciones({ ...sinIndicador, items: enriquecido }, [
      fusion(["08", "17"]),
    ]);
    const fus = fusionado.items.find((it) => esFusion(it.clave));

    expect(fus).toBeDefined();
    // Un conteo: su regla en el catálogo es la suma (sin regla no se agregaría).
    expect(columnas(fus)?.indicadores?.paro_registrado).toBe(420);
  });

  it("los miembros siguen enriquecidos aunque desaparezcan del mapa", () => {
    const enriquecido = enriquecerConIndicadores(sinIndicador.items, byCodigo);
    const miembros = miembrosDeFusion(fusion(["08", "17"]), enriquecido);

    expect(miembros.map((m) => columnas(m.item)?.indicadores?.paro_registrado)).toEqual([300, 120]);
  });
});

describe("fusionarUbicaciones — licencia (Bloque 5)", () => {
  const NO_DERIVABLE = {
    redistribuible: true, derivable: false, comercial: true, copyleft: false,
    clasificacion: "evidencia" as const,
  };

  it("una fusión sobre una serie no derivable sale «sin dato · licencia», no muda", () => {
    const a = conColumnas({ ...ubi("01", 10, 1, { renta: 20 }), licencias: { renta: NO_DERIVABLE } });
    const b = ubi("02", 30, 1, { renta: 40 });
    const fusion: UbicacionFusionada = {
      id: "f1", label: "Fusión", color: "#000", nivel: "provincia", codigos: ["01", "02"],
    };
    const out = fusionarUbicaciones({ features: [], items: [a, b] }, [fusion]);
    const f = out.items.find((it) => esFusion(it.clave));
    expect(f).toBeDefined();
    expect(columnas(f)?.indicadores?.renta).toBeUndefined();
    expect(columnas(f)?.indicadoresProcedencia?.renta?.tipo).toBe("bloqueado");
    // Lo electoral se sigue fusionando: el bloqueo es de la serie, no de la ubicación.
    expect(plana(f)?.partidos[0].votos).toBe(40);
  });
});
