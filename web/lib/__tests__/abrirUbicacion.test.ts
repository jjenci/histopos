// Abrir lo hallado por el buscador por su camino (fase 3, C12c, `lib/vista/abrirUbicacion.ts`): la
// misma regla para un municipio, una provincia, una comunidad, un país, una subregión, una región de
// Francia y un condado de EE. UU.; en su nivel, dentro de su padre y seleccionado. Para lo de España,
// lo mismo que el enlace por su clave (`pasosDeUbicacion` + `abrirEnSuPadre`, C7 y C8).
import { afterEach, describe, expect, it } from "vitest";
import { buildHierarchy } from "@/lib/core/hierarchy";
import { conCircunscripciones } from "./_circunscripciones";
import { JERARQUIA_GRABADA } from "./_jerarquia";
import { abrirEnSuPadre, pasosDeUbicacion } from "@/lib/vista/enlaceAmbito";
import { aplicarVistaDeUbicacion, nivelesDelCamino, vistaDeUbicacion, type UbicacionConCamino } from "@/lib/vista/abrirUbicacion";
import { useAppStore } from "@/lib/store";
import { conDivisiones } from "./_nivelesServidos";
import { CLAVE_COMUNIDAD, CLAVE_MUNICIPIO, CLAVE_PAIS, CLAVE_PROVINCIA, CLAVE_SUBREGION } from "./_paisesPorClave";

// La jerarquía grabada, como la compone la aplicación de `/api/ubicaciones` (fase 3, C9b).
const GRABADA = JERARQUIA_GRABADA;
/** Mirando España (sin los niveles servidos de ningún país). */
const ESPANA = buildHierarchy(GRABADA);
/** En el mapa mundial (con los niveles servidos del mundo colgados). */
const MUNDO = buildHierarchy(conDivisiones(GRABADA));

const EUROPA = { clave: "id:281370", profundidad: -2 };
const AMERICA = { clave: "id:281368", profundidad: -2 };
const EUROPA_SUR = { clave: CLAVE_SUBREGION["039"], profundidad: -1 };
const EUROPA_OCC = { clave: CLAVE_SUBREGION["155"], profundidad: -1 };
const AMERICA_NORTE = { clave: "id:281380", profundidad: -1 };
const ES = { clave: CLAVE_PAIS.ESP, profundidad: 0 };
const FR = { clave: CLAVE_PAIS.FRA, profundidad: 0 };
const US = { clave: CLAVE_PAIS.USA, profundidad: 0 };
const C_MADRID = { clave: CLAVE_COMUNIDAD["13"], profundidad: 1 };
const P_MADRID = { clave: CLAVE_PROVINCIA["28"], profundidad: 2 };
const P_BURGOS = { clave: CLAVE_PROVINCIA["09"], profundidad: 2 };
const CYL = { clave: CLAVE_COMUNIDAD["07"], profundidad: 1 };
const CALIFORNIA = { clave: "id:568414", profundidad: 1 };

const u = (clave: string, profundidad: number, camino: UbicacionConCamino["camino"]): UbicacionConCamino => ({ clave, profundidad, camino });

/** Lo que hace el enlace por la clave de una ubicación del nivel de la vista (C7, C8). */
function comoElEnlace(h: typeof ESPANA, clave: string, padre: string, nivel: string) {
  const { pasos, seleccion } = abrirEnSuPadre(h, pasosDeUbicacion(h, { clave, padre }, nivel), padre, nivel);
  return { nivel, drillPath: pasos, seleccion };
}

describe("lo de España: en su nivel, dentro de su padre, como el enlace por su clave", () => {
  it.each([ESPANA, MUNDO])("un municipio, dentro de su provincia", (h) => {
    const burgos = u(CLAVE_MUNICIPIO["09059"], 3, [ES, CYL, P_BURGOS]);
    expect(vistaDeUbicacion(h, burgos)).toEqual({
      nivel: "municipio",
      drillPath: [{ nivel: "provincia", codigo: P_BURGOS.clave }],
      seleccion: { nivel: "municipio", codigo: CLAVE_MUNICIPIO["09059"] },
    });
    expect(vistaDeUbicacion(h, burgos)).toEqual(comoElEnlace(h, burgos.clave, P_BURGOS.clave, "municipio"));
  });

  it("una provincia, dentro de su comunidad; una comunidad, dentro de España", () => {
    const madrid = u(P_MADRID.clave, 2, [ES, C_MADRID]);
    expect(vistaDeUbicacion(ESPANA, madrid)).toEqual({
      nivel: "provincia",
      drillPath: [{ nivel: "ccaa", codigo: C_MADRID.clave }],
      seleccion: { nivel: "provincia", codigo: P_MADRID.clave },
    });
    expect(vistaDeUbicacion(ESPANA, madrid)).toEqual(comoElEnlace(ESPANA, madrid.clave, C_MADRID.clave, "provincia"));
    const comunidad = u(C_MADRID.clave, 1, [ES]);
    expect(vistaDeUbicacion(ESPANA, comunidad)).toEqual({
      nivel: "ccaa",
      drillPath: [{ nivel: "pais", codigo: ES.clave }],
      seleccion: { nivel: "ccaa", codigo: C_MADRID.clave },
    });
    expect(vistaDeUbicacion(ESPANA, comunidad)).toEqual(comoElEnlace(ESPANA, comunidad.clave, ES.clave, "ccaa"));
  });

  it("con el camino entero desde arriba (la búsqueda del mundo), lo mismo", () => {
    const madrid = u(P_MADRID.clave, 2, [EUROPA, EUROPA_SUR, ES, C_MADRID]);
    expect(vistaDeUbicacion(MUNDO, madrid)?.drillPath).toEqual([{ nivel: "ccaa", codigo: C_MADRID.clave }]);
  });
});

describe("el mundo: la misma regla", () => {
  it("un país, dentro de su subregión; una subregión, en el mundo (su región no es un nivel)", () => {
    expect(vistaDeUbicacion(ESPANA, u(FR.clave, 0, [EUROPA, EUROPA_OCC]))).toEqual({
      nivel: "pais",
      drillPath: [{ nivel: "subregion", codigo: EUROPA_OCC.clave }],
      seleccion: { nivel: "pais", codigo: FR.clave },
    });
    expect(vistaDeUbicacion(ESPANA, u(ES.clave, 0, [EUROPA, EUROPA_SUR]))?.drillPath).toEqual([
      { nivel: "subregion", codigo: EUROPA_SUR.clave },
    ]);
    expect(vistaDeUbicacion(ESPANA, u(EUROPA_SUR.clave, -1, [EUROPA]))).toEqual({
      nivel: "subregion",
      drillPath: [],
      seleccion: { nivel: "subregion", codigo: EUROPA_SUR.clave },
    });
  });

  it("una región M49 no tiene nivel en la jerarquía: no se abre", () => {
    expect(vistaDeUbicacion(ESPANA, u(EUROPA.clave, -2, []))).toBeNull();
  });

  it.each([
    ["mirando España (sus niveles aún no han llegado)", ESPANA],
    ["en el mapa mundial", MUNDO],
  ])("una región de Francia, dentro de Francia, en el nivel servido de su profundidad (%s)", (_, h) => {
    expect(vistaDeUbicacion(h, u("id:564216", 1, [EUROPA, EUROPA_OCC, FR]))).toEqual({
      nivel: "1",
      drillPath: [{ nivel: "pais", codigo: FR.clave }],
      seleccion: { nivel: "1", codigo: "id:564216" },
    });
  });

  it("un condado de EE. UU., dentro de su estado y con el país delante (como el enlace del explorador)", () => {
    const losAngeles = u("id:614733", 2, [AMERICA, AMERICA_NORTE, US, CALIFORNIA]);
    for (const h of [ESPANA, MUNDO]) {
      expect(vistaDeUbicacion(h, losAngeles)).toEqual({
        nivel: "2",
        drillPath: [
          { nivel: "pais", codigo: US.clave },
          { nivel: "1", codigo: CALIFORNIA.clave },
        ],
        seleccion: { nivel: "2", codigo: "id:614733" },
      });
    }
  });

  it("el nivel de cada paso lo dice la jerarquía por su rama; la de las circunscripciones (otra profundidad), no", () => {
    expect(nivelesDelCamino(ESPANA, u(CLAVE_MUNICIPIO["09059"], 3, [EUROPA, EUROPA_SUR, ES, CYL, P_BURGOS]))).toEqual([
      null, "subregion", "pais", "ccaa", "provincia", "municipio",
    ]);
    // Con una elección alemana, Alemania baja a sus circunscripciones; Baviera es su nivel 1.
    const conWahlkreise = buildHierarchy(conCircunscripciones(GRABADA, [CLAVE_PAIS.DEU]));
    expect(conWahlkreise.childLevel("pais", CLAVE_PAIS.DEU)).toBe("circunscripcion");
    expect(vistaDeUbicacion(conWahlkreise, u("id:563000", 1, [EUROPA, EUROPA_OCC, { clave: CLAVE_PAIS.DEU, profundidad: 0 }]))?.nivel).toBe("1");
  });
});

describe("aplicarVistaDeUbicacion: el parche del store", () => {
  const INICIAL = useAppStore.getState();
  afterEach(() => useAppStore.setState(INICIAL, true));

  it("el nivel, el camino y la selección, aunque la jerarquía aún no conozca el nivel", () => {
    useAppStore.setState({ hierarchy: ESPANA, nivel: "provincia", drillPath: [{ nivel: "ccaa", codigo: CYL.clave }], expandidas: ["x"] });
    const v = vistaDeUbicacion(ESPANA, u("id:564216", 1, [EUROPA, EUROPA_OCC, FR]))!;
    useAppStore.setState((s) => aplicarVistaDeUbicacion(s, v));
    const s = useAppStore.getState();
    expect(s.nivel).toBe("1");
    expect(s.drillPath).toEqual([{ nivel: "pais", codigo: FR.clave }]);
    expect(s.seleccion).toEqual({ nivel: "1", codigo: "id:564216" });
    expect(s.selectedCodigo).toBe("id:564216");
    // La frontera de detalle del nivel que se deja se guarda (como `verNivel`).
    expect(s.expandidas).toEqual([]);
    expect(s.fronteraPorNivel.provincia).toEqual({ expandidas: ["x"], colapsadas: [] });
  });
});
