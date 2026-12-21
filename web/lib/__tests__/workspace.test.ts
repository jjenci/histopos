import { afterEach, describe, it, expect } from "vitest";
import { ANIO_DEFECTO_CON_FECHA } from "@/lib/core/cartografia";
import { bDeEleccion } from "@/lib/dominios/electoral/comparacion";
import { createViewSlice } from "@/lib/store/viewSlice";
import { createTiempoSlice } from "@/lib/store/tiempoSlice";
import { createSelectionSlice } from "@/lib/store/selectionSlice";
import { createFusionSlice } from "@/lib/store/fusionSlice";
import { createReasignacionSlice } from "@/lib/store/reasignacionSlice";
import { createQuerySlice } from "@/lib/store/querySlice";
import { createClassificationSlice } from "@/lib/store/classificationSlice";
import { createClasesDatoSlice } from "@/lib/store/clasesDatoSlice";
import { createVersionsSlice } from "@/lib/store/versionsSlice";
import { createWorkspaceSlice } from "@/lib/store/workspaceSlice";
import { createInspectorSlice } from "@/lib/store/inspectorSlice";
import { ID_CLASIF_SISTEMA } from "@/lib/clasificacion";
import type { AppState, WorkspacePayload } from "@/lib/store/types";
import { nuevaComparacion, type CoordenadaB } from "@/lib/core/compare";
import { sanearComparacion, sanearLente } from "@/lib/store/workspaceSchema";
import { esWorkspaceVigente, SCHEMA_WORKSPACE } from "@/lib/store/workspaceSlice";
import { useToastStore } from "@/lib/store/toastSlice";
import { FUENTE_FRONTERAS_HIST } from "@/lib/__tests__/fixtures/cartografiasConFecha";
import "@/lib/i18n/en/registro";

/** Store mínimo en memoria con los slices que orquesta el workspace. */
function makeStore() {
  let state = {} as AppState;
  const set = (partial: unknown) => {
    const next =
      typeof partial === "function"
        ? (partial as (s: AppState) => Partial<AppState>)(state)
        : partial;
    state = { ...state, ...(next as Partial<AppState>) };
  };
  const get = () => state;
  state = {
    ...state,
    ...createViewSlice(set as never, get as never, {} as never),
    ...createTiempoSlice(set as never, get as never, {} as never),
    ...createSelectionSlice(set as never, get as never, {} as never),
    ...createFusionSlice(set as never, get as never, {} as never),
    ...createReasignacionSlice(set as never, get as never, {} as never),
    ...createQuerySlice(set as never, get as never, {} as never),
    ...createClassificationSlice(set as never, get as never, {} as never),
    ...createClasesDatoSlice(set as never, get as never, {} as never),
    ...createVersionsSlice(set as never, get as never, {} as never),
    ...createWorkspaceSlice(set as never, get as never, {} as never),
    ...createInspectorSlice(set as never, get as never, {} as never),
  } as AppState;
  return { get, set: (p: Partial<AppState>) => set(p) };
}

describe("workspaceSlice: capturar/aplicar", () => {
  it("roundtrip: captura el análisis, se destruye y se restaura íntegro", () => {
    const s = makeStore();

    // Construye un análisis no trivial.
    s.set({ eleccionId: "e-2023", nivel: "ccaa", modoLibre: true, expandidas: ["08"] });
    const grupoId = s.get().createGroup("Litoral");
    s.get().toggleInActiveGroup("08");
    s.get().toggleInActiveGroup("17");
    const queryId = s.get().createQuery({ label: "PP > 30%" });
    const clasifId = s.get().createClasificacion("Mis bloques");
    const simId = s.get().createVersion("Hipótesis A");
    s.get().setActiveVersion(simId);
    // Una edición de indicador (lo general de la versión; las operaciones electorales viajan
    // en `lib/dominios/electoral/__tests__/escenarioGuardado.test.ts`).
    s.get().setCampo("08", "indicador:pib", 2, { "indicador:pib": 1 });

    const snap = s.get().capturarWorkspace();

    // Arrasa el análisis (equivale a otra sesión limpia).
    s.set({
      eleccionId: "otra",
      nivel: "provincia",
      modoLibre: false,
      expandidas: [],
      selectionGroups: [],
      activeGroupId: null,
      savedQueries: [],
      activeQueryId: null,
      simVersions: [],
      activeVersionId: "real",
    });
    s.get().deleteClasificacion(clasifId);

    s.get().aplicarWorkspace(snap);

    const st = s.get();
    expect(st.eleccionId).toBe("e-2023");
    expect(st.nivel).toBe("ccaa");
    expect(st.modoLibre).toBe(true);
    expect(st.expandidas).toEqual(["08"]);
    expect(st.selectionGroups).toHaveLength(1);
    expect(st.selectionGroups[0].id).toBe(grupoId);
    expect(st.selectionGroups[0].miembros.map((m) => m.codigo).sort()).toEqual(["08", "17"]);
    expect(st.activeGroupId).toBe(grupoId);
    expect(st.savedQueries.map((q) => q.id)).toEqual([queryId]);
    expect(st.clasificaciones.some((c) => c.id === clasifId)).toBe(true);
    expect(st.clasificaciones.some((c) => c.id === ID_CLASIF_SISTEMA)).toBe(true);
    expect(st.simVersions).toHaveLength(1);
    expect(st.simVersions[0].id).toBe(simId);
    expect(st.simVersions[0].indicadores["08"].pib).toBe(2);
    expect(st.activeVersionId).toBe(simId);
  });

  it("las clases de valor de un indicador viajan y vuelven, con la aplicada al mapa", () => {
    const s = makeStore();
    const id = s.get().createClasificacionDato("renta", "Renta en tres");
    s.get().updateClaseDato(id, s.get().clasificacionesDato[0].clases[0].id, { label: "Baja", hasta: 10 });
    const snap = s.get().capturarWorkspace();
    expect(snap.schema).toBe(SCHEMA_WORKSPACE);
    expect(snap.clasificacionesDato?.map((c) => c.id)).toEqual([id]);
    expect(snap.clasificacionDatoActivaId).toBe(id);

    s.get().deleteClasificacionDato(id);
    expect(s.get().clasificacionesDato).toEqual([]);
    expect(s.get().clasificacionDatoActivaId).toBeNull();

    s.get().aplicarWorkspace(snap);
    const st = s.get();
    expect(st.clasificacionesDato).toHaveLength(1);
    expect(st.clasificacionesDato[0].clases[0]).toMatchObject({ label: "Baja", hasta: 10 });
    expect(st.clasificacionDatoActivaId).toBe(id);
    // El paso de la rampa de cada clase (aditivo, sin subir el schema) también vuelve.
    expect(st.clasificacionesDato[0].clases.map((k) => k.paso)).toEqual([2, 5, 8]);
  });

  it("un color elegido a mano deja de seguir la rampa del tema; añadir una clase le da su paso", () => {
    const s = makeStore();
    const id = s.get().createClasificacionDato("renta");
    const [primera] = s.get().clasificacionesDato[0].clases;
    expect(primera.paso).toBe(2);
    s.get().updateClaseDato(id, primera.id, { color: "#123456" });
    expect(s.get().clasificacionesDato[0].clases[0]).toMatchObject({ color: "#123456" });
    expect("paso" in s.get().clasificacionesDato[0].clases[0]).toBe(false);
    // Otro cambio que no toca el color no le quita el paso a nadie.
    const segunda = s.get().clasificacionesDato[0].clases[1];
    s.get().updateClaseDato(id, segunda.id, { label: "Media" });
    expect(s.get().clasificacionesDato[0].clases[1].paso).toBe(5);

    s.get().addClaseDato(id);
    const clases = s.get().clasificacionesDato[0].clases;
    expect(clases).toHaveLength(4);
    expect(clases[3].paso).toBe(8);
  });

  it("un escenario sin clases de valor no las toca; una activa inexistente cae a null", () => {
    const s = makeStore();
    const id = s.get().createClasificacionDato("renta");
    s.get().aplicarWorkspace({ schema: SCHEMA_WORKSPACE });
    expect(s.get().clasificacionesDato.map((c) => c.id)).toEqual([id]);

    s.get().aplicarWorkspace({
      schema: SCHEMA_WORKSPACE,
      clasificacionesDato: [{ id: "c9", label: "x", clave: "pib", clases: [] }, { id: "rota" } as never],
      clasificacionDatoActivaId: "no-existe",
    });
    expect(s.get().clasificacionesDato.map((c) => c.id)).toEqual(["c9"]);
    expect(s.get().clasificacionDatoActivaId).toBeNull();
  });

  it("la frontera del nivel superior es mueble: no viaja en el escenario", () => {
    const s = makeStore();
    s.set({ fronterasSuperiores: false });
    const snap = s.get().capturarWorkspace();
    expect(JSON.stringify(snap)).not.toContain("fronterasSuperiores");
    // Y aplicar un escenario no la toca: es preferencia del navegador.
    s.get().aplicarWorkspace(snap);
    expect(s.get().fronterasSuperiores).toBe(false);
  });

  it("la clasificación del sistema no viaja en el snapshot (se conserva la local)", () => {
    const s = makeStore();
    const snap = s.get().capturarWorkspace();
    expect(snap.clasificaciones?.some((c) => c.id === ID_CLASIF_SISTEMA)).toBe(false);
    // El pactómetro sí viaja (es del usuario funcionalmente).
    expect(snap.clasificaciones?.some((c) => c.fuente === "pactometro")).toBe(true);
  });

  it("ids activos que no existen en el snapshot caen a un estado seguro", () => {
    const s = makeStore();
    const payload: WorkspacePayload = {
      schema: SCHEMA_WORKSPACE,
      simulaciones: [],
      activeVersionId: "no-existe",
      gruposUbicaciones: [],
      activeGroupId: "tampoco",
    };
    s.get().aplicarWorkspace(payload);
    expect(s.get().activeVersionId).toBe("real");
    expect(s.get().activeGroupId).toBeNull();
  });

  it("el foco de grupo del Inspector no sobrevive a cargar otro workspace", () => {
    const s = makeStore();
    const grupoId = s.get().createGroup("Litoral");
    s.get().setInspectorFocoGrupo(grupoId);
    // Un id de OTRO workspace no identifica ningún grupo de este: se suelta.
    s.get().aplicarWorkspace({
      schema: SCHEMA_WORKSPACE,
      vista: { eleccionId: "e-2023" },
      gruposUbicaciones: [],
    });
    expect(s.get().inspectorFocoGrupoId).toBeNull();
  });

  it("payload con schema desconocido se ignora sin tocar el estado", () => {
    const s = makeStore();
    s.set({ eleccionId: "e-2023" });
    expect(s.get().aplicarWorkspace({ schema: 9 } as unknown as WorkspacePayload)).toBe(false);
    expect(s.get().eleccionId).toBe("e-2023");
  });
});

describe("workspaceSlice: las ubicaciones fusionadas viajan en el escenario", () => {
  it("roundtrip: una fusión se restaura íntegra, con su nivel", () => {
    const s = makeStore();
    const id = s.get().crearFusion({ nivel: "provincia", codigos: ["08", "17"], label: "Centro" })!;

    const snap = s.get().capturarWorkspace();
    expect(snap.schema).toBe(SCHEMA_WORKSPACE);
    expect(snap.fusiones).toHaveLength(1);

    s.set({ fusiones: [] });
    s.get().aplicarWorkspace(snap);

    const f = s.get().fusiones;
    expect(f).toHaveLength(1);
    expect(f[0].id).toBe(id);
    expect(f[0].label).toBe("Centro");
    expect(f[0].nivel).toBe("provincia");
    expect(f[0].codigos).toEqual(["08", "17"]);
  });

  it("cargar un escenario SIN fusiones borra las que hubiera en pantalla", () => {
    const s = makeStore();
    // Un escenario guardado sin fusiones.
    const viejo: WorkspacePayload = { schema: SCHEMA_WORKSPACE, vista: { nivel: "provincia" } };
    s.get().crearFusion({ nivel: "provincia", codigos: ["08", "17"] });
    expect(s.get().fusiones).toHaveLength(1);

    s.get().aplicarWorkspace(viejo);

    // Si no se limpiaran, el mapa de un análisis que nunca tuvo fusiones aparecería
    // con ubicaciones fundidas que no son suyas.
    expect(s.get().fusiones).toEqual([]);
  });

  it("descarta las fusiones corruptas del payload sin tirar las buenas", () => {
    const s = makeStore();
    const payload = {
      schema: SCHEMA_WORKSPACE,
      fusiones: [
        { id: "ok", label: "Buena", color: "#0ea5e9", nivel: "provincia", codigos: ["08", "17"] },
        { id: "mala", label: "Una sola", color: "#0ea5e9", nivel: "provincia", codigos: ["08"] },
        { id: "sinNivel", label: "X", color: "#0ea5e9", codigos: ["08", "17"] },
      ],
    } as unknown as WorkspacePayload;

    s.get().aplicarWorkspace(payload);
    expect(s.get().fusiones.map((f) => f.id)).toEqual(["ok"]);
  });
});

describe("workspaceSlice: las reasignaciones y virtuales viajan en el escenario", () => {
  const BURGOS = { nivel: "provincia", codigo: "09" };
  const RIOJA = { nivel: "ccaa", codigo: "17" };

  it("roundtrip: reasignaciones (con rango) y virtuales se restauran íntegras", () => {
    const s = makeStore();
    const rid = s.get().crearReasignacion({ hijo: BURGOS, padre: RIOJA, desde: 2015, hasta: null })!;
    const vid = s.get().independizar({ nivel: "provincia", codigo: "24" }, { nivel: "pais", codigo: "ES" }, "ccaa", "León")!;

    const snap = s.get().capturarWorkspace();
    expect(snap.schema).toBe(SCHEMA_WORKSPACE);
    expect(snap.reasignaciones).toHaveLength(2);
    expect(snap.virtuales).toHaveLength(1);

    s.set({ reasignaciones: [], virtuales: [] });
    s.get().aplicarWorkspace(snap);

    const r = s.get().reasignaciones;
    expect(r).toHaveLength(2);
    expect(r.find((x) => x.id === rid)).toMatchObject({ hijo: BURGOS, padre: RIOJA, desde: 2015 });
    expect(r.find((x) => x.padre.codigo === `VIR:${vid}`)).toBeDefined();
    expect(s.get().virtuales[0]).toMatchObject({ id: vid, nivel: "ccaa", label: "León" });
  });

  it("el payload sobrevive a JSON (es lo que guarda la BD)", () => {
    const s = makeStore();
    s.get().crearReasignacion({ hijo: BURGOS, padre: RIOJA, desde: 2000, hasta: 2010 });
    const snap = JSON.parse(JSON.stringify(s.get().capturarWorkspace())) as WorkspacePayload;
    s.set({ reasignaciones: [] });
    s.get().aplicarWorkspace(snap);
    expect(s.get().reasignaciones).toHaveLength(1);
    expect(s.get().reasignaciones[0]).toMatchObject({ desde: 2000, hasta: 2010 });
  });

  it("roundtrip por JSON de una virtual SIN padre (subregión) con sus hijas y de los `nombres`", () => {
    const s = makeStore();
    const sub = s.get().crearVirtual({ nivel: "subregion", label: "Iberia", padre: null })!;
    const pais = s.get().crearVirtual({ nivel: "pais", label: "P", padre: { nivel: "subregion", codigo: `VIR:${sub}` } })!;
    const rid = s.get().crearReasignacion({
      hijo: { nivel: "municipio", codigo: "09059" },
      padre: { nivel: "provincia", codigo: "01" },
      nombres: { hijo: "Condado de Treviño", padre: "Araba/Álava" },
    })!;
    const snap = JSON.parse(JSON.stringify(s.get().capturarWorkspace())) as WorkspacePayload;
    s.set({ reasignaciones: [], virtuales: [] });
    s.get().aplicarWorkspace(snap);

    const by = new Map(s.get().virtuales.map((v) => [v.id, v]));
    expect(by.get(sub)).toMatchObject({ nivel: "subregion", label: "Iberia", padre: null });
    // La hija de una virtual sin padre no es huérfana: cuelga de una que sí viaja.
    expect(by.get(pais)!.padre).toEqual({ nivel: "subregion", codigo: `VIR:${sub}` });
    expect(s.get().reasignaciones.find((r) => r.id === rid)!.nombres).toEqual({
      hijo: "Condado de Treviño",
      padre: "Araba/Álava",
    });
  });

  it("aplicar un payload sin ellas deja ambas listas vacías (no se quedan las de pantalla)", () => {
    const s = makeStore();
    s.get().crearReasignacion({ hijo: BURGOS, padre: RIOJA });
    s.get().crearVirtual({ nivel: "ccaa", label: "León", padre: { nivel: "pais", codigo: "ES" } });
    expect(s.get().reasignaciones).toHaveLength(1);
    expect(s.get().virtuales).toHaveLength(1);

    s.get().aplicarWorkspace({ schema: SCHEMA_WORKSPACE, vista: { nivel: "provincia" } });

    expect(s.get().reasignaciones).toEqual([]);
    expect(s.get().virtuales).toEqual([]);
  });

  it("una reasignación cuyo padre es una VIR ausente del payload se descarta", () => {
    const s = makeStore();
    const payload = {
      schema: SCHEMA_WORKSPACE,
      virtuales: [
        { id: "v1", nivel: "ccaa", label: "León", color: "#14b8a6", padre: { nivel: "pais", codigo: "ES" } },
      ],
      reasignaciones: [
        { id: "ok", hijo: { nivel: "provincia", codigo: "24" }, padre: { nivel: "ccaa", codigo: "VIR:v1" } },
        { id: "huerfana", hijo: BURGOS, padre: { nivel: "ccaa", codigo: "VIR:fantasma" } },
        { id: "normal", hijo: BURGOS, padre: RIOJA },
        { id: "basura", hijo: BURGOS },
      ],
    } as unknown as WorkspacePayload;

    s.get().aplicarWorkspace(payload);

    expect(s.get().reasignaciones.map((r) => r.id)).toEqual(["ok", "normal"]);
    expect(s.get().virtuales.map((v) => v.id)).toEqual(["v1"]);
  });

  it("un padre virtual con prefijo de agregado (AGG:ccaa:VIR:x) cuenta como la virtual x", () => {
    const s = makeStore();
    const payload = {
      schema: SCHEMA_WORKSPACE,
      virtuales: [
        { id: "v1", nivel: "ccaa", label: "León", color: "#14b8a6", padre: { nivel: "pais", codigo: "ES" } },
      ],
      reasignaciones: [
        { id: "ok", hijo: { nivel: "provincia", codigo: "24" }, padre: { nivel: "ccaa", codigo: "AGG:ccaa:VIR:v1" } },
        { id: "huerfana", hijo: BURGOS, padre: { nivel: "ccaa", codigo: "AGG:ccaa:VIR:fantasma" } },
      ],
    } as unknown as WorkspacePayload;

    s.get().aplicarWorkspace(payload);

    expect(s.get().reasignaciones.map((r) => r.id)).toEqual(["ok"]);
  });

  it("una virtual que cuelga de otra ausente se descarta, con todo lo que cuelga de ella", () => {
    const s = makeStore();
    const payload = {
      schema: SCHEMA_WORKSPACE,
      virtuales: [
        { id: "a", nivel: "pais", label: "A", color: "#14b8a6", padre: { nivel: "subregion", codigo: "VIR:perdida" } },
        { id: "b", nivel: "ccaa", label: "B", color: "#d946ef", padre: { nivel: "pais", codigo: "VIR:a" } },
        { id: "c", nivel: "ccaa", label: "C", color: "#f97316", padre: { nivel: "pais", codigo: "ES" } },
      ],
      reasignaciones: [
        { id: "r1", hijo: BURGOS, padre: { nivel: "ccaa", codigo: "VIR:b" } },
        { id: "r2", hijo: { nivel: "provincia", codigo: "24" }, padre: { nivel: "ccaa", codigo: "VIR:c" } },
      ],
    } as unknown as WorkspacePayload;

    s.get().aplicarWorkspace(payload);

    expect(s.get().virtuales.map((v) => v.id)).toEqual(["c"]);
    expect(s.get().reasignaciones.map((r) => r.id)).toEqual(["r2"]);
  });

  it("borrar una virtual seleccionada suelta la selección (también la espejada AGG:ccaa:VIR:)", () => {
    const s = makeStore();
    const vid = s.get().crearVirtual({ nivel: "ccaa", label: "León", padre: { nivel: "pais", codigo: "ES" } })!;
    s.set({ seleccion: { nivel: "ccaa", codigo: `VIR:${vid}` }, selectedCodigo: `AGG:ccaa:VIR:${vid}` });

    s.get().borrarVirtual(vid);

    expect(s.get().selectedCodigo).toBeNull();
    expect(s.get().seleccion).toBeNull();
  });
});

describe("workspaceSlice: la fuente de las fronteras viaja en el escenario", () => {
  it("roundtrip: se guarda la fuente elegida y se restaura", () => {
    const s = makeStore();
    s.get().setFuenteFronteras("natural_earth");

    const snap = s.get().capturarWorkspace();
    expect(snap.vista?.fuenteFronteras).toBe("natural_earth");

    s.get().setFuenteFronteras(null);
    s.get().aplicarWorkspace(snap);
    expect(s.get().fuenteFronteras).toBe("natural_earth");
  });

  it("un escenario sin fuente vuelve a la fuente por defecto", () => {
    const s = makeStore();
    s.get().setFuenteFronteras("natural_earth");

    // Guardado antes de que se pudiera elegir cartografía: no dice nada de fronteras,
    // así que no puede heredar las que hubiera en pantalla —enseñaría un mapa que ese
    // escenario nunca tuvo.
    s.get().aplicarWorkspace({ schema: SCHEMA_WORKSPACE, vista: { nivel: "pais" } });
    expect(s.get().fuenteFronteras).toBeNull();
  });
});

// ── Grupos multinivel en el escenario ─────────────────────────────────────────

describe("workspaceSlice: los grupos guardan el nivel de cada miembro", () => {
  it("roundtrip: un grupo multinivel vuelve con sus niveles intactos", () => {
    const s = makeStore();
    const id = s.get().createGroup("Mixto");
    s.set({ nivel: "provincia" });
    s.get().toggleInGroup(id, "08");
    s.set({ nivel: "ccaa" });
    s.get().toggleInGroup(id, "AGG:ccaa:09");

    const snap = s.get().capturarWorkspace() as WorkspacePayload;
    expect(snap.schema).toBe(SCHEMA_WORKSPACE);

    // Se destruye y se restaura desde el payload serializado.
    const t = makeStore();
    t.get().aplicarWorkspace(JSON.parse(JSON.stringify(snap)) as WorkspacePayload);

    expect(t.get().selectionGroups[0].miembros).toEqual([
      { nivel: "provincia", codigo: "08" },
      { nivel: "ccaa", codigo: "09" },
    ]);
    // El espejo plano de códigos que leían los builds de antes ya no se escribe.
    expect(snap.gruposUbicaciones?.[0]).not.toHaveProperty("codigos");
  });

  it("descarta un grupo sin miembros (también uno con solo `codigos`, la forma del schema ≤ 6)", () => {
    const s = makeStore();
    s.get().aplicarWorkspace({
      schema: SCHEMA_WORKSPACE,
      vista: { nivel: "provincia" },
      gruposUbicaciones: [
        { id: "g1", label: "Roto", color: "#3b82f6" },
        { id: "g2", label: "Viejo", color: "#3b82f6", codigos: ["08019"] },
      ],
    } as unknown as WorkspacePayload);
    expect(s.get().selectionGroups).toEqual([]);
  });
});

describe("workspaceSlice: el eje de comparación viaja en el escenario", () => {
  it("roundtrip en los tres ejes", () => {
    for (const b of [
      bDeEleccion({ eleccionId: "e-2019" }),
      { periodo: "2015" },
      { ambito: { nivel: "ccaa", codigo: "09" } },
    ] satisfies CoordenadaB[]) {
      const s = makeStore();
      s.get().setComparacion(nuevaComparacion(b));
      const snap = s.get().capturarWorkspace();
      // Contra la constante y no contra un literal: el schema sube cada vez que la
      // vista gana un campo, y este test no es sobre el número sino sobre la B.
      expect(snap.schema).toBe(SCHEMA_WORKSPACE);
      // Se guarda en la forma de siempre (la B de otra elección, `{ eleccionId }`: fase 5, P8c1).
      expect(snap.vista?.comparacion?.b).toEqual("eleccionId" in b ? { eleccionId: "e-2019" } : b);
      s.get().quitarComparacion();
      s.get().aplicarWorkspace(snap);
      expect(s.get().comparacion).toEqual(nuevaComparacion(b));
    }
  });

  it("una B de simulación se restaura si la simulación viaja en el mismo payload", () => {
    const s = makeStore();
    const simId = s.get().createVersion("Hipótesis");
    s.get().setComparacion(nuevaComparacion({ versionId: simId }));
    const snap = s.get().capturarWorkspace();
    s.set({ simVersions: [], activeVersionId: "real", comparacion: null });
    s.get().aplicarWorkspace(snap);
    expect(s.get().comparacion?.b).toEqual({ versionId: simId });
  });

  it("una B de simulación que no existe en el payload cae a null (patrón de los ids activos)", () => {
    const s = makeStore();
    s.get().aplicarWorkspace({
      schema: SCHEMA_WORKSPACE,
      vista: { comparacion: nuevaComparacion({ versionId: "fantasma" }) },
      simulaciones: [],
    });
    expect(s.get().comparacion).toBeNull();
  });

  it("cargar un escenario SIN comparación quita la que hubiera en pantalla", () => {
    const s = makeStore();
    s.get().setComparacion(nuevaComparacion({ periodo: "2015" }));
    s.get().aplicarWorkspace({ schema: SCHEMA_WORKSPACE, vista: { nivel: "ccaa" } });
    expect(s.get().comparacion).toBeNull();
  });

  it("sanearComparacion recalcula el eje y descarta la basura", () => {
    expect(sanearComparacion({ eje: "escenario", b: { periodo: "2015" }, modo: "flip" })).toEqual({
      eje: "tiempo",
      b: { periodo: "2015" },
      modo: "flip",
    });
    expect(sanearComparacion({ b: { periodo: "2015" }, modo: "magia" })?.modo).toBe("lado_a_lado");
    expect(sanearComparacion({ b: { ambito: { nivel: "ccaa" } } })).toBeNull();
    expect(sanearComparacion({ b: {} })).toBeNull();
    expect(sanearComparacion("no")).toBeNull();
    expect(sanearComparacion({ b: { versionId: "x" } }, () => false)).toBeNull();
  });

  it("una B de otra fuente se acepta, con el eje recalculado; la basura no", () => {
    expect(sanearComparacion({ eje: "tiempo", b: { fuente: { dataset: "ine" } } })).toEqual({
      eje: "fuente",
      b: { fuente: { dataset: "ine" } },
      modo: "lado_a_lado",
    });
    expect(sanearComparacion({ b: { fuente: { dataset: null, sourceId: "weo_1" } } })?.b).toEqual({
      fuente: { dataset: null, sourceId: "weo_1" },
    });
    expect(sanearComparacion({ b: { fuente: { dataset: null } } })).toBeNull();
    expect(sanearComparacion({ b: { fuente: { dataset: 7 } } })).toBeNull();
  });

  it("una comparación por fuente viaja en el escenario (sin subir el schema)", () => {
    const s = makeStore();
    s.get().setComparacion(nuevaComparacion({ fuente: { dataset: "ine" } }));
    const snap = s.get().capturarWorkspace();
    s.get().setComparacion(null);
    s.get().aplicarWorkspace(snap);
    expect(s.get().comparacion).toEqual({ eje: "fuente", b: { fuente: { dataset: "ine" } }, modo: "lado_a_lado" });
  });
});

// ── El año del mapa histórico en el escenario ─────────────────────────────────

describe("workspaceSlice: la lente viaja en el escenario, validada", () => {
  it("roundtrip: el mapa político se guarda y se restaura", () => {
    const s = makeStore();
    s.set({ lens: { kind: "politico" } });
    const snap = s.get().capturarWorkspace();
    expect(snap.schema).toBe(SCHEMA_WORKSPACE);
    s.set({ lens: { kind: "ganador" } });
    s.get().aplicarWorkspace(snap);
    expect(s.get().lens).toEqual({ kind: "politico" });
  });

  it("una lente que este build no conoce no pisa la de la vista", () => {
    const s = makeStore();
    // La de participación pinta el resultado electoral: va con él.
    s.set({
      dato: { metrica: { kind: "resultado" }, variante: null, dimensiones: null, periodo: null, dataset: null, vintage: { modo: "vigente" } },
      lens: { kind: "participacion" },
    });
    const snap = s.get().capturarWorkspace();
    for (const lens of [{ kind: "inventada" }, { kind: "podio", rank: 9 }, { kind: "query" }, "ganador", null]) {
      s.get().aplicarWorkspace({ ...snap, vista: { ...snap.vista, lens } } as never);
      expect(s.get().lens).toEqual({ kind: "participacion" });
    }
  });

  it("sanearLente devuelve solo los campos de la lente", () => {
    expect(sanearLente({ kind: "politico", basura: 1 })).toEqual({ kind: "politico" });
    expect(sanearLente({ kind: "gobierno" })).toEqual({ kind: "gobierno" });
    expect(sanearLente({ kind: "podio", rank: 2 })).toEqual({ kind: "podio", rank: 2 });
    expect(sanearLente({ kind: "query", queryId: "q1" })).toEqual({ kind: "query", queryId: "q1" });
    expect(sanearLente(undefined)).toBeNull();
  });
});

describe("workspaceSlice: el año del mapa viaja en el escenario", () => {
  it("roundtrip: se guarda el año y se restaura", () => {
    const s = makeStore();
    s.get().setFuenteFronteras(FUENTE_FRONTERAS_HIST);
    s.set({ asOf: "1700" });

    const snap = s.get().capturarWorkspace();
    expect(snap.schema).toBe(SCHEMA_WORKSPACE);
    expect(snap.vista?.asOf).toBe("1700");

    s.set({ asOf: null });
    s.get().aplicarWorkspace(snap);
    expect(s.get().asOf).toBe("1700");
  });

  it("un escenario sin año vuelve al mapa de hoy", () => {
    const s = makeStore();
    s.set({ asOf: "1700" });

    // Guardado antes de que hubiera mapa histórico: no dice nada del año, así que no
    // puede heredar el que hubiera en pantalla — enseñaría las fronteras de 1700 bajo
    // un escenario que se hizo sobre el mundo actual.
    s.get().aplicarWorkspace({ schema: SCHEMA_WORKSPACE, vista: { nivel: "pais" } });
    expect(s.get().asOf).toBeNull();
  });

  it("un año corrupto en el payload no envenena el store", () => {
    const s = makeStore();
    s.get().aplicarWorkspace({
      schema: SCHEMA_WORKSPACE,
      vista: { nivel: "pais", asOf: "el año pasado" as unknown as string },
    });
    expect(s.get().asOf).toBeNull();
  });
});

describe("viewSlice: elegir la cartografía histórica y volver", () => {
  it("elegirla sin año pone uno por defecto (si no, el mapa saldría en blanco)", () => {
    const s = makeStore();
    expect(s.get().asOf).toBeNull();
    s.get().setFuenteFronteras(FUENTE_FRONTERAS_HIST);
    expect(s.get().asOf).toBe(String(ANIO_DEFECTO_CON_FECHA));
  });

  it("elegirla con un año ya puesto RESPETA el año", () => {
    const s = makeStore();
    s.set({ asOf: "1700" });
    s.get().setFuenteFronteras(FUENTE_FRONTERAS_HIST);
    expect(s.get().asOf).toBe("1700");
  });

  it("volver a una fuente moderna CONSERVA el año: es pregunta, no mueble", () => {
    // Quien está en 1700 y cambia a CGAZ para comparar quiere volver a 1700 sin
    // reescribirlo.
    const s = makeStore();
    s.get().setFuenteFronteras(FUENTE_FRONTERAS_HIST);
    s.set({ asOf: "1700" });
    s.get().setFuenteFronteras("geoboundaries_cgaz");
    expect(s.get().asOf).toBe("1700");
  });

  it("un año inválido se descarta en vez de guardarse", () => {
    // El año del mapa lo escribe solo el slice del tiempo; el STORE lo sanea al aplicar un escenario
    // (y la cinta, `setTiempo`, con el mismo `sanearAsOf`).
    const s = makeStore();
    s.set({ asOf: "1700" });
    s.get().aplicarWorkspace({ schema: SCHEMA_WORKSPACE, vista: { nivel: "pais", asOf: "ayer" } });
    expect(s.get().asOf).toBeNull();
    s.set({ asOf: "1700" });
    s.get().aplicarWorkspace({ schema: SCHEMA_WORKSPACE, vista: { nivel: "pais", asOf: "0" } });
    expect(s.get().asOf).toBeNull();
    // Con una fuente histórica no hay «hoy»: el año por defecto de la cartografía.
    s.get().aplicarWorkspace({
      schema: SCHEMA_WORKSPACE,
      vista: { nivel: "pais", fuenteFronteras: FUENTE_FRONTERAS_HIST, asOf: "ayer" },
    });
    expect(s.get().asOf).toBe(String(ANIO_DEFECTO_CON_FECHA));
  });
});

describe("workspaceSlice: los códigos retirados del PIB se traducen al cargar", () => {
  it("un dato con `pib_ppp` (código retirado) se aplica como `pib` + expresión", () => {
    // La identidad de un indicador es su código pelado y viaja en escenarios
    // guardados. Fusionar sin traducir los dejaría apuntando a la nada.
    const s = makeStore();
    s.get().aplicarWorkspace({
      schema: SCHEMA_WORKSPACE,
      vista: {
        dato: {
          metrica: { kind: "indicador", codigo: "pib_ppp" },
          variante: null,
          periodo: "2019",
          dataset: null,
          vintage: { modo: "vigente" },
        },
      },
    } as never);
    const d = s.get().dato;
    expect(d.metrica).toEqual({ kind: "indicador", codigo: "pib" });
    expect(d.dimensiones).toEqual({
      normalizacion: "total",
      conversion: "ppa",
      precios: "corrientes",
      moneda: "int$",
    });
    expect(d.periodo).toBe("2019");
  });

  it("un código vivo no se toca, y una expresión explícita manda sobre el alias", () => {
    const s = makeStore();
    s.get().aplicarWorkspace({
      schema: SCHEMA_WORKSPACE,
      vista: {
        dato: {
          metrica: { kind: "indicador", codigo: "pib" },
          variante: null,
          dimensiones: { normalizacion: "per_capita" },
          periodo: null,
          dataset: null,
          vintage: { modo: "vigente" },
        },
      },
    } as never);
    expect(s.get().dato.metrica).toEqual({ kind: "indicador", codigo: "pib" });
    expect(s.get().dato.dimensiones).toEqual({ normalizacion: "per_capita" });
  });
});

describe("workspaceSlice: el mapa por asentamientos viaja en el escenario", () => {
  it("roundtrip: representación y fronteras se guardan y se restauran", () => {
    const s = makeStore();
    s.set({ representacion: "puntos", fronterasVisibles: false });
    const snap = s.get().capturarWorkspace();
    expect(snap.schema).toBe(SCHEMA_WORKSPACE);
    expect(snap.vista?.representacion).toBe("puntos");
    expect(snap.vista?.fronterasVisibles).toBe(false);
    s.set({ representacion: "areas", fronterasVisibles: true });
    s.get().aplicarWorkspace(snap);
    expect(s.get().representacion).toBe("puntos");
    expect(s.get().fronterasVisibles).toBe(false);
  });

  it("un escenario sin representación se abre por áreas aunque haya puntos en pantalla", () => {
    const s = makeStore();
    s.set({ representacion: "puntos", fronterasVisibles: false });
    s.get().aplicarWorkspace({ schema: SCHEMA_WORKSPACE, vista: { nivel: "provincia" } });
    expect(s.get().representacion).toBe("areas");
    expect(s.get().fronterasVisibles).toBe(true);
  });

  it("una representación que este build no conoce cae en áreas", () => {
    const s = makeStore();
    s.get().aplicarWorkspace({ schema: SCHEMA_WORKSPACE, vista: { representacion: "hexagonos" } } as never);
    expect(s.get().representacion).toBe("areas");
    s.get().setRepresentacion("teselas" as never);
    expect(s.get().representacion).toBe("areas");
  });
});

describe("workspaceSlice: varias fuentes para el dato", () => {
  const dato = {
    metrica: { kind: "indicador" as const, codigo: "poblacion" },
    variante: null, dimensiones: null, periodo: "2021",
    dataset: "eurostat", vintage: { modo: "vigente" as const },
  };

  it("un dato sin `fuentesExtra` se lee exactamente igual (una sola fuente)", () => {
    const s = makeStore();
    s.get().aplicarWorkspace({ schema: SCHEMA_WORKSPACE, vista: { nivel: "provincia", dato } });
    expect(s.get().dato).toEqual(dato);
    expect(s.get().dato).not.toHaveProperty("fuentesExtra");
  });

  it("las extras van y vuelven en el escenario", () => {
    const s = makeStore();
    s.get().aplicarWorkspace({
      schema: SCHEMA_WORKSPACE,
      vista: { nivel: "provincia", dato: { ...dato, fuentesExtra: [{ dataset: "ine" }] } },
    });
    const snap = s.get().capturarWorkspace();
    expect(snap.schema).toBe(SCHEMA_WORKSPACE);
    expect(snap.vista?.dato?.fuentesExtra).toEqual([{ dataset: "ine" }]);
  });

  it("unas extras basura se sanean al aplicar", () => {
    const s = makeStore();
    s.get().aplicarWorkspace({
      schema: SCHEMA_WORKSPACE,
      vista: {
        nivel: "provincia",
        dato: { ...dato, fuentesExtra: [{ dataset: "eurostat" }, 7, { sourceId: "" }, { dataset: "ine" }] as never },
      },
    });
    expect(s.get().dato.fuentesExtra).toEqual([{ dataset: "ine" }]);
  });
});

// ── Generalización, fase 2, E19 y fase 3, C2a: el schema 21, y el 20 leído como 21 (y desde P8a2, el 22: los dos se traducen) ───────

describe("workspaceSlice: un schema que no es el 22, el 21 ni el 20 se rechaza", () => {
  afterEach(() => {
    useToastStore.getState().limpiarAvisos();
    document.documentElement.lang = "";
  });

  /** Un store con algo en pantalla que un payload aplicado cambiaría. */
  function conAlgo() {
    const s = makeStore();
    s.set({ eleccionId: "e-2023", nivel: "ccaa", fuenteFronteras: "natural_earth" });
    const id = s.get().createVersion("Mía");
    s.get().crearFusion({ nivel: "provincia", codigos: ["08", "17"] });
    useToastStore.getState().limpiarAvisos();
    return { s, id };
  }

  it.each([1, 4, 17, 19, 23, "20", "21", "22", undefined, null])("schema %s: no toca nada y lo dice con un aviso", (schema) => {
    const { s, id } = conAlgo();
    const payload = {
      schema,
      vista: { eleccionId: "otra", nivel: "pais", fuenteFronteras: null },
      simulaciones: [],
      fusiones: [],
    };
    expect(esWorkspaceVigente(payload)).toBe(false);
    expect(s.get().aplicarWorkspace(payload as unknown as WorkspacePayload)).toBe(false);
    const st = s.get();
    expect([st.eleccionId, st.nivel, st.fuenteFronteras]).toEqual(["e-2023", "ccaa", "natural_earth"]);
    expect(st.simVersions.map((v) => v.id)).toEqual([id]);
    expect(st.fusiones).toHaveLength(1);
    const avisos = useToastStore.getState().avisos;
    expect(avisos).toHaveLength(1);
    expect(avisos[0]).toMatchObject({ tono: "error" });
    expect(avisos[0].mensaje).toContain("escenario de una versión anterior");
  });

  it("lo que no es un objeto también se rechaza", () => {
    const { s } = conAlgo();
    for (const p of [null, undefined, "x", 20]) {
      expect(s.get().aplicarWorkspace(p as unknown as WorkspacePayload)).toBe(false);
    }
    expect(s.get().nivel).toBe("ccaa");
  });

  it("una vista guardada de un schema anterior tampoco se aplica", () => {
    const { s } = conAlgo();
    const vieja = { schema: 19, vistaGuardada: { id: "x", nombre: "Vieja", nivel: "pais" } };
    expect(s.get().aplicarWorkspace(vieja as unknown as WorkspacePayload)).toBe(false);
    expect(s.get().nivel).toBe("ccaa");
  });

  it("repetir el rechazo no apila avisos, y en inglés se dice en inglés", () => {
    const { s } = conAlgo();
    document.documentElement.lang = "en";
    s.get().aplicarWorkspace({ schema: 19 } as unknown as WorkspacePayload);
    s.get().aplicarWorkspace({ schema: 18 } as unknown as WorkspacePayload);
    const avisos = useToastStore.getState().avisos;
    expect(avisos).toHaveLength(1);
    expect(avisos[0].mensaje).toContain("scenario from an earlier version");
  });

  it("el schema 22 se aplica, devuelve true y no avisa", () => {
    const { s } = conAlgo();
    expect(SCHEMA_WORKSPACE).toBe(22);
    expect(s.get().aplicarWorkspace({ schema: SCHEMA_WORKSPACE, vista: { nivel: "pais" } })).toBe(true);
    expect(s.get().nivel).toBe("pais");
    expect(useToastStore.getState().avisos).toEqual([]);
  });
});

describe("workspaceSlice: el schema 20 se lee como 21 (fase 3, C2a)", () => {
  afterEach(() => useToastStore.getState().limpiarAvisos());

  /** Un análisis no trivial capturado: vista con ámbito, grupos, fusiones, reasignaciones y simulaciones. */
  function capturado(): WorkspacePayload {
    const s = makeStore();
    s.set({
      eleccionId: "e-2023",
      nivel: "municipio",
      drillPath: [{ nivel: "pais", codigo: "ESP" }, { nivel: "ccaa", codigo: "09" }],
      expandidas: ["08"],
      fuenteFronteras: "natural_earth",
    });
    s.get().createGroup("Litoral");
    s.get().toggleInActiveGroup("08");
    s.get().crearFusion({ nivel: "provincia", codigos: ["08", "17"] });
    const id = s.get().createVersion("Hipótesis");
    s.get().setActiveVersion(id);
    s.get().createClasificacion("Mis bloques");
    return JSON.parse(JSON.stringify(s.get().capturarWorkspace())) as WorkspacePayload;
  }

  it("lo guardado con la 20 abre igual que lo mismo con la 21, sin aviso, y se vuelve a guardar con la actual", () => {
    // Lo capturado hoy (22) en la forma de la 21: sin la medida del resultado (P8a2), que la 21 no tenía.
    const p22 = capturado();
    expect(p22.schema).toBe(22);
    const vista21 = { ...p22.vista! };
    delete vista21.resultado;
    const p21 = { ...p22, schema: 21, vista: vista21 } as WorkspacePayload;
    const p20 = { ...p21, schema: 20 } as WorkspacePayload;
    expect(esWorkspaceVigente(p20)).toBe(true);

    const con21 = makeStore();
    const con20 = makeStore();
    expect(con21.get().aplicarWorkspace(p21)).toBe(true);
    expect(con20.get().aplicarWorkspace(p20)).toBe(true);
    expect(useToastStore.getState().avisos).toEqual([]);

    // Mismo estado aplicado: lo que se vuelve a capturar es idéntico, y ya con la actual.
    const de20 = con20.get().capturarWorkspace();
    expect(de20).toEqual(con21.get().capturarWorkspace());
    expect(de20.schema).toBe(SCHEMA_WORKSPACE);
    expect(de20.vista).toMatchObject({ nivel: "municipio", drillPath: p21.vista!.drillPath });
    expect(de20.fusiones).toHaveLength(1);
    expect(de20.simulaciones).toHaveLength(1);
  });

  it("una vista guardada con la 20 también vale (la abre `resolverVista`, ver su test)", () => {
    const de20 = { schema: 20, vistaGuardada: { id: "x", nombre: "De la fase 2", nivel: "provincia" } };
    expect(esWorkspaceVigente(de20)).toBe(true);
  });
});

describe("workspaceSlice: el nivel es una clave de dato (fase 3, C2a)", () => {
  it("se aplica cualquier clave con forma de nivel, también una que este build no nombra", () => {
    for (const nivel of ["provincia", "adm3", "circunscripcion", "1", "-2", "comarca"]) {
      const s = makeStore();
      expect(s.get().aplicarWorkspace({ schema: SCHEMA_WORKSPACE, vista: { nivel } })).toBe(true);
      expect(s.get().nivel, nivel).toBe(nivel);
    }
  });

  it("lo que no tiene forma de clave de nivel no se aplica: se queda el que había", () => {
    for (const nivel of ["", "Provincia", "pais:ESP", "1.5", 3, null]) {
      const s = makeStore();
      s.set({ nivel: "ccaa" });
      s.get().aplicarWorkspace({ schema: SCHEMA_WORKSPACE, vista: { nivel } } as unknown as WorkspacePayload);
      expect(s.get().nivel, String(nivel)).toBe("ccaa");
    }
  });

  it("el nivel aplicado queda por confirmar contra la jerarquía: si no existe, el de aterrizaje o el que diga quien aplica", () => {
    const s = makeStore();
    s.get().aplicarWorkspace({ schema: SCHEMA_WORKSPACE, vista: { nivel: "comarca" } });
    expect(s.get().nivelPorConfirmar).toEqual({ nivel: "comarca", siNoExiste: "pais" });
    s.get().aplicarWorkspace({ schema: SCHEMA_WORKSPACE, vista: { nivel: "comarca" } }, { nivelSiNoExiste: "provincia" });
    expect(s.get().nivelPorConfirmar).toEqual({ nivel: "comarca", siNoExiste: "provincia" });
    // Lo que no cambia de nivel no deja nada nuevo por confirmar.
    s.set({ nivelPorConfirmar: null });
    s.get().aplicarWorkspace({ schema: SCHEMA_WORKSPACE, vista: { eleccionId: "otra" } });
    expect(s.get().nivelPorConfirmar).toBeNull();
  });
});
