/**
 * Lo que el dominio electoral aporta al escenario del núcleo (E18): sus operaciones en
 * `ops.electoral`, la procedencia que dejan (antes en `core.test.ts` y `scenarioDiff.test.ts`),
 * lo que cambian (el diff y el resumen), su rótulo («Swing»), qué hereda una derivada y el alcance
 * `local` al cambiar de elección (ELL-17).
 */
import { describe, expect, it } from "vitest";
import { trasCambiarContexto, versionNueva, type VersionEscenario } from "@/lib/core/escenario";
import { catalogo, crearCatalogo, instalarCatalogo } from "@/lib/core/medida";
import { MEDIDAS_NUCLEO } from "@/lib/core/medidasNucleo";
import { construirLinaje, describirLinaje } from "@/lib/core/linaje";
import { origenDeTerritorio, origenEnCadena, rotuloDeOrigen } from "@/lib/core/origen";
import { REGISTRO } from "@/lib/dominios/registro";
import "@/lib/i18n/en/registro";
import { cambiosElectorales, escenarioElectoral, opsDe, opsEfectivas } from "../escenario";
import { DEFAULT_METHOD } from "../motor/apportion";
import { emptyEdits } from "../motor/edits";
import { hayEditGlobal, haySwing, territorioTieneEdit } from "../motor/ops";
import { versionDePrueba as mkVersion } from "./_version";

describe("procedencia de las operaciones electorales", () => {
  it("edición puntual de un territorio → edit solo en ese territorio", () => {
    const v = mkVersion({ edits: { ...emptyEdits(), votos: { "01": { PP: 1500 } } } });
    expect(origenDeTerritorio(v, "01")).toBe("edit");
    expect(origenDeTerritorio(v, "02")).toBe("real");
  });

  it("edición global (removed/fusiones) → edit en todos", () => {
    const v = mkVersion({ edits: { ...emptyEdits(), removed: ["VOX"] } });
    expect(origenDeTerritorio(v, "01")).toBe("edit");
    expect(origenDeTerritorio(v, "99")).toBe("edit");
  });

  it("solo la participación editada en un territorio → edit en ese territorio", () => {
    const v = mkVersion({ edits: { ...emptyEdits(), participacion: { "01": { censo: 5000 } } } });
    expect(origenDeTerritorio(v, "01")).toBe("edit");
    expect(origenDeTerritorio(v, "02")).toBe("real");
    // Una entrada vacía no es una edición.
    expect(origenDeTerritorio(mkVersion({ edits: { ...emptyEdits(), participacion: { "01": {} } } }), "01")).toBe("real");
  });

  it("solo swing → transformado (la operación general del dominio); el edit tiene prioridad", () => {
    const swingOnly = mkVersion({ deltas: { PP: 5 } });
    expect(origenDeTerritorio(swingOnly, "01")).toBe("transformado");
    const swingYEdit = mkVersion({ deltas: { PP: 5 }, edits: { ...emptyEdits(), escanos: { "01": 6 } } });
    expect(origenDeTerritorio(swingYEdit, "01")).toBe("edit");
    expect(origenDeTerritorio(swingYEdit, "02")).toBe("transformado");
  });

  it("una versión sin operaciones electorales no deja procedencia electoral", () => {
    expect(origenDeTerritorio(versionNueva("v", "V"), "01")).toBe("real");
  });

  it("helpers de detección", () => {
    expect(haySwing({})).toBe(false);
    expect(haySwing({ PP: 0 })).toBe(false);
    expect(haySwing({ PP: 2 })).toBe(true);
    expect(hayEditGlobal(emptyEdits())).toBe(false);
    expect(hayEditGlobal({ ...emptyEdits(), fusiones: [{ sigla: "X", color: "#1", miembros: ["A", "B"] }] })).toBe(true);
    expect(territorioTieneEdit({ ...emptyEdits(), votos: { "01": { PP: 1 } } }, "01")).toBe(true);
    expect(territorioTieneEdit(emptyEdits(), "01")).toBe(false);
  });

  it("origenEnCadena hereda el swing del padre; la edición propia del hijo gana", () => {
    const padre = mkVersion({ id: "p", deltas: { PP: 3 } });
    const hijo = mkVersion({ id: "h", base: { kind: "escenario", parentId: "p" } });
    const byId = new Map<string, VersionEscenario>([["p", padre], ["h", hijo]]);
    expect(origenDeTerritorio(hijo, "01")).toBe("real");
    expect(origenEnCadena(hijo, "01", byId)).toBe("transformado");
    const hijoEdit = mkVersion({ id: "h", base: { kind: "escenario", parentId: "p" }, edits: { ...emptyEdits(), votos: { "01": { PP: 10 } } } });
    expect(origenEnCadena(hijoEdit, "01", new Map([["p", padre], ["h", hijoEdit]]))).toBe("edit");
  });

  it("el registro instala sus operaciones en el catálogo del núcleo", () => {
    expect(catalogo().operacionesEscenario()).toContain(escenarioElectoral);
  });
});

describe("el rótulo de lo que mueve un swing", () => {
  it("con el dominio electoral es «Swing» («Vote swing» en inglés); los demás, los del núcleo", () => {
    expect(rotuloDeOrigen("transformado")).toBe("Swing");
    expect(rotuloDeOrigen("transformado", "en")).toBe("Vote swing");
    expect(rotuloDeOrigen("edit")).toBe("Editado");
    expect(rotuloDeOrigen("derivada")).toBe("Derivada");
    // El resumen del linaje de un valor movido por un swing lo dice igual.
    const v = mkVersion({ deltas: { PP: 3 } });
    const linaje = construirLinaje({ campo: "censo", valor: 1, codigo: "01", version: v });
    expect(linaje.origen).toBe("transformado");
    expect(describirLinaje(linaje)).toContain("Swing");
  });

  it("sin dominios que lo declaren (o con varios, que no se sabría cuál fue), el genérico: «Transformado»", () => {
    try {
      instalarCatalogo(crearCatalogo(MEDIDAS_NUCLEO));
      expect(rotuloDeOrigen("transformado")).toBe("Transformado");
      expect(rotuloDeOrigen("transformado", "en")).toBe("Transformed");
      instalarCatalogo(
        crearCatalogo(MEDIDAS_NUCLEO, {
          operacionesEscenario: [escenarioElectoral, { ...escenarioElectoral, dominio: "otro" }],
        }),
      );
      expect(rotuloDeOrigen("transformado")).toBe("Transformado");
    } finally {
      instalarCatalogo(REGISTRO.catalogo);
    }
    expect(rotuloDeOrigen("transformado")).toBe("Swing");
  });
});

describe("cambiosElectorales", () => {
  it("escenario recién creado: vacío", () => {
    expect(cambiosElectorales(mkVersion()).vacio).toBe(true);
    expect(cambiosElectorales(versionNueva("v", "V")).vacio).toBe(true);
    expect(escenarioElectoral.sinCambios?.(versionNueva("v", "V"))).toBe(true);
  });

  it("recoge swing (ordenado por magnitud)", () => {
    const d = cambiosElectorales(mkVersion({ deltas: { PP: 2, PSOE: -5, VOX: 0 } }));
    expect(d.swing.map((s) => s.sigla)).toEqual(["PSOE", "PP"]); // |−5| > |2|; 0 se descarta
    expect(d.vacio).toBe(false);
  });

  it("separa añadidos de recoloreados con el baseline y cuenta unidades editadas", () => {
    const edits = {
      ...emptyEdits(),
      partidos: { NUEVO: { color: "#0a0" }, PP: { color: "#f00" } },
      votos: { "01": { PP: 500 }, "02": {} },
      escanos: { "01": 6 },
      removed: ["CUP"],
      fusiones: [{ sigla: "SUMAR", color: "#a0a", miembros: ["IU", "PODEMOS"] }],
    };
    const d = cambiosElectorales(mkVersion({ edits }), new Set(["PP", "PSOE", "CUP", "IU", "PODEMOS"]));
    expect(d.anadidos).toEqual(["NUEVO"]);
    expect(d.recoloreados).toEqual(["PP"]);
    expect(d.votosUnidades).toEqual(["01"]); // "02" sin siglas → no cuenta
    expect(d.escanosUnidades).toEqual(["01"]);
    expect(d.ocultos).toEqual(["CUP"]);
    expect(d.fusiones).toEqual([{ sigla: "SUMAR", miembros: ["IU", "PODEMOS"] }]);
    expect(d.vacio).toBe(false);
  });

  it("el resumen de la fila: swing, trasvases y ediciones, en ese orden", () => {
    const v = mkVersion({
      deltas: { PP: 2, VOX: 1 },
      transferencias: [{ desde: "VOX", hacia: "PP", pct: 10 }],
      edits: { ...emptyEdits(), escanos: { "01": 3 } },
    });
    expect(escenarioElectoral.resumen?.(v)).toEqual([
      { clave: "paneles.escenarios.resumen.swing", params: { n: 2 } },
      { clave: "paneles.escenarios.resumen.trasvase", params: { n: 1 } },
      { clave: "paneles.escenarios.resumen.edits" },
    ]);
    expect(escenarioElectoral.resumen?.(versionNueva("v", "V"))).toEqual([]);
  });
});

describe("una versión derivada", () => {
  it("hereda la regla de reparto del padre; lo demás empieza vacío", () => {
    const padre = mkVersion({ eleccionId: "e1", method: "sainte_lague", umbralPct: 0.05, deltas: { PP: 3 } });
    const ops = escenarioElectoral.heredar?.(padre);
    expect(ops?.electoral).toEqual({
      eleccionId: "e1", deltas: {}, transferencias: [], method: "sainte_lague", umbralPct: 0.05, edits: emptyEdits(),
    });
  });

  it("de un padre sin operaciones electorales no hereda nada (se resuelve con la regla por defecto)", () => {
    expect(escenarioElectoral.heredar?.(versionNueva("p", "P"))).toEqual({});
    expect(opsEfectivas(versionNueva("h", "H")).method).toBe(DEFAULT_METHOD);
  });
});

describe("trasCambiarContexto del electoral: cambiar de elección (ELL-17)", () => {
  const trasCambiarEleccion = (vs: VersionEscenario[], activa: string) => trasCambiarContexto(vs, activa, "electoral");
  const conIndicadores = mkVersion({ id: "ind", deltas: { PP: 2 }, indicadores: { "08": { pib: 1 } } });
  const soloElectoral = mkVersion({ id: "sim", deltas: { PP: 2 } });
  const hijaDeSim = mkVersion({ id: "hija", base: { kind: "escenario", parentId: "sim" }, indicadores: { "28": { pib: 2 } } });
  const global = mkVersion({ id: "glob", ambito: "global", deltas: { VOX: 1 } });

  it("las locales pierden sus operaciones electorales y conservan las ediciones de indicadores", () => {
    const r = trasCambiarEleccion([conIndicadores, soloElectoral, hijaDeSim, global], "ind");
    const ind = r.simVersions.find((v) => v.id === "ind");
    expect(ind?.indicadores).toEqual({ "08": { pib: 1 } });
    expect(opsDe(ind)).toBeNull();
    // La activa sigue: sus ediciones no dependen de la elección.
    expect(r.activeVersionId).toBe("ind");
  });

  it("una local que se queda sin nada se borra; la global se queda entera", () => {
    const r = trasCambiarEleccion([conIndicadores, soloElectoral, global], "sim");
    expect(r.simVersions.map((v) => v.id)).toEqual(["ind", "glob"]);
    expect(opsDe(r.simVersions[1])?.deltas).toEqual({ VOX: 1 });
    // La activa se borró: vuelve a «Real».
    expect(r.activeVersionId).toBe("real");
  });

  it("una derivada cuyo padre se borra cuelga del primer antepasado que queda", () => {
    const r = trasCambiarEleccion([soloElectoral, hijaDeSim], "real");
    expect(r.simVersions.map((v) => v.id)).toEqual(["hija"]);
    expect(r.simVersions[0].base).toEqual({ kind: "real" });
    const abuelo = mkVersion({ id: "abuelo", indicadores: { "01": { pib: 1 } } });
    const sim = mkVersion({ id: "sim", base: { kind: "escenario", parentId: "abuelo" }, deltas: { PP: 1 } });
    const r2 = trasCambiarEleccion([abuelo, sim, hijaDeSim], "real");
    expect(r2.simVersions.find((v) => v.id === "hija")?.base).toEqual({ kind: "escenario", parentId: "abuelo" });
  });
});
