import { describe, it, expect } from "vitest";
import { esAlias, resolverAlias } from "@/lib/core/metaDato";
import { buildHierarchy } from "@/lib/core/hierarchy";
import { useAppStore } from "@/lib/store";
import { selectAmbitosDefecto, selectAncestor } from "@/lib/store/selectors";
import type { QueryMetric, WorkspacePayload } from "@/lib/store/types";
import { DATO_INICIAL } from "@/lib/core/datoActivo";
import { sanearDato } from "@/lib/store/workspaceSchema";
import { SCHEMA_WORKSPACE } from "@/lib/store/workspaceSlice";
import { metricaATexto, paramsAVista, textoAMetrica, vistaAParams, type EstadoVista } from "@/lib/vista/urlVista";

/**
 * Lo que llega de fuera —una URL escrita a mano, el payload de un escenario de otro
 * build, el `localStorage`— no puede dejar en el store algo que este build no sabe
 * leer. Cada caso de aquí reventaba o perdía estado antes de validarse.
 */

describe("métricas que este build no sabe medir", () => {
  it("un `kind` desconocido no llega al dato", () => {
    const d = sanearDato({ metrica: { kind: "foo_del_futuro" }, periodo: "2024" });
    expect(d).not.toBeNull();
    expect(d?.metrica).toBeNull();
    // Tampoco los nombres que un objeto hereda de su prototipo.
    expect(sanearDato({ metrica: { kind: "constructor" } })?.metrica).toBeNull();
  });

  it("un `kind` conocido sin sus campos tampoco", () => {
    expect(sanearDato({ metrica: { kind: "pct_votos" } })?.metrica).toBeNull();
    expect(sanearDato({ metrica: { kind: "grupo_pct", siglas: "PSOE" } })?.metrica).toBeNull();
    expect(sanearDato({ metrica: { kind: "indicador" } })?.metrica).toBeNull();
    expect(sanearDato({ metrica: { kind: "flip_vs" } })?.metrica).toBeNull();
  });

  it("las métricas bien formadas pasan intactas", () => {
    const casos: QueryMetric[] = [
      { kind: "censo" },
      { kind: "pct_votos", sigla: "PSOE" },
      { kind: "grupo_escanos", siglas: [] },
      { kind: "ganador_bloque", grupos: [] },
      { kind: "delta_pct_votos", sigla: "PP", periodo: "generales-2019" },
      { kind: "indicador", codigo: "poblacion" },
    ];
    for (const metrica of casos) expect(sanearDato({ metrica })?.metrica).toEqual(metrica);
  });

  it("un escenario con una métrica desconocida abre en el escenario electoral", () => {
    const s = useAppStore.getState();
    s.setDato({ metrica: { kind: "censo" } });
    s.aplicarWorkspace({
      schema: SCHEMA_WORKSPACE,
      vista: { dato: { ...DATO_INICIAL, metrica: { kind: "foo_del_futuro" } } },
    } as unknown as WorkspacePayload);
    expect(useAppStore.getState().dato.metrica).toBeNull();
  });
});

describe("alias de indicadores · las claves del prototipo no son alias", () => {
  it.each(["constructor", "toString", "__proto__", "hasOwnProperty"])("%s", (codigo) => {
    expect(esAlias(codigo)).toBe(false);
    expect(resolverAlias(codigo)).toEqual({ codigo, dimensiones: null });
    expect(textoAMetrica(`ind:${codigo}`)).toEqual({ kind: "indicador", codigo });
    expect(sanearDato({ metrica: { kind: "indicador", codigo } })?.metrica).toEqual({
      kind: "indicador",
      codigo,
    });
  });
});

describe("urlVista · un grupo sin siglas va y vuelve", () => {
  const BASE: EstadoVista = {
    eleccionId: "x",
    nivel: "provincia",
    lens: { kind: "ganador" },
    dato: DATO_INICIAL,
    autocompletar: true,
    drillPath: [],
    expandidas: [],
    colapsadas: [],
    modoLibre: false,
    fuenteFronteras: null,
    asOf: null,
    comparacion: null,
    selectedCodigo: null,
    representacion: "areas",
    fronterasVisibles: true,
  };

  it.each(["coalicion_pct", "grupo_votos", "grupo_pct", "grupo_escanos"] as const)("%s", (kind) => {
    const metrica: QueryMetric = { kind, siglas: [] };
    expect(textoAMetrica(metricaATexto(metrica)!)).toEqual(metrica);
    const leida = paramsAVista(vistaAParams({ ...BASE, dato: { ...DATO_INICIAL, metrica } }));
    expect(leida.vista.dato?.metrica).toEqual(metrica);
  });

  it("sin el separador sigue sin ser una métrica", () => {
    expect(textoAMetrica("grupo_pct")).toBeUndefined();
  });
});

describe("aplicarWorkspace · un camino de drill mal formado se descarta entero", () => {
  const aplicar = (drillPath: unknown) =>
    useAppStore.getState().aplicarWorkspace({
      schema: SCHEMA_WORKSPACE,
      vista: { drillPath },
    } as unknown as WorkspacePayload);

  it.each([
    ["un paso nulo", [null]],
    ["un paso sin nivel", [{ codigo: "09" }]],
    ["un paso sin código", [{ nivel: "ccaa" }]],
    ["un paso bueno y otro roto", [{ nivel: "ccaa", codigo: "09" }, { nivel: 3, codigo: "08" }]],
  ])("%s", (_nombre, camino) => {
    aplicar(camino);
    const s = useAppStore.getState();
    expect(s.drillPath).toEqual([]);
    expect(() => selectAncestor(s, "provincia")).not.toThrow();
    expect(() => selectAmbitosDefecto(s, buildHierarchy(undefined))).not.toThrow();
  });

  it("un camino bien formado se conserva", () => {
    const camino = [
      { nivel: "ccaa", codigo: "09" },
      { nivel: "provincia", codigo: "08" },
    ];
    aplicar(camino);
    expect(useAppStore.getState().drillPath).toEqual(camino);
  });
});
