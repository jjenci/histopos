// Aplicar una vista en el store (tarea 15): la pregunta se sustituye, el análisis se
// conserva, y el resultado es determinista.

import { beforeEach, describe, expect, it } from "vitest";
import { useAppStore } from "@/lib/store";
import { cursorEnAnio } from "@/lib/store/tiempo";
import { SCHEMA_WORKSPACE } from "@/lib/store/workspaceSlice";
import { vistaSistema, vistasSistema } from "@/lib/core/vistasSistema";
import { itemsDePreset } from "@/lib/core/inspectorFields";
import { paqueteDeEstado, sanearVista, type VistaPaquete } from "@/lib/core/vistas";
import { estadoVistaDe } from "@/lib/vista/useVistaUrl";
import { confirmarNivel, firmaPreguntaDe, vistaAParams } from "@/lib/vista/urlVista";
import { CLAVES_CARGADAS } from "./_nivelesCargados";
import type { AppState } from "@/lib/store/types";
import { DATO_INICIAL } from "@/lib/core/datoActivo";
import { medidaResultado, parcheResultado } from "@/lib/dominios/electoral/resultado";

/** La vuelta y el tier del resultado que se mira, como los escribe el slice (en la medida, fase 5, P8a2). */
const res = (vuelta: 1 | 2, tier: 1 | 2 = 1) => parcheResultado(medidaResultado({ vuelta, tier }));

const s = () => useAppStore.getState();

/** Lo que una vista fija de la pregunta y los muebles, para compararlo entre estados. */
function proyeccion(st: AppState) {
  return {
    url: vistaAParams(estadoVistaDe({ ...st, selectedCodigo: null })).toString(),
    dato: st.dato,
    nivel: st.nivel,
    lens: st.lens,
    drillPath: st.drillPath,
    preset: [st.inspectorPresetId, st.inspectorPresetManual],
    items: st.inspectorItems,
    panel: st.wbPanelTab,
    anioEje: st.anioEje,
    asOf: st.asOf,
    fuenteFronteras: st.fuenteFronteras,
    representacion: st.representacion,
    comparacion: st.comparacion,
    vuelta: st.vuelta,
    tier: st.tier,
  };
}

beforeEach(() => {
  useAppStore.setState({
    dato: DATO_INICIAL, datosSeleccion: [], datoEnMapa: null,
    eleccionId: "generales-2023-07-23", nivel: "provincia", drillPath: [], lens: { kind: "ganador" },
    asOf: null, fuenteFronteras: null, representacion: "areas", comparacion: null, ...cursorEnAnio(null),
    expandidas: [], colapsadas: [], modoLibre: false,
    selectionGroups: [], activeGroupId: null, fusiones: [], reasignaciones: [], virtuales: [],
    savedQueries: [], activeQueryId: null, simVersions: [], activeVersionId: "real", activeGlobalVersionId: null,
    inspectorPresetId: "elecciones", inspectorPresetManual: false, inspectorItems: itemsDePreset("elecciones"),
    wbPanelTab: "inspector", wbVista: "dividida",
    vistaActiva: null, vistaAnterior: null, avisosVista: [],
  });
});

describe("aplicarVista", () => {
  it("Política deja el mapa político por países, sin año, con el Inspector de la vista", () => {
    s().aplicarVista(vistaSistema("politica")!);
    expect(s()).toMatchObject({
      nivel: "pais", lens: { kind: "politico" }, drillPath: [], asOf: null, ...cursorEnAnio(null),
      inspectorPresetId: "politica", inspectorPresetManual: true, wbPanelTab: "inspector",
    });
    expect(s().dato).toEqual(DATO_INICIAL);
    expect(s().inspectorItems).toEqual(itemsDePreset("politica"));
    expect(s().vistaActiva).toMatchObject({ origen: "defecto", id: "politica", nombre: "Política" });
  });

  it("una vista con indicador lo pone en el mapa (y lo encaja en la selección de datos)", () => {
    s().aplicarVista(vistaSistema("militar")!);
    expect(s().dato.metrica).toEqual({ kind: "indicador", codigo: "gasto_militar_est" });
    expect(s().datoEnMapa).not.toBeNull();
    expect(s().datosSeleccion[s().datoEnMapa!]?.metrica).toEqual({ kind: "indicador", codigo: "gasto_militar_est" });
  });

  it("es determinista: aplicarla desde estados distintos deja la misma proyección", () => {
    for (const v of vistasSistema()) {
      useAppStore.setState({ nivel: "municipio", drillPath: [{ nivel: "provincia", codigo: "08" }], lens: { kind: "participacion" }, asOf: "1700", representacion: "puntos", wbPanelTab: "tabla", ...cursorEnAnio(2015) });
      s().aplicarVista(v);
      const desdeA = proyeccion(s());
      useAppStore.setState({ nivel: "ccaa", drillPath: [], lens: { kind: "ganador" }, asOf: null, representacion: "areas", wbPanelTab: "json", ...cursorEnAnio(null), comparacion: { eje: "tiempo", b: { periodo: "2010" }, modo: "delta" } as never });
      s().aplicarVista(v);
      expect(proyeccion(s()), v.id).toEqual(desdeA);
    }
  });

  it("aplicar dos veces seguidas es lo mismo que aplicar una", () => {
    const v = vistaSistema("economica")!;
    s().aplicarVista(v);
    const una = proyeccion(s());
    s().aplicarVista(v);
    expect(proyeccion(s())).toEqual(una);
  });

  it("conserva el análisis: grupos, consultas, simulaciones, fusiones y reasignaciones", () => {
    s().createGroup("Litoral");
    s().toggleInActiveGroup("08");
    const q = s().createQuery({ label: "PP > 30%" });
    const sim = s().createVersion("Hipótesis A");
    const fusion = { id: "f1", label: "Fusión", codigos: ["08", "17"], color: "#abc" } as never;
    useAppStore.setState({ fusiones: [fusion] });
    const rid = s().crearReasignacion({ hijo: { nivel: "provincia", codigo: "09" }, padre: { nivel: "ccaa", codigo: "17" }, desde: 2015, hasta: null });
    const antes = {
      grupos: s().selectionGroups, queries: s().savedQueries, sims: s().simVersions,
      fusiones: s().fusiones, reasig: s().reasignaciones, virtuales: s().virtuales,
    };
    expect(q && sim && rid).toBeTruthy();

    s().aplicarVista(vistaSistema("demografia")!);

    expect(s().selectionGroups).toEqual(antes.grupos);
    expect(s().savedQueries).toEqual(antes.queries);
    expect(s().simVersions).toEqual(antes.sims);
    expect(s().fusiones).toEqual(antes.fusiones);
    expect(s().reasignaciones).toEqual(antes.reasig);
    expect(s().virtuales).toEqual(antes.virtuales);
  });

  it("el preset del Inspector queda fijado a mano: cambiar de dominio no lo mueve", () => {
    s().aplicarVista(vistaSistema("politica")!);
    useAppStore.setState({ dato: { ...DATO_INICIAL, metrica: { kind: "indicador", codigo: "poblacion" } } });
    expect(s().inspectorPresetId).toBe("politica");
    expect(s().inspectorPresetManual).toBe(true);
  });

  it("una vista con lista propia de campos la pone tal cual", () => {
    const propia = sanearVista({
      id: "x", nombre: "Mía", inspector: { items: [{ tipo: "relacion", relacion: "gobierno" }, { tipo: "hueco", id: "religion" }] },
    })!;
    s().aplicarVista(propia, { origen: "guardada" });
    expect(s().inspectorItems).toEqual([{ tipo: "relacion", relacion: "gobierno" }, { tipo: "hueco", id: "religion" }]);
    expect(s().inspectorPresetManual).toBe(true);
    expect(s().vistaActiva?.origen).toBe("guardada");
  });

  it("saca de «solo mapa» para que se vea el Inspector, y respeta una disposición propia de la vista", () => {
    useAppStore.setState({ wbVista: "mapa" });
    s().aplicarVista(vistaSistema("politica")!);
    expect(s().wbVista).toBe("dividida");
    s().aplicarVista({ ...vistaSistema("politica")!, wbVista: "datos", panel: "tabla" });
    expect([s().wbVista, s().wbPanelTab]).toEqual(["datos", "tabla"]);
  });

  it("el año de la cinta vuelve al actual", () => {
    useAppStore.setState({ ...cursorEnAnio(1990) });
    s().aplicarVista(vistaSistema("general")!);
    expect(s().anioEje).toBeNull();
  });

  it("una vista con un nivel que la jerarquía no conoce abre por el de aterrizaje; con uno que conoce, intacta", () => {
    // `sanearVista` solo mira la forma: «planeta» la tiene. La jerarquía cargada la confirma
    // (`ConfirmarNivel` aplica `confirmarNivel`) y la deja como la saneaba antes de la fase 3.
    const inventada = { ...vistaSistema("general")!, nivel: "planeta" };
    s().aplicarVista(inventada);
    expect(s().nivelPorConfirmar).toEqual({ nivel: "planeta", siNoExiste: "pais" });
    useAppStore.setState(confirmarNivel(s(), CLAVES_CARGADAS));
    expect([s().nivel, s().nivelPorConfirmar]).toEqual(["pais", null]);

    s().aplicarVista({ ...vistaSistema("general")!, nivel: "ccaa" });
    useAppStore.setState(confirmarNivel(s(), CLAVES_CARGADAS));
    expect([s().nivel, s().nivelPorConfirmar]).toEqual(["ccaa", null]);
  });

  it("una vista rota, saneada, se aplica sin reventar", () => {
    const rota = sanearVista({ lens: { kind: "x" }, nivel: "planeta tierra", inspector: { presetId: "no-existe" }, panel: "x" })!;
    s().aplicarVista(rota);
    expect(s()).toMatchObject({ nivel: "pais", lens: { kind: "politico" }, inspectorPresetId: "general", wbPanelTab: "inspector" });
  });
});

describe("aplicarVista: vuelta y muebles del mapa", () => {
  it("una vista guardada en la 2.ª vuelta se reabre en la 2.ª vuelta", () => {
    useAppStore.setState({ eleccionId: "fr-presidentielle-2022", nivel: "circunscripcion", ...res(2, 1),
      fronterasVisibles: false, autocompletar: false });
    const paquete = sanearVista(JSON.parse(JSON.stringify(paqueteDeEstado(s(), { id: "x", nombre: "FR 2v" }))))!;
    useAppStore.setState({ ...res(1), fronterasVisibles: true, autocompletar: true });
    s().aplicarVista(paquete, { origen: "guardada" });
    expect(s()).toMatchObject({ eleccionId: "fr-presidentielle-2022", vuelta: 2, fronterasVisibles: false, autocompletar: false });
  });
});

describe("vistaActiva y «modificada»", () => {
  it("recuerda la pregunta al aplicar; cambiarla la hace «modificada»", () => {
    s().aplicarVista(vistaSistema("politica")!);
    const v = s().vistaActiva!;
    expect(v.firma).toBe(firmaPreguntaDe(s()));
    expect(firmaPreguntaDe(s())).toBe(v.firma);
    useAppStore.setState({ nivel: "ccaa" });
    expect(firmaPreguntaDe(s())).not.toBe(v.firma);
  });

  it("mover la selección o el panel NO la modifica: no son la pregunta", () => {
    s().aplicarVista(vistaSistema("politica")!);
    const firma = s().vistaActiva!.firma;
    useAppStore.setState({ selectedCodigo: "ESP", wbPanelTab: "tabla", hoveredCodigo: "FRA" });
    expect(firmaPreguntaDe(s())).toBe(firma);
  });
});

describe("deshacerVista", () => {
  it("devuelve la pregunta y los muebles de antes, y apaga el Deshacer", () => {
    useAppStore.setState({
      // El resultado electoral con la lente de la participación (una lente que lo pinta).
      dato: { ...useAppStore.getState().dato, metrica: { kind: "resultado" } },
      nivel: "municipio", drillPath: [{ nivel: "provincia", codigo: "08" }], lens: { kind: "participacion" }, ...cursorEnAnio(2015),
      wbPanelTab: "tabla", inspectorPresetId: "economia", inspectorPresetManual: true, inspectorItems: itemsDePreset("economia"),
    });
    const antes = proyeccion(s());
    s().aplicarVista(vistaSistema("militar")!);
    expect(proyeccion(s())).not.toEqual(antes);
    expect(s().vistaAnterior).not.toBeNull();

    s().deshacerVista();

    expect(proyeccion(s())).toEqual(antes);
    expect(s().vistaAnterior).toBeNull();
    expect(s().vistaActiva).toBeNull();
  });

  it("deshacer vuelve a la vista que había antes, no a ninguna", () => {
    s().aplicarVista(vistaSistema("militar")!);
    s().aplicarVista(vistaSistema("economica")!);
    s().deshacerVista();
    expect(s().vistaActiva?.id).toBe("militar");
    expect(s().dato.metrica).toEqual({ kind: "indicador", codigo: "gasto_militar_est" });
  });

  it("sin nada que deshacer no hace nada; descartar el aviso quita la posibilidad", () => {
    s().deshacerVista();
    s().aplicarVista(vistaSistema("otros")!);
    s().descartarAvisoVista();
    const antes = proyeccion(s());
    s().deshacerVista();
    expect(proyeccion(s())).toEqual(antes);
  });

  it("también conserva las fusiones", () => {
    const fusion = { id: "f1", label: "F", codigos: ["08", "17"], color: "#abc" } as never;
    useAppStore.setState({ fusiones: [fusion] });
    s().aplicarVista(vistaSistema("general")!);
    expect(s().fusiones).toEqual([fusion]);
    s().deshacerVista();
    expect(s().fusiones).toEqual([fusion]);
  });
});

describe("reaplicar (la reconciliación con el catálogo)", () => {
  it("no pisa el «antes» del primer aplicar ni el Inspector del usuario", () => {
    useAppStore.setState({ nivel: "ccaa" });
    s().aplicarVista(vistaSistema("militar")!);
    s().removeInspectorItem(0);
    const items = s().inspectorItems;
    s().aplicarVista({ ...vistaSistema("militar")!, dato: { ...DATO_INICIAL } }, { reaplicar: true, reconciliada: true, avisos: ["x"] });
    expect(s().inspectorItems).toEqual(items);
    expect(s().dato).toEqual(DATO_INICIAL);
    expect(s().avisosVista).toEqual(["x"]);
    expect(s().vistaActiva?.reconciliada).toBe(true);
    s().deshacerVista();
    expect(s().nivel).toBe("ccaa");
  });
});

describe("workspace schema 17", () => {
  it("una vista guardada sola se aplica como vista y no vacía las fusiones", () => {
    const fusion = { id: "f1", label: "F", codigos: ["08", "17"], color: "#abc" } as never;
    useAppStore.setState({ fusiones: [fusion] });
    s().aplicarWorkspace({ schema: SCHEMA_WORKSPACE, vistaGuardada: vistaSistema("economica") as VistaPaquete });
    expect(s().fusiones).toEqual([fusion]);
    expect(s().nivel).toBe("pais");
    expect(s().vistaActiva).toMatchObject({ origen: "guardada", id: "economica" });
    expect(s().inspectorPresetId).toBe("economica");
  });

  it("una vistaGuardada rota no se aplica", () => {
    const antes = proyeccion(s());
    s().aplicarWorkspace({ schema: SCHEMA_WORKSPACE, vistaGuardada: 7 as never });
    expect(proyeccion(s())).toEqual(antes);
  });

  it("un escenario de siempre (schema 17, con vista) sigue vaciando las fusiones", () => {
    useAppStore.setState({ fusiones: [{ id: "f1", label: "F", codigos: ["08", "17"], color: "#abc" } as never] });
    s().aplicarWorkspace({ schema: SCHEMA_WORKSPACE, vista: { nivel: "ccaa" } });
    expect(s().fusiones).toEqual([]);
  });

  it("capturar escribe el 17 y ningún campo de vista", () => {
    const snap = s().capturarWorkspace();
    expect(snap.schema).toBe(SCHEMA_WORKSPACE);
    expect(snap.vistaGuardada).toBeUndefined();
  });
});
