import { describe, it, expect } from "vitest";
import { claveDeRanura } from "@/lib/core/fila";
import {
  aplicarReasignaciones,
  ajustarPorReasignacion,
  conIndicadoresDe,
  bajoLaRaiz,
  destinosValidos,
  destinosValidosVirtual,
  etiquetaReasignacion,
  MAX_REASIGNACIONES,
  MAX_VIRTUALES,
  nivelContenidoDe,
  notasReasignacion,
  planNuevaVirtual,
  quitarCodigos,
  reasignacionesVigentes,
  SIN_AFECTADOS,
  textoVigencia,
  validarMoverVirtual,
  validarReasignacion,
  VIRTUAL_COLORS,
} from "@/lib/core/reasignacion";
import { buildHierarchy, type Hierarchy } from "@/lib/core/hierarchy";
import { conDivisiones } from "./_nivelesServidos";
import { totalInferiores } from "@/lib/core/inferiores";
import { agregarEnSusPadres } from "@/lib/core/padres";
import { FUSION_COLORS } from "@/lib/store/fusionSlice";
import { GROUP_COLORS } from "@/lib/store/selectionSlice";
import type {
  FlagsLicencia,
  HierarchyData,
  Miembro,
  UbicacionReasignada,
  UbicacionVirtual,
} from "@/lib/types";
import type { ResultadoAmbito } from "@/lib/dominios/electoral/tipos";
import { conPadresServidos, municipiosDe } from "./_padresServidos";
import { columnas, conColumnas } from "@/lib/__tests__/_columnas";
import { conBloque, plana } from "@/lib/__tests__/_bloque";

// Mundo mínimo: España (raíz, por su clave: aquí `ESP`; fase 3, C9a) con cuatro comunidades, Portugal y
// Francia.
const RAW: HierarchyData = {
  niveles: [
    { key: "subregion", depth: -2, entityType: "subregion", labelSing: "Subregión", labelPlur: "Subregiones" },
    { key: "nacion", depth: -1, entityType: "nacion", labelSing: "País", labelPlur: "Países" },
    { key: "ccaa", depth: 0, entityType: "ca", labelSing: "CCAA", labelPlur: "CCAA" },
    { key: "provincia", depth: 1, entityType: "provincia", labelSing: "Prov", labelPlur: "Provs" },
    { key: "municipio", depth: 2, entityType: "municipio", labelSing: "Muni", labelPlur: "Munis" },
  ],
  edges: [
    { hijoCodigo: "09", hijoNivel: "provincia", padreCodigo: "08", padreNivel: "ccaa" },
    { hijoCodigo: "24", hijoNivel: "provincia", padreCodigo: "08", padreNivel: "ccaa" },
    { hijoCodigo: "26", hijoNivel: "provincia", padreCodigo: "17", padreNivel: "ccaa" },
    { hijoCodigo: "08", hijoNivel: "provincia", padreCodigo: "09", padreNivel: "ccaa" },
    { hijoCodigo: "01", hijoNivel: "provincia", padreCodigo: "16", padreNivel: "ccaa" },
    { hijoCodigo: "08", hijoNivel: "ccaa", padreCodigo: "ESP", padreNivel: "nacion" },
    { hijoCodigo: "09", hijoNivel: "ccaa", padreCodigo: "ESP", padreNivel: "nacion" },
    { hijoCodigo: "16", hijoNivel: "ccaa", padreCodigo: "ESP", padreNivel: "nacion" },
    { hijoCodigo: "17", hijoNivel: "ccaa", padreCodigo: "ESP", padreNivel: "nacion" },
    { hijoCodigo: "ESP", hijoNivel: "pais", padreCodigo: "039", padreNivel: "subregion" },
    { hijoCodigo: "PRT", hijoNivel: "pais", padreCodigo: "039", padreNivel: "subregion" },
    { hijoCodigo: "FRA", hijoNivel: "pais", padreCodigo: "155", padreNivel: "subregion" },
  ],
  raiz: { codigo: "ESP", nombre: "España", nivel: "nacion" },
};
// Los municipios cuelgan de su provincia por su padre servido (aristas sueltas, sin enumerar su nivel:
// fase 3, C7, ya no se cortan sus códigos).
const DATA = conPadresServidos(
  conDivisiones(RAW)!,
  municipiosDe([["01001", "01"], ["09001", "09"], ["09002", "09"], ["24089", "24"], ["26001", "26"]]),
);
const BASE = buildHierarchy(DATA);

/**
 * Las comunidades como las lista el diálogo de reasignar (`useUnidadesDeLaRaiz`, de `/api/ubicaciones`
 * de la raíz): las unidades del nivel padre de una provincia. Desde la fase 3 (C5b) ya no hay lista de
 * comunidades con sus provincias (`/api/ccaa`): de quién cuelga cada provincia lo dicen las aristas.
 */
const COMUNIDADES = [
  { codigo: "08", nombre: "Castilla y León" },
  { codigo: "09", nombre: "Cataluña" },
  { codigo: "16", nombre: "País Vasco" },
  { codigo: "17", nombre: "La Rioja" },
];
/**
 * Las comunidades de una jerarquía con sus provincias, como las leen sus consumidores desde C5b: las
 * unidades de su nivel (`unidadesDe`) y las hijas de cada una (`childrenOf`), ordenadas. Es lo que
 * antes era la lista `comunidades` que `aplicarReasignaciones` reescribía a la vez que las aristas.
 */
const comunidadesDe = (h: Hierarchy) =>
  h.unidadesDe("ccaa").map((codigo) => ({ codigo, provincias: [...h.childrenOf(codigo, "ccaa")].sort() }));
/**
 * Las subregiones como las lista el diálogo de reasignar (`useUnidadesMundo`, de `/api/ubicaciones`):
 * las unidades del nivel padre de un país. Desde C4 ya no hay lista de subregiones con sus países: de
 * quién cuelga cada país lo dicen las aristas (efectivas).
 */
const SUBREGIONES = [
  { codigo: "039", nombre: "Europa meridional" },
  { codigo: "155", nombre: "Europa occidental" },
];

const LEON: UbicacionVirtual = { id: "leon", nivel: "ccaa", label: "Región Leonesa", color: VIRTUAL_COLORS[0], padre: { nivel: "pais", codigo: "ESP" } };
const CAT: UbicacionVirtual = { id: "cat", nivel: "pais", label: "Cataluña", color: VIRTUAL_COLORS[1], padre: { nivel: "subregion", codigo: "039" } };

let n = 0;
const reas = (hijo: Miembro, padre: Miembro, extra: Partial<UbicacionReasignada> = {}): UbicacionReasignada => ({
  id: `r${++n}`,
  hijo,
  padre,
  ...extra,
});
const prov = (codigo: string): Miembro => ({ nivel: "provincia", codigo });
const ccaa = (codigo: string): Miembro => ({ nivel: "ccaa", codigo });

function aplicar(
  reasignaciones: UbicacionReasignada[],
  opts: { virtuales?: UbicacionVirtual[]; anio?: number | null } = {},
) {
  const out = aplicarReasignaciones({
    data: DATA,
    base: BASE,
    reasignaciones,
    virtuales: opts.virtuales ?? [],
    anio: opts.anio === undefined ? null : opts.anio,
  });
  const h = buildHierarchy(out.data);
  return { ...out, h, comunidades: comunidadesDe(h) };
}

describe("core/reasignacion · paleta y topes", () => {
  it("la paleta de virtuales no repite colores de fusiones ni de grupos", () => {
    const otros = new Set<string>([...FUSION_COLORS, ...GROUP_COLORS]);
    expect(VIRTUAL_COLORS.some((c) => otros.has(c))).toBe(false);
  });

  it("topes holgados: virtuales en cualquier nivel (la paleta cicla) y cientos de movimientos", () => {
    expect(MAX_VIRTUALES).toBe(24);
    expect(MAX_VIRTUALES).toBeGreaterThan(VIRTUAL_COLORS.length);
    expect(MAX_REASIGNACIONES).toBe(1000);
  });
});

describe("core/reasignacion · vigencia", () => {
  const siempre = reas(prov("09"), ccaa("17"));
  const desde2015 = reas(prov("24"), ccaa("17"), { desde: 2015 });
  const hasta2000 = reas(prov("26"), ccaa("08"), { hasta: 2000 });
  const tramo = reas(prov("01"), ccaa("08"), { desde: 1980, hasta: 2000 });
  const todas = [siempre, desde2015, hasta2000, tramo];

  it("sin año solo rigen las que no tienen fechas", () => {
    expect(reasignacionesVigentes(todas, null)).toEqual([siempre]);
  });

  it("`desde` inclusivo, `hasta` exclusivo", () => {
    expect(reasignacionesVigentes(todas, 2015)).toEqual([siempre, desde2015]);
    expect(reasignacionesVigentes(todas, 2014)).toEqual([siempre]);
    expect(reasignacionesVigentes(todas, 1999)).toEqual([siempre, hasta2000, tramo]);
    expect(reasignacionesVigentes(todas, 2000)).toEqual([siempre]);
    expect(reasignacionesVigentes(todas, 1980)).toEqual([siempre, hasta2000, tramo]);
    expect(reasignacionesVigentes(todas, 1979)).toEqual([siempre, hasta2000]);
  });
});

describe("core/reasignacion · aplicarReasignaciones (provincia → otra comunidad)", () => {
  const r = reas(prov("09"), ccaa("17"));
  const { data, h, comunidades, afectados } = aplicar([r]);

  it("la arista base se sustituye: `parentOf` y `childrenOf` de origen y destino", () => {
    expect(h.parentOf("09", "provincia")).toBe("17");
    expect(h.parentAggCode("09", "provincia")).toBe("AGG:ccaa:17");
    expect(h.childrenOf("08", "ccaa")).toEqual(["24"]);
    expect(h.childrenOf("17", "ccaa").sort()).toEqual(["09", "26"]);
    // Una sola arista para el hijo: no se fía de «gana la última».
    expect(data.edges.filter((e) => e.hijoNivel === "provincia" && e.hijoCodigo === "09")).toHaveLength(1);
    // Lo demás no se mueve.
    expect(h.parentOf("24", "provincia")).toBe("08");
    expect(h.parentOf("08", "provincia")).toBe("09");
  });

  it("deriva `nivelesEnumerados` de las aristas BASE", () => {
    expect([...(data.nivelesEnumerados ?? [])].sort()).toEqual(["ccaa", "pais", "provincia"]);
  });

  it("comunidades efectivas (las aristas, la única lista): sale de una, entra en otra; las demás, las mismas", () => {
    const by = new Map(comunidades.map((c) => [c.codigo, c.provincias]));
    expect(by.get("08")).toEqual(["24"]);
    expect(by.get("17")).toEqual(["09", "26"]);
    expect(comunidades.find((c) => c.codigo === "09")).toEqual({ codigo: "09", provincias: ["08"] });
    expect(comunidades.map((c) => c.codigo)).toEqual(["08", "09", "16", "17"]);
  });

  it("afectados: movimientos, porNivel, entradas/salidas, origen", () => {
    expect(afectados.movimientos).toHaveLength(1);
    expect(afectados.movimientos[0]).toMatchObject({ r, origen: ccaa("08"), destino: ccaa("17") });
    expect([...(afectados.porNivel.get("ccaa") ?? [])].sort()).toEqual(["08", "17"]);
    // España sigue igual: por encima del primer ancestro común no se toca nada.
    expect(afectados.porNivel.get("pais")).toBeUndefined();
    expect(afectados.entradasDe(ccaa("17"))).toEqual([prov("09")]);
    // Acepta el código del mapa con prefijo de agregado.
    expect(afectados.salidasDe(ccaa("AGG:ccaa:08"))).toEqual([prov("09")]);
    expect(afectados.origenDe(prov("09"))).toEqual(ccaa("08"));
    expect(afectados.destinoDe(prov("09"))).toEqual(ccaa("17"));
    expect(afectados.origenDe(prov("24"))).toBeNull();
  });

  it("una comunidad que se queda sin provincias desaparece, como en el servidor", () => {
    const { comunidades: cs, h: hh } = aplicar([reas(prov("26"), ccaa("08"))]);
    expect(cs.map((c) => c.codigo)).toEqual(["08", "09", "16"]);
    expect(cs.find((c) => c.codigo === "08")!.provincias).toEqual(["09", "24", "26"]);
    expect(hh.childrenOf("17", "ccaa")).toEqual([]);
  });

  it("identidad: sin nada vigente devuelve los mismos objetos", () => {
    const fechada = reas(prov("09"), ccaa("17"), { desde: 2015 });
    const out = aplicarReasignaciones({
      data: DATA, base: BASE,
      reasignaciones: [fechada], virtuales: [], anio: null,
    });
    expect(out.data).toBe(DATA);
    expect(out.afectados).toBe(SIN_AFECTADOS);
    // Y lo mismo con un «movimiento» al padre que ya tenía.
    expect(aplicar([reas(prov("09"), ccaa("08"), { desde: 1990 })], { anio: 2000 }).data).toBe(DATA);
  });

  it("con año, la fechada rige solo en su tramo", () => {
    const fechada = reas(prov("09"), ccaa("17"), { desde: 2015 });
    expect(aplicar([fechada], { anio: 2014 }).h.parentOf("09", "provincia")).toBe("08");
    expect(aplicar([fechada], { anio: 2015 }).h.parentOf("09", "provincia")).toBe("17");
  });

  it("dos vigentes del mismo hijo: gana la primera", () => {
    const { h: hh, afectados: a } = aplicar([reas(prov("09"), ccaa("17")), reas(prov("09"), ccaa("16"))]);
    expect(hh.parentOf("09", "provincia")).toBe("17");
    expect(a.movimientos).toHaveLength(1);
  });
});

describe("core/reasignacion · aplicarReasignaciones (municipio → otra provincia)", () => {
  const muni: Miembro = { nivel: "municipio", codigo: "09001" };
  const { h, comunidades, afectados } = aplicar([reas(muni, prov("01"))]);

  it("`parentOf` da la provincia nueva y `childrenOf(provincia)` sigue sin enumerar", () => {
    expect(h.parentOf("09001", "municipio")).toBe("01");
    expect(h.parentAggCode("09001", "municipio")).toBe("AGG:provincia:01");
    // El gate: una arista suelta de municipio no convierte a la provincia en enumerable.
    expect(h.childrenOf("01", "provincia")).toEqual([]);
    expect(h.childrenOf("09", "provincia")).toEqual([]);
    expect(totalInferiores({ nivel: "provincia", codigo: "01" }, h)).toBeNull();
    // Los demás municipios siguen saliendo por prefijo.
    expect(h.parentOf("09002", "municipio")).toBe("09");
  });

  it("el origen es el padre BASE (el servido, una arista suelta); las comunidades no cambian", () => {
    expect(afectados.origenDe(muni)).toEqual(prov("09"));
    expect(afectados.salidasDe(prov("09"))).toEqual([muni]);
    expect(afectados.entradasDe(prov("01"))).toEqual([muni]);
    expect(comunidades).toEqual(comunidadesDe(BASE));
  });

  it("porNivel incluye los ancestros que no comparten (las dos comunidades)", () => {
    expect([...(afectados.porNivel.get("provincia") ?? [])].sort()).toEqual(["01", "09"]);
    expect([...(afectados.porNivel.get("ccaa") ?? [])].sort()).toEqual(["08", "16"]);
    expect(afectados.porNivel.get("pais")).toBeUndefined();
  });
});

describe("core/reasignacion · aplicarReasignaciones (la raíz → otra subregión)", () => {
  it("mover España mueve su arista: una sola identidad (fase 3, C9a)", () => {
    const { h, data, afectados } = aplicar([reas({ nivel: "pais", codigo: "ESP" }, { nivel: "subregion", codigo: "155" })]);
    expect(h.parentOf("ESP", "pais")).toBe("155");
    expect(data.edges.filter((e) => e.hijoNivel === "pais" && e.hijoCodigo === "ESP")).toHaveLength(1);
    // Los países de cada subregión, los de las aristas efectivas (desde C4 no hay otra lista).
    expect(h.childrenOf("039", "subregion")).toEqual(["PRT"]);
    expect(h.childrenOf("155", "subregion").sort()).toEqual(["ESP", "FRA"]);
    expect(afectados.entradasDe({ nivel: "subregion", codigo: "155" })).toEqual([{ nivel: "pais", codigo: "ESP" }]);
    expect(afectados.origenDe({ nivel: "pais", codigo: "ESP" })).toEqual({ nivel: "subregion", codigo: "039" });
  });
});

describe("core/reasignacion · unidades virtuales", () => {
  it("comunidad virtual: aristas, hijos enumerables, comunidad nueva", () => {
    const vacia: UbicacionVirtual = { ...LEON, id: "vacia", label: "Nadie" };
    const { h, comunidades, afectados, data } = aplicar([reas(prov("24"), ccaa("VIR:leon"))], { virtuales: [LEON, vacia] });
    expect(h.parentOf("24", "provincia")).toBe("VIR:leon");
    expect(h.parentOf("VIR:leon", "ccaa")).toBe("ESP");
    expect(h.parentAggCode("24", "provincia")).toBe("AGG:ccaa:VIR:leon");
    expect(h.childrenOf("VIR:leon", "ccaa")).toEqual(["24"]);
    expect(h.childrenOf("ESP", "pais")).toContain("VIR:leon");
    expect(h.ancestros("24", "provincia").map((a) => a.codigo)).toEqual(["VIR:leon", "ESP", "039"]);
    expect(comunidades.find((c) => c.codigo === "VIR:leon")).toEqual({ codigo: "VIR:leon", provincias: ["24"] });
    expect(comunidades.find((c) => c.codigo === "08")!.provincias).toEqual(["09"]);
    // Una virtual sin hijos vigentes no existe.
    expect(afectados.virtualesVivas).toEqual([LEON]);
    expect(data.edges.some((e) => e.hijoCodigo === "VIR:vacia")).toBe(false);
    expect([...(afectados.porNivel.get("ccaa") ?? [])].sort()).toEqual(["08", "VIR:leon"]);
    // Una comunidad de una provincia no baja por la rama de la raíz.
    expect(data.ramaRaiz).toBeUndefined();
  });

  it("un escenario guardado antes de C9a (la virtual cuelga de `ES`, el código de antes de la raíz): se ignora", () => {
    // Desde C9a la raíz se nombra solo por su clave; `ES` ya no es ninguna unidad. Una virtual que
    // cuelga de un país que no existe no se aplica, ni lo que se le mueve: León se queda en su
    // comunidad, sin un país fantasma (antes de este paso, colgaba de la raíz).
    const vieja: UbicacionVirtual = { ...LEON, padre: { nivel: "pais", codigo: "ES" } };
    const { h, data, afectados } = aplicar([reas(prov("24"), ccaa("VIR:leon"))], { virtuales: [vieja] });
    expect(h.parentOf("24", "provincia")).toBe("08");
    expect(data.edges.some((e) => e.hijoCodigo === "VIR:leon" || e.padreCodigo === "ES")).toBe(false);
    expect(afectados).toBe(SIN_AFECTADOS);
    // Una virtual de un país que sí está, por su clave, se aplica (la de arriba).
    expect(aplicar([reas(prov("24"), ccaa("VIR:leon"))], { virtuales: [LEON] }).h.parentOf("24", "provincia")).toBe("VIR:leon");
  });

  it("un país virtual de una subregión (otro nivel que el de la raíz: no se mira) se sigue aplicando", () => {
    const { h } = aplicar([reas(ccaa("09"), { nivel: "pais", codigo: "VIR:cat" })], { virtuales: [CAT] });
    expect(h.parentOf("09", "ccaa")).toBe("VIR:cat");
  });

  it("país virtual con comunidades: entra en `ramaRaiz` y baja por `ccaa`", () => {
    const { h, data, afectados } = aplicar([reas(ccaa("09"), { nivel: "pais", codigo: "VIR:cat" })], { virtuales: [CAT] });
    expect(data.ramaRaiz).toEqual(["VIR:cat"]);
    expect(BASE.childLevel("pais", "VIR:cat")).toBe("1");
    expect(h.childLevel("pais", "VIR:cat")).toBe("ccaa");
    expect(h.childLevel("pais", "AGG:pais:VIR:cat")).toBe("ccaa");
    expect(h.childLevel("pais", "FRA")).toBe("1");
    expect(h.childrenOf("VIR:cat", "pais")).toEqual(["09"]);
    expect(h.parentOf("09", "ccaa")).toBe("VIR:cat");
    expect(h.childrenOf("ESP", "pais")).not.toContain("09");
    // El país virtual es uno más de su subregión (sus aristas).
    expect(h.parentOf("VIR:cat", "pais")).toBe("039");
    expect(h.childrenOf("039", "subregion").sort()).toEqual(["ESP", "PRT", "VIR:cat"]);
    expect([...(afectados.porNivel.get("pais") ?? [])].sort()).toEqual(["ESP", "VIR:cat"]);
  });

  it("país virtual con divisiones: no baja por la raíz y enumera hijos de un nivel no enumerado", () => {
    const X: UbicacionVirtual = { id: "x", nivel: "pais", label: "X", color: "#000", padre: { nivel: "subregion", codigo: "155" } };
    const { h, data, afectados } = aplicar([reas({ nivel: "1", codigo: "id:5" }, { nivel: "pais", codigo: "VIR:x" })], { virtuales: [X] });
    expect(data.ramaRaiz).toBeUndefined();
    expect(h.childLevel("pais", "VIR:x")).toBe("1");
    expect(h.childrenOf("VIR:x", "pais")).toEqual(["id:5"]);
    expect(afectados.origenDe({ nivel: "1", codigo: "id:5" })).toBeNull();
    // `adm1` no está en las aristas base: Francia sigue sin enumerar sus divisiones.
    expect(data.nivelesEnumerados).not.toContain("1");
  });

  it("destino virtual inexistente o mal enraizado: no se aplica", () => {
    expect(aplicar([reas(prov("24"), ccaa("VIR:nope"))]).data).toBe(DATA);
    const huerfana: UbicacionVirtual = { ...LEON, id: "h", padre: { nivel: "pais", codigo: "VIR:borrada" } };
    expect(aplicar([reas(prov("24"), ccaa("VIR:h"))], { virtuales: [huerfana] }).data).toBe(DATA);
    const malNivel: UbicacionVirtual = { ...LEON, id: "m", padre: { nivel: "provincia", codigo: "24" } };
    expect(aplicar([reas(prov("24"), ccaa("VIR:m"))], { virtuales: [malNivel] }).data).toBe(DATA);
  });
});

describe("core/reasignacion · validarReasignacion", () => {
  const ctx = { base: BASE, virtuales: [LEON, CAT], existentes: [] as UbicacionReasignada[] };
  const v = (r: Omit<UbicacionReasignada, "id">, c: Partial<typeof ctx> = {}) => validarReasignacion(r, { ...ctx, ...c });

  it("válidas", () => {
    expect(v({ hijo: prov("09"), padre: ccaa("17") })).toBeNull();
    expect(v({ hijo: prov("24"), padre: ccaa("VIR:leon") })).toBeNull();
    // Una virtual responde por su nivel aunque la base la mandase a otra rama.
    expect(v({ hijo: ccaa("09"), padre: { nivel: "pais", codigo: "VIR:cat" } })).toBeNull();
    expect(v({ hijo: { nivel: "pais", codigo: "ESP" }, padre: { nivel: "subregion", codigo: "155" } })).toBeNull();
  });

  it("fechas", () => {
    expect(v({ hijo: prov("09"), padre: ccaa("17"), desde: 2000, hasta: 2000 })).toBe("fechas");
    expect(v({ hijo: prov("09"), padre: ccaa("17"), desde: 2001, hasta: 2000 })).toBe("fechas");
    expect(v({ hijo: prov("09"), padre: ccaa("17"), desde: 1999.5 })).toBe("fechas");
  });

  it("destino_desconocido", () => {
    expect(v({ hijo: prov("09"), padre: ccaa("VIR:nope") })).toBe("destino_desconocido");
  });

  it("nivel_padre: nivel equivocado y rama equivocada", () => {
    expect(v({ hijo: prov("09"), padre: { nivel: "pais", codigo: "ESP" } })).toBe("nivel_padre");
    expect(v({ hijo: ccaa("09"), padre: { nivel: "pais", codigo: "FRA" } })).toBe("nivel_padre");
    expect(v({ hijo: prov("09"), padre: { nivel: "pais", codigo: "VIR:cat" } })).toBe("nivel_padre");
  });

  it("mismo_padre: solo sin fechas", () => {
    expect(v({ hijo: prov("09"), padre: ccaa("08") })).toBe("mismo_padre");
    expect(v({ hijo: { nivel: "pais", codigo: "ESP" }, padre: { nivel: "subregion", codigo: "039" } })).toBe("mismo_padre");
    expect(v({ hijo: prov("09"), padre: ccaa("08"), desde: 1990 })).toBeNull();
  });

  it("solape_fechas: rangos que se cruzan no, disjuntos sí", () => {
    const existentes = [reas(prov("24"), ccaa("09"), { desde: 1980, hasta: 2000 })];
    expect(v({ hijo: prov("24"), padre: ccaa("17"), desde: 1990 }, { existentes })).toBe("solape_fechas");
    expect(v({ hijo: prov("24"), padre: ccaa("17") }, { existentes })).toBe("solape_fechas");
    expect(v({ hijo: prov("24"), padre: ccaa("17"), desde: 2000 }, { existentes })).toBeNull();
    expect(v({ hijo: prov("24"), padre: ccaa("17"), hasta: 1980 }, { existentes })).toBeNull();
    // Otro hijo no cuenta.
    expect(v({ hijo: prov("09"), padre: ccaa("17") }, { existentes })).toBeNull();
  });

  it("ciclo: el destino acabaría colgando del propio hijo", () => {
    const mala: UbicacionVirtual = { id: "mala", nivel: "ccaa", label: "Mala", color: "#000", padre: prov("09") };
    expect(v({ hijo: prov("09"), padre: ccaa("VIR:mala") }, { virtuales: [mala] })).toBe("ciclo");
  });
});

describe("core/reasignacion · destinosValidos", () => {
  // Las candidatas de una provincia son las comunidades que le pasa el diálogo (las servidas).
  const ctx = {
    hierarchy: BASE,
    unidadesNivel: COMUNIDADES as Array<{ codigo: string; nombre: string }>,
    virtuales: [LEON, CAT],
    reasignaciones: [] as UbicacionReasignada[],
  };

  it("una provincia: las demás comunidades (incluida la 09, que es otra unidad) y las virtuales de ese nivel", () => {
    expect(destinosValidos(prov("09"), ctx)).toEqual([
      { codigo: "09", nombre: "Cataluña" },
      { codigo: "17", nombre: "La Rioja" },
      { codigo: "16", nombre: "País Vasco" },
      { codigo: "VIR:leon", nombre: "Región Leonesa", virtual: true },
    ]);
  });

  it("una comunidad: solo los países de su rama, sin el actual", () => {
    const unidadesNivel = [
      { codigo: "ESP", nombre: "España" },
      { codigo: "FRA", nombre: "Francia" },
      { codigo: "PRT", nombre: "Portugal" },
    ];
    expect(destinosValidos(ccaa("09"), { ...ctx, unidadesNivel })).toEqual([
      { codigo: "VIR:cat", nombre: "Cataluña", virtual: true },
    ]);
    // Ya en la virtual, la vuelta a España es un destino y la virtual deja de serlo.
    const { h } = aplicar([reas(ccaa("09"), { nivel: "pais", codigo: "VIR:cat" })], { virtuales: [CAT] });
    expect(destinosValidos(ccaa("09"), { ...ctx, hierarchy: h, unidadesNivel })).toEqual([
      { codigo: "ESP", nombre: "España" },
    ]);
  });

  it("excluye el padre EFECTIVO y no lista dos veces una virtual de las comunidades efectivas", () => {
    const { h } = aplicar([reas(prov("24"), ccaa("VIR:leon"))], { virtuales: [LEON] });
    const out = destinosValidos(prov("24"), { ...ctx, hierarchy: h });
    expect(out.map((d) => d.codigo)).toEqual(["08", "09", "17", "16"]);
  });

  it("un país: las demás subregiones (las unidades de su nivel padre, como cualquier otro)", () => {
    expect(destinosValidos({ nivel: "pais", codigo: "FRA" }, { ...ctx, unidadesNivel: SUBREGIONES })).toEqual([
      { codigo: "039", nombre: "Europa meridional" },
    ]);
  });

  it("sin nivel padre no hay destinos", () => {
    expect(destinosValidos({ nivel: "subregion", codigo: "039" }, ctx)).toEqual([]);
  });
});

describe("core/reasignacion · textos", () => {
  const nombres: Record<string, string> = {
    "provincia:09": "Burgos", "ccaa:17": "La Rioja", "ccaa:08": "Castilla y León", "provincia:24": "León",
  };
  const nombreDe = (m: Miembro) => nombres[`${m.nivel}:${m.codigo}`] ?? m.codigo;

  it("etiquetaReasignacion con y sin tramo", () => {
    expect(etiquetaReasignacion(reas(prov("09"), ccaa("17")), nombreDe)).toBe("Burgos → La Rioja");
    expect(etiquetaReasignacion(reas(prov("09"), ccaa("17"), { desde: 2015 }), nombreDe)).toBe("Burgos → La Rioja · desde 2015");
    expect(etiquetaReasignacion(reas(prov("09"), ccaa("17"), { desde: 1980, hasta: 2000 }), nombreDe)).toBe("Burgos → La Rioja · 1980–1999");
    expect(etiquetaReasignacion(reas(prov("09"), ccaa("17"), { hasta: 2000 }), nombreDe)).toBe("Burgos → La Rioja · hasta 1999");
    expect(textoVigencia({ desde: 1999, hasta: 2000 })).toBe("1999");
  });

  it("textoVigencia antes de Cristo: sin año 0 y con «a. C.»", () => {
    expect(textoVigencia({ desde: null, hasta: 1 })).toBe("hasta 1 a. C.");
    expect(textoVigencia({ desde: -44, hasta: null })).toBe("desde 44 a. C.");
    expect(textoVigencia({ desde: -1, hasta: 1 })).toBe("1 a. C.");
    expect(textoVigencia({ desde: -200, hasta: 101 })).toBe("200 a. C.–100");
  });

  it("notasReasignacion: entradas, salidas y el propio movido", () => {
    const { afectados } = aplicar([reas(prov("09"), ccaa("17"))]);
    expect(notasReasignacion(ccaa("AGG:ccaa:17"), afectados, nombreDe)).toEqual(["Incluye Burgos (reasignada en este escenario)"]);
    expect(notasReasignacion(ccaa("08"), afectados, nombreDe)).toEqual(["Sin Burgos (reasignada a La Rioja en este escenario)"]);
    expect(notasReasignacion(prov("09"), afectados, nombreDe)).toEqual(["Reasignada a La Rioja en este escenario"]);
    expect(notasReasignacion(prov("24"), afectados, nombreDe)).toEqual([]);
    expect(notasReasignacion(prov("24"), SIN_AFECTADOS, nombreDe)).toEqual([]);
  });

  it("quitarCodigos devuelve el mismo objeto si no quita nada", () => {
    const o = { a: 1, b: 2 };
    expect(quitarCodigos(o, new Set(["c"]))).toBe(o);
    expect(quitarCodigos(o, new Set())).toBe(o);
    const sin = quitarCodigos(o, new Set(["a", "c"]));
    expect(sin).toEqual({ b: 2 });
    expect(o).toEqual({ a: 1, b: 2 });
  });
});

// ─── Ajuste por delta ─────────────────────────────────────────────────────────

const item = (
  codigo: string,
  votos: Record<string, number>,
  extra: Partial<ResultadoAmbito> = {},
): ResultadoAmbito => {
  const partidos = Object.entries(votos).map(([sigla, v]) => ({ sigla, color: `#${sigla}`, votos: v, pct: 0, escanos: 0 }));
  const validos = Object.values(votos).reduce((s, x) => s + x, 0);
  return conBloque({
    id: 0,
    clave: codigo,
    nombre: codigo,
    ganador: partidos[0] ?? null,
    partidos,
    participacion: { censo: validos * 2, votantes: validos + 10, validos, blancos: 6, nulos: 4, pct: 0 },
    ...extra,
  });
};

describe("core/reasignacion · ajustarPorReasignacion", () => {
  const padre = item("09", { A: 600, B: 400 }, conColumnas({
    escanos_circunscripcion: 4,
    indicadores: { poblacion: 1000, renta: 20, irph: 3, pib: 50 },
    indicadoresFuente: { poblacion: "ine" },
  }));
  const sale = item("09001", { A: 100, B: 50 }, conColumnas({ indicadores: { poblacion: 200, renta: 10, irph: 9, pib: 5 } }));
  const entra = item("01001", { A: 10, C: 40 }, conColumnas({ indicadores: { poblacion: 100, renta: 40, irph: 1, pib: 2 }, indicadoresFuente: { poblacion: "ine" } }));

  it("sin movidos devuelve el mismo item", () => {
    expect(ajustarPorReasignacion(padre, [], [], { nivelHijos: "municipio" })).toBe(padre);
  });

  it("votos, participación y pct recalculado sobre los válidos ajustados", () => {
    const out = ajustarPorReasignacion(padre, [sale], [entra], { nivelHijos: "municipio" });
    const by = new Map(plana(out).partidos.map((p) => [p.sigla, p]));
    expect(by.get("A")!.votos).toBe(510);
    expect(by.get("B")!.votos).toBe(350);
    expect(by.get("C")!.votos).toBe(40);
    expect(plana(out).participacion!.validos).toBe(1000 - 150 + 50);
    expect(plana(out).participacion!.censo).toBe(2000 - 300 + 100);
    expect(plana(out).participacion!.votantes).toBe(1010 - 160 + 60);
    expect(plana(out).participacion!.blancos).toBe(6);
    expect(plana(out).participacion!.pct).toBeCloseTo(910 / 1800);
    expect(by.get("A")!.pct).toBeCloseTo(510 / 900);
    expect(plana(out).ganador!.sigla).toBe("A");
    expect(plana(out).partidos.map((p) => p.sigla)).toEqual(["A", "B", "C"]);
    expect(plana(out).escanos_circunscripcion).toBe(4);
    expect(out.reasignacion).toEqual({
      entradas: [{ nivel: "municipio", codigo: "01001" }],
      salidas: [{ nivel: "municipio", codigo: "09001" }],
      claves: expect.arrayContaining(["poblacion", "renta", "pib"].map(claveDeRanura)),
    });
  });

  it("indicadores: suma por delta, media ponderada con su peso, no_agregable intacto", () => {
    const out = ajustarPorReasignacion(padre, [sale], [entra], { nivelHijos: "municipio" });
    expect(columnas(out).indicadores!.poblacion).toBe(900);
    expect(columnas(out).indicadores!.pib).toBe(47);
    expect(columnas(out).indicadores!.renta).toBeCloseTo((20 * 1000 - 10 * 200 + 40 * 100) / 900);
    expect(columnas(out).indicadores!.irph).toBe(3);
    expect(columnas(out).indicadoresFuente).toEqual({ poblacion: "ine" });
  });

  it("un movido sin el valor quita el indicador en vez de inventarlo", () => {
    const sinRenta = conColumnas({ ...sale, indicadores: { poblacion: 200 } });
    const out = ajustarPorReasignacion(padre, [sinRenta], [], { nivelHijos: "municipio" });
    expect(columnas(out).indicadores!.poblacion).toBe(800);
    expect(columnas(out).indicadores!.renta).toBeUndefined();
    expect(columnas(out).indicadores!.pib).toBeUndefined();
    expect(columnas(out).indicadores!.irph).toBe(3);
    // Las quitadas figuran en `claves`: el enriquecedor no debe devolverles el oficial.
    expect(out.reasignacion!.claves).toEqual(expect.arrayContaining(["poblacion", "renta", "pib"].map(claveDeRanura)));
  });

  it("las claves de ajustes acumulados se unen", () => {
    const uno = ajustarPorReasignacion(padre, [sale], [], { nivelHijos: "municipio" });
    // Un conteo con regla en el catálogo: un código sin regla no se agrega ni se ajusta.
    const otro = conColumnas({ ...uno, indicadores: { ...columnas(uno).indicadores!, paro_registrado: 1 } });
    const dos = ajustarPorReasignacion(otro, [], [entra], { nivelHijos: "municipio" });
    expect(dos.reasignacion!.claves).toEqual(
      expect.arrayContaining(["poblacion", "renta", "pib", "paro_registrado"].map(claveDeRanura)),
    );
    expect(new Set(dos.reasignacion!.claves).size).toBe(dos.reasignacion!.claves!.length);
  });

  it("licencia no derivable: se quita y se marca bloqueado", () => {
    const noDerivable: FlagsLicencia = { redistribuible: true, derivable: false, comercial: true, copyleft: false, clasificacion: null };
    const conLic = conColumnas({ ...entra, licencias: { pib: noDerivable } });
    const out = ajustarPorReasignacion(padre, [], [conLic], { nivelHijos: "municipio" });
    expect(columnas(out).indicadores!.pib).toBeUndefined();
    expect(columnas(out).indicadoresProcedencia!.pib).toMatchObject({ tipo: "bloqueado" });
    expect(out.reasignacion!.claves).toContain(claveDeRanura("pib"));
  });
});

describe("core/reasignacion · divisiones del mundo (sin aristas base)", () => {
  const adm: Miembro = { nivel: "1", codigo: "id:5" };
  const FRA: Miembro = { nivel: "pais", codigo: "FRA" };
  const DEU: Miembro = { nivel: "pais", codigo: "DEU" };

  it("el origen declarado suple a la base: origenDe, salidasDe y entradasDe lo conocen", () => {
    const { afectados } = aplicar([reas(adm, FRA, { origen: DEU })]);
    expect(afectados.origenDe(adm)).toEqual(DEU);
    expect(afectados.salidasDe(DEU)).toEqual([adm]);
    expect(afectados.entradasDe(FRA)).toEqual([adm]);
  });

  it("sin origen declarado la base sigue sin saberlo", () => {
    const { afectados } = aplicar([reas(adm, FRA)]);
    expect(afectados.origenDe(adm)).toBeNull();
    expect(afectados.entradasDe(FRA)).toEqual([adm]);
  });

  it("mover al mismo padre declarado no mueve nada y se rechaza como mismo_padre", () => {
    const { afectados } = aplicar([reas(adm, FRA, { origen: FRA })]);
    expect(afectados.movimientos).toHaveLength(0);
    expect(
      validarReasignacion(
        { hijo: adm, padre: FRA, origen: FRA, desde: null, hasta: null },
        { base: BASE, virtuales: [], existentes: [] },
      ),
    ).toBe("mismo_padre");
  });
});

describe("core/reasignacion · comunidad virtual hecha de provincias (F3)", () => {
  const V: UbicacionVirtual = { id: "v", nivel: "ccaa", label: "León", color: VIRTUAL_COLORS[0], padre: { nivel: "pais", codigo: "ESP" } };
  const aLeon = (codigo: string, extra: Partial<UbicacionReasignada> = {}) => reas(prov(codigo), ccaa("VIR:v"), extra);

  it("la virtual entra entre las comunidades, la de origen pierde la provincia y no queda hueco", () => {
    const { h, comunidades, afectados } = aplicar([aLeon("24")], { virtuales: [V] });
    const by = new Map(comunidades.map((c) => [c.codigo, c]));
    expect(by.get("VIR:v")).toEqual({ codigo: "VIR:v", provincias: ["24"] });
    expect(by.get("08")!.provincias).toEqual(["09"]);
    // Ver sus provincias / «Ubicaciones inferiores»: los hijos de la virtual son los suyos.
    expect(h.childrenOf("VIR:v", "ccaa")).toEqual(["24"]);
    expect(h.childLevel("ccaa", "VIR:v")).toBe("provincia");
    expect(totalInferiores({ nivel: "ccaa", codigo: "VIR:v" }, h)).toBe(1);
    expect(afectados.virtualesVivas).toEqual([V]);
  });

  it("su agregado (mapa, Tabla, Inspector) sale de la jerarquía efectiva: nombre y «1 de 1»", () => {
    const { h } = aplicar([aLeon("24")], { virtuales: [V] });
    const provs = ["09", "24", "08", "01", "26"].map(
      (c) =>
        conColumnas({
          id: 0, clave: c, nombre: c, ganador: null, partidos: [], escanos_circunscripcion: 0,
          participacion: { censo: 0, votantes: 0, validos: 0, blancos: 0, nulos: 0, pct: 0 },
          indicadores: { poblacion: 100 },
        }) as unknown as ResultadoAmbito,
    );
    const nombres: Record<string, string> = { "VIR:v": "León", "08": "Castilla y León", "09": "Cataluña", "16": "País Vasco", "17": "La Rioja" };
    const agg = agregarEnSusPadres(provs, h, { nivelPadre: "ccaa", nombreDe: (c) => nombres[c] });
    const leon = agg.get("VIR:v")!;
    expect(plana(leon)).toMatchObject({ clave: "VIR:v", nombre: "León", procedencia: { nHijos: 1, nHijosTotal: 1 } });
    expect(columnas(leon).indicadores?.poblacion).toBe(100);
    expect(columnas(agg.get("08")!).indicadores?.poblacion).toBe(100); // CyL ya sin León
  });

  it("varias provincias: una comunidad que se queda vacía DESAPARECE, como en el servidor", () => {
    const { comunidades, h } = aplicar([aLeon("24"), aLeon("09")], { virtuales: [V] });
    const codigos = comunidades.map((c) => c.codigo);
    expect(codigos).not.toContain("08");
    expect(comunidades.find((c) => c.codigo === "VIR:v")!.provincias).toEqual(["09", "24"]);
    expect(h.childrenOf("ESP", "pais")).toContain("VIR:v");
    expect(h.childrenOf("ESP", "pais")).not.toContain("08");
  });

  it("línea temporal: fuera del tramo la virtual muere y todo vuelve a ser la base (sin hueco)", () => {
    const r = aLeon("24", { desde: 2015 });
    const dentro = aplicar([r], { virtuales: [V], anio: 2020 });
    expect(dentro.afectados.virtualesVivas).toEqual([V]);
    const fuera = aplicar([r], { virtuales: [V], anio: 2010 });
    expect(fuera.afectados.virtualesVivas).toEqual([]);
    // Los MISMOS objetos de entrada: la comunidad de León vuelve a Castilla y León.
    expect(fuera.comunidades).toEqual(comunidadesDe(BASE));
    expect(fuera.data).toBe(DATA);
    expect(fuera.h.parentOf("24", "provincia")).toBe("08");
    // Sin año (vista sin tiempo) una reasignación fechada no rige: tampoco la virtual.
    expect(aplicar([r], { virtuales: [V], anio: null }).afectados.virtualesVivas).toEqual([]);
  });
});

describe("core/reasignacion · planNuevaVirtual", () => {
  const ctx = { hierarchy: BASE, reasignaciones: [] as UbicacionReasignada[], virtuales: [] as UbicacionVirtual[] };

  it("provincias → una comunidad colgada de la raíz (por su código del grafo)", () => {
    expect(planNuevaVirtual([prov("24")], ctx)).toEqual({ ok: true, nivel: "ccaa", padre: { nivel: "pais", codigo: "ESP" } });
    // De comunidades distintas: el abuelo es el mismo (España).
    expect(planNuevaVirtual([prov("24"), prov("08"), prov("26")], ctx)).toMatchObject({ ok: true, nivel: "ccaa" });
  });

  it("el abuelo es el EFECTIVO: una provincia movida a otra comunidad sigue colgando de España", () => {
    const { h } = aplicar([reas(prov("09"), ccaa("17"))]);
    expect(planNuevaVirtual([prov("24")], { ...ctx, hierarchy: h })).toMatchObject({ ok: true, padre: { nivel: "pais", codigo: "ESP" } });
  });

  it("cada motivo, en orden (todos estructurales)", () => {
    const motivo = (hijos: Miembro[], extra: Partial<typeof ctx> = {}) => {
      const r = planNuevaVirtual(hijos, { ...ctx, ...extra });
      return r.ok ? null : r.motivo;
    };
    expect(motivo([])).toBe("sin_hijos");
    expect(motivo([prov("24"), ccaa("08")])).toBe("niveles");
    expect(motivo([{ nivel: "subregion", codigo: "039" }])).toBe("sin_nivel_superior");
    // Bloquea CUALQUIER reasignación del hijo, también la fechada: el slice rechazaría el solape.
    expect(motivo([prov("24")], { reasignaciones: [reas(prov("24"), ccaa("17"))] })).toBe("reasignada");
    expect(motivo([prov("24")], { reasignaciones: [reas(prov("24"), ccaa("17"), { desde: 2015 })] })).toBe("reasignada");
    expect(motivo([prov("99")])).toBe("sin_padre");
    expect(motivo([{ nivel: "1", codigo: "id:5" }])).toBe("sin_padre");
    expect(motivo([prov("VIR:nope")])).toBe("sin_padre");
    // Municipios de comunidades distintas: la provincia virtual no puede colgar de dos.
    expect(motivo([{ nivel: "municipio", codigo: "24089" }, { nivel: "municipio", codigo: "26001" }])).toBe("padres_distintos");
    const llenas = Array.from({ length: MAX_VIRTUALES }, (_, i) => ({ ...LEON, id: `v${i}` }));
    expect(motivo([prov("24")], { virtuales: llenas })).toBe("tope_virtuales");
    const muchas = Array.from({ length: MAX_REASIGNACIONES }, (_, i) => reas({ nivel: "municipio", codigo: `m${i}` }, prov("09")));
    expect(motivo([prov("24")], { reasignaciones: muchas })).toBe("tope_reasignaciones");
    // Una hija virtual no cuesta reasignación: se recuelga.
    expect(motivo([ccaa("VIR:leon")], { reasignaciones: muchas, virtuales: [LEON] })).toBeNull();
  });

  it("municipio → provincia virtual colgada de la comunidad del municipio", () => {
    expect(planNuevaVirtual([{ nivel: "municipio", codigo: "24089" }], ctx)).toEqual({
      ok: true,
      nivel: "provincia",
      padre: { nivel: "ccaa", codigo: "08" },
    });
  });

  it("comunidad → país virtual colgado de la subregión de España", () => {
    expect(planNuevaVirtual([ccaa("09")], ctx)).toEqual({ ok: true, nivel: "pais", padre: { nivel: "subregion", codigo: "039" } });
  });

  it("país → subregión virtual SIN padre (nivel más alto): países de subregiones distintas valen", () => {
    expect(planNuevaVirtual([{ nivel: "pais", codigo: "FRA" }, { nivel: "pais", codigo: "PRT" }], ctx)).toEqual({
      ok: true,
      nivel: "subregion",
      padre: null,
    });
  });

  it("divisiones del mundo: el abuelo sale de los padres DECLARADOS por la feature", () => {
    const padresDeclarados = new Map<string, Miembro>([
      ["1:id:5", { nivel: "pais", codigo: "FRA" }],
      ["2:id:9", { nivel: "1", codigo: "id:5" }],
    ]);
    expect(planNuevaVirtual([{ nivel: "1", codigo: "id:5" }], { ...ctx, padresDeclarados })).toEqual({
      ok: true,
      nivel: "pais",
      padre: { nivel: "subregion", codigo: "155" },
    });
    // Dos saltos declarados: una división de nivel 2 → una división virtual bajo Francia.
    expect(planNuevaVirtual([{ nivel: "2", codigo: "id:9" }], { ...ctx, padresDeclarados })).toEqual({
      ok: true,
      nivel: "1",
      padre: { nivel: "pais", codigo: "FRA" },
    });
  });

  it("anidada: una virtual hecha de virtuales cuelga del padre del padre de sus hijas", () => {
    const P: UbicacionVirtual = { id: "p", nivel: "provincia", label: "Bierzo", color: "#000", padre: ccaa("08") };
    expect(planNuevaVirtual([ccaa("VIR:leon")], { ...ctx, virtuales: [LEON] })).toEqual({
      ok: true,
      nivel: "pais",
      padre: { nivel: "subregion", codigo: "039" },
    });
    // Una real y una virtual del mismo nivel y la misma comunidad: una sola virtual.
    expect(planNuevaVirtual([prov("VIR:p"), prov("09")], { ...ctx, virtuales: [P] })).toEqual({
      ok: true,
      nivel: "ccaa",
      padre: { nivel: "pais", codigo: "ESP" },
    });
  });
});

describe("core/reasignacion · virtuales sin padre (nivel más alto) y anidadas", () => {
  const SUB: UbicacionVirtual = { id: "sub", nivel: "subregion", label: "Iberia", color: VIRTUAL_COLORS[2], padre: null };
  const pais = (codigo: string): Miembro => ({ nivel: "pais", codigo });
  const aSub = (codigo: string) => reas(pais(codigo), { nivel: "subregion", codigo: "VIR:sub" });

  it("una subregión virtual sin padre está enraizada y vive con hijos", () => {
    const { h, afectados, data } = aplicar([aSub("ESP"), aSub("PRT")], { virtuales: [SUB] });
    expect(afectados.virtualesVivas).toEqual([SUB]);
    // Europa meridional se queda vacía: sin países en las aristas.
    expect(h.childrenOf("039", "subregion")).toEqual([]);
    expect(h.parentOf("PRT", "pais")).toBe("VIR:sub");
    expect(h.parentOf("ESP", "pais")).toBe("VIR:sub");
    expect(h.childrenOf("VIR:sub", "subregion").sort()).toEqual(["ESP", "PRT"]);
    // Sin padre no hay arista de la virtual hacia arriba.
    expect(data.edges.some((e) => e.hijoCodigo === "VIR:sub")).toBe(false);
  });

  it("sin padre fuera del nivel más alto no está enraizada: no se aplica", () => {
    const sinPadre: UbicacionVirtual = { ...LEON, id: "sp", padre: null };
    expect(aplicar([reas(prov("24"), ccaa("VIR:sp"))], { virtuales: [sinPadre] }).data).toBe(DATA);
  });

  it("anidadas: provincia virtual dentro de una comunidad virtual; las dos viven y la cadena sube", () => {
    const P: UbicacionVirtual = { id: "p", nivel: "provincia", label: "Bierzo", color: "#000", padre: ccaa("VIR:leon") };
    const { h, comunidades, afectados } = aplicar([reas({ nivel: "municipio", codigo: "24089" }, prov("VIR:p"))], {
      virtuales: [LEON, P],
    });
    expect(afectados.virtualesVivas.map((v) => v.id).sort()).toEqual(["leon", "p"]);
    expect(h.ancestros("24089", "municipio").map((a) => a.codigo)).toEqual(["VIR:p", "VIR:leon", "ESP", "039"]);
    expect(comunidades.find((c) => c.codigo === "VIR:leon")).toEqual({ codigo: "VIR:leon", provincias: ["VIR:p"] });
  });
});

describe("core/reasignacion · rama de las virtuales", () => {
  const X: UbicacionVirtual = { id: "x", nivel: "pais", label: "Arpitania", color: "#000", padre: { nivel: "subregion", codigo: "155" } };
  const adm: Miembro = { nivel: "1", codigo: "id:5" };
  const catDeComunidades = [reas(ccaa("09"), { nivel: "pais", codigo: "VIR:cat" })];

  it("nivelContenidoDe: por sus reasignaciones, por sus virtuales hijas, o null si está vacía", () => {
    expect(nivelContenidoDe(CAT, [], [CAT])).toBeNull();
    expect(nivelContenidoDe(CAT, catDeComunidades, [CAT])).toBe("ccaa");
    const hija: UbicacionVirtual = { ...LEON, id: "h", padre: { nivel: "pais", codigo: "VIR:cat" } };
    expect(nivelContenidoDe(CAT, [], [CAT, hija])).toBe("ccaa");
  });

  it("validarReasignacion: un país virtual de comunidades no recibe divisiones (`rama`)", () => {
    const ctx = { base: BASE, virtuales: [CAT, X] };
    expect(validarReasignacion({ hijo: adm, padre: { nivel: "pais", codigo: "VIR:cat" } }, { ...ctx, existentes: catDeComunidades })).toBe("rama");
    expect(validarReasignacion({ hijo: ccaa("16"), padre: { nivel: "pais", codigo: "VIR:cat" } }, { ...ctx, existentes: catDeComunidades })).toBeNull();
    // Vacía admite cualquiera de su nivel.
    expect(validarReasignacion({ hijo: adm, padre: { nivel: "pais", codigo: "VIR:x" } }, { ...ctx, existentes: catDeComunidades })).toBeNull();
    // Padre real: la rama sigue siendo `nivel_padre` (estructural, por `childLevel`).
    expect(validarReasignacion({ hijo: adm, padre: { nivel: "pais", codigo: "ESP" } }, { ...ctx, existentes: [] })).toBe("nivel_padre");
  });

  const unidadesNivel = [
    { codigo: "ESP", nombre: "España" },
    { codigo: "FRA", nombre: "Francia" },
    { codigo: "PRT", nombre: "Portugal" },
  ];
  const ctxD = {
    hierarchy: BASE,
    unidadesNivel,
    virtuales: [LEON, CAT, X],
    reasignaciones: catDeComunidades,
  };

  it("destinosValidos filtra las virtuales por su contenido", () => {
    expect(destinosValidos(adm, ctxD)).toEqual([
      { codigo: "FRA", nombre: "Francia" },
      { codigo: "PRT", nombre: "Portugal" },
      { codigo: "VIR:x", nombre: "Arpitania", virtual: true },
    ]);
    expect(destinosValidos(ccaa("16"), ctxD).map((d) => d.codigo)).toEqual(["VIR:cat", "VIR:x"]);
    const xDeDivisiones = [...catDeComunidades, reas({ nivel: "1", codigo: "id:7" }, { nivel: "pais", codigo: "VIR:x" })];
    expect(destinosValidos(ccaa("16"), { ...ctxD, reasignaciones: xDeDivisiones }).map((d) => d.codigo)).toEqual(["VIR:cat"]);
  });

  it("destinosValidosVirtual: la rama la fija su nivel; sin ella misma, su padre ni sus descendientes", () => {
    // Una comunidad virtual: entre los países reales solo cabe España (que es su padre).
    expect(destinosValidosVirtual(LEON, ctxD).map((d) => d.codigo)).toEqual(["VIR:cat", "VIR:x"]);
    const enCat: UbicacionVirtual = { ...LEON, padre: { nivel: "pais", codigo: "VIR:cat" } };
    expect(destinosValidosVirtual(enCat, { ...ctxD, virtuales: [enCat, CAT, X] })).toEqual([
      { codigo: "ESP", nombre: "España" },
      { codigo: "VIR:x", nombre: "Arpitania", virtual: true },
    ]);
    // Una «hija» suya del nivel de encima (dato torcido) no se ofrece: cerraría un ciclo.
    const torcida: UbicacionVirtual = { id: "t", nivel: "pais", label: "T", color: "#000", padre: ccaa("VIR:leon") };
    expect(destinosValidosVirtual(LEON, { ...ctxD, virtuales: [LEON, CAT, X, torcida] }).map((d) => d.codigo)).not.toContain("VIR:t");
    // Un país virtual: las subregiones que no son la suya (las unidades de su nivel padre).
    const ctxS = { ...ctxD, unidadesNivel: SUBREGIONES };
    expect(destinosValidosVirtual(CAT, ctxS)).toEqual([{ codigo: "155", nombre: "Europa occidental" }]);
    // Del nivel más alto no hay adónde moverla.
    const SUB: UbicacionVirtual = { id: "sub", nivel: "subregion", label: "Iberia", color: "#000", padre: null };
    expect(destinosValidosVirtual(SUB, ctxS)).toEqual([]);
    // Y una subregión virtual es destino de un país virtual.
    expect(destinosValidosVirtual(CAT, { ...ctxS, virtuales: [CAT, SUB] }).map((d) => d.codigo)).toEqual(["155", "VIR:sub"]);
  });
});

describe("core/reasignacion · validarMoverVirtual", () => {
  const X: UbicacionVirtual = { id: "x", nivel: "pais", label: "X", color: "#000", padre: { nivel: "subregion", codigo: "155" } };
  const SUB: UbicacionVirtual = { id: "sub", nivel: "subregion", label: "Iberia", color: "#000", padre: null };
  const ctx = { base: BASE, virtuales: [LEON, CAT, X, SUB], reasignaciones: [] as UbicacionReasignada[] };
  const pais = (codigo: string): Miembro => ({ nivel: "pais", codigo });

  it("válidos: a otra virtual de su nivel, a una subregión virtual y sin padre en el nivel más alto", () => {
    expect(validarMoverVirtual(LEON, pais("VIR:cat"), ctx)).toBeNull();
    expect(validarMoverVirtual(CAT, { nivel: "subregion", codigo: "VIR:sub" }, ctx)).toBeNull();
    expect(validarMoverVirtual({ ...SUB, padre: { nivel: "subregion", codigo: "039" } }, null, ctx)).toBeNull();
  });

  it("destino_desconocido", () => {
    expect(validarMoverVirtual(LEON, pais("VIR:nope"), ctx)).toBe("destino_desconocido");
  });

  it("nivel_padre: nivel equivocado, o sin padre fuera del nivel más alto", () => {
    expect(validarMoverVirtual(LEON, { nivel: "subregion", codigo: "039" }, ctx)).toBe("nivel_padre");
    expect(validarMoverVirtual(LEON, null, ctx)).toBe("nivel_padre");
    expect(validarMoverVirtual(CAT, null, ctx)).toBe("nivel_padre");
    expect(validarMoverVirtual(SUB, { nivel: "pais", codigo: "ESP" }, ctx)).toBe("nivel_padre");
  });

  it("rama: país real de la otra rama, o virtual con hijos de otro nivel", () => {
    expect(validarMoverVirtual(LEON, pais("FRA"), ctx)).toBe("rama");
    const xDeDivisiones = [reas({ nivel: "1", codigo: "id:7" }, pais("VIR:x"))];
    expect(validarMoverVirtual(LEON, pais("VIR:x"), { ...ctx, reasignaciones: xDeDivisiones })).toBe("rama");
  });

  it("mismo_padre: también por el otro código de la raíz, y sin padre si ya no lo tenía", () => {
    expect(validarMoverVirtual(LEON, pais("ESP"), ctx)).toBe("mismo_padre");
    expect(validarMoverVirtual(LEON, pais("ESP"), ctx)).toBe("mismo_padre");
    expect(validarMoverVirtual(SUB, null, ctx)).toBe("mismo_padre");
  });

  it("ciclo: meterla dentro de una descendiente suya (cadena torcida de un workspace importado)", () => {
    const A: UbicacionVirtual = { id: "a", nivel: "pais", label: "A", color: "#000", padre: { nivel: "subregion", codigo: "039" } };
    const B: UbicacionVirtual = { id: "b", nivel: "subregion", label: "B", color: "#000", padre: pais("VIR:a") };
    expect(validarMoverVirtual(A, { nivel: "subregion", codigo: "VIR:b" }, { ...ctx, virtuales: [A, B] })).toBe("ciclo");
  });
});

describe("core/reasignacion · entradas y salidas profundas, ancestros efectivos (F4-b)", () => {
  const muni: Miembro = { nivel: "municipio", codigo: "09001" };

  it("un municipio que cambia de provincia entra y sale hasta el primer ancestro común", () => {
    const { afectados } = aplicar([reas(muni, prov("01"))]);
    expect(afectados.salidasProfundasDe(prov("09"))).toEqual([muni]);
    expect(afectados.salidasProfundasDe(ccaa("08"))).toEqual([muni]);
    expect(afectados.entradasProfundasDe(prov("01"))).toEqual([muni]);
    expect(afectados.entradasProfundasDe(ccaa("16"))).toEqual([muni]);
    // España no gana ni pierde nada, por ninguno de sus dos códigos.
    expect(afectados.entradasProfundasDe({ nivel: "pais", codigo: "ESP" })).toEqual([]);
    expect(afectados.salidasProfundasDe({ nivel: "pais", codigo: "ESP" })).toEqual([]);
    // Las directas siguen siendo solo del padre directo.
    expect(afectados.salidasDe(ccaa("08"))).toEqual([]);
  });

  it("cuenta la hoja más externa: con Burgos en La Rioja, Treviño sale de La Rioja, no de Castilla y León", () => {
    const { afectados } = aplicar([reas(prov("09"), ccaa("17")), reas(muni, prov("01"))]);
    expect(afectados.salidasProfundasDe(ccaa("08"))).toEqual([prov("09")]);
    expect(afectados.entradasProfundasDe(ccaa("17"))).toEqual([prov("09")]);
    expect(afectados.salidasProfundasDe(ccaa("17"))).toEqual([muni]);
    expect(afectados.entradasProfundasDe(ccaa("16"))).toEqual([muni]);
  });

  it("ancestrosDe sube por la jerarquía efectiva, también desde una virtual (anidadas)", () => {
    const P: UbicacionVirtual = { id: "p", nivel: "provincia", label: "Bierzo", color: "#000", padre: ccaa("VIR:leon") };
    const { afectados } = aplicar([reas({ nivel: "municipio", codigo: "24089" }, prov("VIR:p")), reas(muni, prov("01"))], {
      virtuales: [LEON, P],
    });
    const codigos = (ms: Miembro[]) => ms.map((m) => `${m.nivel}:${m.codigo}`);
    expect(codigos(afectados.ancestrosDe(muni))).toEqual(["provincia:01", "ccaa:16", "pais:ESP", "subregion:039"]);
    expect(codigos(afectados.ancestrosDe(prov("VIR:p")))).toEqual(["ccaa:VIR:leon", "pais:ESP", "subregion:039"]);
    expect(codigos(afectados.ancestrosDe({ nivel: "municipio", codigo: "24089" }))[0]).toBe("provincia:VIR:p");
    // La raíz por su clave (la del mapa).
    expect(codigos(afectados.ancestrosDe({ nivel: "pais", codigo: "ESP" }))).toEqual(["subregion:039"]);
    // Una virtual que no vive no existe.
    expect(afectados.ancestrosDe(ccaa("VIR:nadie"))).toEqual([]);
    expect(SIN_AFECTADOS.ancestrosDe(muni)).toEqual([]);
    expect(SIN_AFECTADOS.entradasProfundasDe(prov("01"))).toEqual([]);
  });

  it("bajoLaRaiz: León en una comunidad virtual de un país virtual ya no es España", () => {
    const LEON_CAT: UbicacionVirtual = { ...LEON, id: "leon2", padre: { nivel: "pais", codigo: "VIR:cat" } };
    const { h } = aplicar([reas(prov("24"), ccaa("VIR:leon2"))], { virtuales: [LEON_CAT, CAT] });
    expect([...bajoLaRaiz(["09", "24", "01"], "provincia", h)].sort()).toEqual(["01", "09"]);
    // Y en una comunidad virtual de España, sí.
    const { h: h2 } = aplicar([reas(prov("24"), ccaa("VIR:leon"))], { virtuales: [LEON] });
    expect([...bajoLaRaiz(["24", "09"], "provincia", h2)].sort()).toEqual(["09", "24"]);
    // Sin raíz no hay otro país al que irse.
    expect(bajoLaRaiz(["24"], "provincia", buildHierarchy({ ...RAW, raiz: undefined }))).toEqual(new Set(["24"]));
  });
});

// La virtual que, en el electoral, se queda con sus votos y toma de sus piezas solo los indicadores
// (`conDatoDeVirtuales` en `useTerritoryData`): antes de la fase 4 (D6c) era `{ ...it, indicadores:
// neto.indicadores, ...(neto.indicadoresProcedencia ? { indicadoresProcedencia: … } : {}), …fuente,
// …licencias }`. Celda a celda, lo mismo.
describe("core/reasignacion · conIndicadoresDe (la virtual electoral toma los indicadores de sus piezas, D6c)", () => {
  const it_ = conColumnas({
    id: 1, clave: "VIR:v1", nombre: "Enclave",
    indicadores: { renta: 7, poblacion: 1 },
    indicadoresProcedencia: { renta: { tipo: "observado" } as never },
    indicadoresFuente: { renta: "ine", poblacion: "ine" },
    indicadoresPorFuente: { poblacion: { ine: 1, eurostat: 2 } },
    licencias: { renta: { sinClasificar: true } as never },
  });

  it("los valores son los de `neto`, en su orden; los del item que `neto` no trae se pierden", () => {
    const neto = conColumnas({ id: 9, clave: "x", nombre: "x", indicadores: { pib: 5, poblacion: 300 } });
    const out = conIndicadoresDe(it_, neto);
    expect(columnas(out).indicadores).toEqual({ pib: 5, poblacion: 300 });
    expect(Object.keys(columnas(out).indicadores!)).toEqual(["pib", "poblacion"]);
    expect(out.nombre).toBe("Enclave");
  });

  it("origen, fuente y licencia: los de `neto` si trae alguno de ese campo; si no, los del item", () => {
    const sinNada = conColumnas({ id: 9, clave: "x", nombre: "x", indicadores: { poblacion: 300 } });
    const a = columnas(conIndicadoresDe(it_, sinNada));
    expect(a.indicadoresProcedencia).toEqual(columnas(it_).indicadoresProcedencia);
    expect(a.indicadoresFuente).toEqual({ renta: "ine", poblacion: "ine" });
    expect(a.licencias).toEqual(columnas(it_).licencias);
    const conTodo = conColumnas({
      id: 9, clave: "x", nombre: "x", indicadores: { poblacion: 300 },
      indicadoresProcedencia: { poblacion: { tipo: "reconstruido", nivelMiembros: "municipio", nHijos: 1, nHijosTotal: 1 } as never },
      indicadoresFuente: { poblacion: "eurostat" },
      licencias: { poblacion: { noDerivadas: true } as never },
    });
    const b = columnas(conIndicadoresDe(it_, conTodo));
    expect(b.indicadoresProcedencia).toEqual(columnas(conTodo).indicadoresProcedencia);
    expect(b.indicadoresFuente).toEqual({ poblacion: "eurostat" });
    expect(b.licencias).toEqual(columnas(conTodo).licencias);
  });

  it("lo que publica cada fuente es siempre el del item", () => {
    const neto = conColumnas({
      id: 9, clave: "x", nombre: "x", indicadores: { poblacion: 300 }, indicadoresPorFuente: { poblacion: { ine: 3, eurostat: 4 } },
    });
    expect(columnas(conIndicadoresDe(it_, neto)).indicadoresPorFuente).toEqual({ poblacion: { ine: 1, eurostat: 2 } });
  });
});
