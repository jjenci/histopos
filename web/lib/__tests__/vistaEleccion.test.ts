// Vuelta, tier y nivel `circunscripcion` en el escenario (schema 16) y en la URL, y la
// acción de elegir una elección de fuera (tarea 12).

import { beforeEach, describe, expect, it } from "vitest";
import { useAppStore } from "@/lib/store";
import { SCHEMA_WORKSPACE } from "@/lib/store/workspaceSlice";
import { sanearComparacion } from "@/lib/store/workspaceSchema";
import { comparacionAGuardar, comparacionTrasCambiarEleccion, mismaB, nuevaComparacion } from "@/lib/core/compare";
import { bDeEleccion } from "@/lib/dominios/electoral/comparacion";
import {
  P,
  coordenadaBATexto,
  paramsAVista,
  textoACoordenadaB,
  vistaAParams,
  type EstadoVista,
} from "@/lib/vista/urlVista";
import { estadoVistaDe } from "@/lib/vista/useVistaUrl";
import type { WorkspacePayload } from "@/lib/store/types";
import { DATO_INICIAL } from "@/lib/core/datoActivo";
import type { Eleccion } from "@/lib/types";
import { medidaResultado, parcheResultado } from "@/lib/dominios/electoral/resultado";
import { registrarNivelesDe } from "./_nivelesCatalogo";
import { buildHierarchy, conNivelesServidos } from "@/lib/core/hierarchy";
import { JERARQUIA_GRABADA } from "./_jerarquia";
import { NIVELES_MUNDO } from "./_nivelesServidos";

/** La vuelta y el tier del resultado que se mira, como los escribe el slice (en la medida, fase 5, P8a2). */
const res = (vuelta: 1 | 2, tier: 1 | 2 = 1) => parcheResultado(medidaResultado({ vuelta, tier }));

const ES: Eleccion = {
  id: "generales-2023-07-23", tipo: "generales", fecha: "2023-07-23", denominacion: "Generales 2023",
  jurisdiccion_id: "ES-CD", pais: "ES", vueltas: 1, tiers: [1], pais_iso3: "ESP",
};
const DE: Eleccion = {
  id: "de-bundestag-2025-02-23", tipo: "generales", fecha: "2025-02-23", denominacion: "Bundestag 2025",
  jurisdiccion_id: "DE-BT", pais: "DE", vueltas: 1, escanos_totales: 630, tiers: [1, 2], pais_iso3: "DEU",
  sistema: "mmp", camara: "Bundestag",
};
const FR: Eleccion = {
  id: "fr-legislatives-2024-06-30", tipo: "generales", fecha: "2024-06-30", denominacion: "Législatives 2024",
  jurisdiccion_id: "FR-AN", pais: "FR", vueltas: 2, tiers: [1], pais_iso3: "FRA", sistema: "dos_vueltas",
};

// Los niveles de cada una los declara el catálogo (P9b), registrado en la app antes de pintar.
registrarNivelesDe([ES, DE, FR]);

const estado = (o: Partial<EstadoVista> = {}): EstadoVista => ({
  eleccionId: "generales-2023-07-23", nivel: "provincia", lens: { kind: "ganador" }, dato: DATO_INICIAL,
  autocompletar: true, drillPath: [], expandidas: [], colapsadas: [], modoLibre: false,
  fuenteFronteras: null, asOf: null, representacion: "areas", fronterasVisibles: true, comparacion: null,
  selectedCodigo: null, ...o,
});

beforeEach(() => {
  useAppStore.setState({
    eleccionId: ES.id, nivel: "provincia", drillPath: [], ...res(1), paisEleccion: null, eleccionActiva: null,
    comparacion: null, simVersions: [], activeVersionId: "real", expandidas: [], colapsadas: [],
  });
});

describe("escenario: vuelta y tier", () => {
  it("captura vuelta, tier y el nivel de circunscripciones, y los restaura", () => {
    useAppStore.setState({
      eleccionId: FR.id, nivel: "circunscripcion", drillPath: [{ nivel: "pais", codigo: "FRA" }], ...res(2),
    });
    const snap = useAppStore.getState().capturarWorkspace();
    expect(snap.schema).toBe(SCHEMA_WORKSPACE);
    expect(snap.vista?.vuelta).toBe(2);
    expect(snap.vista?.tier).toBe(1);
    expect(snap.vista?.nivel).toBe("circunscripcion");
    useAppStore.setState({ nivel: "provincia", drillPath: [], ...res(1) });
    useAppStore.getState().aplicarWorkspace(snap);
    const s = useAppStore.getState();
    expect([s.nivel, s.vuelta, s.tier, s.drillPath]).toEqual(["circunscripcion", 2, 1, [{ nivel: "pais", codigo: "FRA" }]]);
  });

  it("un escenario sin vuelta ni tier vuelve a la 1.ª vuelta y al tier 1", () => {
    useAppStore.setState(res(2, 2));
    useAppStore.getState().aplicarWorkspace({ schema: SCHEMA_WORKSPACE, vista: { nivel: "provincia" } });
    expect([useAppStore.getState().vuelta, useAppStore.getState().tier]).toEqual([1, 1]);
  });

  it("una vuelta que no existe (3) se lee como 1", () => {
    useAppStore.getState().aplicarWorkspace({ schema: SCHEMA_WORKSPACE, vista: { nivel: "provincia", vuelta: 3, tier: 7 } });
    expect([useAppStore.getState().vuelta, useAppStore.getState().tier]).toEqual([1, 1]);
  });

  it("un payload de otro schema (uno anterior o de un build más nuevo) se ignora sin tocar nada", () => {
    useAppStore.setState(res(2));
    useAppStore.getState().aplicarWorkspace({ schema: 23, vista: { vuelta: 1 } } as unknown as WorkspacePayload);
    expect(useAppStore.getState().vuelta).toBe(2);
    useAppStore.getState().aplicarWorkspace({ schema: 16, vista: { vuelta: 1 } } as unknown as WorkspacePayload);
    expect(useAppStore.getState().vuelta).toBe(2);
  });

  it("la B de una comparación por elección conserva su vuelta y su tier", () => {
    // Otra elección es otro periodo, con su vuelta y su tier en la medida (fase 5, P8c1); se guarda en la
    // forma de siempre.
    const cmp = nuevaComparacion(bDeEleccion({ eleccionId: FR.id, vuelta: 2 }));
    expect(sanearComparacion(cmp)?.b).toEqual(bDeEleccion({ eleccionId: FR.id, vuelta: 2 }));
    expect(comparacionAGuardar(cmp)?.b).toEqual({ eleccionId: FR.id, vuelta: 2 });
    // Una B de antes (o de España) se lee como siempre: sin campos de más.
    expect(sanearComparacion({ b: { eleccionId: ES.id } })?.b).toEqual(bDeEleccion({ eleccionId: ES.id }));
    expect(sanearComparacion({ b: { eleccionId: ES.id, vuelta: 1, tier: 1 } })?.b).toEqual(bDeEleccion({ eleccionId: ES.id }));
    expect(comparacionAGuardar(sanearComparacion({ b: { eleccionId: ES.id, vuelta: 1, tier: 1 } }))?.b).toEqual({ eleccionId: ES.id });
  });
});

describe("URL", () => {
  it("ida y vuelta de `n=circunscripcion`, `vu` y `ti`", () => {
    const e = estado({
      eleccionId: DE.id, nivel: "circunscripcion", drillPath: [{ nivel: "pais", codigo: "DEU" }], tier: 2,
    });
    const p = vistaAParams(e);
    expect(p.get(P.nivel)).toBe("circunscripcion");
    expect(p.get(P.ambito)).toBe("pais:DEU");
    expect(p.get(P.tier)).toBe("2");
    expect(p.has(P.vuelta)).toBe(false);
    const v = paramsAVista(new URLSearchParams(p.toString())).vista;
    expect([v.nivel, v.vuelta, v.tier, v.drillPath]).toEqual(["circunscripcion", 1, 2, [{ nivel: "pais", codigo: "DEU" }]]);
  });

  it("vuelta y tier a 1 no ocupan sitio: el enlace de España es el de siempre", () => {
    const sinNada = vistaAParams(estado()).toString();
    expect(vistaAParams(estado({ vuelta: 1, tier: 1 })).toString()).toBe(sinNada);
    const v = paramsAVista(new URLSearchParams("n=provincia")).vista;
    expect([v.vuelta, v.tier]).toEqual([1, 1]);
    expect(paramsAVista(new URLSearchParams("vu=3&ti=x")).vista.vuelta).toBe(1);
  });

  it("el estado del store escribe la vuelta en la URL", () => {
    useAppStore.setState({ eleccionId: FR.id, nivel: "circunscripcion", ...res(2) });
    expect(vistaAParams(estadoVistaDe(useAppStore.getState())).get(P.vuelta)).toBe("2");
  });

  it("la B con vuelta viaja como `t:<id>:v2`, y un enlace viejo `t:<id>` se lee igual", () => {
    expect(coordenadaBATexto(bDeEleccion({ eleccionId: FR.id, vuelta: 2 }))).toBe(`t:${FR.id}:v2`);
    expect(coordenadaBATexto(bDeEleccion({ eleccionId: DE.id, tier: 2 }))).toBe(`t:${DE.id}:t2`);
    expect(textoACoordenadaB(`t:${FR.id}:v2`)).toEqual(bDeEleccion({ eleccionId: FR.id, vuelta: 2 }));
    expect(textoACoordenadaB(`t:${ES.id}`)).toEqual(bDeEleccion({ eleccionId: ES.id }));
    expect(mismaB(bDeEleccion({ eleccionId: FR.id }), bDeEleccion({ eleccionId: FR.id, vuelta: 2 }))).toBe(false);
    expect(mismaB(bDeEleccion({ eleccionId: FR.id, vuelta: 1 }), bDeEleccion({ eleccionId: FR.id }))).toBe(true);
  });

  it("cambiar a la elección de la B solo quita la comparación si compararía la A consigo misma", () => {
    const misma = nuevaComparacion(bDeEleccion({ eleccionId: FR.id }));
    const otraVuelta = nuevaComparacion(bDeEleccion({ eleccionId: FR.id, vuelta: 2 }));
    expect(comparacionTrasCambiarEleccion(misma, FR.id)).toBeNull();
    expect(comparacionTrasCambiarEleccion(otraVuelta, FR.id)).toBe(otraVuelta);
  });
});

describe("elegirEleccion / sincronizarEleccion", () => {
  it("España → Bundestag: circunscripciones dentro de Alemania, con su país en el store", () => {
    useAppStore.setState({ nivel: "ccaa", comparacion: nuevaComparacion(bDeEleccion({ eleccionId: "generales-2019-11-10" })) });
    useAppStore.getState().elegirEleccion(DE);
    const s = useAppStore.getState();
    expect(s.eleccionId).toBe(DE.id);
    expect(s.nivel).toBe("circunscripcion");
    expect(s.drillPath).toEqual([{ nivel: "pais", codigo: "DEU" }]);
    expect(s.paisEleccion).toEqual(["DEU", "DE"]);
    // La B era de otro país: fuera.
    expect(s.comparacion).toBeNull();
  });

  it("Bundestag → España: de vuelta a las provincias, sin país", () => {
    useAppStore.getState().elegirEleccion(DE);
    useAppStore.getState().setTier(2);
    useAppStore.getState().elegirEleccion(ES);
    const s = useAppStore.getState();
    expect([s.nivel, s.drillPath, s.tier, s.paisEleccion]).toEqual(["provincia", [], 1, null]);
  });

  it("España → España: lo mismo que `setEleccionId` (nivel y comparación temporal intactos)", () => {
    const cmp = nuevaComparacion(bDeEleccion({ eleccionId: "generales-2019-11-10" }));
    useAppStore.setState({ nivel: "ccaa", comparacion: cmp });
    useAppStore.getState().elegirEleccion({ ...ES, id: "generales-2016-06-26" });
    const s = useAppStore.getState();
    expect([s.nivel, s.drillPath, s.paisEleccion]).toEqual(["ccaa", [], null]);
    expect(s.comparacion).toEqual(cmp);
  });

  it("dentro de Alemania, cambiar de elección conserva el país (la cinta del tiempo)", () => {
    useAppStore.getState().elegirEleccion(DE);
    useAppStore.getState().setTiempo({ tipo: "eleccion", id: "de-bundestag-2021-09-26" });
    expect(useAppStore.getState().drillPath).toEqual([{ nivel: "pais", codigo: "DEU" }]);
  });

  it("un enlace con el Bundestag y un nivel español se corrige al llegar la elección; sin nada que corregir, no escribe", () => {
    // Qué niveles no son suyos lo dice la jerarquía (la rama de la raíz, P9b), que publica el mapa al
    // montarse: sin ella todavía no se corrige; al llegar, `useCoherenciaEleccion` vuelve a sincronizar.
    const sinJerarquia = useAppStore.getState().hierarchy;
    useAppStore.setState({ eleccionId: DE.id, nivel: "provincia", drillPath: [], eleccionActiva: null });
    useAppStore.getState().sincronizarEleccion(DE);
    expect(useAppStore.getState().nivel).toBe("provincia");
    useAppStore.setState({ hierarchy: buildHierarchy(conNivelesServidos(JERARQUIA_GRABADA, NIVELES_MUNDO)) });
    useAppStore.getState().sincronizarEleccion(DE);
    const s = useAppStore.getState();
    expect([s.nivel, s.drillPath, s.paisEleccion]).toEqual(["circunscripcion", [{ nivel: "pais", codigo: "DEU" }], ["DEU", "DE"]]);
    const antes = useAppStore.getState();
    useAppStore.getState().sincronizarEleccion(DE);
    expect(useAppStore.getState()).toBe(antes);
    useAppStore.setState({ hierarchy: sinJerarquia });
  });

  it("con una elección española no toca la vista (España intacta)", () => {
    const drill = [{ nivel: "provincia", codigo: "09" }];
    useAppStore.setState({ nivel: "municipio", drillPath: drill, eleccionActiva: null });
    useAppStore.getState().sincronizarEleccion(ES);
    const s = useAppStore.getState();
    expect([s.nivel, s.drillPath, s.vuelta, s.tier, s.paisEleccion]).toEqual(["municipio", drill, 1, 1, null]);
    expect(s.drillPath).toBe(drill);
    expect(s.eleccionActiva).toBe(ES);
    // Ya conocida: otra llamada no escribe nada.
    const antes = useAppStore.getState();
    useAppStore.getState().sincronizarEleccion(ES);
    expect(useAppStore.getState()).toBe(antes);
  });
});
