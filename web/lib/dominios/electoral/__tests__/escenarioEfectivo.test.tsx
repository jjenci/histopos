/**
 * El escenario efectivo único (ELL-98; generalización, fase 2, E16): qué escenario se resuelve
 * sobre lo que se mira lo dice un solo criterio del módulo electoral (`useEscenarioEfectivo`), el
 * del punto único: mirando una elección (`useResultadoActivo`) y fuera de las circunscripciones
 * de una de fuera. Antes lo copiaban el pipeline, el desglose y los miembros de fuera del nivel,
 * y estos dos no miraban las circunscripciones: podían aplicar una simulación que el mapa no
 * aplicaba.
 */
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { useAppStore } from "@/lib/store";
import { DATO_INICIAL } from "@/lib/core/datoActivo";
import { CARTOGRAFIA_ELECTORAL } from "@/lib/dominios/electoral/cartografia";
import type { Lens, Nivel, QueryMetric } from "@/lib/store/types";
import { versionDePrueba } from "./_version";
import { useEscenarioEfectivo } from "../useEscenarioEfectivo";
import { useResultadoActivo } from "../useResultadoActivo";

const NIVEL_CIRCUNSCRIPCION = CARTOGRAFIA_ELECTORAL.nivel;

const SIM = versionDePrueba({
  id: "sim-e16", label: "Swing", eleccionId: "g2023", deltas: { PSOE: 2 }, method: "dhondt", umbralPct: 3,
});

const RESULTADO: QueryMetric = { kind: "resultado" };
const PIB: QueryMetric = { kind: "indicador", codigo: "pib" };
const INICIAL = useAppStore.getState();

afterEach(() => {
  cleanup();
  useAppStore.setState(INICIAL, true);
});

/** Lo que se mira, con un escenario local activo. */
function mirar(metrica: QueryMetric | null, lens: Lens, nivel: Nivel = "provincia") {
  useAppStore.setState({
    dato: { ...DATO_INICIAL, metrica },
    lens,
    nivel,
    simVersions: [SIM],
    activeVersionId: SIM.id,
  });
}

const useAmbos = (nivel?: string) => ({ resultado: useResultadoActivo(), escenario: useEscenarioEfectivo(nivel) });

describe("useEscenarioEfectivo", () => {
  it("mirando una elección, el escenario activo y su cadena", () => {
    mirar(RESULTADO, { kind: "ganador" });
    const { result } = renderHook(() => useAmbos());
    expect(result.current.resultado).toBe(true);
    expect(result.current.escenario.activeVersion?.id).toBe(SIM.id);
    expect(result.current.escenario.versionsById.get(SIM.id)?.id).toBe(SIM.id);
  });

  it("una medida electoral como coropleta también es mirar una elección", () => {
    mirar({ kind: "pct_votos", sigla: "PSOE" }, { kind: "politico" });
    const { result } = renderHook(() => useAmbos());
    expect(result.current.resultado).toBe(true);
    expect(result.current.escenario.activeVersion?.id).toBe(SIM.id);
  });

  it("en las circunscripciones de una elección de fuera, ninguno (como el mapa)", () => {
    mirar(RESULTADO, { kind: "ganador" }, NIVEL_CIRCUNSCRIPCION);
    const { result } = renderHook(() => useAmbos());
    expect(result.current.resultado).toBe(true);
    expect(result.current.escenario.activeVersion).toBeNull();
    // La cadena sigue ahí: solo no se resuelve.
    expect(result.current.escenario.versionsById.has(SIM.id)).toBe(true);
  });

  it("con un indicador, sin dato o con la lente Gobierno, ninguno", () => {
    const { result } = renderHook(() => useAmbos());
    for (const [metrica, lens] of [
      [PIB, { kind: "politico" }],
      [null, { kind: "politico" }],
      [null, { kind: "gobierno" }],
    ] as const) {
      act(() => mirar(metrica, lens));
      expect(result.current.resultado).toBe(false);
      expect(result.current.escenario.activeVersion).toBeNull();
    }
  });

  it("el nivel de la coordenada que se resuelve manda sobre el de la vista", () => {
    mirar(RESULTADO, { kind: "ganador" }, NIVEL_CIRCUNSCRIPCION);
    expect(renderHook(() => useAmbos("provincia")).result.current.escenario.activeVersion?.id).toBe(SIM.id);
    cleanup();
    mirar(RESULTADO, { kind: "ganador" });
    expect(renderHook(() => useAmbos(NIVEL_CIRCUNSCRIPCION)).result.current.escenario.activeVersion).toBeNull();
  });

  it("en Real, sin escenario global, ninguno", () => {
    mirar(RESULTADO, { kind: "ganador" });
    act(() => useAppStore.setState({ activeVersionId: "real" }));
    expect(renderHook(() => useAmbos()).result.current.escenario.activeVersion).toBeNull();
  });
});
