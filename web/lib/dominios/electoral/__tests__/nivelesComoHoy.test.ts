// @vitest-environment node
/**
 * LOS NIVELES DE UNA ELECCIÓN LOS DECLARA EL CATÁLOGO (fase 5, P9b): antes = después.
 *
 * Antes, la regla escrita por jurisdicción (ELL-37) con la escalera española copiada (NIV-37): la copia
 * congelada de `lib/__tests__/fixtures/nivelesHoy/eleccion.ts`. Después, la de `lib/core/eleccion.ts`
 * con los niveles que declara el catálogo (`nivelesDeEleccion`, `comoSeMiraEleccion`) y la jerarquía
 * cargada como en la app (las respuestas grabadas de `/api/ubicaciones` con las divisiones del mundo).
 *
 * Para cada elección (las 10 generales del PC y una de cada una de las otras 8 jurisdicciones del
 * catálogo, con los niveles que declararía la BD: `fixtures/niveles/jurisdicciones.json`) × cada vista
 * de partida (nivel × ámbito × vuelta × tier) × elegirla o llegar con ella (un enlace): el MISMO parche
 * de la vista, el MISMO país de sus circunscripciones (`paisEleccion`) y el MISMO menú de niveles
 * (`nivelesPorDebajo` de la jerarquía con ese país) después. Y «Ver en el mapa» de «Última elección»: el
 * mismo nivel.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { vistaParaEleccion, type VistaEleccion } from "@/lib/core/eleccion";
import { buildHierarchy, conNivelesServidos, nivelesPorDebajo } from "@/lib/core/hierarchy";
import type { DrillStep } from "@/lib/store/types";
import { codigosPaisEleccion } from "@/lib/store/eleccionSlice";
import type { Eleccion } from "@/lib/types";
import * as hoy from "@/lib/__tests__/fixtures/nivelesHoy/eleccion";
import { JERARQUIA_GRABADA } from "@/lib/__tests__/_jerarquia";
import { NIVELES_MUNDO } from "@/lib/__tests__/_nivelesServidos";
import { conCircunscripciones } from "@/lib/__tests__/_circunscripciones";
import {
  comoSeMiraEleccion,
  nivelesDeEleccion,
  registrarCatalogoElectoral,
  vaciarCatalogoElectoral,
  type NivelCatalogo,
} from "../catalogo";
import { nivelesDeJurisdicciones } from "../servidor/catalogo";
import { JURISDICCIONES_BD, periodoMinimo, vocabularioBd } from "./_catalogoElectoral";
import { GENERALES, SINTETICAS } from "./fixtures/capacidades/elecciones";

const NIVELES_BD = JSON.parse(
  readFileSync(path.join(__dirname, "fixtures/niveles/jurisdicciones.json"), "utf8"),
) as Record<string, [string, boolean][]>;

const ELECCIONES: Eleccion[] = [...GENERALES, ...SINTETICAS];

/** El catálogo: las 9 jurisdicciones con sus niveles y sus elecciones. */
function registrar(niveles: boolean = true) {
  registrarCatalogoElectoral({
    periodos: JURISDICCIONES_BD.map((j) => ({
      ...j,
      ...(niveles ? { niveles: NIVELES_BD[j.id!]!.map(([nivel, esCircunscripcion]): NivelCatalogo => ({ nivel, esCircunscripcion })) } : {}),
      periodos: ELECCIONES.filter((e) => e.jurisdiccion_id === j.id).map((e) => periodoMinimo(e.id, e.fecha)),
    })),
    vocabulario: vocabularioBd(),
  });
}

/** La jerarquía cargada (sin elección que se mire en su cartografía) y la de un país de circunscripciones. */
const BASE = conNivelesServidos(JERARQUIA_GRABADA, NIVELES_MUNDO);
const H = buildHierarchy(BASE);
const conPais = (pais: string[] | null) => buildHierarchy(conCircunscripciones(BASE, pais));

const ESP = H.raiz!.codigo;
const NIVELES = ["provincia", "ccaa", "municipio", "seccion", "circunscripcion", "pais", "nacion", "subregion", "1"];
const AMBITOS: DrillStep[][] = [
  [],
  [{ nivel: "pais", codigo: ESP }],
  [{ nivel: "pais", codigo: "id:281570" }],
  [{ nivel: "pais", codigo: "DEU" }],
  [{ nivel: "pais", codigo: "id:281571" }],
  [{ nivel: "ccaa", codigo: "id:283094" }],
];

function aplicar(v: VistaEleccion, patch: Partial<VistaEleccion> | null): VistaEleccion {
  return { ...v, ...(patch ?? {}) };
}

describe("los niveles de una elección, del catálogo: lo mismo que la regla escrita", () => {
  beforeAll(() => registrar());
  afterAll(() => vaciarCatalogoElectoral());

  it("la jerarquía de prueba: la raíz como unidad y su rama son la escalera de hoy", () => {
    // `ajeno` de una elección que se mira en su cartografía: la raíz como una unidad y su rama.
    expect(H.raiz?.nivelComoUnidad).toBe("nacion");
    const deFuera = nivelesDeEleccion(SINTETICAS.find((e) => e.jurisdiccion_id === "DE-BT")!.id, H)!;
    expect(NIVELES.filter((n) => deFuera.ajeno(n)).sort()).toEqual(["ccaa", "municipio", "nacion", "provincia", "seccion"]);
    const congreso = nivelesDeEleccion(GENERALES[0]!.id, H)!;
    expect(NIVELES.filter((n) => congreso.ajeno(n))).toEqual(["circunscripcion"]);
  });

  it("cada elección × cada vista de partida × elegirla o llegar con ella: mismo parche, mismo país, mismo menú", () => {
    let casos = 0;
    let cambian = 0;
    const porNivel = new Map<string, number>();
    for (const e of ELECCIONES) {
      const paisAntes = hoy.codigosPaisEleccion(e);
      const paisDespues = codigosPaisEleccion(e);
      expect(paisDespues, e.id).toEqual(paisAntes);
      for (const nivel of NIVELES) {
        for (const drillPath of AMBITOS) {
          for (const vuelta of [1, 2] as const) {
            for (const tier of [1, 2] as const) {
              for (const forzar of [true, false]) {
                const v: VistaEleccion = { nivel, drillPath, vuelta, tier };
                const antes = hoy.vistaParaEleccion(v, e, { forzar });
                const despues = vistaParaEleccion(v, e, nivelesDeEleccion(e.id, H), { forzar });
                const etiqueta = `${e.id} ${nivel} ${JSON.stringify(drillPath)} v${vuelta} t${tier}${forzar ? " elegida" : ""}`;
                expect(despues, etiqueta).toEqual(antes);
                const fin = aplicar(v, despues);
                expect(nivelesPorDebajo(conPais(paisDespues), fin.drillPath), etiqueta).toEqual(
                  nivelesPorDebajo(conPais(paisAntes), aplicar(v, antes).drillPath),
                );
                casos++;
                if (despues?.nivel) {
                  cambian++;
                  porNivel.set(despues.nivel, (porNivel.get(despues.nivel) ?? 0) + 1);
                }
              }
            }
          }
        }
      }
    }
    // 18 elecciones × 9 niveles × 6 ámbitos × 2 vueltas × 2 tiers × 2 = 7.776 casos.
    expect(casos).toBe(7776);
    console.log(`niveles: ${casos} casos iguales; ${cambian} cambian de nivel (${[...porNivel].map(([n, k]) => `${n} ${k}`).join(", ")})`);
  });

  it("«Ver en el mapa» de «Última elección»: el mismo nivel", () => {
    for (const e of ELECCIONES) {
      const antes = hoy.esEleccionExtranjera(e) ? null : "provincia";
      const como = comoSeMiraEleccion(e.id);
      expect(como && !como.enSuCartografia ? como.nivel : null, e.id).toBe(antes);
    }
  });

  it("sin el interruptor de hoy, las municipales se mirarían en el árbol (municipios); nada más cambia", () => {
    const cambian = ELECCIONES.filter((e) => {
      const hoyEs = comoSeMiraEleccion(e.id)!;
      const sin = comoSeMiraEleccion(e.id, { soloLaPorDefecto: false })!;
      return hoyEs.nivel !== sin.nivel || hoyEs.enSuCartografia !== sin.enSuCartografia;
    });
    expect(cambian.map((e) => [e.jurisdiccion_id, comoSeMiraEleccion(e.id, { soloLaPorDefecto: false })])).toEqual([
      ["ES-MU", { nivel: "municipio", enSuCartografia: false }],
    ]);
  });

  it("una elección que el catálogo no trae (o sin niveles): la vista no se corrige, solo vuelta y tier", () => {
    const de = SINTETICAS.find((e) => e.jurisdiccion_id === "FR-AN")!;
    const v: VistaEleccion = { nivel: "provincia", drillPath: [], vuelta: 2, tier: 2 };
    expect(nivelesDeEleccion("no-esta", H)).toBeNull();
    expect(vistaParaEleccion(v, de, null, { forzar: true })).toEqual({ tier: 1 });
    registrar(false);
    try {
      expect(comoSeMiraEleccion(de.id)).toBeNull();
      expect(codigosPaisEleccion(de)).toBeNull();
    } finally {
      registrar();
    }
  });
});

describe("los niveles por jurisdicción que sirve el catálogo (`nivelesDeJurisdicciones`)", () => {
  it("agrupa las filas por jurisdicción, en su orden", () => {
    const filas = Object.entries(NIVELES_BD).filter(([j]) => j !== "_").flatMap(([j, ns]) =>
      ns.map(([nivel, es]) => ({ jurisdiccion_id: j, nivel, es_circunscripcion: es })),
    );
    const m = nivelesDeJurisdicciones(filas);
    expect(m.get("ES-CD")).toEqual([
      { nivel: "provincia", esCircunscripcion: true },
      { nivel: "municipio", esCircunscripcion: false },
      { nivel: "seccion", esCircunscripcion: false },
      { nivel: "mesa", esCircunscripcion: false },
    ]);
    expect(m.size).toBe(9);
    expect(nivelesDeJurisdicciones([{ jurisdiccion_id: null, nivel: "provincia", es_circunscripcion: true }]).get(null)).toHaveLength(1);
  });
});
