import { describe, expect, it } from "vitest";
import {
  ambitoDeEleccion,
  eleccionesDeJurisdiccion,
  esEleccionExtranjera,
  jurisdiccionDe,
  notasReglaDeHoy,
  paisDeEleccion,
  perfilPublicadoDeHoy,
  sanearTier,
  sanearVuelta,
  tienePerfilPublicadoDeHoy,
  tiersDe,
  vistaParaEleccion,
  votosAditivos,
  vueltasDe,
  type VistaEleccion,
} from "@/lib/core/eleccion";
import type { Eleccion } from "@/lib/types";
import { codigosPaisEleccion } from "@/lib/store/eleccionSlice";
import type { NivelesDeEleccion } from "@/lib/core/eleccion";
import {
  registrarCatalogoElectoral,
  vaciarCatalogoElectoral,
  type JurisdiccionCatalogo,
  type NivelCatalogo,
  type PeriodoCatalogo,
} from "@/lib/dominios/electoral/catalogo";

const ES: Eleccion = {
  id: "generales-2023-07-23", tipo: "generales", fecha: "2023-07-23", denominacion: "Generales 2023",
  jurisdiccion_id: "ES-CD", pais: "ES", vueltas: 1, escanos_totales: 350, tiers: [1], pais_iso3: "ESP",
  sistema: "lista_pr", camara: "Congreso de los Diputados",
};
// Una general española anterior a la 117: sin jurisdicción.
const ES_VIEJA: Eleccion = {
  id: "generales-2019-11-10", tipo: "generales", fecha: "2019-11-10", denominacion: "Generales 2019",
  jurisdiccion_id: null, pais: null, vueltas: 1,
};
const DE: Eleccion = {
  id: "de-bundestag-2025-02-23", tipo: "generales", fecha: "2025-02-23", denominacion: "Bundestag 2025",
  jurisdiccion_id: "DE-BT", pais: "DE", vueltas: 1, escanos_totales: 630, tiers: [1, 2], pais_iso3: "DEU",
  sistema: "mmp", camara: "Bundestag",
};
const FR: Eleccion = {
  id: "fr-assemblee-2024-06-30", tipo: "generales", fecha: "2024-06-30", denominacion: "Législatives 2024",
  jurisdiccion_id: "FR-AN", pais: "FR", vueltas: 2, escanos_totales: 577, tiers: [1], pais_iso3: "FRA",
  sistema: "dos_vueltas", camara: "Assemblée nationale",
};

// Las demás elecciones de España (tarea 11), con sus reglas de la 156.
const CD_REGLA: Eleccion = {
  ...ES,
  regla: { metodo: "dhondt", umbral_pct: 0.03, umbral_ambito: "circunscripcion", magnitud_origen: "fija" },
};
const SE: Eleccion = {
  id: "senado-2019-11-10", tipo: "senado", fecha: "2019-11-10", denominacion: "Senado 10N 2019",
  jurisdiccion_id: "ES-SE", pais: "ES", vueltas: 1, escanos_totales: 208, tiers: [1], pais_iso3: "ESP",
  sistema: "voto_limitado", camara: "Senado (eleccion directa)",
  regla: { metodo: "voto_limitado", umbral_pct: null, umbral_ambito: null, magnitud_origen: "fija" },
};
const EP: Eleccion = {
  id: "europeas-2019-05-26", tipo: "europeas", fecha: "2019-05-26", denominacion: "Europeas 26M 2019",
  jurisdiccion_id: "ES-EP", pais: "ES", vueltas: 1, escanos_totales: 54, tiers: [1], pais_iso3: "ESP",
  sistema: "lista_pr", camara: "Parlamento Europeo (circunscripcion Espana)",
  regla: { metodo: "dhondt", umbral_pct: null, umbral_ambito: null, magnitud_origen: "fichero" },
};
const MU: Eleccion = {
  id: "municipales-2019-05-26", tipo: "municipales", fecha: "2019-05-26", denominacion: "Municipales 26M 2019",
  jurisdiccion_id: "ES-MU", pais: "ES", vueltas: 1, escanos_totales: null, tiers: [1], pais_iso3: "ESP",
  sistema: "lista_pr", camara: "Ayuntamientos",
  regla: { metodo: "dhondt", umbral_pct: 0.05, umbral_ambito: "circunscripcion", magnitud_origen: "poblacion" },
};

const vista = (o: Partial<VistaEleccion> = {}): VistaEleccion => ({
  nivel: "provincia", drillPath: [], vuelta: 1, tier: 1, ...o,
});

describe("core/eleccion: pertenencia", () => {
  it("la jurisdicción es `jurisdiccion_id ?? 'ES-CD'`", () => {
    expect(jurisdiccionDe(ES)).toBe("ES-CD");
    expect(jurisdiccionDe(ES_VIEJA)).toBe("ES-CD");
    expect(jurisdiccionDe(DE)).toBe("DE-BT");
    expect(jurisdiccionDe(null)).toBe("ES-CD");
    expect(esEleccionExtranjera(DE)).toBe(true);
    expect(esEleccionExtranjera(ES_VIEJA)).toBe(false);
    expect(esEleccionExtranjera(undefined)).toBe(false);
  });

  it("las elecciones de una jurisdicción", () => {
    const todas = [DE, ES, FR, ES_VIEJA];
    expect(eleccionesDeJurisdiccion(todas, "ES-CD").map((e) => e.id)).toEqual([ES.id, ES_VIEJA.id]);
    // El selector (orden, rótulos) sale del catálogo: `lib/dominios/electoral/__tests__/capacidadesComoHoy.test.ts`.
  });

  it("el país de una elección es el de su fila: ya no se inventa España (fase 5, P5)", () => {
    expect(paisDeEleccion(ES)).toBe("ES");
    expect(paisDeEleccion(DE)).toBe("DE");
    expect(paisDeEleccion(ES_VIEJA)).toBeNull();
  });

  it("vueltas y tiers de cada elección", () => {
    expect(vueltasDe(FR)).toEqual([1, 2]);
    expect(vueltasDe(DE)).toEqual([1]);
    expect(tiersDe(DE)).toEqual([1, 2]);
    expect(tiersDe(ES_VIEJA)).toEqual([1]);
    expect(tiersDe({ tiers: [3, 2] })).toEqual([2]);
    expect(sanearVuelta(3)).toBe(1);
    expect(sanearVuelta("2")).toBe(2);
    expect(sanearTier(undefined)).toBe(1);
  });

  it("el ámbito de una elección de fuera es su país, por el código del mapa", () => {
    expect(ambitoDeEleccion(DE)).toEqual([{ nivel: "pais", codigo: "DEU" }]);
    expect(ambitoDeEleccion({ pais_iso3: null })).toEqual([]);
  });

  it("con la clave de su país (`pais_clave`, C3), el ámbito es el país por su clave, antes que su ISO-3", () => {
    const conClave = { ...DE, pais_clave: "id:281570" };
    expect(ambitoDeEleccion(conClave)).toEqual([{ nivel: "pais", codigo: "id:281570" }]);
    expect(ambitoDeEleccion({ pais_iso3: null, pais_clave: "id:281570" })).toEqual([{ nivel: "pais", codigo: "id:281570" }]);
    // Los códigos del país: el ISO-3 primero (el del topo y quien lo muestra), y la clave, con la que
    // el mapa y el grafo lo nombran (las circunscripciones cuelgan de ella). Solo de una elección que se
    // mira en su cartografía (lo dice su catálogo, P9b).
    registrarCatalogoElectoral({
      periodos: [
        jurisdiccion("DE-BT", [{ nivel: "circunscripcion", esCircunscripcion: true }], [DE.id]),
        jurisdiccion("ES-CD", [{ nivel: "provincia", esCircunscripcion: true }], [ES.id]),
      ],
      vocabulario: {},
    });
    try {
      expect(codigosPaisEleccion(conClave)).toEqual(["DEU", "DE", "id:281570"]);
      expect(codigosPaisEleccion(DE)).toEqual(["DEU", "DE"]);
      expect(codigosPaisEleccion(ES)).toBeNull();
    } finally {
      vaciarCatalogoElectoral();
    }
  });
});

/** Una jurisdicción del catálogo con sus niveles y sus elecciones (lo mínimo). */
function jurisdiccion(id: string, niveles: NivelCatalogo[], elecciones: string[]): JurisdiccionCatalogo {
  return {
    id, orden: null, rotulo: null, camara: null, pais_iso2: null, pais_iso3: null, pais_clave: null, sistema: null,
    color_partido: null, consulta_defecto: null, tiers: [], niveles,
    periodos: elecciones.map((e) => ({ id: e }) as PeriodoCatalogo),
  };
}

// Los niveles que declara el catálogo para cada una (los compone `nivelesDeEleccion`; aquí, a mano):
// las de fuera se miran en su cartografía, y no son suyos los niveles de la rama de la raíz; las de la
// raíz, en el árbol, y no es suyo el de la cartografía.
const DE_N: NivelesDeEleccion = {
  defecto: "circunscripcion", enSuPais: true, ajeno: (n) => ["nacion", "ccaa", "provincia", "municipio", "seccion"].includes(n),
};
const FR_N = DE_N;
const ES_N: NivelesDeEleccion = { defecto: "provincia", enSuPais: false, ajeno: (n) => n === "circunscripcion" };

describe("core/eleccion: vistaParaEleccion", () => {
  it("España → Alemania (elegida): circunscripciones dentro de Alemania", () => {
    expect(vistaParaEleccion(vista({ nivel: "ccaa" }), DE, DE_N, { forzar: true })).toEqual({
      nivel: "circunscripcion",
      drillPath: [{ nivel: "pais", codigo: "DEU" }],
    });
    // También desde el mapa mundial: elegirla es pedir verla.
    expect(vistaParaEleccion(vista({ nivel: "pais" }), DE, DE_N, { forzar: true })?.nivel).toBe("circunscripcion");
  });

  it("un enlace con una elección de fuera y un nivel español se corrige; el mundo se respeta", () => {
    expect(vistaParaEleccion(vista({ nivel: "provincia" }), DE, DE_N)).toEqual({
      nivel: "circunscripcion",
      drillPath: [{ nivel: "pais", codigo: "DEU" }],
    });
    expect(vistaParaEleccion(vista({ nivel: "pais" }), DE, DE_N)).toBeNull();
    expect(vistaParaEleccion(vista({ nivel: "adm1", drillPath: [{ nivel: "pais", codigo: "FRA" }] }), DE, DE_N)).toBeNull();
  });

  it("ya cuadra: nada que hacer", () => {
    const enDE = vista({ nivel: "circunscripcion", drillPath: [{ nivel: "pais", codigo: "DEU" }], tier: 2 });
    expect(vistaParaEleccion(enDE, DE, DE_N)).toBeNull();
    expect(vistaParaEleccion(enDE, DE, DE_N, { forzar: true })).toBeNull();
  });

  it("vuelta y tier se ajustan a lo que la elección trae", () => {
    const enFR = vista({ nivel: "circunscripcion", drillPath: [{ nivel: "pais", codigo: "FRA" }], vuelta: 2, tier: 2 });
    expect(vistaParaEleccion(enFR, FR, FR_N)).toEqual({ tier: 1 });
    const enDE = vista({ nivel: "circunscripcion", drillPath: [{ nivel: "pais", codigo: "DEU" }], vuelta: 2 });
    expect(vistaParaEleccion(enDE, DE, DE_N)).toEqual({ vuelta: 1 });
  });

  it("Alemania → España: de vuelta a las provincias, vuelta y tier a 1", () => {
    const enDE = vista({ nivel: "circunscripcion", drillPath: [{ nivel: "pais", codigo: "DEU" }], tier: 2 });
    expect(vistaParaEleccion(enDE, ES, ES_N, { forzar: true })).toEqual({ nivel: "provincia", drillPath: [], tier: 1 });
    expect(vistaParaEleccion(enDE, ES_VIEJA, ES_N)).toEqual({ nivel: "provincia", drillPath: [], tier: 1 });
  });

  it("España con una vista española: nunca toca nada (España intacta)", () => {
    for (const nivel of ["pais", "ccaa", "provincia", "municipio", "seccion", "adm1"] as const) {
      expect(vistaParaEleccion(vista({ nivel }), ES, ES_N, { forzar: true })).toBeNull();
      expect(vistaParaEleccion(vista({ nivel }), ES_VIEJA, ES_N)).toBeNull();
    }
  });

  it("sin niveles del catálogo, solo vuelta y tier", () => {
    expect(vistaParaEleccion(vista({ nivel: "provincia", vuelta: 2 }), DE, null, { forzar: true })).toEqual({ vuelta: 1 });
  });

  it("sin la fila de la elección, no se corrige nada", () => {
    expect(vistaParaEleccion(vista({ nivel: "circunscripcion" }), null, null)).toBeNull();
  });
});

// Las capacidades y los rótulos salen del catálogo y del veredicto de la regla (fase 5, P5): los prueba
// `lib/dominios/electoral/__tests__/capacidadesComoHoy.test.ts` contra lo que daba este módulo antes.
// Aquí queda lo de hoy que la BD no dice.
describe("core/eleccion: lo de hoy que la BD no dice", () => {
  it("perfiles: Senado (por su método), europeas y municipales; el resto, ninguno", () => {
    expect(perfilPublicadoDeHoy(SE)).toMatchObject({ reparto: "publicado", pactos: false, votosAditivos: false });
    expect(perfilPublicadoDeHoy(SE)!.motivoPactos).toMatch(/los 208 electos/);
    // Sin la 156 (regla null), el sistema de la jurisdicción basta.
    expect(perfilPublicadoDeHoy({ ...SE, regla: null })).toMatchObject({ reparto: "publicado", pactos: false });
    expect(perfilPublicadoDeHoy(EP)).toMatchObject({ reparto: "publicado", pactos: false, votosAditivos: true });
    expect(perfilPublicadoDeHoy(EP)!.motivoPactos).toMatch(/no es una cámara/);
    expect(perfilPublicadoDeHoy(MU)).toMatchObject({ reparto: "por_circunscripcion", pactos: true, motivoPactos: null });
    expect(perfilPublicadoDeHoy(MU)!.motivo).toMatch(/Cada ayuntamiento reparte sus concejales/);
    for (const e of [ES, CD_REGLA, ES_VIEJA, DE, FR]) expect(perfilPublicadoDeHoy(e)).toBeNull();
    expect(perfilPublicadoDeHoy(null)).toBeNull();
    expect([SE, EP, MU, DE].map(tienePerfilPublicadoDeHoy)).toEqual([true, true, true, false]);
  });

  it("los votos del voto limitado no se suman", () => {
    expect(votosAditivos(SE)).toBe(false);
    expect(votosAditivos({ ...SE, regla: null })).toBe(false);
    expect([CD_REGLA, EP, MU, DE].map(votosAditivos)).toEqual([true, true, true, true]);
  });

  it("notas de la regla: «por municipio» en municipales, «circunscripción única» en europeas", () => {
    expect(notasReglaDeHoy(MU)).toEqual({ barreraPorMunicipio: true, circunscripcionUnica: false, concejalesPorPoblacion: true });
    expect(notasReglaDeHoy(EP)).toEqual({ barreraPorMunicipio: false, circunscripcionUnica: true, concejalesPorPoblacion: false });
    expect(notasReglaDeHoy(CD_REGLA)).toEqual({ barreraPorMunicipio: false, circunscripcionUnica: false, concejalesPorPoblacion: false });
  });
});
