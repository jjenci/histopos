import { describe, it, expect } from "vitest";
import {
  accionesMenuUbicacion,
  enlaceExploradorDeFeature,
  collapseDeAccion,
  etiquetaNivelDeFeature,
  nivelDeFeature,
  nivelDeclaradoDeProps,
  padreDeHijoDesplegado,
  padresDeclaradosDeDrill,
  padresDeclaradosDeFeature,
  padresDeclaradosDeProps,
  type ContextoMenuUbicacion,
} from "@/lib/core/menuUbicacion";
import { buildHierarchy } from "@/lib/core/hierarchy";
import { conDivisiones } from "./_nivelesServidos";
import { aplicarReasignaciones } from "@/lib/core/reasignacion";
import type { HierarchyData } from "@/lib/types";

// Etiquetas como las de `geo.nivel` (capitalizadas): el núcleo tiene que bajarlas a
// minúscula al meterlas en una frase, y eso se comprueba en los asserts.
const HDATA: HierarchyData = {
  niveles: [
    { key: "nacion", depth: -1, entityType: "nacion", labelSing: "País", labelPlur: "Países" },
    { key: "ccaa", depth: 0, entityType: "ca", labelSing: "Comunidad autónoma", labelPlur: "Comunidades autónomas" },
    { key: "provincia", depth: 1, entityType: "provincia", labelSing: "Provincia", labelPlur: "Provincias" },
    { key: "municipio", depth: 2, entityType: "municipio", labelSing: "Municipio", labelPlur: "Municipios" },
  ],
  // Cataluña (09) = {08,17,25,43}. La provincia 99 queda a propósito sin arista.
  edges: [
    ["08", "09"], ["17", "09"], ["25", "09"], ["43", "09"],
  ].map(([p, c]) => ({ hijoCodigo: p, hijoNivel: "provincia", padreCodigo: c, padreNivel: "ccaa" })),
};
const hierarchy = buildHierarchy(HDATA);

/** Un municipio desplegado en su provincia: su `padre` servido y su nivel de hija (fase 3, C7). */
const MUNICIPIO_DESPLEGADO = { padre: "08", nivel_hijo: "municipio" };
/**
 * Una sección de la capa del zoom (fase 3, C8: por el camino general): su nivel de hija, como las que
 * pinta la composición, y su municipio servido; ya no sus códigos de municipio y de provincia.
 */
const SECCION_LOD = {
  nivel_hijo: "seccion",
  padre: "08001",
  // La cadena que estampa la capa del zoom: su municipio y la provincia de éste.
  ancestros: JSON.stringify([{ nivel: "municipio", codigo: "08001" }, { nivel: "provincia", codigo: "08" }]),
};

function ctx(over: Partial<ContextoMenuUbicacion> = {}): ContextoMenuUbicacion {
  return {
    codigo: "08",
    props: null,
    nivel: "provincia",
    hierarchy,
    gestoDetallePosible: true,
    expandidas: [],
    enGrupoActivo: false,
    topeGruposAlcanzado: false,
    ...over,
  };
}

const por = (as: ReturnType<typeof accionesMenuUbicacion>, id: string) => as.find((a) => a.id === id)!;

describe("core/accionesMenuUbicacion — forma del menú", () => {
  it("devuelve SIEMPRE las cinco entradas y en el mismo orden", () => {
    const casos = [
      ctx(),
      ctx({ gestoDetallePosible: false }),
      ctx({ codigo: "AGG:ccaa:09" }),
      ctx({ codigo: "08001", props: MUNICIPIO_DESPLEGADO }),
      ctx({ codigo: "FUS:abc" }),
    ];
    for (const c of casos) {
      expect(accionesMenuUbicacion(c).map((a) => a.id)).toEqual([
        "inferiores",
        "superior",
        "grupo",
        "reasignar",
        "independizar",
      ]);
    }
  });

  it("toda entrada deshabilitada trae su motivo escrito", () => {
    const casos = [ctx({ gestoDetallePosible: false }), ctx({ codigo: "AGG:ccaa:09" }), ctx({ codigo: "FUS:x" })];
    for (const c of casos) {
      for (const a of accionesMenuUbicacion(c)) {
        if (a.deshabilitada) expect(a.motivo, `${a.id} sin motivo`).toBeTruthy();
      }
    }
  });
});

describe("core/accionesMenuUbicacion — unidad base", () => {
  it("una provincia sin desplegar ofrece ver sus municipios y agrupar en su comunidad", () => {
    const as = accionesMenuUbicacion(ctx());
    expect(por(as, "inferiores")).toMatchObject({ etiqueta: "Ver sus municipios", deshabilitada: false });
    expect(por(as, "superior")).toMatchObject({
      etiqueta: "Agrupar con su comunidad autónoma",
      deshabilitada: false,
    });
  });

  it("una provincia YA desplegada ofrece ocultar sus municipios (el gesto es un toggle)", () => {
    const as = accionesMenuUbicacion(ctx({ expandidas: ["08"] }));
    expect(por(as, "inferiores").etiqueta).toBe("Ocultar sus municipios");
    expect(por(as, "inferiores").deshabilitada).toBe(false);
  });

  it("sin padre conocido, agrupar hacia arriba se apaga en vez de no hacer nada", () => {
    const as = accionesMenuUbicacion(ctx({ codigo: "99" }));
    expect(por(as, "superior").deshabilitada).toBe(true);
    expect(por(as, "inferiores").deshabilitada).toBe(false);
  });

  it("agrupar solo donde la frontera agrupa (`padreAgrupable`, C11): un municipio no se agrupa en su provincia (C12a ronda 2)", () => {
    // Sin ámbito: las provincias no se componen en el cliente de sus municipios (su nivel no se enumera).
    const sinAmbito = accionesMenuUbicacion(ctx({ nivel: "municipio", codigo: "08001", props: { padre: "08" } }));
    expect(por(sinAmbito, "superior")).toMatchObject({ deshabilitada: true, motivo: "Esta vista no agrupa por provincias" });
    // Dentro de su provincia (el ámbito): ya se está dentro.
    const enSuProvincia = accionesMenuUbicacion(
      ctx({ nivel: "municipio", codigo: "08001", props: { padre: "08" }, drillPath: [{ nivel: "provincia", codigo: "08" }] }),
    );
    expect(por(enSuProvincia, "superior")).toMatchObject({
      deshabilitada: true,
      motivo: "Ya se está dentro de su provincia: sube de nivel para verla entera",
    });
    // Una provincia sin ámbito sí: sus comunidades se componen de sus provincias.
    expect(por(accionesMenuUbicacion(ctx()), "superior").deshabilitada).toBe(false);
    // …y dentro de una comunidad, no: el padre es el ámbito mismo.
    expect(por(accionesMenuUbicacion(ctx({ drillPath: [{ nivel: "ccaa", codigo: "09" }] })), "superior").deshabilitada).toBe(true);
  });

  it("en el nivel hoja no se ofrece bajar más", () => {
    const as = accionesMenuUbicacion(ctx({ nivel: "municipio", codigo: "08001" }));
    expect(por(as, "inferiores").deshabilitada).toBe(true);
  });
});

describe("core/accionesMenuUbicacion — hijo ya pintado", () => {
  it("un municipio de una provincia desplegada sube: vuelve a ver la provincia sin desglosar", () => {
    const as = accionesMenuUbicacion(
      ctx({ codigo: "08001", props: MUNICIPIO_DESPLEGADO, expandidas: ["08"] }),
    );
    expect(por(as, "superior")).toMatchObject({
      etiqueta: "Volver a ver su provincia sin desglosar",
      deshabilitada: false,
    });
    // Lo que NO puede pasar: prometer un desglose que el gesto no hace. (Es una hija pintada por la
    // composición, `nivel_hijo`: aquí no hay nivel debajo de los municipios.)
    expect(por(as, "inferiores").deshabilitada).toBe(true);
    expect(por(as, "inferiores").motivo).toBe("No hay un nivel por debajo de este");
  });

  it("en la vista por comunidades, una provincia hija vuelve a su comunidad sin desglosar", () => {
    const as = accionesMenuUbicacion(ctx({ nivel: "ccaa", codigo: "08", expandidas: ["09"] }));
    expect(por(as, "superior").etiqueta).toBe("Volver a ver su comunidad autónoma sin desglosar");
    expect(por(as, "inferiores").deshabilitada).toBe(true);
  });
});

describe("core/accionesMenuUbicacion — agregados", () => {
  it("una comunidad agrupada (vista por provincias) solo ofrece deshacer la agrupación", () => {
    const as = accionesMenuUbicacion(ctx({ codigo: "AGG:ccaa:09" }));
    expect(por(as, "inferiores")).toMatchObject({
      etiqueta: "Deshacer la agrupación: ver sus provincias",
      deshabilitada: false,
    });
    expect(por(as, "superior").deshabilitada).toBe(true);
    expect(por(as, "superior").motivo).toBe("Ya está agrupada en su comunidad autónoma");
  });

  it("en la vista por comunidades, una comunidad es unidad base (por su clave, no un agregado) y se despliega", () => {
    const as = accionesMenuUbicacion(ctx({ nivel: "ccaa", codigo: "09" }));
    expect(por(as, "inferiores").etiqueta).toBe("Ver sus provincias");
    expect(por(as, "inferiores").deshabilitada).toBe(false);
    // El país entero no se agrupa: el gesto no lo hace, así que no se ofrece.
    expect(por(as, "superior").deshabilitada).toBe(true);
  });

  it("una comunidad que cuelga de la raíz no se agrupa en ella, y lo dice", () => {
    const conRaiz = buildHierarchy({
      ...HDATA,
      edges: [...HDATA.edges, { hijoCodigo: "09", hijoNivel: "ccaa", padreCodigo: "id:281531", padreNivel: "nacion" }],
      raiz: { codigo: "id:281531", nombre: "España", nivel: "nacion" },
    });
    const as = accionesMenuUbicacion(ctx({ nivel: "ccaa", codigo: "09", hierarchy: conRaiz }));
    expect(por(as, "superior").deshabilitada).toBe(true);
    // Con su nivel y su nombre, no «el país entero» (fase 3, C12a, NIV-41).
    expect(por(as, "superior").motivo).toBe("Su país, España, ya es lo más alto del mapa: no se agrupa");
  });

  it("una comunidad base ya desplegada ofrece ocultar sus provincias", () => {
    const as = accionesMenuUbicacion(ctx({ nivel: "ccaa", codigo: "09", expandidas: ["09"] }));
    expect(por(as, "inferiores").etiqueta).toBe("Ocultar sus provincias");
  });
});

describe("core/accionesMenuUbicacion — fuera de alcance", () => {
  it("fuera de la vista de toda España apaga las dos de nivel, no el grupo", () => {
    const as = accionesMenuUbicacion(ctx({ gestoDetallePosible: false }));
    expect(por(as, "inferiores").deshabilitada).toBe(true);
    expect(por(as, "superior").deshabilitada).toBe(true);
    // Sin raíz no hay niveles en que opere la frontera que nombrar.
    expect(por(as, "inferiores").motivo).toBe("Solo en las vistas completas");
    expect(por(as, "grupo").deshabilitada).toBe(false);
  });

  it("el motivo nombra los niveles en que opera la frontera, por la jerarquía (NIV-41)", () => {
    // Los de la rama de la raíz con que se componen sus agregados y el de la raíz, por su etiqueta: ya
    // no «países, comunidades o provincias» escrito a mano.
    const as = accionesMenuUbicacion(ctxMundo({ gestoDetallePosible: false, nivel: "municipio", codigo: "08001", props: null }));
    expect(por(as, "inferiores").motivo).toBe("Solo en las vistas completas: países, comunidades autónomas o provincias");
  });

  it("una ubicación fusionada no se desglosa", () => {
    const as = accionesMenuUbicacion(ctx({ codigo: "FUS:abc" }));
    expect(por(as, "inferiores").deshabilitada).toBe(true);
    expect(por(as, "superior").deshabilitada).toBe(true);
    expect(por(as, "grupo").deshabilitada).toBe(false);
  });
});

describe("core/accionesMenuUbicacion — grupo", () => {
  it("nombra la acción según si ya está dentro", () => {
    expect(por(accionesMenuUbicacion(ctx()), "grupo").etiqueta).toBe("Añadir a grupo");
    expect(por(accionesMenuUbicacion(ctx({ enGrupoActivo: true })), "grupo").etiqueta).toBe(
      "Quitar del grupo",
    );
  });

  it("con el tope de grupos alcanzado y ninguno activo, se apaga con motivo", () => {
    const a = por(accionesMenuUbicacion(ctx({ topeGruposAlcanzado: true })), "grupo");
    expect(a.deshabilitada).toBe(true);
    expect(a.motivo).toBeTruthy();
  });
});

describe("core/collapseDeAccion", () => {
  it("mapea cada eje al gesto de detalle correspondiente", () => {
    expect(collapseDeAccion("inferiores")).toBe(false);
    expect(collapseDeAccion("superior")).toBe(true);
  });
});

describe("core/nivelDeFeature", () => {
  it("una unidad base es del nivel de la vista", () => {
    expect(nivelDeFeature("08", null, "provincia", hierarchy)).toBe("provincia");
  });

  it("un agregado en la vista por provincias es del nivel de encima", () => {
    expect(nivelDeFeature("AGG:ccaa:09", null, "provincia", hierarchy)).toBe("ccaa");
  });

  it("en la vista por comunidades, la comunidad ES la unidad base", () => {
    expect(nivelDeFeature("09", null, "ccaa", hierarchy)).toBe("ccaa");
  });

  it("en la vista por comunidades, una provincia desplegada es la hija de su comunidad por las aristas", () => {
    expect(nivelDeFeature("08", null, "ccaa", hierarchy)).toBe("provincia");
    expect(padreDeHijoDesplegado("08", null, "ccaa", hierarchy)).toBe("09");
  });

  it("un hijo desplegado es del nivel de debajo", () => {
    expect(nivelDeFeature("08001", MUNICIPIO_DESPLEGADO, "provincia", hierarchy)).toBe("municipio");
    // Un municipio dice su provincia (`padre`, servido); ya no por `provincia_codigo_ine` (fase 3, C7).
    expect(padreDeHijoDesplegado("08001", MUNICIPIO_DESPLEGADO, "provincia", hierarchy)).toBe("08");
    // Sin `nivel_hijo` no es una hija desplegada: un municipio de la vista por municipios.
    expect(padreDeHijoDesplegado("08001", { padre: "08" }, "municipio", hierarchy)).toBeNull();
    expect(nivelDeFeature("08", null, "ccaa", hierarchy)).toBe("provincia");
  });

  it("una sección del LOD dice su nivel (`nivel_hijo`): es una sección, no un municipio", () => {
    expect(nivelDeFeature("0800101001", SECCION_LOD, "provincia", hierarchy)).toBe("seccion");
    // Ya no la delatan sus códigos de antes: sin su nivel, una feature con ellos no es una sección.
    expect(nivelDeFeature("0800101001", { municipio_codigo_ine: "08001", padre: "08001" }, "provincia", hierarchy)).not.toBe("seccion");
    expect(nivelDeFeature("08001", MUNICIPIO_DESPLEGADO, "provincia", hierarchy)).toBe("municipio");
  });

  it("una fusión no pertenece a ningún nivel de la jerarquía", () => {
    expect(nivelDeFeature("FUS:abc", null, "provincia", hierarchy)).toBeNull();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Mapa mundial (nivel `pais`), con la subregión ONU por encima (migración 055).
//
// Es la jerarquía tal y como la ve el cliente: se pasa por `jerarquiaDeUbicaciones`, que
// renombra `nacion` a `pais` y ABRE LA RAMA del mundo (las divisiones `adm1` cuelgan de
// cualquier país que no sea la raíz). La escalera queda subregión → país → {ccaa | adm1}.
// Los dos espacios de códigos conviven a propósito: el mundo llama a España `ESP` y la
// raíz de la jerarquía electoral es `ES`.
// ─────────────────────────────────────────────────────────────────────────────
const HDATA_MUNDO: HierarchyData = {
  niveles: [
    { key: "subregion", depth: -2, entityType: "subregion", labelSing: "Subregión", labelPlur: "Subregiones" },
    { key: "nacion", depth: -1, entityType: "nacion", labelSing: "País", labelPlur: "Países" },
    { key: "ccaa", depth: 0, entityType: "ca", labelSing: "Comunidad autónoma", labelPlur: "Comunidades autónomas" },
    { key: "provincia", depth: 1, entityType: "provincia", labelSing: "Provincia", labelPlur: "Provincias" },
  ],
  edges: [
    ...[["08", "09"], ["17", "09"]].map(([p, c]) => ({
      hijoCodigo: p, hijoNivel: "provincia", padreCodigo: c, padreNivel: "ccaa",
    })),
    // ATF (territorios deshabitados) queda a propósito sin subregión.
    // La raíz, una vez y por su clave (aquí, su ISO-3 como clave de prueba): fase 3, C9a.
    ...[["ESP", "039"], ["FRA", "155"]].map(([h, p]) => ({
      hijoCodigo: h, hijoNivel: "nacion", padreCodigo: p, padreNivel: "subregion",
    })),
  ],
  raiz: { codigo: "ESP", nombre: "España", nivel: "nacion" },
};
const hMundo = buildHierarchy(conDivisiones(HDATA_MUNDO));

function ctxMundo(over: Partial<ContextoMenuUbicacion> = {}): ContextoMenuUbicacion {
  return {
    codigo: "FRA",
    props: { iso_a2: "FR" },
    nivel: "pais",
    hierarchy: hMundo,
    gestoDetallePosible: true,
    expandidas: [],
    enGrupoActivo: false,
    topeGruposAlcanzado: false,
    hayDivisiones: true,
    ...over,
  };
}

describe("core/accionesMenuUbicacion — mapa mundial", () => {
  it("un país ofrece desglosarse en divisiones y agruparse en su subregión", () => {
    const as = accionesMenuUbicacion(ctxMundo());
    expect(por(as, "inferiores").etiqueta).toBe("Ver sus divisiones");
    expect(por(as, "inferiores").deshabilitada).toBe(false);
    expect(por(as, "superior").etiqueta).toBe("Agrupar con su subregión");
    expect(por(as, "superior").deshabilitada).toBe(false);
  });

  it("España se desglosa en sus COMUNIDADES, no en «divisiones»", () => {
    // El puente entre los dos espacios de códigos es el `iso_a2` de la feature: es lo
    // único que dice que este país es la raíz de la jerarquía electoral y que, por
    // tanto, sus hijas son ubicaciones con datos.
    const as = accionesMenuUbicacion(ctxMundo({ codigo: "ESP", props: { iso_a2: "ES" } }));
    expect(por(as, "inferiores").etiqueta).toBe("Ver sus comunidades autónomas");
    expect(por(as, "superior").etiqueta).toBe("Agrupar con su subregión");
  });

  it("un país ya desplegado ofrece ocultarlo (el gesto es un toggle)", () => {
    const as = accionesMenuUbicacion(ctxMundo({ expandidas: ["FRA"] }));
    expect(por(as, "inferiores").etiqueta).toBe("Ocultar sus divisiones");
  });

  it("sin subregión conocida no se ofrece agrupar", () => {
    const as = accionesMenuUbicacion(ctxMundo({ codigo: "ATF", props: { iso_a2: "TF" } }));
    expect(por(as, "superior").deshabilitada).toBe(true);
    expect(por(as, "superior").motivo).toBe("No se sabe a qué unidad superior pertenece");
    // Desglosar sigue en pie: la geometría de sus divisiones no depende de la subregión.
    expect(por(as, "inferiores").deshabilitada).toBe(false);
  });

  it("una cartografía sin divisiones internas apaga el desglose CON motivo", () => {
    const as = accionesMenuUbicacion(ctxMundo({ hayDivisiones: false }));
    expect(por(as, "inferiores").deshabilitada).toBe(true);
    // Con lo que dibuja la vista por su nombre (NIV-41).
    expect(por(as, "inferiores").motivo).toBe("Esta cartografía dibuja países, pero no sus divisiones internas");
    // Agrupar no depende de que la fuente traiga divisiones: la subregión se une desde
    // las fronteras de país que esa misma fuente sí dibuja.
    expect(por(as, "superior").deshabilitada).toBe(false);
  });

  it("una subregión agrupada solo ofrece deshacer la agrupación", () => {
    const as = accionesMenuUbicacion(ctxMundo({ codigo: "AGG:subregion:155", props: null }));
    expect(por(as, "inferiores").etiqueta).toBe("Deshacer la agrupación: ver sus países");
    expect(por(as, "inferiores").deshabilitada).toBe(false);
    expect(por(as, "superior").deshabilitada).toBe(true);
    expect(por(as, "superior").motivo).toBe("Ya está agrupada en su subregión");
  });

  it("una comunidad pintada dentro de España desplegada es HIJA, no un agregado", () => {
    // En el mapa mundial no es el padre colapsado de nada: es una hija, con su nivel y su padre (el país
    // efectivo) como cualquier hija desplegada desde el mundo (fase 3, C9a, NIV-51: ya no lleva su país
    // estampado aparte). Confundirlas invertiría el gesto.
    const as = accionesMenuUbicacion(
      ctxMundo({ codigo: "09", props: { padre: "ESP", nivel_hijo: "ccaa", desplegado_de: "ESP" } }),
    );
    expect(por(as, "superior").etiqueta).toBe("Volver a ver su país sin desglosar");
    expect(por(as, "superior").deshabilitada).toBe(false);
    // Como la región de un país cualquiera desplegada desde el mundo, se puede seguir bajando: a sus
    // provincias, que dice la jerarquía.
    expect(por(as, "inferiores").etiqueta).toBe("Ver sus provincias");
    expect(por(as, "inferiores").deshabilitada).toBe(false);
  });

  it("una división de un país desplegado sin hijas dice que no hay nada más fino", () => {
    // `n_hijos` lo estampa `/api/geom`: una ADM1 sin ADM2 debajo es el fondo de la
    // cartografía, y es lo único que se dice «no hay más fino».
    const as = accionesMenuUbicacion(
      ctxMundo({ codigo: "id:4210", props: { padre: "FRA", profundidad: 1, n_hijos: 0 } }),
    );
    expect(por(as, "superior").etiqueta).toBe("Volver a ver su país sin desglosar");
    expect(por(as, "inferiores").deshabilitada).toBe(true);
    expect(por(as, "inferiores").motivo).toBe("No hay divisiones más finas en esta cartografía");
  });

  it("una división de un país desplegado CON hijas se desglosa entrando en el país", () => {
    // `componerFrontera` compone un escalón por gesto (base + hijos directos): para
    // ver las ADM2 de una ADM1 pintada dentro de Francia hay que entrar en Francia.
    const as = accionesMenuUbicacion(
      ctxMundo({ codigo: "id:493", props: { padre: "FRA", profundidad: 1, n_hijos: 8 } }),
    );
    expect(por(as, "superior").etiqueta).toBe("Volver a ver su país sin desglosar");
    expect(por(as, "inferiores").deshabilitada).toBe(true);
    expect(por(as, "inferiores").motivo).toBe("Entra en su país para desglosarla");
  });

  it("nivelDeFeature distingue subregión agrupada, país e hija", () => {
    expect(nivelDeFeature("FRA", { iso_a2: "FR" }, "pais", hMundo)).toBe("pais");
    expect(nivelDeFeature("AGG:subregion:155", null, "pais", hMundo)).toBe("subregion");
    expect(nivelDeFeature("09", { padre: "ESP", nivel_hijo: "ccaa" }, "pais", hMundo)).toBe("ccaa");
    // Una región francesa NO es un nivel del catálogo español.
    expect(nivelDeFeature("id:493", { padre: "FRA", profundidad: 1 }, "pais", hMundo)).toBe("1");
    // Con `nivel_adm` la feature dice su nivel ella misma, sea cual sea la vista.
    expect(nivelDeFeature("id:493", { padre: "FRA", profundidad: 1 }, "pais", hMundo)).toBe("1");
    expect(nivelDeFeature("id:7001", { padre: "id:493", profundidad: 2 }, "1", hMundo)).toBe("2");
    expect(nivelDeFeature("id:493", { padre: "FRA", profundidad: 1 }, "1", hMundo)).toBe("1");
  });

  it("una división del mundo no se anuncia como «Comunidad autónoma»", () => {
    // La escalera de `geo.nivel` es la española: bajo un país cualquiera, `childLevel`
    // responde "ccaa" y rotular con eso convertía Hauts-de-France en una comunidad.
    expect(etiquetaNivelDeFeature("id:493", { padre: "FRA", profundidad: 1 }, "pais", hMundo)).toBe("División");
    expect(etiquetaNivelDeFeature("09", { padre: "ESP", nivel_hijo: "ccaa" }, "pais", hMundo)).toBe("Comunidad autónoma");
    expect(etiquetaNivelDeFeature("FRA", { iso_a2: "FR" }, "pais", hMundo)).toBe("País");
    expect(etiquetaNivelDeFeature("AGG:subregion:155", null, "pais", hMundo)).toBe("Subregión");
  });

  it("REGRESIÓN: en la vista por provincias, `AGG:ccaa:09` sigue siendo el padre colapsado", () => {
    // El desempate por nivel del agregado no debe cambiar el caso español.
    const as = accionesMenuUbicacion(ctx({ codigo: "AGG:ccaa:09", nivel: "provincia" }));
    expect(por(as, "inferiores").etiqueta).toBe("Deshacer la agrupación: ver sus provincias");
    expect(por(as, "superior").motivo).toBe("Ya está agrupada en su comunidad autónoma");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// «Cambiar de … (solo en este escenario)»: estado de la vista, no la BD. Vale para
// cualquier ubicación que tenga un nivel por encima; se apaga solo por razones
// ESTRUCTURALES y las dos se PINTAN. No hay lista de niveles ni «llega más adelante».
// ─────────────────────────────────────────────────────────────────────────────
describe("core/accionesMenuUbicacion — mover de padre en el escenario (reasignar)", () => {
  // Con sección: el catálogo real la trae bajo municipio.
  const hSeccion = buildHierarchy({
    niveles: [
      ...HDATA.niveles,
      { key: "seccion", depth: 3, entityType: "seccion", labelSing: "Sección", labelPlur: "Secciones" },
    ],
    edges: HDATA.edges,
  });
  const hMundoAdm = buildHierarchy(
    conDivisiones({
      niveles: [{ key: "nacion", depth: -1, entityType: "nacion", labelSing: "País", labelPlur: "Países" }],
      edges: [],
      raiz: { codigo: "ESP", nombre: "España", nivel: "nacion" },
    }),
  );

  it("una provincia se puede mover, y lo dice con el nombre del nivel de arriba", () => {
    const a = por(accionesMenuUbicacion(ctx()), "reasignar");
    expect(a.deshabilitada).toBe(false);
    expect(a.motivo).toBeUndefined();
    expect(a.etiqueta).toBe("Cambiar de comunidad autónoma (solo en este escenario)");
  });

  it("un país se puede mover a otra unidad superior de su nivel", () => {
    // El padre de «país» lo pone la jerarquía del mundo, no el menú.
    const h = buildHierarchy({
      niveles: [
        { key: "subregion", depth: -1, entityType: "subregion", labelSing: "Subregión", labelPlur: "Subregiones" },
        { key: "pais", depth: 0, entityType: "pais", labelSing: "País", labelPlur: "Países" },
      ],
      edges: [],
    });
    const a = por(accionesMenuUbicacion(ctx({ codigo: "FRA", nivel: "pais", hierarchy: h })), "reasignar");
    expect(a.deshabilitada).toBe(false);
    expect(a.etiqueta).toBe("Cambiar de subregión (solo en este escenario)");
  });

  it("un municipio se puede mover a otra provincia", () => {
    const a = por(accionesMenuUbicacion(ctx({ codigo: "08001", nivel: "municipio" })), "reasignar");
    expect(a.deshabilitada).toBe(false);
    expect(a.etiqueta).toBe("Cambiar de provincia (solo en este escenario)");
  });

  it("una sección del zoom LOD (con su `nivel_hijo`) se mueve a otro municipio", () => {
    const props = SECCION_LOD;
    // Su padre es su municipio (su `padre`, servido), y es una SECCIÓN.
    expect(nivelDeFeature("0800101001", props, "provincia", hSeccion)).toBe("seccion");
    expect(padreDeHijoDesplegado("0800101001", props, "provincia", hSeccion)).toBe("08001");
    const as = accionesMenuUbicacion(ctx({ codigo: "0800101001", props, hierarchy: hSeccion }));
    expect(por(as, "reasignar")).toMatchObject({
      deshabilitada: false,
      etiqueta: "Cambiar de municipio (solo en este escenario)",
    });
    expect(por(as, "independizar").deshabilitada).toBe(false);
    // Y una sección como unidad base de la vista de secciones, también.
    const base = accionesMenuUbicacion(ctx({ codigo: "0800101001", nivel: "seccion", hierarchy: hSeccion }));
    expect(por(base, "reasignar").deshabilitada).toBe(false);
  });

  it("una división del mundo (adm1) se puede mover a otro país", () => {
    const props = { profundidad: 1, padre: "FRA" };
    expect(nivelDeFeature("id:493", props, "1", hMundoAdm)).toBe("1");
    const as = accionesMenuUbicacion(ctx({ codigo: "id:493", nivel: "1", props, hierarchy: hMundoAdm }));
    expect(por(as, "reasignar").deshabilitada).toBe(false);
    expect(por(as, "reasignar").etiqueta).toBe("Cambiar de país (solo en este escenario)");
    // …y una adm2, a otra adm1.
    const adm2 = accionesMenuUbicacion(
      ctx({ codigo: "id:7001", nivel: "2", props: { profundidad: 2, padre: "id:493" }, hierarchy: hMundoAdm }),
    );
    expect(por(adm2, "reasignar").deshabilitada).toBe(false);
  });

  it("una comunidad se puede mover: en la vista por comunidades y como agregado", () => {
    for (const c of [ctx({ codigo: "09", nivel: "ccaa" }), ctx({ codigo: "AGG:ccaa:09" })]) {
      const a = por(accionesMenuUbicacion(c), "reasignar");
      expect(a.deshabilitada, c.nivel).toBe(false);
      expect(a.motivo).toBeUndefined();
      expect(a.etiqueta).toBe("Cambiar de país (solo en este escenario)");
    }
  });

  it("una fusión no cuelga de la jerarquía: se deshace antes", () => {
    const a = por(accionesMenuUbicacion(ctx({ codigo: "FUS:abc" })), "reasignar");
    expect(a.deshabilitada).toBe(true);
    expect(a.motivo).toBe("Una ubicación fusionada no cuelga de la jerarquía: deshaz la fusión antes");
  });

  it("el nivel más alto no tiene a dónde ir", () => {
    const a = por(accionesMenuUbicacion(ctx({ codigo: "ES", nivel: "nacion" })), "reasignar");
    expect(a.deshabilitada).toBe(true);
    expect(a.motivo).toBe("Ya es el nivel más alto del mapa");
    // La subregión del mundo es la cima de su rama.
    const sub = por(
      accionesMenuUbicacion(ctxMundo({ codigo: "AGG:subregion:155", props: null })),
      "reasignar",
    );
    expect(sub.deshabilitada).toBe(true);
    expect(sub.motivo).toBe("Ya es el nivel más alto del mapa");
  });

  it("un país estampado aparte ya no hace de una feature la hija de nadie (fase 3, C9a)", () => {
    // Lo estampaba el despliegue propio de España desde el mundo (`pais_iso3`, NIV-51): España se
    // despliega como cualquier país y sus hijas dicen su nivel y su padre como las demás. Sin eso,
    // una feature del último nivel es una unidad de su vista.
    const c = ctx({ codigo: "08001", props: { pais_iso3: "08" }, nivel: "municipio" });
    expect(nivelDeFeature(c.codigo, c.props, c.nivel, hierarchy)).toBe("municipio");
    expect(padreDeHijoDesplegado("08001", c.props, c.nivel, hierarchy)).toBeNull();
  });

  it("NO depende de `gestoDetallePosible`: eso apaga el gesto de nivel, no la jerarquía", () => {
    // Con la arista comunidad → país: independizar necesita saber de quién cuelga la comunidad.
    const hAbuelo = buildHierarchy({
      ...HDATA,
      edges: [...HDATA.edges, { hijoCodigo: "09", hijoNivel: "ccaa", padreCodigo: "ES", padreNivel: "nacion" }],
    });
    const as = accionesMenuUbicacion(ctx({ gestoDetallePosible: false, hierarchy: hAbuelo }));
    expect(por(as, "inferiores").deshabilitada).toBe(true);
    expect(por(as, "reasignar").deshabilitada).toBe(false);
    expect(por(as, "independizar").deshabilitada).toBe(false);
    // Sin ella no se sabe a qué colgaría la unidad nueva, y se dice.
    expect(por(accionesMenuUbicacion(ctx({ gestoDetallePosible: false })), "independizar").motivo).toBe(
      "No se sabe a qué unidad superior pertenece",
    );
  });

  it("toda variante apagada trae su motivo, en todas las ramas del menú", () => {
    const casos = [
      ctx({ gestoDetallePosible: false, codigo: "ES", nivel: "nacion" }),
      ctx({ codigo: "08001", props: { pais_iso3: "08" }, nivel: "municipio" }),
      ctx({ codigo: "FUS:x" }),
    ];
    for (const c of casos) {
      for (const id of ["reasignar", "independizar"]) {
        const a = por(accionesMenuUbicacion(c), id);
        if (a.deshabilitada) expect(a.motivo, `${id} ${c.codigo}`).toBeTruthy();
      }
    }
  });

  it("ya no queda rastro de fases en ningún motivo del menú", () => {
    const casos = [
      ctx(), ctx({ codigo: "09", nivel: "ccaa" }), ctx({ codigo: "08001", nivel: "municipio" }),
      ctx({ codigo: "ES", nivel: "nacion" }), ctx({ codigo: "FUS:x" }), ctx({ codigo: "VIR:v", nivel: "ccaa" }),
    ];
    for (const c of casos) {
      for (const a of accionesMenuUbicacion(c)) {
        expect(a.motivo ?? "", `${a.id} ${c.codigo}`).not.toMatch(/más adelante|todavía/i);
      }
    }
  });
});

describe("core/enlaceExploradorDeFeature — el puente al explorador de agentes", () => {
  it("una ubicación con nombre lleva a /explorador/ir con su (nivel, código) oficial", async () => {
    const { enlaceExploradorDeFeature } = await import("@/lib/core/menuUbicacion");
    expect(enlaceExploradorDeFeature("08", null, "provincia", hierarchy)).toBe(
      "/explorador/ir?nivel=provincia&codigo=08",
    );
    // Un municipio desplegado dentro de su provincia: el nivel es el de la feature, no
    // el de la vista, y el código va sin prefijos.
    expect(enlaceExploradorDeFeature("08001", MUNICIPIO_DESPLEGADO, "provincia", hierarchy)).toBe(
      "/explorador/ir?nivel=municipio&codigo=08001",
    );
  });
  it("fusiones y agregados no tienen agente: null", async () => {
    const { enlaceExploradorDeFeature } = await import("@/lib/core/menuUbicacion");
    expect(enlaceExploradorDeFeature("FUS:abc", null, "provincia", hierarchy)).toBeNull();
    expect(enlaceExploradorDeFeature("AGG:ccaa:09", null, "provincia", hierarchy)).toBeNull();
  });
  it("con el año del mapa histórico, el explorador abre filtrado a ese año", async () => {
    const { enlaceExploradorDeFeature } = await import("@/lib/core/menuUbicacion");
    expect(enlaceExploradorDeFeature("08", null, "provincia", hierarchy, "1850")).toBe(
      "/explorador/ir?nivel=provincia&codigo=08&anyo=1850",
    );
    // Una fecha completa se queda en su año; un año antes de Cristo, en negativo.
    expect(enlaceExploradorDeFeature("08", null, "provincia", hierarchy, "1714-09-11")).toBe(
      "/explorador/ir?nivel=provincia&codigo=08&anyo=1714",
    );
    expect(enlaceExploradorDeFeature("08", null, "provincia", hierarchy, "-44")).toBe(
      "/explorador/ir?nivel=provincia&codigo=08&anyo=-44",
    );
    expect(enlaceExploradorDeFeature("08", null, "provincia", hierarchy, null)).toBe(
      "/explorador/ir?nivel=provincia&codigo=08",
    );
  });
  it("una feature con entidad_id va directa a su urn, sin pasar por /explorador/ir", async () => {
    const { enlaceExploradorDeFeature } = await import("@/lib/core/menuUbicacion");
    // Del mapa histórico: sin ISO-3 el código es el propio urn; con ISO-3 (YUG) el
    // entidad_id es lo único que distingue a cuál de las dos se refiere.
    expect(
      enlaceExploradorDeFeature("entidad:id:282701", { entidad_id: 282701 }, "pais", hMundo),
    ).toBe("/explorador/entidad%3Aid%3A282701");
    expect(enlaceExploradorDeFeature("YUG", { entidad_id: 282454 }, "pais", hMundo)).toBe(
      "/explorador/entidad%3Aid%3A282454",
    );
    // Con el año del mapa, también filtrado a ese año.
    expect(enlaceExploradorDeFeature("YUG", { entidad_id: 282454 }, "pais", hMundo, "-44")).toBe(
      "/explorador/entidad%3Aid%3A282454?anyo=-44",
    );
  });
  it("sin entidad_id válido sigue por /explorador/ir", async () => {
    const { enlaceExploradorDeFeature } = await import("@/lib/core/menuUbicacion");
    for (const props of [null, {}, { entidad_id: null }, { entidad_id: 0 }, { entidad_id: "x" }, { entidad_id: 1.5 }]) {
      expect(enlaceExploradorDeFeature("ESP", props, "pais", hMundo), JSON.stringify(props)).toBe(
        "/explorador/ir?nivel=pais&codigo=ESP",
      );
    }
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Vista POR DIVISIONES (nivel base `adm1`, ámbito = Francia): las divisiones base se
// despliegan en sus hijas (`adm2`), un escalón por gesto, y una hija ya pintada se
// reconoce por su NIVEL, no por traer padre (todas lo traen).
// ─────────────────────────────────────────────────────────────────────────────
function ctxDivisiones(over: Partial<ContextoMenuUbicacion> = {}): ContextoMenuUbicacion {
  return {
    codigo: "id:493",
    props: { padre: "FRA", profundidad: 1, n_hijos: 8 },
    nivel: "1",
    hierarchy: hMundo,
    gestoDetallePosible: true,
    expandidas: [],
    enGrupoActivo: false,
    topeGruposAlcanzado: false,
    hayDivisiones: true,
    profundidadDivisiones: 2,
    ...over,
  };
}

describe("core/accionesMenuUbicacion — vista por divisiones del mundo", () => {
  it("una división base con hijas ofrece desplegarlas (y ocultarlas si ya lo está)", () => {
    const as = accionesMenuUbicacion(ctxDivisiones());
    expect(por(as, "inferiores").etiqueta).toBe("Ver sus divisiones de nivel 2");
    expect(por(as, "inferiores").deshabilitada).toBe(false);
    expect(por(accionesMenuUbicacion(ctxDivisiones({ expandidas: ["id:493"] })), "inferiores").etiqueta).toBe(
      "Ocultar sus divisiones de nivel 2",
    );
  });

  it("una división base sin hijas no se despliega, con su motivo", () => {
    const as = accionesMenuUbicacion(ctxDivisiones({ props: { padre: "FRA", profundidad: 1, n_hijos: 0 } }));
    expect(por(as, "inferiores").deshabilitada).toBe(true);
    expect(por(as, "inferiores").motivo).toBe("No hay divisiones más finas en esta cartografía");
  });

  it("sin propiedades (la barra de acciones) decide la profundidad de la cartografía", () => {
    // Natural Earth sólo llega a ADM1: en su vista por ADM1 no hay nada que desplegar.
    const agotada = accionesMenuUbicacion(ctxDivisiones({ props: null, profundidadDivisiones: 1 }));
    expect(por(agotada, "inferiores").deshabilitada).toBe(true);
    expect(por(agotada, "inferiores").motivo).toBe("No hay divisiones más finas en esta cartografía");
    // CGAZ llega a ADM2: se ofrece, y si la división no tiene hijas el mapa no cambia.
    const viva = accionesMenuUbicacion(ctxDivisiones({ props: null, profundidadDivisiones: 2 }));
    expect(por(viva, "inferiores").deshabilitada).toBe(false);
    // Sin saber la profundidad tampoco se apaga: no se niega por no saber.
    const sinDato = accionesMenuUbicacion(ctxDivisiones({ props: null, profundidadDivisiones: undefined }));
    expect(por(sinDato, "inferiores").deshabilitada).toBe(false);
  });

  it("en el último nivel de la cadena no hay nivel por debajo", () => {
    const as = accionesMenuUbicacion(
      ctxDivisiones({ nivel: "5", codigo: "id:9", props: { profundidad: 5, padre: "id:8", n_hijos: 0 } }),
    );
    expect(por(as, "inferiores").deshabilitada).toBe(true);
    expect(por(as, "inferiores").motivo).toBe("No hay un nivel por debajo de este");
  });

  it("agrupar en el padre no procede: ya se está dentro de él", () => {
    const as = accionesMenuUbicacion(ctxDivisiones());
    expect(por(as, "superior").etiqueta).toBe("Agrupar con su país");
    expect(por(as, "superior").deshabilitada).toBe(true);
    expect(por(as, "superior").motivo).toMatch(/^Ya se está dentro de su país/);
  });

  it("una hija ya desplegada deshace el despliegue de su división, y baja entrando en ella", () => {
    const as = accionesMenuUbicacion(
      ctxDivisiones({ codigo: "id:7001", props: { padre: "id:493", profundidad: 2, n_hijos: 3 } }),
    );
    expect(por(as, "superior").etiqueta).toBe("Volver a ver su división sin desglosar");
    expect(por(as, "superior").deshabilitada).toBe(false);
    expect(por(as, "inferiores").deshabilitada).toBe(true);
    expect(por(as, "inferiores").motivo).toBe("Entra en su división para desglosarla");
    // Dentro de una ADM2 desplegada en sus ADM3, el padre es una «división de nivel 2».
    const hondo = accionesMenuUbicacion(
      ctxDivisiones({ nivel: "2", codigo: "id:105087", props: { padre: "id:27671", profundidad: 3, n_hijos: 5 } }),
    );
    expect(por(hondo, "superior").etiqueta).toBe("Volver a ver su división de nivel 2 sin desglosar");
    expect(por(hondo, "inferiores").motivo).toBe("Entra en su división de nivel 2 para desglosarla");
    // Sin hijas, es el fondo.
    const fondo = accionesMenuUbicacion(
      ctxDivisiones({ codigo: "id:7001", props: { padre: "id:493", profundidad: 2, n_hijos: 0 } }),
    );
    expect(por(fondo, "inferiores").motivo).toBe("No hay divisiones más finas en esta cartografía");
  });

  it("una hija pintada por el compositor (con `nivel_hijo`) baja a sus nietas, salvo sin hijas", () => {
    // Es la forma REAL de una hija: `componerFrontera` le estampa `nivel_hijo` y
    // `desplegado_de`, y `/api/geom` su `n_hijos`. Es la rama de la bajada profunda del
    // mapa español, que aquí vale igual para la cadena del mundo.
    const conHijas = accionesMenuUbicacion(
      ctxDivisiones({
        codigo: "id:7001",
        props: { padre: "id:493", profundidad: 2, n_hijos: 3, nivel_hijo: "2", desplegado_de: "id:493" },
      }),
    );
    expect(por(conHijas, "inferiores").etiqueta).toBe("Ver sus divisiones de nivel 3");
    expect(por(conHijas, "inferiores").deshabilitada).toBe(false);
    expect(por(conHijas, "superior").etiqueta).toBe("Volver a ver su división sin desglosar");
    // Ya desplegada a su vez: la clave profunda `2:id:7001` está en `expandidas`.
    const abierta = accionesMenuUbicacion(
      ctxDivisiones({
        codigo: "id:7001",
        props: { padre: "id:493", profundidad: 2, n_hijos: 3, nivel_hijo: "2", desplegado_de: "id:493" },
        expandidas: ["id:493", "2:id:7001"],
      }),
    );
    expect(por(abierta, "inferiores").etiqueta).toBe("Ocultar sus divisiones de nivel 3");
    // Sin hijas en la cartografía, no se ofrece aunque el nivel exista en la jerarquía.
    const fondo = accionesMenuUbicacion(
      ctxDivisiones({
        codigo: "id:7001",
        props: { padre: "id:493", profundidad: 2, n_hijos: 0, nivel_hijo: "2", desplegado_de: "id:493" },
      }),
    );
    expect(por(fondo, "inferiores").deshabilitada).toBe(true);
    expect(por(fondo, "inferiores").motivo).toBe("No hay divisiones más finas en esta cartografía");
    // Y en el mapa mundial, una ADM1 pintada dentro de Francia baja a sus ADM2.
    const enMundo = accionesMenuUbicacion(
      ctxMundo({
        codigo: "id:493",
        props: { padre: "FRA", profundidad: 1, n_hijos: 12, nivel_hijo: "1", desplegado_de: "FRA" },
      }),
    );
    expect(por(enMundo, "inferiores").etiqueta).toBe("Ver sus divisiones de nivel 2");
    expect(por(enMundo, "superior").etiqueta).toBe("Volver a ver su país sin desglosar");
  });

  it("padreDeHijoDesplegado: una división del nivel base NO es hija aunque traiga padre", () => {
    expect(padreDeHijoDesplegado("id:493", { padre: "id:281571", profundidad: 1 }, "1", hMundo)).toBeNull();
    expect(padreDeHijoDesplegado("id:7001", { padre: "id:493", profundidad: 2 }, "1", hMundo)).toBe("id:493");
    // En el mapa mundial una ADM1 pintada dentro de Francia es hija de Francia (por su clave, C3).
    expect(padreDeHijoDesplegado("id:493", { padre: "id:281571", profundidad: 1 }, "pais", hMundo)).toBe("id:281571");
    // Las comunidades de España desplegada dicen su país por su `padre`, como cualquier hija (C9a).
    expect(padreDeHijoDesplegado("09", { padre: "id:281531", nivel_hijo: "ccaa" }, "pais", hMundo)).toBe("id:281531");
    // Un `pais_iso3` estampado ya no dice nada (lo ponía el despliegue propio de España, NIV-51).
    expect(padreDeHijoDesplegado("09", { pais_iso3: "id:281531" }, "pais", hMundo)).toBeNull();
  });

  it("el enlace al explorador de una división va a su entidad: la trae la feature o es su clave", async () => {
    const { enlaceExploradorDeFeature } = await import("@/lib/core/menuUbicacion");
    // Como la escribe el cargador genérico: con su entidad, directa a su urn.
    expect(enlaceExploradorDeFeature("id:493", { padre: "FRA", profundidad: 1, entidad_id: 493 }, "pais", hMundo)).toBe(
      "/explorador/entidad%3Aid%3A493",
    );
    // Sin ella, su clave (`id:N`), que el resolvedor lee como la entidad sin mirar el nivel.
    expect(enlaceExploradorDeFeature("id:7001", { padre: "id:493", profundidad: 2 }, "1", hMundo)).toBe(
      `/explorador/ir?nivel=2&codigo=${encodeURIComponent("id:7001")}`,
    );
    // Un país del camino general (fase 3, C3) trae su entidad: directo a su urn.
    expect(
      enlaceExploradorDeFeature("id:281571", { codigo: "FRA", esquema: "iso_3166_1_alpha3", entidad_id: 281571 }, "pais", hMundo),
    ).toBe("/explorador/entidad%3Aid%3A281571");
    // Uno que aún se nombrara por su ISO-3 (sin entidad) va con su par (nivel, código).
    expect(enlaceExploradorDeFeature("FRA", { iso_a2: "FR" }, "pais", hMundo)).toBe(
      "/explorador/ir?nivel=pais&codigo=FRA",
    );
  });
});

describe("core/nivelDeclaradoDeProps — la profundidad de una feature y su nivel (C3)", () => {
  it("solo la de un nivel servido nombra un nivel; un país declara la del país y su nivel es el de la jerarquía", () => {
    expect(nivelDeclaradoDeProps({ profundidad: 1 })).toBe("1");
    expect(nivelDeclaradoDeProps({ profundidad: 3 })).toBe("3");
    expect(nivelDeclaradoDeProps({ profundidad: 0 })).toBeNull();
    expect(nivelDeclaradoDeProps({ profundidad: -1 })).toBeNull();
    expect(nivelDeclaradoDeProps({})).toBeNull();
    const francia = { clave: "id:281571", codigo: "FRA", esquema: "iso_3166_1_alpha3", profundidad: 0, padre: "id:281390" };
    expect(nivelDeFeature("id:281571", francia, "pais", hMundo)).toBe("pais");
  });
});

describe("core/enlaceMapaDeAgente — del explorador al mapa, con su año", () => {
  it("sin año abre el mapa de siempre con la ubicación seleccionada", async () => {
    const { enlaceMapaDeAgente } = await import("@/lib/core/menuUbicacion");
    const hist = { nivel: "pais", codigo: "id:281531", fuente: "openhistoricalmap" };
    expect(enlaceMapaDeAgente({ nivel: "nacion", codigo: "ES" }, hist, null)).toBe("/?n=nacion&sel=ES");
  });
  it("con año abre el mapa histórico que dice la ficha (nivel, clave y fuente: NIV-42) en ese año", async () => {
    const { enlaceMapaDeAgente } = await import("@/lib/core/menuUbicacion");
    const espana = { nivel: "pais", codigo: "id:281531", fuente: "openhistoricalmap" };
    expect(enlaceMapaDeAgente({ nivel: "nacion", codigo: "ES" }, espana, 1850)).toBe(
      `/?n=pais&sel=${encodeURIComponent("id:281531")}&fr=openhistoricalmap&as=1850`,
    );
    // Una colonia no está en el mapa de hoy, pero sí en el de su año.
    expect(enlaceMapaDeAgente(null, { ...espana, codigo: "id:282701" }, 1850)).toBe(
      `/?n=pais&sel=${encodeURIComponent("id:282701")}&fr=openhistoricalmap&as=1850`,
    );
    // El nivel y la fuente son los de la ficha, no un literal del enlace.
    expect(enlaceMapaDeAgente(null, { nivel: "0", codigo: "id:9", fuente: "cliopatria" }, -44)).toBe(
      `/?n=0&sel=${encodeURIComponent("id:9")}&fr=cliopatria&as=-44`,
    );
  });
  it("una división del mundo lleva su ámbito en `a=`, con el formato que lee la URL", async () => {
    const { enlaceMapaDeAgente } = await import("@/lib/core/menuUbicacion");
    expect(
      enlaceMapaDeAgente(
        { nivel: "2", codigo: "id:7001", ambito: [{ nivel: "pais", codigo: "FRA" }, { nivel: "1", codigo: "id:493" }] },
        null,
        null,
      ),
    ).toBe(`/?n=2&a=${encodeURIComponent("pais:FRA/1:id:493")}&sel=${encodeURIComponent("id:7001")}`);
    expect(enlaceMapaDeAgente({ nivel: "1", codigo: "id:493", ambito: [{ nivel: "pais", codigo: "FRA" }] }, null, null)).toBe(
      `/?n=1&a=${encodeURIComponent("pais:FRA")}&sel=${encodeURIComponent("id:493")}`,
    );
    // Un ámbito vacío no escribe `a=`.
    expect(enlaceMapaDeAgente({ nivel: "provincia", codigo: "28", ambito: [] }, null, null)).toBe("/?n=provincia&sel=28");
  });
  it("una entidad que no es histórica con año, o que el mapa no conoce, cae en lo de siempre o en nada", async () => {
    const { enlaceMapaDeAgente } = await import("@/lib/core/menuUbicacion");
    expect(enlaceMapaDeAgente({ nivel: "provincia", codigo: "28" }, null, 1850)).toBe("/?n=provincia&sel=28");
    expect(enlaceMapaDeAgente(null, null, 1850)).toBeNull();
  });
  it("sin año, una entidad que solo existe en el mapa histórico abre su fuente y una fecha en que se dibuja", async () => {
    const { enlaceMapaDeAgente } = await import("@/lib/core/menuUbicacion");
    const { paramsAVista } = await import("@/lib/vista/urlVista");
    const href = enlaceMapaDeAgente(
      { nivel: "pais", codigo: "id:282701", fuente: "openhistoricalmap", asOf: "-0044-03-15" },
      { nivel: "pais", codigo: "id:282701", fuente: "openhistoricalmap" },
      null,
    ) as string;
    const leida = paramsAVista(new URLSearchParams(href.slice(href.indexOf("?") + 1)));
    expect(leida.selectedCodigo).toBe("id:282701");
    expect(leida.vista.nivel).toBe("pais");
    expect(leida.vista.fuenteFronteras).toBe("openhistoricalmap");
    expect(leida.vista.asOf).toBe("-0044-03-15");
  });
});

describe("core/accionesMenuUbicacion — hijos pintados por una expansión", () => {
  const props = { nivel_hijo: "provincia", desplegado_de: "09" };

  it("un hijo con nivel por debajo ofrece seguir bajando", () => {
    const a = accionesMenuUbicacion(
      ctx({ codigo: "08", props, nivel: "ccaa", gestoDetallePosible: true }),
    ).find((x) => x.id === "inferiores")!;
    expect(a.deshabilitada).toBe(false);
    expect(a.etiqueta).toMatch(/^Ver sus /);
  });

  it("si ya está desplegado, ofrece ocultar", () => {
    const a = accionesMenuUbicacion(
      ctx({ codigo: "08", props, nivel: "ccaa", gestoDetallePosible: true, expandidas: ["provincia:08"] }),
    ).find((x) => x.id === "inferiores")!;
    expect(a.etiqueta).toMatch(/^Ocultar sus /);
  });

  it("el último nivel no se puede desglosar y lo dice", () => {
    const a = accionesMenuUbicacion(
      ctx({ codigo: "0800100001", props: { nivel_hijo: "seccion", desplegado_de: "municipio:08001" }, nivel: "provincia", gestoDetallePosible: true }),
    ).find((x) => x.id === "inferiores")!;
    expect(a.deshabilitada).toBe(true);
    expect(a.motivo).toBeTruthy();
  });
});

describe("core/accionesMenuUbicacion — independizar (unidad virtual intermedia)", () => {
  // España con dos comunidades: Castilla y León (07) = {24, 09} y Cataluña (09) = {08}.
  // La arista ccaa → país es la que da el ABUELO de una provincia: de él cuelga la virtual.
  const MUNDO = conDivisiones({
    niveles: [
      { key: "subregion", depth: -2, entityType: "subregion", labelSing: "Subregión", labelPlur: "Subregiones" },
      { key: "nacion", depth: -1, entityType: "nacion", labelSing: "País", labelPlur: "Países" },
      { key: "ccaa", depth: 0, entityType: "ca", labelSing: "Comunidad autónoma", labelPlur: "Comunidades autónomas" },
      { key: "provincia", depth: 1, entityType: "provincia", labelSing: "Provincia", labelPlur: "Provincias" },
      { key: "municipio", depth: 2, entityType: "municipio", labelSing: "Municipio", labelPlur: "Municipios" },
    ],
    edges: [
      { hijoCodigo: "24", hijoNivel: "provincia", padreCodigo: "07", padreNivel: "ccaa" },
      { hijoCodigo: "09", hijoNivel: "provincia", padreCodigo: "07", padreNivel: "ccaa" },
      { hijoCodigo: "08", hijoNivel: "provincia", padreCodigo: "09", padreNivel: "ccaa" },
      { hijoCodigo: "07", hijoNivel: "ccaa", padreCodigo: "ESP", padreNivel: "nacion" },
      { hijoCodigo: "09", hijoNivel: "ccaa", padreCodigo: "ESP", padreNivel: "nacion" },
      { hijoCodigo: "ESP", hijoNivel: "nacion", padreCodigo: "039", padreNivel: "subregion" },
    ],
    raiz: { codigo: "ESP", nombre: "España", nivel: "nacion" },
  })!;
  const h = buildHierarchy(MUNDO);
  const hSecc = buildHierarchy({
    ...MUNDO,
    niveles: [
      ...MUNDO.niveles,
      { key: "seccion", depth: 3, entityType: "seccion", labelSing: "Sección", labelPlur: "Secciones", tieneGeom: true, padre: "municipio" },
    ],
  });
  const indep = (over: Partial<ContextoMenuUbicacion>) =>
    por(accionesMenuUbicacion(ctx({ hierarchy: h, codigo: "24", ...over })), "independizar");

  it("una provincia se independiza en una comunidad nueva, dicho con los nombres de los niveles", () => {
    const a = indep({});
    expect(a.deshabilitada).toBe(false);
    expect(a.motivo).toBeUndefined();
    expect(a.etiqueta).toBe("Independizar: crear comunidad autónoma solo con esta ubicación");
  });

  it("también la provincia pintada dentro de su comunidad desplegada (vista por comunidades)", () => {
    const a = indep({ nivel: "ccaa", expandidas: ["07"] });
    expect(a.deshabilitada).toBe(false);
  });

  it("una provincia ya reasignada en el escenario se apaga: la nueva chocaría con la suya", () => {
    const a = indep({ tieneReasignacion: (m) => m.nivel === "provincia" && m.codigo === "24" });
    expect(a.deshabilitada).toBe(true);
    expect(a.motivo).toMatch(/ya está reasignada/i);
    expect(indep({ tieneReasignacion: () => false }).deshabilitada).toBe(false);
  });

  it("cualquier nivel con otro por encima se independiza, con los nombres del catálogo", () => {
    // Una comunidad: nace un país virtual que cuelga de la subregión (el abuelo).
    expect(indep({ codigo: "07", nivel: "ccaa" })).toMatchObject({
      deshabilitada: false,
      etiqueta: "Independizar: crear país solo con esta ubicación",
    });
    // Un municipio: nace una provincia virtual (el abuelo es la comunidad). Su provincia, la que dice su
    // feature (su padre servido, fase 3, C7).
    expect(indep({ codigo: "24089", nivel: "municipio", props: { padre: "24" } })).toMatchObject({
      deshabilitada: false,
      etiqueta: "Independizar: crear provincia solo con esta ubicación",
    });
    // Un país: nace una subregión virtual, la cima: nace sin padre y no hace falta saberlo.
    expect(indep({ codigo: "FRA", nivel: "pais" })).toMatchObject({
      deshabilitada: false,
      etiqueta: "Independizar: crear subregión solo con esta ubicación",
    });
  });

  it("una división del mundo se independiza con el padre que dice su propia feature", () => {
    const adm = (props: Record<string, unknown>) => indep({ codigo: "id:5", nivel: "1", props });
    expect(adm({ profundidad: 1, padre: "ESP" }).deshabilitada).toBe(false);
    // Una división de nivel 2 cuelga de `padre` (su división de nivel 1), y ésta del país en el
    // que se está (el camino de drill): el abuelo de la virtual. El país ya no viaja en la feature.
    expect(
      indep({ codigo: "id:7", nivel: "2", props: { profundidad: 2, padre: "id:5" }, drillPath: [{ nivel: "pais", codigo: "ESP" }] })
        .deshabilitada,
    ).toBe(false);
    // Desplegada desde el mundo (sin camino): la cadena de antepasados que estampa la composición
    // (`ancestros`, como texto JSON: igual por el clic derecho de MapLibre que por el teclado) da
    // el abuelo, como antes el país estampado. Sin ella, no se sabe: se apaga, no se inventa.
    const ancestros = JSON.stringify([{ nivel: "1", codigo: "id:5" }, { nivel: "pais", codigo: "ESP" }]);
    expect(indep({ codigo: "id:7", nivel: "pais", props: { profundidad: 2, padre: "id:5", ancestros } }).deshabilitada).toBe(false);
    expect(
      padresDeclaradosDeFeature("id:7", "2", { profundidad: 2, padre: "id:5", ancestros }, h, undefined),
    ).toEqual(new Map([["2:id:7", { nivel: "1", codigo: "id:5" }], ["1:id:5", { nivel: "pais", codigo: "ESP" }]]));
    expect(indep({ codigo: "id:7", nivel: "pais", props: { profundidad: 2, padre: "id:5" } }).deshabilitada).toBe(true);
    // Una cadena ilegible no inventa nada.
    expect(indep({ codigo: "id:7", nivel: "pais", props: { profundidad: 2, padre: "id:5", ancestros: "[{" } }).deshabilitada).toBe(true);
    // Un municipio, por su padre servido.
    expect(padresDeclaradosDeProps("24089", "municipio", { padre: "24" }, h)).toEqual(
      new Map([["municipio:24089", { nivel: "provincia", codigo: "24" }]]),
    );
    // …y sin propiedades (la barra de acciones), de quién cuelga no se sabe.
    const sinProps = indep({ codigo: "id:7", nivel: "2", props: null });
    expect(sinProps.deshabilitada).toBe(true);
    expect(sinProps.motivo).toBe("No se sabe a qué unidad superior pertenece");
  });

  it("una ADM3 solo sabe su `padre`: el abuelo lo pone el camino del drill, y sin él se apaga", () => {
    const props = { profundidad: 3, padre: "id:2" };
    const adm3 = (over: Partial<ContextoMenuUbicacion>) => indep({ codigo: "id:3", nivel: "3", props, ...over });
    const sinDrill = adm3({});
    expect(sinDrill.deshabilitada).toBe(true);
    expect(sinDrill.motivo).toBe("No se sabe a qué unidad superior pertenece");
    const drillPath = [
      { nivel: "pais", codigo: "ES" },
      { nivel: "1", codigo: "id:1" },
      { nivel: "2", codigo: "id:2" },
    ];
    expect(adm3({ drillPath }).deshabilitada).toBe(false);
    // Un camino que no llega hasta el abuelo (falta adm1) tampoco vale.
    expect(adm3({ drillPath: drillPath.slice(2) }).deshabilitada).toBe(true);
  });

  it("padresDeclaradosDeDrill: cada paso cuelga del anterior; el ámbito, del último", () => {
    const drill = [
      { nivel: "pais", codigo: "FRA" },
      { nivel: "1", codigo: "id:1" },
    ];
    const d = padresDeclaradosDeDrill(drill, null);
    expect(d.get("1:id:1")).toEqual({ nivel: "pais", codigo: "FRA" });
    expect(d.size).toBe(1);
    // El ámbito aparte (no es ya el último paso) cuelga del último.
    expect(padresDeclaradosDeDrill(drill, { nivel: "2", codigo: "id:2" }).get("2:id:2")).toEqual({
      nivel: "1",
      codigo: "id:1",
    });
    // Si el ámbito YA es el último paso no se duplica, y sin camino no hay nada.
    expect(padresDeclaradosDeDrill(drill, drill[1]).size).toBe(1);
    expect(padresDeclaradosDeDrill([], null).size).toBe(0);
    // Las propiedades de la feature mandan sobre el camino.
    const unidos = padresDeclaradosDeFeature("id:3", "3", { padre: "id:2" }, h, [
      ...drill,
      { nivel: "2", codigo: "id:2" },
    ]);
    expect(unidos?.get("3:id:3")).toEqual({ nivel: "2", codigo: "id:2" });
    expect(unidos?.get("2:id:2")).toEqual({ nivel: "1", codigo: "id:1" });
  });

  it("padresDeclaradosDeProps: el padre que traen las features sin arista", () => {
    const m = (nivel: string, codigo: string) => ({ nivel, codigo });
    // Municipio → provincia: su `padre`, servido (fase 3, C7: ya no `provincia_codigo_ine`).
    expect(padresDeclaradosDeProps("24089", "municipio", { padre: "24" }, h)?.get("municipio:24089"))
      .toEqual(m("provincia", "24"));
    expect(padresDeclaradosDeProps("24089", "municipio", { provincia_codigo_ine: "24" }, h)).toBeUndefined();
    // Sección → municipio (su `padre`).
    expect(
      padresDeclaradosDeProps("2408901001", "seccion", { nivel_hijo: "seccion", padre: "24089" }, hSecc)
        ?.get("seccion:2408901001"),
    ).toEqual(m("municipio", "24089"));
    // Un nivel que la jerarquía enumera (una provincia) no se declara: su padre efectivo es el de las aristas.
    expect(padresDeclaradosDeProps("24", "provincia", { padre: "07" }, h)).toBeUndefined();
    // ADM1 → su país; ADM2 → su división, y esa división → el país de la propia feature.
    const mundo = buildHierarchy(
      conDivisiones({
        niveles: [{ key: "nacion", depth: -1, entityType: "nacion", labelSing: "País", labelPlur: "Países" }],
        edges: [],
        raiz: { codigo: "ESP", nombre: "España", nivel: "nacion" },
      }),
    );
    expect(padresDeclaradosDeProps("id:5", "1", { padre: "FRA", profundidad: 1 }, mundo)?.get("1:id:5"))
      .toEqual(m("pais", "FRA"));
    const dos = padresDeclaradosDeProps("id:7", "2", { padre: "id:5", profundidad: 2 }, mundo);
    expect(dos?.get("2:id:7")).toEqual(m("1", "id:5"));
    // Un salto: el país de la división de arriba ya no viaja en la feature…
    expect(dos?.get("1:id:5")).toBeUndefined();
    // …lo pone el ámbito («ver por» departamentos desde Francia): su nivel es el padre del de ella.
    const conDrill = padresDeclaradosDeFeature("id:7", "2", { padre: "id:5", profundidad: 2 }, mundo, [
      { nivel: "pais", codigo: "FRA" },
    ]);
    expect(conDrill?.get("1:id:5")).toEqual(m("pais", "FRA"));
    // Una provincia, sin props, o el nivel más alto: nada que declarar.
    expect(padresDeclaradosDeProps("24", "provincia", null, h)).toBeUndefined();
    expect(padresDeclaradosDeProps("ES", "pais", null, h)).toBeUndefined();
    expect(padresDeclaradosDeProps("x", null, { padre: "y" }, h)).toBeUndefined();
  });

  it("fusiones, el nivel más alto y una provincia sin padre conocido: apagadas con motivo", () => {
    expect(indep({ codigo: "FUS:x" }).motivo).toMatch(/fusionada/);
    expect(indep({ codigo: "AGG:subregion:039", nivel: "pais" }).motivo).toBe("Ya es el nivel más alto del mapa");
    expect(indep({ codigo: "99" }).motivo).toBe("No se sabe a qué unidad superior pertenece");
  });

  describe("sobre la comunidad virtual ya creada (León)", () => {
    const LEON = { id: "leon", nivel: "ccaa", label: "León", color: "#6366f1", padre: { nivel: "pais", codigo: "ES" } };
    const ef = aplicarReasignaciones({
      data: MUNDO,
      base: h,
      reasignaciones: [{ id: "r", hijo: { nivel: "provincia", codigo: "24" }, padre: { nivel: "ccaa", codigo: "VIR:leon" } }],
      virtuales: [LEON],
      anio: null,
    });
    const hv = buildHierarchy(ef.data);
    // Agrupada en el mapa llega como `AGG:ccaa:VIR:leon`; como unidad de la vista por comunidades,
    // pelado (`VIR:leon`, lo que usa la barra de acciones). Los dos dicen lo mismo.
    for (const codigo of ["AGG:ccaa:VIR:leon", "VIR:leon"]) {
      const as = accionesMenuUbicacion(ctx({ hierarchy: hv, codigo, nivel: "ccaa" }));

      it(`${codigo}: ofrece ver sus provincias`, () => {
        expect(por(as, "inferiores")).toMatchObject({ etiqueta: "Ver sus provincias", deshabilitada: false });
      });

      it(`${codigo}: se puede mover de padre, pero no independizar`, () => {
        expect(por(as, "reasignar")).toMatchObject({
          deshabilitada: false,
          etiqueta: "Cambiar de país (solo en este escenario)",
        });
        expect(por(as, "independizar")).toMatchObject({
          deshabilitada: true,
          motivo: "Una unidad virtual no se independiza: ya es su propia unidad",
        });
      });
    }

    it("León, ya dentro de la virtual, no se puede volver a independizar", () => {
      const a = por(
        accionesMenuUbicacion(ctx({ hierarchy: hv, codigo: "24", tieneReasignacion: () => true })),
        "independizar",
      );
      expect(a.deshabilitada).toBe(true);
    });

    it("no hay enlace al explorador para una virtual", () => {
      for (const codigo of ["AGG:ccaa:VIR:leon", "VIR:leon"]) {
        expect(enlaceExploradorDeFeature(codigo, null, "ccaa", hv)).toBeNull();
      }
    });
  });
});

describe("core/menuUbicacion — la provincia de un municipio, por su clave (fase 3, C6a y C7)", () => {
  // Las provincias por su clave en las aristas; el municipio pintado dice la suya por su clave (`padre`,
  // servido: desde C7 ya no su `provincia_codigo_ine`).
  const POR_CLAVE = buildHierarchy({
    ...HDATA,
    edges: [{ hijoCodigo: "id:8", hijoNivel: "provincia", padreCodigo: "id:9", padreNivel: "ccaa" }],
    codigos: [
      { nivel: "ccaa", clave: "id:9", codigo: "09" },
      { nivel: "provincia", clave: "id:8", codigo: "08" },
    ],
  });

  it("un municipio desplegado cuelga de la clave de su provincia (la que está en la frontera)", () => {
    const desplegado = { padre: "id:8", nivel_hijo: "municipio" };
    expect(padreDeHijoDesplegado("id:801", desplegado, "provincia", POR_CLAVE)).toBe("id:8");
    // Una sección sigue colgando de su municipio (su `padre`, por su clave).
    expect(padreDeHijoDesplegado("id:80101", { nivel_hijo: "seccion", padre: "id:801" }, "provincia", POR_CLAVE)).toBe("id:801");
    // Y el gesto «subir» lo reconoce como hijo de la provincia desplegada por su clave.
    const as = accionesMenuUbicacion({
      ...ctx({ codigo: "id:801", props: desplegado, expandidas: ["id:8"] }),
      hierarchy: POR_CLAVE,
    });
    expect(por(as, "superior").deshabilitada).toBe(false);
  });

  it("una provincia por su clave, pintada en su vista, es una provincia (no la hija de nadie)", () => {
    // Como la escribe el cargador para la escalera: su clave, su padre y sin profundidad declarada. Una
    // clave de verdad (tan larga como el código de un municipio): cortada por prefijo daba «id», y la
    // provincia pasaba por un municipio desplegado (el menú y la instantánea del comparador).
    const props = { padre: "id:283077", codigo: "09", esquema: "ine_provincia" };
    expect(nivelDeFeature("id:283101", props, "provincia", POR_CLAVE)).toBe("provincia");
    expect(padreDeHijoDesplegado("id:283101", props, "provincia", POR_CLAVE)).toBeNull();
    expect(nivelDeFeature("id:8", { padre: "id:9", codigo: "08", esquema: "ine_provincia" }, "provincia", POR_CLAVE)).toBe("provincia");
  });

  it("los padres declarados de un municipio, con su provincia por su clave", () => {
    expect(padresDeclaradosDeProps("id:801", "municipio", { padre: "id:8" }, POR_CLAVE)?.get("municipio:id:801")).toEqual({
      nivel: "provincia",
      codigo: "id:8",
    });
  });
});
