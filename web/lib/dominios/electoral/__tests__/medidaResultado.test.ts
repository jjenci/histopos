/**
 * La medida del resultado completa (fase 5, P8a2): `{ kind: "resultado", jurisdiccion, vuelta, tier }`,
 * con lo que vale el defecto de hoy sin escribir; los derivados `vuelta` y `tier` del estado, siempre
 * los de la medida; y la consulta anclada a un periodo, con la elección de lo guardado antes traducida.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { useAppStore } from "@/lib/store";
import { leerQueryDef } from "@/lib/store/workspaceSlice";
import { periodoDeConsulta } from "@/lib/store/querySlice";
import {
  MEDIDA_RESULTADO,
  conCoordenadas,
  medidaResultado,
  parcheResultado,
  resultadoDeGuardado,
  sanearMedidaResultado,
} from "../resultado";

describe("la medida del resultado, canónica", () => {
  it("lo que vale el defecto de hoy no se escribe: `{ kind: \"resultado\" }` es lo de siempre", () => {
    expect(medidaResultado()).toBe(MEDIDA_RESULTADO);
    expect(medidaResultado({ vuelta: 1, tier: 1, jurisdiccion: null })).toBe(MEDIDA_RESULTADO);
    expect(medidaResultado({ vuelta: 2 })).toEqual({ kind: "resultado", vuelta: 2 });
    expect(medidaResultado({ tier: 2, jurisdiccion: "DE-BT" })).toEqual({ kind: "resultado", jurisdiccion: "DE-BT", tier: 2 });
  });

  it("de fuera: lo que no se entiende cae a su defecto; lo que no es la medida, `null`", () => {
    expect(sanearMedidaResultado({ kind: "resultado", vuelta: "2", tier: 7, jurisdiccion: "" })).toEqual({ kind: "resultado", vuelta: 2 });
    expect(sanearMedidaResultado({ kind: "pct_votos", sigla: "PP" })).toBeNull();
    expect(sanearMedidaResultado("resultado")).toBeNull();
  });

  it("lo guardado de antes (vuelta y tier sueltos) se traduce; la medida guardada manda", () => {
    expect(resultadoDeGuardado({})).toBe(MEDIDA_RESULTADO);
    expect(resultadoDeGuardado({ vuelta: 2, tier: "2" })).toEqual({ kind: "resultado", vuelta: 2, tier: 2 });
    expect(resultadoDeGuardado({ vuelta: 3, tier: "x" })).toBe(MEDIDA_RESULTADO);
    expect(resultadoDeGuardado({ resultado: { kind: "resultado", tier: 2 }, vuelta: 2 })).toEqual({ kind: "resultado", tier: 2 });
  });

  it("cambiar una coordenada conserva las demás; sin cambio, la misma medida", () => {
    const m = medidaResultado({ jurisdiccion: "FR-PR", vuelta: 2 });
    expect(conCoordenadas(m, { vuelta: 2 })).toBe(m);
    expect(conCoordenadas(m, { tier: 2 })).toEqual({ kind: "resultado", jurisdiccion: "FR-PR", vuelta: 2, tier: 2 });
  });
});

describe("el estado: la medida y sus derivados no se separan", () => {
  beforeEach(() => useAppStore.setState(parcheResultado(MEDIDA_RESULTADO)));

  it("nace con el resultado de hoy y `vuelta` y `tier` a 1", () => {
    const s = useAppStore.getState();
    expect([s.resultado, s.vuelta, s.tier]).toEqual([MEDIDA_RESULTADO, 1, 1]);
  });

  it("`setVuelta` y `setTier` escriben la medida, y los derivados la siguen", () => {
    useAppStore.getState().setVuelta(2);
    useAppStore.getState().setTier(2);
    let s = useAppStore.getState();
    expect([s.resultado, s.vuelta, s.tier]).toEqual([{ kind: "resultado", vuelta: 2, tier: 2 }, 2, 2]);
    useAppStore.getState().setVuelta(1);
    s = useAppStore.getState();
    expect([s.resultado, s.vuelta, s.tier]).toEqual([{ kind: "resultado", tier: 2 }, 1, 2]);
  });
});

describe("la consulta anclada a un periodo (ELL-12)", () => {
  const def = { id: "q", label: "q", root: { kind: "and", children: [] }, nivel: null, highlightColor: "#000", mode: "match", gradientMetric: null };

  it("la elección de una consulta de antes pasa a ser su periodo; sin ella, la de la vista (`null`)", () => {
    expect(leerQueryDef({ ...def, eleccionId: "generales-2019-04-28" })).toEqual({ ...def, periodo: "generales-2019-04-28" });
    expect(leerQueryDef({ ...def, eleccionId: null })).toEqual({ ...def, periodo: null });
    expect(leerQueryDef(def)).toEqual({ ...def, periodo: null });
    expect(leerQueryDef({ ...def, periodo: "2015" })).toEqual({ ...def, periodo: "2015" });
    expect(leerQueryDef({ label: "sin id" })).toBeNull();
  });

  it("una consulta de la BD (con `eleccionId`) se abre con su periodo", () => {
    expect(periodoDeConsulta({ eleccionId: "generales-2016-06-26" })).toBe("generales-2016-06-26");
    const id = useAppStore.getState().createQuery({ ...def, eleccionId: "generales-2016-06-26" } as never);
    const q = useAppStore.getState().savedQueries.find((x) => x.id === id)!;
    expect(q.periodo).toBe("generales-2016-06-26");
    expect("eleccionId" in q).toBe(false);
  });
});
