// `planPeticionesAmbito`: qué pedir al servidor para listar los hijos EFECTIVOS de un
// ámbito afectado por el escenario (F4-b). Sobre la jerarquía mínima de `ambito.test.ts`
// (HDATA: la comunidad 09 con las provincias 08 y 17) más una segunda comunidad y el
// nivel sección, que es donde aparecen los niveles intermedios de verdad.

import { describe, expect, it } from "vitest";
import { filtrarRespuesta, PLAN_SIN_AMBITO, planPeticionesAmbito } from "@/lib/core/ambitoEfectivo";
import { buildHierarchy } from "@/lib/core/hierarchy";
import { aplicarReasignaciones } from "@/lib/core/reasignacion";
import type { HierarchyData, Miembro, UbicacionReasignada, UbicacionVirtual } from "@/lib/types";
import { conPadresServidos, municipiosDe, seccionesDe } from "./_padresServidos";

const HDATA_BD: HierarchyData = {
  niveles: [
    { key: "ccaa", depth: 0, entityType: "ca", labelSing: "CCAA", labelPlur: "CCAA" },
    { key: "provincia", depth: 1, entityType: "provincia", labelSing: "Prov", labelPlur: "Provs" },
    { key: "municipio", depth: 2, entityType: "municipio", labelSing: "Muni", labelPlur: "Munis" },
    { key: "seccion", depth: 3, entityType: "seccion", labelSing: "Sec", labelPlur: "Secs" },
  ],
  edges: [
    { hijoCodigo: "08", hijoNivel: "provincia", padreCodigo: "09", padreNivel: "ccaa" },
    { hijoCodigo: "17", hijoNivel: "provincia", padreCodigo: "09", padreNivel: "ccaa" },
    { hijoCodigo: "46", hijoNivel: "provincia", padreCodigo: "10", padreNivel: "ccaa" },
  ],
};
// Los padres de los municipios y de las secciones, servidos (fase 3, C7: ya no se cortan sus códigos):
// aristas sueltas, sin enumerar su nivel.
const HDATA = conPadresServidos(HDATA_BD, [
  ...municipiosDe([["08001", "08"], ["08002", "08"], ["17001", "17"]]),
  ...seccionesDe([["0800101001", "08001"], ["0800201001", "08002"], ["1700101001", "17001"]]),
]);
const BASE = buildHierarchy(HDATA);

let n = 0;
const reas = (hijo: Miembro, padre: Miembro): UbicacionReasignada => ({ id: `r${++n}`, hijo, padre });
const ccaa = (codigo: string): Miembro => ({ nivel: "ccaa", codigo });
const prov = (codigo: string): Miembro => ({ nivel: "provincia", codigo });
const muni = (codigo: string): Miembro => ({ nivel: "municipio", codigo });

function escenario(reasignaciones: UbicacionReasignada[], virtuales: UbicacionVirtual[] = []) {
  const out = aplicarReasignaciones({
    data: HDATA, base: BASE,
    reasignaciones, virtuales, anio: null,
  });
  const hierarchy = buildHierarchy(out.data);
  const plan = (ambito: Miembro | null, nivelPedido: string) =>
    planPeticionesAmbito(ambito, nivelPedido, hierarchy, out.afectados, virtuales);
  return { plan, afectados: out.afectados };
}

// Una comunidad virtual del nivel más alto (sin padre) y una provincia virtual dentro.
const VC: UbicacionVirtual = { id: "c", nivel: "ccaa", label: "Nueva", color: "#000", padre: null };
const VP: UbicacionVirtual = { id: "p", nivel: "provincia", label: "Enclave", color: "#000", padre: ccaa("VIR:c") };

describe("planPeticionesAmbito", () => {
  it("sin ámbito: el plan de siempre (pedir todo)", () => {
    const { plan } = escenario([reas(prov("17"), ccaa("10"))]);
    expect(plan(null, "municipio")).toBe(PLAN_SIN_AMBITO);
  });

  it("ámbito real que nadie toca: solo la petición base", () => {
    const { plan } = escenario([reas(muni("08001"), prov("17"))]);
    expect(plan(ccaa("10"), "municipio")).toEqual({ base: ccaa("10"), porHijo: [], excluir: new Set(), deMovidos: false });
  });

  it("comunidad VIRTUAL: sin base (nunca un VIR: al servidor), por sus provincias reales", () => {
    const { plan } = escenario(
      [reas(prov("17"), ccaa("VIR:c")), reas(muni("08001"), prov("17"))],
      [VC],
    );
    expect(plan(ccaa("VIR:c"), "municipio")).toEqual({
      base: null, porHijo: [prov("17")], excluir: new Set(), deMovidos: false,
    });
    // Con secciones también el municipio que entró en la 17 desde la 08.
    const sec = plan({ nivel: "ccaa", codigo: "AGG:ccaa:VIR:c" }, "seccion");
    expect(sec.base).toBeNull();
    expect(sec.porHijo).toEqual([prov("17"), muni("08001")]);
  });

  it("comunidad real afectada en un nivel intermedio: base + entradas + exclusión de las salidas", () => {
    const { plan } = escenario([reas(prov("08"), ccaa("10"))]);
    expect(plan(ccaa("10"), "municipio")).toEqual({
      base: ccaa("10"), porHijo: [prov("08")], excluir: new Set(), deMovidos: false,
    });
    expect(plan(ccaa("09"), "municipio")).toEqual({
      base: ccaa("09"), porHijo: [], excluir: new Set(["provincia:08"]), deMovidos: false,
    });
    // Pidiendo provincias no hay nivel intermedio: lo resuelve la jerarquía efectiva.
    expect(plan(ccaa("10"), "provincia")).toEqual({ base: ccaa("10"), porHijo: [], excluir: new Set(), deMovidos: false });
  });

  it("provincia virtual bajo una comunidad virtual: sus municipios vienen de los movidos", () => {
    const { plan } = escenario([reas(muni("08001"), prov("VIR:p"))], [VC, VP]);
    expect(plan(ccaa("VIR:c"), "municipio")).toEqual({ base: null, porHijo: [], excluir: new Set(), deMovidos: true });
    expect(plan(prov("VIR:p"), "municipio")).toEqual({ base: null, porHijo: [], excluir: new Set(), deMovidos: true });
    // Pidiendo secciones, el primer nivel real es el municipio: se pide por él.
    expect(plan(ccaa("VIR:c"), "seccion")).toEqual({ base: null, porHijo: [muni("08001")], excluir: new Set(), deMovidos: false });
    expect(plan(prov("VIR:p"), "seccion").porHijo).toEqual([muni("08001")]);
    // La comunidad real que lo pierde lo excluye de su respuesta.
    expect(plan(ccaa("09"), "seccion")).toEqual({
      base: ccaa("09"), porHijo: [], excluir: new Set(["municipio:08001"]), deMovidos: false,
    });
  });

  it("una virtual que no vive no existe: plan vacío que no pide nada", () => {
    const { plan } = escenario([reas(prov("17"), ccaa("10"))], [VC]);
    expect(plan(ccaa("VIR:c"), "municipio")).toEqual({ base: null, porHijo: [], excluir: new Set(), deMovidos: true });
    expect(plan(ccaa("VIR:otra"), "municipio").deMovidos).toBe(true);
  });

  it("provincia afectada pidiendo secciones: entra un municipio, sale otro; las secciones movidas no son del plan", () => {
    const { plan } = escenario([
      reas(muni("08001"), prov("17")),
      reas({ nivel: "seccion", codigo: "0800201001" }, muni("17001")),
    ]);
    expect(plan(prov("17"), "seccion")).toEqual({
      base: prov("17"), porHijo: [muni("08001")], excluir: new Set(), deMovidos: false,
    });
    expect(plan(prov("08"), "seccion")).toEqual({
      base: prov("08"), porHijo: [], excluir: new Set(["municipio:08001"]), deMovidos: false,
    });
    // Pidiendo municipios, el municipio movido es del mismo nivel: lo componen los movidos.
    expect(plan(prov("17"), "municipio")).toEqual({ base: prov("17"), porHijo: [], excluir: new Set(), deMovidos: false });
  });
});

describe("filtrarRespuesta", () => {
  // Secciones con su cadena BASE (municipio y provincia por su padre servido, comunidad por arista).
  const anc = (sec: string) => BASE.ancestros(sec, "seccion");
  const secs = ["0800101001", "0800201001", "1700101001"];

  it("La Rioja con Burgos y sin Treviño; Castilla y León sin Burgos pero con Treviño", () => {
    // La 08 pasa a la comunidad 10 y su municipio 08001 se queda en la 09 (va a la 17).
    const { plan } = escenario([reas(prov("08"), ccaa("10")), reas(muni("08001"), prov("17"))]);

    const p10 = plan(ccaa("10"), "seccion");
    expect(p10.porHijo).toEqual([prov("08")]);
    expect(p10.excluir).toEqual(new Set(["municipio:08001"]));
    // La respuesta por la 08: fuera lo que cuelga del municipio que se fue.
    expect(filtrarRespuesta(["0800101001", "0800201001"], prov("08"), p10, anc)).toEqual(["0800201001"]);

    const p09 = plan(ccaa("09"), "seccion");
    expect(p09.excluir).toEqual(new Set(["provincia:08"]));
    expect(p09.porHijo).toEqual([muni("08001")]);
    // La base (FK): fuera toda la 08 —la del 08001 vendrá por su propia respuesta—.
    expect(filtrarRespuesta(secs, ccaa("09"), p09, anc)).toEqual(["1700101001"]);
    // Y la respuesta por el 08001 se queda entera.
    const delMuni = ["0800101001"];
    expect(filtrarRespuesta(delMuni, muni("08001"), p09, anc)).toBe(delMuni);
  });

  it("sin nada que excluir ni pedir aparte, la MISMA lista", () => {
    const { plan } = escenario([reas(muni("08001"), prov("17"))]);
    const p = plan(ccaa("10"), "seccion");
    expect(filtrarRespuesta(secs, ccaa("10"), p, anc)).toBe(secs);
  });
});
