/**
 * Cambiar de elección (ELL-17, E18): el alcance `local` acota solo las operaciones electorales.
 * Antes `setEleccionId` borraba toda simulación local y volvía a «Real»: como editar un indicador
 * crea una simulación al vuelo, esas ediciones de datos se perdían al mover la cinta. Ahora la
 * elección vacía `ops.electoral` de las locales y conserva las ediciones de indicadores; la local
 * que se queda sin nada se borra, como antes, y las globales se quedan enteras.
 */
import { describe, expect, it } from "vitest";
import { nuevaComparacion } from "@/lib/core/compare";
import { createViewSlice } from "@/lib/store/viewSlice";
import { createTiempoSlice } from "@/lib/store/tiempoSlice";
import { createSelectionSlice } from "@/lib/store/selectionSlice";
import { createClassificationSlice } from "@/lib/store/classificationSlice";
import { createVersionsSlice } from "@/lib/store/versionsSlice";
import type { AppState } from "@/lib/store/types";
import { crearAccionesEscenarioElectoral } from "../escenarioSlice";
import { opsDe } from "../escenario";

function makeStore() {
  let state = {} as AppState;
  const set = (partial: unknown) => {
    const next =
      typeof partial === "function" ? (partial as (s: AppState) => Partial<AppState>)(state) : partial;
    state = { ...state, ...(next as Partial<AppState>) };
  };
  const get = () => state;
  state = {
    ...createViewSlice(set as never, get as never, {} as never),
    ...createTiempoSlice(set as never, get as never, {} as never),
    ...createSelectionSlice(set as never, get as never, {} as never),
    ...createClassificationSlice(set as never, get as never, {} as never),
    ...createVersionsSlice(set as never, get as never, {} as never),
    ...crearAccionesEscenarioElectoral(set as never, get as never, {} as never),
  } as AppState;
  return { get, set: (p: Partial<AppState>) => set(p) };
}

const PIB = "indicador:pib";

/** Un análisis con: la activa (editó un indicador y simuló un swing), una solo electoral y un global. */
function sembrar() {
  const s = makeStore();
  s.set({ eleccionId: "generales-2023-07-23", comparacion: null });
  // Editar un indicador desde «Real» crea la simulación al vuelo (`setCampo` → `createVersion`).
  s.get().setCampo("28", PIB, 300, { [PIB]: 250 }, undefined, "2023");
  const conDatos = s.get().activeVersionId;
  s.get().setVersionDelta(conDatos, "PP", 2);
  const soloElectoral = s.get().createVersion("Swing");
  s.get().setVersionDelta(soloElectoral, "PSOE", 3);
  const global = s.get().createGlobalVersion("Espectro");
  s.get().setVersionDelta(global, "VOX", 1);
  return { s, conDatos, soloElectoral, global };
}

describe("setEleccionId: el alcance local acota solo lo electoral (ELL-17)", () => {
  it("conserva las ediciones de indicadores de la activa y vacía sus operaciones electorales", () => {
    const { s, conDatos } = sembrar();
    const antes = s.get().simVersions.find((v) => v.id === conDatos)!;
    expect(opsDe(antes)?.deltas).toEqual({ PP: 2 });

    s.get().setTiempo({ tipo: "eleccion", id: "generales-2019-11-10" });

    const despues = s.get().simVersions.find((v) => v.id === conDatos);
    expect(despues?.indicadores).toEqual(antes.indicadores);
    expect(despues?.indicadores["28"]["pib@2023"]).toBe(300);
    expect(despues?.derivados).toEqual(antes.derivados);
    expect(opsDe(despues)).toBeNull();
    // Sigue activa: sus ediciones no dependían de la elección.
    expect(s.get().activeVersionId).toBe(conDatos);
  });

  it("borra la local que solo tenía operaciones electorales y deja entera la global", () => {
    const { s, soloElectoral, global } = sembrar();
    s.get().setTiempo({ tipo: "eleccion", id: "generales-2019-11-10" });
    const ids = s.get().simVersions.map((v) => v.id);
    expect(ids).not.toContain(soloElectoral);
    expect(ids).toContain(global);
    expect(opsDe(s.get().simVersions.find((v) => v.id === global))?.deltas).toEqual({ VOX: 1 });
    expect(s.get().activeGlobalVersionId).toBe(global);
  });

  it("una simulación nueva tras el cambio hace sus operaciones en la elección nueva", () => {
    const { s, conDatos } = sembrar();
    s.get().setTiempo({ tipo: "eleccion", id: "generales-2019-11-10" });
    s.get().setVersionDelta(conDatos, "PP", 4);
    expect(opsDe(s.get().simVersions.find((v) => v.id === conDatos))).toMatchObject({
      eleccionId: "generales-2019-11-10",
      deltas: { PP: 4 },
    });
  });

  it("con la activa solo electoral, vuelve a «Real», como antes", () => {
    const { s, soloElectoral } = sembrar();
    s.get().setActiveVersion(soloElectoral);
    s.get().setTiempo({ tipo: "eleccion", id: "generales-2019-11-10" });
    expect(s.get().activeVersionId).toBe("real");
  });

  it("la comparación contra «Real» sigue si la activa sigue; contra una borrada, no", () => {
    const { s } = sembrar();
    s.set({ comparacion: nuevaComparacion({ versionId: "real" }) });
    s.get().setTiempo({ tipo: "eleccion", id: "generales-2019-11-10" });
    expect(s.get().comparacion?.b).toEqual({ versionId: "real" });

    const otra = sembrar();
    otra.s.set({ comparacion: nuevaComparacion({ versionId: otra.soloElectoral }) });
    otra.s.get().setTiempo({ tipo: "eleccion", id: "generales-2019-11-10" });
    expect(otra.s.get().comparacion).toBeNull();
  });
});
