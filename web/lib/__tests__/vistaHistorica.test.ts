// `lenteParaFuente` ya no lleva su lista de lentes electorales: pregunta a cada lente si admite la
// cartografía (`admiteCartografia` de su descriptor). Las lentes salen del registro de dominios, no
// de una lista del test, y las aserciones de comportamiento son las de siempre.
//
// Fase 6 (H3a): `admiteCartografia` recibe la cartografía por sus capacidades (`conFecha`, `dato`), no
// su nombre. Por eso el test ya no usa las cartografías de la foto: registra unas inventadas (una con
// fecha del modelo, una con interpretación propia y una sin fecha como las servirá el catálogo) y
// comprueba que una sin fecha registrada decide lo mismo que una que el catálogo no tiene.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { lenteParaFuente, vistaParaCartografia } from "@/lib/core/datoActivo";
import { idDominioActivo } from "@/lib/core/dominioActivo";
import { cartografiasConFecha, registrarCartografias, type EntradaCartografia } from "@/lib/core/cartografia";
import { instalarCatalogo } from "@/lib/core/medida";
import { crearRegistro, REGISTRO, TODOS } from "@/lib/dominios/registro";
import type { Lens, QueryMetric } from "@/lib/store/types";

/** Con fecha y sin interpretación propia (dato de época). */
const MODELO = "atlas_modelo";
/** Con fecha y con interpretación propia (sus unidades no casan con ningún dato). */
const PROPIA = "atlas_propio";
/** Sin fecha, registrada como la servirá el catálogo. */
const HOY = "mapa_hoy";
/** Sin fecha y fuera del catálogo (como hoy las de hoy). */
const FUERA = "mapa_fuera";
const SINTETICAS: EntradaCartografia[] = [
  { id: MODELO, interpretacion: null, esquemas: [] },
  { id: PROPIA, interpretacion: PROPIA, esquemas: ["atl"] },
  { id: HOY, interpretacion: null, esquemas: [], conFecha: false, dato: "actual" },
];

const ind: QueryMetric = { kind: "indicador", codigo: "paro" };
const escanos: QueryMetric = { kind: "escanos_total" } as QueryMetric;

/** Las lentes que ofrece un dominio del registro, con sus parámetros (los tres puestos del podio). */
function lentesDe(id: string): Lens[] {
  const dominio = REGISTRO.dominios.find((d) => d.id === id);
  return (dominio?.lentes ?? []).flatMap((d) => d.opciones);
}

let antes: readonly EntradaCartografia[] = [];
beforeAll(() => {
  antes = cartografiasConFecha();
});
beforeEach(() => {
  registrarCartografias(SINTETICAS);
});
afterAll(() => {
  registrarCartografias(antes);
});

afterEach(() => {
  instalarCatalogo(REGISTRO.catalogo);
  registrarCartografias(antes);
});

// Lo que era `dominioEnMapa` (el parche de #51) es ahora la regla general del store: lo que la
// cartografía no admite cae a sin dato, y el dominio sale de lo que queda.
describe("vistaParaCartografia", () => {
  const resultado: QueryMetric = { kind: "resultado" };
  const ganador: Lens = { kind: "ganador" };
  const dominioSobre = (m: QueryMetric | null, l: Lens, fuente: string | null) => {
    const v = vistaParaCartografia(m, l, fuente);
    return idDominioActivo(v.metrica, v.lens);
  };

  it("fronteras históricas y el resultado electoral: cae a sin dato, sin dominio", () => {
    expect(vistaParaCartografia(resultado, ganador, MODELO)).toEqual({ metrica: null, lens: { kind: "politico" } });
    expect(dominioSobre(resultado, ganador, MODELO)).toBeNull();
  });
  it("fronteras históricas con un indicador: el indicador se queda", () => {
    expect(vistaParaCartografia(ind, { kind: "politico" }, MODELO).metrica).toBe(ind);
  });
  it("una métrica electoral explícita también cae: ninguna cartografía histórica es electoral", () => {
    expect(vistaParaCartografia(escanos, ganador, MODELO)).toEqual({ metrica: null, lens: { kind: "politico" } });
    expect(dominioSobre(escanos, ganador, MODELO)).toBeNull();
    expect(dominioSobre(escanos, ganador, null)).toBe("electoral");
  });
  it("sin fuente o con otra fuente, el resultado se queda con su lente (el mismo objeto)", () => {
    for (const f of [null, HOY, FUERA]) {
      const v = vistaParaCartografia(resultado, ganador, f);
      expect(v.metrica).toBe(resultado);
      expect(v.lens).toBe(ganador);
      expect(dominioSobre(resultado, ganador, f)).toBe("electoral");
    }
  });
  it("la lente Gobierno sin dato es del dominio histórico, con la del modelo y con una sin fecha", () => {
    const gob: Lens = { kind: "gobierno" };
    expect(dominioSobre(null, gob, MODELO)).toBe("historico");
    expect(dominioSobre(null, gob, null)).toBe("historico");
    // La del ganador sin el resultado está rancia: no hace electoral nada.
    expect(dominioSobre(null, ganador, null)).toBeNull();
  });
});

describe("lenteParaFuente", () => {
  const electorales = lentesDe("electoral");

  it("las lentes electorales del registro son las de siempre", () => {
    expect(electorales).toEqual([
      { kind: "ganador" },
      { kind: "ganador-gradual" },
      { kind: "participacion" },
      { kind: "podio", rank: 1 },
      { kind: "podio", rank: 2 },
      { kind: "podio", rank: 3 },
    ]);
    expect(lentesDe("historico")).toEqual([{ kind: "gobierno" }]);
  });

  it.each(electorales)("con fronteras históricas, %o pasa a politico", (lens) => {
    expect(lenteParaFuente(lens, MODELO)).toEqual({ kind: "politico" });
  });

  it("politico y query no cambian (mismo objeto)", () => {
    const p: Lens = { kind: "politico" };
    const q: Lens = { kind: "query", queryId: "q1" };
    expect(lenteParaFuente(p, MODELO)).toBe(p);
    expect(lenteParaFuente(q, MODELO)).toBe(q);
  });

  it("con una interpretación la lente Gobierno pasa a `politico`: esas unidades no casan con nada", () => {
    const [gobierno] = lentesDe("historico");
    expect(lenteParaFuente(gobierno, PROPIA)).toEqual({ kind: "politico" });
  });

  it("la lente Gobierno se queda con fronteras históricas (no pinta un resultado electoral)", () => {
    const [g] = lentesDe("historico");
    expect(lenteParaFuente(g, MODELO)).toBe(g);
  });

  it("sin fronteras históricas devuelve el mismo objeto", () => {
    for (const l of electorales) {
      for (const f of [null, HOY, FUERA]) expect(lenteParaFuente(l, f)).toBe(l);
    }
  });

  it("con el electoral apagado, Gobierno sigue su regla", () => {
    instalarCatalogo(crearRegistro(TODOS, new Set(["electoral"])).catalogo);
    const g: Lens = { kind: "gobierno" };
    expect(lenteParaFuente(g, MODELO)).toBe(g);
    expect(lenteParaFuente(g, PROPIA)).toEqual({ kind: "politico" });
    for (const f of [null, HOY, FUERA]) expect(lenteParaFuente(g, f)).toBe(g);
  });
});
