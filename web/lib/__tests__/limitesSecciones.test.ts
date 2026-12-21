// Las piezas puras de los límites de `/api/geom` y `/api/results` (bbox, el tope) y la mitad del
// contrato que vive en la interfaz: desde la fase 3 (C8) qué ámbito acota un nivel lo decide el tope
// del servidor, no una lista de «ámbitos mínimos» por nivel. La política de tolerancias de la ruta
// vieja de `/api/geom` (`politicaGeom`) se fue con ella (C14a). `/api/results`, de punta a punta, en
// `resultsLimitesRoute.test.ts`.

import { describe, expect, it } from "vitest";
import { acotarBbox, leerBbox, roundBbox } from "@/lib/core/bbox";
import { TOPE_UNIDADES, VECES_TOPE_POR_PADRES, excesoDeUnidades, modoDePeticion } from "@/lib/core/resolucion";
import { buildHierarchy, nivelesPorDebajo } from "@/lib/core/hierarchy";
import { ladoMaxBbox, rejillaBbox } from "@/lib/core/zoomNav";
import { LADO_SECCIONES } from "./_ladoSecciones";
import { createViewSlice } from "@/lib/store/viewSlice";
import { createTiempoSlice } from "@/lib/store/tiempoSlice";
import { createContextoSlice } from "@/lib/store/contextoSlice";
import { paramsAVista } from "@/lib/vista/urlVista";
import { statementTimeoutMs, STATEMENT_TIMEOUT_DEFECTO_MS } from "@/lib/db";
import type { AppState } from "@/lib/store/types";
import type { HierarchyData } from "@/lib/types";

const ESPANA: HierarchyData = {
  niveles: [
    { key: "nacion", depth: 0, entityType: "nacion", labelSing: "España", labelPlur: "España" },
    { key: "ccaa", depth: 1, entityType: "ca", labelSing: "CCAA", labelPlur: "CCAA" },
    { key: "provincia", depth: 2, entityType: "provincia", labelSing: "Prov", labelPlur: "Provs" },
    { key: "municipio", depth: 3, entityType: "municipio", labelSing: "Muni", labelPlur: "Munis" },
    // Cuántas tiene bajo la raíz (`/api/ubicaciones` de la raíz, `conEtiquetasDeLaRaiz`): las de la BD.
    { key: "seccion", depth: 4, entityType: "seccion", labelSing: "Sec", labelPlur: "Secs", nUnidades: 36446 },
  ],
  edges: [],
};

describe("leerBbox: ausente frente a inválido", () => {
  it("ausente → ok sin bbox; válido → ok con la tupla normalizada", () => {
    expect(leerBbox(undefined)).toEqual({ ok: true, bbox: undefined });
    expect(leerBbox(null)).toEqual({ ok: true, bbox: undefined });
    expect(leerBbox("-3.68,40.43,-3.72,40.40")).toEqual({ ok: true, bbox: [-3.72, 40.4, -3.68, 40.43] });
  });
  it("presente e ilegible (también vacío) → no ok", () => {
    for (const s of ["", "1,2,3,NaN", "1,2,3", "a,b,c,d", "1,2,3,4,5"]) expect(leerBbox(s), s).toEqual({ ok: false });
  });
});

describe("acotarBbox: el recorte del mapa inclinado", () => {
  it("un viewport normal no cambia", () => {
    const b = [-3.8, 40.3, -3.6, 40.5] as [number, number, number, number];
    expect(acotarBbox(b, 4)).toEqual(b);
  });
  it("un lado de más se recorta alrededor de su centro", () => {
    expect(acotarBbox([-10, 39, 2, 40], 4)).toEqual([-6, 39, -2, 40]);
    expect(acotarBbox([-4, 30, -3, 50], 4)).toEqual([-4, 38, -3, 42]);
  });
  it("recortado y redondeado como en `MapCanvas` (`bboxDeLaBanda`), cabe siempre en lo que el servidor sirve", () => {
    const b = roundBbox(acotarBbox([-30, 20, 20, 70], ladoMaxBbox(LADO_SECCIONES)), rejillaBbox(LADO_SECCIONES));
    // La regla de la geometría y de `/api/results` (el tope por unidades típicas en el bbox, C8): las
    // secciones de toda España (36.446 en 504.468 km², la BD del PC) por ese bbox caben.
    expect(excesoDeUnidades(36_446, 504_468, b)).toBeNull();
    // Sin recortar, no.
    expect(excesoDeUnidades(36_446, 504_468, [-30, 20, 20, 70])).not.toBeNull();
  });
});

describe("el tope decide qué ámbito acota un nivel (fase 3, C8)", () => {
  it("modoDePeticion: entera hasta el tope, por padres hasta el doble, más no", () => {
    expect(modoDePeticion(undefined)).toBe("entera");
    expect(modoDePeticion(6002)).toBe("entera");
    expect(modoDePeticion(TOPE_UNIDADES)).toBe("entera");
    expect(modoDePeticion(TOPE_UNIDADES + 1)).toBe("porPadres");
    expect(modoDePeticion(36446)).toBe("porPadres");
    expect(modoDePeticion(TOPE_UNIDADES * VECES_TOPE_POR_PADRES + 1)).toBe("excede");
  });

  it("excesoDeUnidades: las filas de un nivel, con la regla de la geometría", () => {
    // Las secciones de una comunidad (Andalucía) caben; las de toda España, no, salvo con un bbox de pantalla.
    expect(excesoDeUnidades(6002, 87600, null)).toBeNull();
    expect(excesoDeUnidades(36446, 504468, null)).toMatch(/tope/);
    expect(excesoDeUnidades(36446, 504468, [-3.8, 40.3, -3.6, 40.5])).toBeNull();
    expect(excesoDeUnidades(36446, 504468, [-10, 35, 4, 44])).toMatch(/bbox/);
  });

  it("«Ver por» ofrece Secciones desde España, desde una CCAA y desde una provincia: no hay ámbito mínimo", () => {
    const h = buildHierarchy(ESPANA);
    expect(nivelesPorDebajo(h, [])).toContain("seccion");
    expect(nivelesPorDebajo(h, [{ nivel: "ccaa", codigo: "13" }])).toEqual(["provincia", "municipio", "seccion"]);
    expect(nivelesPorDebajo(h, [{ nivel: "ccaa", codigo: "13" }, { nivel: "provincia", codigo: "28" }])).toEqual([
      "municipio",
      "seccion",
    ]);
  });

  function vista() {
    let state = {} as AppState;
    const set = (partial: unknown) => {
      const next = typeof partial === "function" ? (partial as (s: AppState) => Partial<AppState>)(state) : partial;
      state = { ...state, ...(next as Partial<AppState>) };
    };
    const slice = createViewSlice(set as never, (() => state) as never, {} as never);
    const tiempo = createTiempoSlice(set as never, (() => state) as never, {} as never);
    const contexto = createContextoSlice(set as never, (() => state) as never, {} as never);
    state = { ...state, ...slice, ...tiempo, ...contexto, simVersions: [] } as AppState;
    state.setHierarchy(buildHierarchy(ESPANA));
    return { get: () => state, set: (p: Partial<AppState>) => set(p) };
  }

  it("verNivel('seccion') vale desde cualquier ámbito (lo que no cabe se pide por padres)", () => {
    const v = vista();
    v.set({ nivel: "provincia", drillPath: [{ nivel: "ccaa", codigo: "13" }] });
    v.get().verNivel("seccion");
    expect(v.get().nivel).toBe("seccion");
    expect(v.get().drillPath).toEqual([{ nivel: "ccaa", codigo: "13" }]);
  });

  it("cambiar de elección mirando un nivel que bajo la raíz pasa del tope conserva el ámbito", () => {
    const v = vista();
    const drill = [{ nivel: "ccaa", codigo: "13" }, { nivel: "provincia", codigo: "28" }];
    v.set({ nivel: "seccion", drillPath: drill });
    v.get().setTiempo({ tipo: "eleccion", id: "generales-2019-11-10" });
    expect(v.get().nivel).toBe("seccion");
    expect(v.get().drillPath).toEqual(drill);
    // En el resto de niveles, como siempre: el drill se reinicia.
    v.set({ nivel: "municipio", drillPath: drill });
    v.get().setTiempo({ tipo: "eleccion", id: "generales-2023-07-23" });
    expect(v.get().drillPath).toEqual([]);
  });

  it("un enlace por secciones de toda España se abre así (antes, por municipios)", () => {
    expect(paramsAVista(new URLSearchParams("n=seccion")).vista.nivel).toBe("seccion");
    const conProvincia = paramsAVista(new URLSearchParams("n=seccion&a=ccaa:13/provincia:28")).vista;
    expect(conProvincia.nivel).toBe("seccion");
    expect(conProvincia.drillPath).toEqual([{ nivel: "ccaa", codigo: "13" }, { nivel: "provincia", codigo: "28" }]);
  });
});

describe("statement_timeout de la web", () => {
  it("60 s por defecto; configurable; 0 lo quita; basura cae al defecto", () => {
    expect(STATEMENT_TIMEOUT_DEFECTO_MS).toBe(60_000);
    expect(statementTimeoutMs(undefined)).toBe(60_000);
    expect(statementTimeoutMs("")).toBe(60_000);
    expect(statementTimeoutMs("30000")).toBe(30_000);
    expect(statementTimeoutMs("0")).toBe(0);
    for (const malo of ["abc", "-1", "1.5", "15s"]) expect(statementTimeoutMs(malo), malo).toBe(60_000);
  });
});
