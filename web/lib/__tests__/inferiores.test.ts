import { describe, expect, it } from "vitest";
import { buildHierarchy, etiquetaDeNivel } from "../core/hierarchy";
import {
  accionVerInferior,
  etiquetaDeHijas,
  focoInferioresDe,
  hijasServidas,
  hijosDe,
  nivelAlEntrar,
  nivelAlVolver,
  nivelesValenEnLaVista,
  ordenarInferiores,
  profundidadDelNivel,
  totalEfectivo,
  totalInferiores,
} from "../core/inferiores";
import { aplicarReasignaciones } from "../core/reasignacion";
import { itemKey, itemsDePreset } from "../core/inspectorFields";
import type { HierarchyData, UbicacionReasignada, VotosPartido } from "../types";
import { conPadresServidos, municipiosDe } from "./_padresServidos";
import { JERARQUIA_COMPUESTA, RESPUESTA_JERARQUIA } from "./_nivelesCargados";
import { CLAVE_PAIS, CLAVE_PROVINCIA } from "./_paisesPorClave";
import type { ResultadoAmbito } from "@/lib/dominios/electoral/tipos";
import { columnas, conColumnas } from "@/lib/__tests__/_columnas";

// Las ubicaciones INFERIORES de una ubicación son las que la componen un nivel más
// abajo. Es el mismo desglose que la pestaña Grupos hace con los miembros de un grupo,
// con el conjunto dado por la jerarquía en vez de por el usuario.

// ── Fixtures ──────────────────────────────────────────────────────────────────

function vp(sigla: string, votos: number): VotosPartido {
  return { sigla, color: "#111", votos, pct: 0, escanos: 0 };
}

function ubi(codigo: string, nombre: string, valor?: number): ResultadoAmbito {
  return conColumnas({
    id: 0,
    clave: codigo,
    nombre,
    ganador: vp("PP", 10),
    partidos: [vp("PP", 10)],
    participacion: { censo: 20, votantes: 10, validos: 10, blancos: 0, nulos: 0, pct: 0.5 },
    escanos_circunscripcion: 0,
    ...(valor !== undefined ? { indicadores: { poblacion: valor } } : {}),
  }) as ResultadoAmbito;
}

// nación ES → ccaa {09, 16} → provincias {08,17} y {01}; los municipios, por su padre SERVIDO (aristas
// sueltas: fase 3, C7, ya no se cortan sus códigos).
const DATA_BD: HierarchyData = {
  niveles: [
    { key: "nacion", depth: -1, entityType: "nacion", labelSing: "País", labelPlur: "Países" },
    { key: "ccaa", depth: 0, entityType: "ca", labelSing: "CCAA", labelPlur: "CCAA" },
    { key: "provincia", depth: 1, entityType: "provincia", labelSing: "Prov", labelPlur: "Provincias" },
    { key: "municipio", depth: 2, entityType: "municipio", labelSing: "Muni", labelPlur: "Municipios" },
  ],
  edges: [
    { hijoCodigo: "09", hijoNivel: "ccaa", padreCodigo: "ES", padreNivel: "nacion" },
    { hijoCodigo: "16", hijoNivel: "ccaa", padreCodigo: "ES", padreNivel: "nacion" },
    { hijoCodigo: "08", hijoNivel: "provincia", padreCodigo: "09", padreNivel: "ccaa" },
    { hijoCodigo: "17", hijoNivel: "provincia", padreCodigo: "09", padreNivel: "ccaa" },
    { hijoCodigo: "01", hijoNivel: "provincia", padreCodigo: "16", padreNivel: "ccaa" },
  ],
  raiz: { codigo: "ES", nombre: "España", nivel: "nacion" },
};
const DATA = conPadresServidos(
  DATA_BD,
  municipiosDe([["08019", "08"], ["08015", "08"], ["08001", "08"], ["17079", "17"]]),
);
const H = buildHierarchy(DATA);

// ── Quiénes son los hijos ─────────────────────────────────────────────────────

describe("core/inferiores · quiénes", () => {
  const provincias = [ubi("08", "Barcelona"), ubi("17", "Girona"), ubi("01", "Álava")];

  it("las provincias de una comunidad salen de las aristas del grafo", () => {
    const hijos = hijosDe(provincias, { codigo: "09", nivel: "ccaa" }, "provincia", H);
    expect(hijos.map((h) => h.clave)).toEqual(["08", "17"]);
  });

  it("acepta el código AGREGADO del padre (`AGG:ccaa:09`), que es como llega del Inspector", () => {
    const hijos = hijosDe(provincias, { codigo: "AGG:ccaa:09", nivel: "ccaa" }, "provincia", H);
    expect(hijos.map((h) => h.clave)).toEqual(["08", "17"]);
  });

  it("las comunidades de la raíz llegan con su código agregado y también casan", () => {
    const ccaas = [ubi("AGG:ccaa:09", "Cataluña"), ubi("AGG:ccaa:16", "País Vasco")];
    const hijos = hijosDe(ccaas, { codigo: "ES", nivel: "nacion" }, "ccaa", H);
    expect(hijos.map((h) => h.nombre)).toEqual(["Cataluña", "País Vasco"]);
  });

  it("los municipios cuelgan por su padre servido (sus aristas no viajan), nunca por el prefijo de su código", () => {
    const munis = [ubi("08019", "Barcelona"), ubi("08015", "Badalona"), ubi("17079", "Girona")];
    const hijos = hijosDe(munis, { codigo: "08", nivel: "provincia" }, "municipio", H);
    expect(hijos.map((h) => h.clave)).toEqual(["08019", "08015"]);
    // Sin arista suelta, los de la respuesta del foco son suyos (`padreServido`); los de otra, no.
    const sinSueltas = buildHierarchy(DATA_BD);
    expect(hijosDe(munis, { codigo: "08", nivel: "provincia" }, "municipio", sinSueltas)).toEqual([]);
    const propios = new Set(["08019", "08015"]);
    const deLaRespuesta = (c: string) => (propios.has(c) ? "08" : null);
    expect(
      hijosDe(munis, { codigo: "08", nivel: "provincia" }, "municipio", sinSueltas, deLaRespuesta).map((h) => h.clave),
    ).toEqual(["08019", "08015"]);
  });

  it("un código de otro nivel NO arrastra hijos ajenos (los códigos colisionan)", () => {
    // La CCAA "16" y la provincia "16" son cosas distintas: preguntar por la provincia
    // 16 no puede devolver las provincias de la comunidad 16.
    const hijos = hijosDe(provincias, { codigo: "16", nivel: "provincia" }, "municipio", H);
    expect(hijos).toEqual([]);
  });

  it("totalInferiores dice cuántas EXISTEN, y null donde no hay aristas", () => {
    expect(totalInferiores({ codigo: "AGG:ccaa:09", nivel: "ccaa" }, H)).toBe(2);
    expect(totalInferiores({ codigo: "ES", nivel: "nacion" }, H)).toBe(2);
    // Sin aristas de municipio no se puede afirmar el total: mejor no decir «8 de 8».
    expect(totalInferiores({ codigo: "08", nivel: "provincia" }, H)).toBeNull();
  });
});

// ── Con reasignaciones del escenario ──────────────────────────────────────────

// La jerarquía EFECTIVA tal y como la monta `useHierarchy`: el payload reescrito.
function efectiva(reasignaciones: UbicacionReasignada[]) {
  const out = aplicarReasignaciones({
    data: DATA,
    base: H,
    reasignaciones,
    virtuales: [],
    anio: null,
  });
  return { h: buildHierarchy(out.data), afectados: out.afectados };
}

const mover = (id: string, hijo: [string, string], padre: [string, string]): UbicacionReasignada => ({
  id,
  hijo: { nivel: hijo[0], codigo: hijo[1] },
  padre: { nivel: padre[0], codigo: padre[1] },
});

describe("core/inferiores · con un municipio movido de provincia", () => {
  // Barcelona (08019) pasa de la provincia 08 a la 17 (Girona): el servidor sigue
  // devolviéndola bajo 08 (la FK no cambia), el escenario dice que ahora es de 17.
  const { h, afectados } = efectiva([mover("r1", ["municipio", "08019"], ["provincia", "17"])]);
  const deBarcelona = [ubi("08019", "Barcelona"), ubi("08015", "Badalona")]; // respuesta de 08
  const deGirona = [ubi("17079", "Girona")]; // respuesta de 17

  it("la provincia de destino lista el municipio entrante (pedido a su ámbito de ORIGEN)", () => {
    // Lo que hace `useUbicacionesInferiores`: la respuesta del foco más los items del origen.
    const hijos = hijosDe([...deGirona, ...deBarcelona], { codigo: "17", nivel: "provincia" }, "municipio", h);
    expect(hijos.map((x) => x.clave).sort()).toEqual(["08019", "17079"]);
  });

  it("la provincia de origen ya no lo lista, y conserva los demás", () => {
    const hijos = hijosDe(deBarcelona, { codigo: "08", nivel: "provincia" }, "municipio", h);
    expect(hijos.map((x) => x.clave)).toEqual(["08015"]);
  });

  it("el movimiento dice dónde ir a buscar al hijo y quién entra y sale", () => {
    expect(afectados.origenDe({ nivel: "municipio", codigo: "08019" })).toEqual({ nivel: "provincia", codigo: "08" });
    expect(afectados.entradasDe({ nivel: "provincia", codigo: "17" })).toEqual([{ nivel: "municipio", codigo: "08019" }]);
    expect(afectados.salidasDe({ nivel: "provincia", codigo: "08" })).toEqual([{ nivel: "municipio", codigo: "08019" }]);
  });

  it("el total de municipios sigue sin constar: una entrada no lo inventa", () => {
    // Con el gate de `childrenOf` la efectiva no enumera municipios (daría «1 de 1»).
    expect(totalInferiores({ codigo: "17", nivel: "provincia" }, h)).toBeNull();
    expect(totalEfectivo({ codigo: "17", nivel: "provincia" }, "municipio", H, afectados)).toBeNull();
  });
});

describe("core/inferiores · «N de M» con una provincia movida de comunidad", () => {
  // 01 (Álava) de la comunidad 16 a la 09; 17 (Girona) de la 09 a la 16.
  const { h, afectados } = efectiva([
    mover("r1", ["provincia", "01"], ["ccaa", "09"]),
    mover("r2", ["provincia", "17"], ["ccaa", "16"]),
  ]);

  it("M = hijos de la base − salidas + entradas", () => {
    // 09: {08,17} −17 +01 → 2; 16: {01} −01 +17 → 1.
    expect(totalEfectivo({ codigo: "AGG:ccaa:09", nivel: "ccaa" }, "provincia", H, afectados)).toBe(2);
    expect(totalEfectivo({ codigo: "16", nivel: "ccaa" }, "provincia", H, afectados)).toBe(1);
  });

  it("coincide con lo que enumera la jerarquía efectiva en los niveles completos", () => {
    expect(totalInferiores({ codigo: "09", nivel: "ccaa" }, h)).toBe(2);
    expect([...h.childrenOf("09", "ccaa")].sort()).toEqual(["01", "08"]);
  });

  it("con más entradas que salidas M crece, y puede quedar a cero", () => {
    const e = efectiva([mover("r1", ["provincia", "01"], ["ccaa", "09"])]);
    expect(totalEfectivo({ codigo: "09", nivel: "ccaa" }, "provincia", H, e.afectados)).toBe(3);
    expect(totalEfectivo({ codigo: "16", nivel: "ccaa" }, "provincia", H, e.afectados)).toBe(0);
  });

  it("los hijos listados cuadran con M", () => {
    const provincias = [ubi("08", "Barcelona"), ubi("17", "Girona"), ubi("01", "Álava")];
    const hijos = hijosDe(provincias, { codigo: "AGG:ccaa:09", nivel: "ccaa" }, "provincia", h);
    expect(hijos).toHaveLength(totalEfectivo({ codigo: "AGG:ccaa:09", nivel: "ccaa" }, "provincia", H, afectados)!);
  });

  it("sin reasignaciones es el total de siempre", () => {
    const e = efectiva([]);
    expect(totalEfectivo({ codigo: "AGG:ccaa:09", nivel: "ccaa" }, "provincia", H, e.afectados)).toBe(2);
  });
});

describe("core/inferiores · «N de M» de una comunidad virtual", () => {
  // «Independizar» Álava (01): la comunidad virtual «Álava» cuelga de España con ella dentro.
  const V = { id: "v", nivel: "ccaa", label: "Álava", color: "#6366f1", padre: { nivel: "nacion", codigo: "ES" } };
  const out = aplicarReasignaciones({
    data: DATA,
    base: H,
    reasignaciones: [mover("r1", ["provincia", "01"], ["ccaa", "VIR:v"])],
    virtuales: [V],
    anio: null,
  });
  const h = buildHierarchy(out.data);

  it("M de la virtual = sus hijos (la base no la conoce), con o sin su prefijo de agregado", () => {
    expect(totalEfectivo({ codigo: "VIR:v", nivel: "ccaa" }, "provincia", H, out.afectados)).toBe(1);
    expect(totalEfectivo({ codigo: "AGG:ccaa:VIR:v", nivel: "ccaa" }, "provincia", H, out.afectados)).toBe(1);
    expect(totalInferiores({ codigo: "VIR:v", nivel: "ccaa" }, h)).toBe(1);
  });

  it("los hijos listados cuadran con M", () => {
    const provincias = [ubi("08", "Barcelona"), ubi("17", "Girona"), ubi("01", "Álava")];
    const hijos = hijosDe(provincias, { codigo: "AGG:ccaa:VIR:v", nivel: "ccaa" }, "provincia", h);
    expect(hijos.map((x) => x.clave)).toEqual(["01"]);
  });

  it("la comunidad de origen, vacía, deja de contar como hija de España", () => {
    expect([...h.childrenOf("ES", "nacion")].sort()).toEqual(["09", "VIR:v"]);
    expect(totalEfectivo({ codigo: "16", nivel: "ccaa" }, "provincia", H, out.afectados)).toBe(0);
  });
});

describe("core/inferiores · «N de M» de una provincia virtual", () => {
  // «Independizar» dos municipios de Barcelona (08): una provincia virtual colgada de
  // Cataluña (09) con ellos dentro. La base no la conoce y nunca se le pide nada al servidor.
  const V = { id: "p", nivel: "provincia", label: "Enclave", color: "#6366f1", padre: { nivel: "ccaa", codigo: "09" } };
  const out = aplicarReasignaciones({
    data: DATA,
    base: H,
    reasignaciones: [
      mover("r1", ["municipio", "08019"], ["provincia", "VIR:p"]),
      mover("r2", ["municipio", "08015"], ["provincia", "VIR:p"]),
    ],
    virtuales: [V],
    anio: null,
  });
  const h = buildHierarchy(out.data);

  it("M = los municipios que entran en ella (la base no sabe cuántos tendría)", () => {
    expect(totalEfectivo({ codigo: "VIR:p", nivel: "provincia" }, "municipio", H, out.afectados)).toBe(2);
    // La de origen sigue sin constar: sus municipios no viajan en las aristas.
    expect(totalEfectivo({ codigo: "08", nivel: "provincia" }, "municipio", H, out.afectados)).toBeNull();
  });

  it("sus hijos (entradas, pedidas a su origen) cuadran con M; Barcelona ya no los lista", () => {
    const deBarcelona = [ubi("08019", "Barcelona"), ubi("08015", "Badalona"), ubi("08001", "Abrera")];
    const hijos = hijosDe(deBarcelona, { codigo: "VIR:p", nivel: "provincia" }, "municipio", h);
    expect(hijos.map((x) => x.clave).sort()).toEqual(["08015", "08019"]);
    expect(hijos).toHaveLength(totalEfectivo({ codigo: "VIR:p", nivel: "provincia" }, "municipio", H, out.afectados)!);
    expect(hijosDe(deBarcelona, { codigo: "08", nivel: "provincia" }, "municipio", h).map((x) => x.clave)).toEqual(["08001"]);
  });

  it("es una provincia más de su comunidad en la jerarquía efectiva", () => {
    expect([...h.childrenOf("09", "ccaa")].sort()).toEqual(["08", "17", "VIR:p"]);
    expect(h.parentOf("08019", "municipio")).toBe("VIR:p");
  });
});

describe("core/inferiores · «N de M» cuenta las virtuales que cuelgan del foco", () => {
  // Una virtual hija de un padre REAL no viene de ninguna reasignación a él (su padre es
  // dato de la propia virtual): ni la base ni `entradasDe` la ven, y el desglose la lista.
  it("una provincia virtual bajo una comunidad real suma (antes: «3 de 2»)", () => {
    const V = { id: "p", nivel: "provincia", label: "Enclave", color: "#6366f1", padre: { nivel: "ccaa", codigo: "09" } };
    const out = aplicarReasignaciones({
      data: DATA, base: H, virtuales: [V], anio: null,
      reasignaciones: [mover("r1", ["municipio", "08019"], ["provincia", "VIR:p"])],
    });
    const h = buildHierarchy(out.data);
    const hijos = hijosDe([ubi("08", "Barcelona"), ubi("17", "Girona"), ubi("VIR:p", "Enclave")], { codigo: "AGG:ccaa:09", nivel: "ccaa" }, "provincia", h);
    expect(hijos).toHaveLength(3);
    expect(totalEfectivo({ codigo: "AGG:ccaa:09", nivel: "ccaa" }, "provincia", H, out.afectados)).toBe(3);
    // Otra comunidad no la cuenta.
    expect(totalEfectivo({ codigo: "16", nivel: "ccaa" }, "provincia", H, out.afectados)).toBe(1);
  });

  it("una comunidad virtual bajo España suma (la raíz tiene un solo código: C14b quitó el del mapa)", () => {
    const data: HierarchyData = DATA;
    const base = buildHierarchy(data);
    const V = { id: "v", nivel: "ccaa", label: "Girona", color: "#6366f1", padre: { nivel: "nacion", codigo: "ES" } };
    const out = aplicarReasignaciones({
      data, base, virtuales: [V], anio: null,
      reasignaciones: [mover("r1", ["provincia", "17"], ["ccaa", "VIR:v"])],
    });
    const h = buildHierarchy(out.data);
    // 09 y 16 siguen (09 conserva Barcelona) y se les suma la virtual.
    expect([...h.childrenOf("ES", "nacion")].sort()).toEqual(["09", "16", "VIR:v"]);
    expect(totalEfectivo({ codigo: "ES", nivel: "nacion" }, "ccaa", base, out.afectados)).toBe(3);
  });
});

// ── En qué orden se leen ──────────────────────────────────────────────────────

describe("core/inferiores · orden", () => {
  const filas = [ubi("08", "Barcelona", 5), ubi("17", "Girona", 9), ubi("01", "Álava")];
  const valor = (it: ResultadoAmbito) => columnas(it).indicadores?.poblacion ?? null;
  const nombre = (it: ResultadoAmbito) => it.nombre;

  it("de mayor a menor valor, y las que no tienen dato al final", () => {
    expect(ordenarInferiores(filas, valor, nombre).map((f) => f.nombre)).toEqual([
      "Girona",
      "Barcelona",
      "Álava",
    ]);
  });

  it("sin dato activo manda el nombre, y no muta la lista original", () => {
    const orden = ordenarInferiores(filas, () => null, nombre).map((f) => f.nombre);
    expect(orden).toEqual(["Álava", "Barcelona", "Girona"]);
    expect(filas.map((f) => f.nombre)).toEqual(["Barcelona", "Girona", "Álava"]);
  });
});

// ── De qué ubicación se desglosa ──────────────────────────────────────────────

describe("core/inferiores · foco", () => {
  const base = { nivelActivo: "ccaa", nivelAmbito: null, nivelRaiz: "nacion" };

  it("una ubicación es del nivel PINTADO", () => {
    expect(focoInferioresDe({ ...base, fuente: "ubicacion", codigo: "AGG:ccaa:09" })).toEqual({
      codigo: "AGG:ccaa:09",
      nivel: "ccaa",
    });
  });

  it("un ámbito es del nivel de su ancestro de drill, no del pintado", () => {
    expect(
      focoInferioresDe({
        ...base,
        nivelActivo: "provincia",
        nivelAmbito: "ccaa",
        fuente: "ambito",
        codigo: "AGG:ccaa:09",
      }),
    ).toEqual({ codigo: "AGG:ccaa:09", nivel: "ccaa" });
  });

  it("la raíz se desglosa en comunidades", () => {
    expect(focoInferioresDe({ ...base, nivelActivo: "provincia", fuente: "raiz", codigo: "ES" })).toEqual({
      codigo: "ES",
      nivel: "nacion",
    });
  });

  it("un GRUPO no tiene inferiores: no es una unidad de la jerarquía", () => {
    expect(focoInferioresDe({ ...base, fuente: "grupo", codigo: "g1" })).toBeNull();
  });

  it("una FUSIÓN no se desglosa por la jerarquía: sus inferiores son sus miembros", () => {
    // Llega por la rama «ubicacion» (está en `items` con su código propio), pero
    // preguntarle a la jerarquía por «FUS:f1» no tiene sentido: ese desglose lo resuelve
    // `miembrosDeFusion` sobre los items sin fusionar.
    expect(focoInferioresDe({ ...base, fuente: "ubicacion", codigo: "FUS:f1" })).toBeNull();
  });

  it("en el nivel de los países, cualquier país se desglosa (fase 3, C12b, NIV-45): qué hay debajo lo dice la jerarquía", () => {
    // Antes solo la raíz (por su código): Francia no tenía desglose. Que no baje a las comunidades de
    // España lo decide `childLevel` con su código, no un corte aquí.
    expect(
      focoInferioresDe({ ...base, nivelActivo: "nacion", fuente: "ubicacion", codigo: "id:281571" }),
    ).toEqual({ codigo: "id:281571", nivel: "nacion" });
    expect(
      focoInferioresDe({ ...base, nivelActivo: "nacion", fuente: "ubicacion", codigo: "ES" }),
    ).toEqual({ codigo: "ES", nivel: "nacion" });
  });

  it("sin foco (o sin nivel del ámbito) no hay desglose", () => {
    expect(focoInferioresDe({ ...base, fuente: "ubicacion", codigo: null })).toBeNull();
    expect(focoInferioresDe({ ...base, fuente: null, codigo: "08" })).toBeNull();
    expect(focoInferioresDe({ ...base, fuente: "ambito", codigo: "08" })).toBeNull();
  });
});

// ── Qué hace clicar una ubicación inferior ────────────────────────────────────

describe("core/inferiores · acción", () => {
  it("si los hijos ya son el nivel pintado, basta con seleccionar", () => {
    expect(
      accionVerInferior({
        nivelActivo: "provincia",
        nivelFoco: "ccaa",
        nivelHijos: "provincia",
        codigoFoco: "AGG:ccaa:09",
      }),
    ).toEqual({ tipo: "seleccionar" });
  });

  it("si el foco ES lo pintado, se ENTRA en él (drillDown apila el nivel activo)", () => {
    expect(
      accionVerInferior({
        nivelActivo: "ccaa",
        nivelFoco: "ccaa",
        nivelHijos: "provincia",
        codigoFoco: "AGG:ccaa:09",
      }),
    ).toEqual({ tipo: "entrar", codigo: "09" });
  });

  it("si el foco es un ancestro lejano, se salta al nivel de los hijos", () => {
    // Viendo provincias con la raíz enfocada: sus hijas son CCAA, que no es lo pintado
    // y tampoco se puede «entrar» (drillDown bajaría de provincia a municipio).
    expect(
      accionVerInferior({
        nivelActivo: "provincia",
        nivelFoco: "nacion",
        nivelHijos: "ccaa",
        codigoFoco: "ES",
      }),
    ).toEqual({ tipo: "verNivel", nivel: "ccaa" });
  });
});

// ── La selección del Inspector incluye el desglose ────────────────────────────
// (Lo que un navegador guardó antes de que existiera lo descarta la v9 del layout:
// `persistLayout.test.ts`.)

describe("inspectorFields · el desglose está en las selecciones predeterminadas", () => {
  it("los presets lo incluyen", () => {
    for (const id of ["elecciones", "economia"]) {
      expect(itemsDePreset(id).map(itemKey)).toContain("rel:inferiores");
    }
  });
});

// ── El camino general: niveles, etiquetas y navegación (fase 3, C12b) ─────────

/** El mundo sin los niveles servidos bajo los países (aún no han llegado). */
// La jerarquía grabada ya viene compuesta de `/api/ubicaciones` (fase 3, C9b): el cliente ya no compone los niveles del mundo.
const jerarquiaDelMundoSinServidos = buildHierarchy(RESPUESTA_JERARQUIA);

describe("core/inferiores · por la jerarquía servida (fase 3, C12b)", () => {
  // El mundo con España por su escalera y los niveles servidos del mundo bajo los países (genéricos),
  // como en la app (`_nivelesCargados.ts`).
  const MUNDO = JERARQUIA_COMPUESTA;
  const ESPANA = CLAVE_PAIS.ESP;
  const FRANCIA = "id:281571";

  it("la profundidad de un nivel: la de la jerarquía o la de su propia clave (servido)", () => {
    expect(profundidadDelNivel("pais", MUNDO)).toBe(0);
    expect(profundidadDelNivel("ccaa", MUNDO)).toBe(1);
    expect(profundidadDelNivel("seccion", MUNDO)).toBe(4);
    expect(profundidadDelNivel("2", MUNDO)).toBe(2);
    expect(profundidadDelNivel("7", MUNDO)).toBe(7);
    expect(profundidadDelNivel("circunscripcion", MUNDO)).toBeNull();
  });

  it("las hijas servidas de una ubicación son las de la profundidad pedida, y sin respuesta no se sabe", () => {
    const u = (clave: string, profundidad: number) => ({ clave, nombre: clave, codigo: null, esquema: null, padre: FRANCIA, nHijos: 0, profundidad });
    const resp = { ubicaciones: [u("id:1", 1), u("id:2", 1), u("id:3", 2)] };
    expect(hijasServidas(resp, 1)?.map((x) => x.clave)).toEqual(["id:1", "id:2"]);
    expect(hijasServidas(resp, 3)).toEqual([]);
    expect(hijasServidas(undefined, 1)).toBeNull();
    expect(hijasServidas({ items: [] } as never, 1)).toBeNull();
    expect(hijasServidas(resp, null)).toBeNull();
  });

  it("la etiqueta de las hijas: la curada de la jerarquía o, si es la genérica, la de la cartografía de la unidad", () => {
    // Las provincias de España: la de la jerarquía.
    expect(etiquetaDeHijas("provincia", MUNDO, null)).toBe("Provincias");
    // Francia desde el mundo: el nivel 1 del mundo es genérico («Divisiones»); su cartografía dice «Regiones».
    const deFrancia = [{ clave: "1", etiqueta: "Región", etiquetaPlural: "Regiones", nUnidades: 13, conFrontera: true, nivelDato: "adm1" }];
    expect(etiquetaDeHijas("1", MUNDO, deFrancia as never)).toBe("Regiones");
    expect(etiquetaDeHijas("1", MUNDO, null)).toBe(etiquetaDeNivel(MUNDO, "1", "plur"));
    // La de otra profundidad no vale.
    expect(etiquetaDeHijas("2", MUNDO, deFrancia as never)).toBe(etiquetaDeNivel(MUNDO, "2", "plur"));
  });

  it("«ver …»: se entra en una unidad si tiene un nivel por debajo, sea cual sea el país (UI-28)", () => {
    expect(nivelAlEntrar("pais", ESPANA, MUNDO)).toBe("ccaa");
    expect(nivelAlEntrar("pais", FRANCIA, MUNDO)).toBe("1");
    expect(nivelAlEntrar("1", "id:564274", MUNDO)).toBe("2");
    expect(nivelAlEntrar("provincia", CLAVE_PROVINCIA["09"], MUNDO)).toBe("municipio");
    // La hoja no tiene por debajo; una unidad que dice no tener hijas tampoco.
    expect(nivelAlEntrar("seccion", "id:298610", MUNDO)).toBeNull();
    expect(nivelAlEntrar("pais", FRANCIA, MUNDO, { n_hijos: 0 })).toBeNull();
    expect(nivelAlEntrar("pais", FRANCIA, MUNDO, { n_hijos: 13 })).toBe("1");
    // Una fusión no es una unidad de la jerarquía.
    expect(nivelAlEntrar("provincia", "FUS:f1", MUNDO)).toBeNull();
    // Sin los niveles servidos (aún no han llegado), Francia no baja a las comunidades de España.
    expect(nivelAlEntrar("pais", FRANCIA, jerarquiaDelMundoSinServidos)).toBeNull();
  });

  it("en una vista con fecha solo valen los niveles de una cartografía con fecha (ronda 1)", () => {
    const deHoy = { cartografia: { id: "ign_es", conFecha: false } };
    const conFecha = { cartografia: { id: "openhistoricalmap", conFecha: true } };
    // El mapa de 1900: las comunidades de hoy no existían.
    expect(nivelesValenEnLaVista(deHoy, true)).toBe(false);
    expect(nivelesValenEnLaVista(conFecha, true)).toBe(true);
    // Sin fecha, valen.
    expect(nivelesValenEnLaVista(deHoy, false)).toBe(true);
    // Sin respuesta, no se sabe.
    expect(nivelesValenEnLaVista(undefined, true)).toBeNull();
  });

  it("«volver»: sube a donde sube `drillUp`, salvo desde los países y lo de encima sin drill (UI-27)", () => {
    expect(nivelAlVolver([{ nivel: "pais" }], "1", MUNDO)).toBe("pais");
    expect(nivelAlVolver([{ nivel: "provincia" }, { nivel: "municipio" }], "seccion", MUNDO)).toBe("municipio");
    expect(nivelAlVolver([{ nivel: "ccaa" }], "provincia", MUNDO)).toBe("ccaa");
    // Sin drill, el nivel de encima de la vista.
    expect(nivelAlVolver([], "provincia", MUNDO)).toBe("ccaa");
    expect(nivelAlVolver([], "ccaa", MUNDO)).toBe("pais");
    // El mapa mundial no vuelve a ningún sitio.
    expect(nivelAlVolver([], "pais", MUNDO)).toBeNull();
    expect(nivelAlVolver([], "subregion", MUNDO)).toBeNull();
  });
});
