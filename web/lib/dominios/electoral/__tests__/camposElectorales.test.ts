/**
 * Los campos electorales en el escenario (E18; antes en `lib/__tests__/camposStore.test.ts`): el
 * slice de versiones del núcleo no sabe de participación, se la pide al dominio del campo
 * (`Dominio.escenario.escribirCampo`, `Dominio.bloqueoEdicion`), y lo electoral va a
 * `ops.electoral` de la versión.
 */
import { describe, expect, it } from "vitest";
import { createViewSlice } from "@/lib/store/viewSlice";
import { createTiempoSlice } from "@/lib/store/tiempoSlice";
import { createVersionsSlice } from "@/lib/store/versionsSlice";
import { createSelectionSlice } from "@/lib/store/selectionSlice";
import { createClassificationSlice } from "@/lib/store/classificationSlice";
import { bloqueoEdicionDe } from "@/lib/dominios/edicion";
import { origenDeCampo } from "@/lib/core/origen";
import type { AppState, VersionEscenario } from "@/lib/store/types";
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

function versionActiva(s: ReturnType<typeof makeStore>): VersionEscenario {
  const v = s.get().simVersions.find((x) => x.id === s.get().activeVersionId);
  if (!v) throw new Error("no hay versión activa");
  return v;
}

const campos = (ds: { campo: string }[] | undefined) => (ds ?? []).map((d) => d.campo);
const PIB = "indicador:pib";

describe("setCampo con un campo electoral", () => {
  it("va por ops.electoral.edits.participacion de la elección que se mira, no por indicadores", () => {
    const s = makeStore();
    s.set({ eleccionId: "generales-2023-07-23" });
    const id = s.get().createVersion();
    s.set({ activeVersionId: id });
    // Una versión nueva no trae operaciones electorales: las crea la primera edición.
    expect(opsDe(versionActiva(s))).toBeNull();
    s.get().toggleFijado("censo");

    // Subir la participación con el censo fijado tiene que mover los votantes.
    const valores = { censo: 1000, votantes: 700, participacion: 0.7, validos: 690, nulos: 10 };
    s.get().setCampo("28", "participacion", 0.8, valores);

    const v = versionActiva(s);
    const ops = opsDe(v);
    expect(ops?.eleccionId).toBe("generales-2023-07-23");
    // Se guarda por la clave de la medida del catálogo (fase 5, P7b; ELL-26): `votantes`, `votos_validos`.
    expect(ops?.edits.participacion["28"].votantes).toBe(800);
    // Y la cascada ajusta los válidos manteniendo los nulos.
    expect(ops?.edits.participacion["28"].votos_validos).toBe(790);
    expect(ops?.edits.participacion["28"]).not.toHaveProperty("validos");
    expect(v.indicadores["28"]).toBeUndefined();
    // La participación no se almacena (la recompone el pipeline), pero sí se anota.
    expect(campos(v.derivados["28"])).toContain("votantes");
    expect(campos(v.derivados["28"])).not.toContain("participacion");
  });

  it("la procedencia de un campo electoral editado la cuenta el dominio (su canal)", () => {
    const s = makeStore();
    const id = s.get().createVersion();
    s.get().setVersionParticipacion(id, "28", "censo", 1200);
    const v = s.get().simVersions[0];
    expect(origenDeCampo(v, "28", "censo")).toBe("edit");
    expect(origenDeCampo(v, "08", "censo")).toBe("real");
    // Un indicador de la misma ubicación no se tiñe por ello.
    expect(origenDeCampo(v, "28", PIB)).toBe("real");
  });

  it("el campo electoral de un agregado no se guarda: no hay circunscripción que lo aplique", () => {
    const valores = { censo: 1000, votantes: 700, participacion: 0.7, validos: 690, nulos: 10 };
    for (const codigo of ["AGG:ccaa:09", "AGG:subregion:155", "FUS:abc", "id:281531"]) {
      const s = makeStore();
      expect(s.get().setCampo(codigo, "censo", 1200, valores)).toEqual([]);
      // Ni edición ni simulación creada al vuelo: no ha pasado nada.
      expect(s.get().activeVersionId).toBe("real");
      expect(s.get().simVersions).toHaveLength(0);
    }
  });

  it("el motivo lo da el dominio del campo; un indicador no lo bloquea nadie (ELL-27)", () => {
    expect(bloqueoEdicionDe("AGG:ccaa:09", "censo")).toBe("dominios.electoral.edicionAgregado");
    expect(bloqueoEdicionDe(null, "censo")).toBe("dominios.electoral.edicionAgregado");
    expect(bloqueoEdicionDe("09", "censo")).toBeNull();
    expect(bloqueoEdicionDe("AGG:ccaa:09", PIB)).toBeNull();
    expect(bloqueoEdicionDe(null, PIB)).toBeNull();
  });
});

describe("setCampoAgregado con un campo electoral", () => {
  it("no lo reparte el núcleo: motivo «dominio», sin escribir ni crear simulación", () => {
    const s = makeStore();
    const miembros = [
      { codigo: "A", valores: { censo: 10 }, directo: true },
      { codigo: "B", valores: { censo: 30 }, directo: true },
    ];
    expect(s.get().setCampoAgregado({ campo: "censo", valor: 1, valorActual: 1, periodo: null, miembros }).motivo).toBe(
      "dominio",
    );
    expect(s.get().activeVersionId).toBe("real");
    expect(s.get().simVersions).toHaveLength(0);
  });
});

describe("resetVersionEdits", () => {
  it("quita las ediciones electorales y las de indicadores, y conserva los fijados", () => {
    const s = makeStore();
    s.set({ eleccionId: "e" });
    s.get().setCampo("ESP", PIB, 1897.5, { [PIB]: 1725 });
    const id = s.get().activeVersionId as string;
    s.get().setVersionVoto(id, "01", "PP", 500);
    s.get().toggleFijado("indicador:poblacion");

    s.get().resetVersionEdits(id);
    const v = versionActiva(s);
    expect(v.indicadores).toEqual({});
    expect(v.derivados).toEqual({});
    expect(v.fijados).toEqual(["indicador:poblacion"]);
    expect(opsDe(v)?.edits.votos).toEqual({});
  });
});
