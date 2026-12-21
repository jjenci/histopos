// El ámbito de un enlace por la clave de una ubicación y un nivel por su profundidad bajo la raíz
// (fase 3, C5a, `lib/vista/enlaceAmbito.ts`): el «Hecho cuando» de la fase abre España por
// `a=id:281531&n=1` y Francia por `a=iso_3166_1_alpha3:FRA&fr=geoboundaries_cgaz&n=1`.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { buildHierarchy } from "@/lib/core/hierarchy";
import type { HierarchyData } from "@/lib/types";
import {
  esPasoPorToken,
  nivelBajoLaRaiz,
  nivelDeProfundidadDeclarada,
  nivelDeUbicacion,
  abrirEnSuPadre,
  pasosDeUbicacion,
  tokenDePaso,
} from "@/lib/vista/enlaceAmbito";
import type { RespuestaUbicaciones } from "@/lib/territorios/ubicaciones";
import { confirmarNivel } from "@/lib/vista/urlVista";
import { clavesDeNivel } from "@/lib/core/clave";
import { conDivisiones } from "./_nivelesServidos";
import { CLAVE_COMUNIDAD, CLAVE_PAIS } from "./_paisesPorClave";
import { JERARQUIA_GRABADA } from "./_jerarquia";

/** La jerarquía de las respuestas grabadas de `/api/ubicaciones` (fase 3, C9b). */
const GRABADA: HierarchyData = JERARQUIA_GRABADA;
/** La jerarquía como la ve la app en el mapa mundial (los niveles servidos del mundo colgados). */
const H = buildHierarchy(conDivisiones(GRABADA));
const CONOCIDOS = clavesDeNivel(GRABADA, H)!;
/** La raíz en `/api/ubicaciones` (grabada contra prod): sus niveles y sus hijas, las comunidades. */
const RAIZ = JSON.parse(
  readFileSync(path.join(__dirname, "fixtures", "api", "ubicaciones__ambito=id_281531.json"), "utf8"),
) as RespuestaUbicaciones;
/** Castilla y León por su clave en `/api/ubicaciones` (grabada contra prod). */
const CYL = JSON.parse(
  readFileSync(path.join(__dirname, "fixtures", "api", "ubicaciones__ambito=id_283077.json"), "utf8"),
) as RespuestaUbicaciones;

describe("un paso de `a=` por el token de una ubicación", () => {
  it("lo es el que no nombra un nivel y tiene la forma de un token; los pasos de un nivel, no", () => {
    expect(esPasoPorToken({ nivel: "id", codigo: "281531" }, CONOCIDOS)).toBe(true);
    expect(esPasoPorToken({ nivel: "iso_3166_1_alpha3", codigo: "FRA" }, CONOCIDOS)).toBe(true);
    expect(tokenDePaso({ nivel: "iso_3166_1_alpha3", codigo: "FRA" })).toBe("iso_3166_1_alpha3:FRA");
    expect(esPasoPorToken({ nivel: "pais", codigo: CLAVE_PAIS.ESP }, CONOCIDOS)).toBe(false);
    expect(esPasoPorToken({ nivel: "ccaa", codigo: "id:283077" }, CONOCIDOS)).toBe(false);
    // Un nivel servido que aún no ha llegado (su clave es una profundidad) no es un token.
    expect(esPasoPorToken({ nivel: "1", codigo: "id:566721" }, new Set())).toBe(false);
  });

  it("su nivel es el único de la jerarquía con su profundidad declarada: un país, 0; una subregión, −1", () => {
    expect(nivelDeProfundidadDeclarada(H, 0)).toBe("pais");
    expect(nivelDeProfundidadDeclarada(H, -1)).toBe("subregion");
    // Bajo los países, las comunidades de España y las regiones de otro comparten profundidad:
    // eso lo dice el camino, no el token.
    expect(nivelDeProfundidadDeclarada(H, 1)).toBeNull();
  });
});

describe("el nivel de la ubicación de un enlace, por el dato (C5a, ronda 1)", () => {
  it("una comunidad: su profundidad (1) la comparte con las regiones de otros países; su fila en el listado de la raíz la hace comunidad", () => {
    expect(CYL.ambito).toMatchObject({ clave: CLAVE_COMUNIDAD["07"], profundidad: 1 });
    expect(nivelDeUbicacion(H, CYL.ambito!, RAIZ)).toBe("ccaa");
  });

  it("sin el listado de la raíz, o fuera de él (una región de Francia), no se inventa: null", () => {
    expect(nivelDeUbicacion(H, CYL.ambito!, null)).toBeNull();
    expect(nivelDeUbicacion(H, { clave: "id:564216", profundidad: 1 }, RAIZ)).toBeNull();
    expect(nivelDeUbicacion(H, { clave: CLAVE_COMUNIDAD["07"], profundidad: null }, RAIZ)).toBeNull();
  });

  it("una provincia por su clave (C6a): su profundidad (2) la comparte con las divisiones de otros países; la jerarquía le conoce padre", () => {
    // Burgos por su clave: sus aristas vienen en la jerarquía (cuelga de Castilla y León).
    expect(nivelDeUbicacion(H, { clave: "id:283101", profundidad: 2 }, RAIZ)).toBe("provincia");
    // Sin el listado de la raíz, como una comunidad: se espera a él.
    expect(nivelDeUbicacion(H, { clave: "id:283101", profundidad: 2 }, null)).toBeNull();
    // Un departamento de Francia por su clave: la jerarquía no sabe de quién cuelga.
    expect(nivelDeUbicacion(H, { clave: "id:564216", profundidad: 2 }, RAIZ)).toBeNull();
  });

  it("un municipio por su clave (C7): sus aristas no viajan; es el nivel de su profundidad bajo el de su padre servido", () => {
    // `/api/ubicaciones?ambito=id:283955` dice su padre (Burgos, una provincia que la jerarquía enumera).
    expect(nivelDeUbicacion(H, { clave: "id:283955", profundidad: 3, padre: "id:283101" }, RAIZ)).toBe("municipio");
    // Sin padre servido, o con uno que la jerarquía no enumera, no se inventa.
    expect(nivelDeUbicacion(H, { clave: "id:283955", profundidad: 3 }, RAIZ)).toBeNull();
    expect(nivelDeUbicacion(H, { clave: "id:283955", profundidad: 3, padre: "id:999999" }, RAIZ)).toBeNull();
  });

  it("un municipio por su clave se abre con su provincia delante (su padre servido); una provincia, sola (C6a)", () => {
    expect(pasosDeUbicacion(H, { clave: "id:283955", padre: "id:283101" }, "municipio")).toEqual([
      { nivel: "provincia", codigo: "id:283101" },
      { nivel: "municipio", codigo: "id:283955" },
    ]);
    // La jerarquía ya le conoce padre a una provincia: sola, como desde C6a.
    expect(pasosDeUbicacion(H, { clave: "id:283101", padre: "id:283077" }, "provincia")).toEqual([
      { nivel: "provincia", codigo: "id:283101" },
    ]);
    // Sin padre servido, o uno que la jerarquía no enumera, sola.
    expect(pasosDeUbicacion(H, { clave: "id:283955" }, "municipio")).toEqual([{ nivel: "municipio", codigo: "id:283955" }]);
    expect(pasosDeUbicacion(H, { clave: "id:283955", padre: "id:999999" }, "municipio")).toEqual([
      { nivel: "municipio", codigo: "id:283955" },
    ]);
  });

  it("una región de otro país por su clave suelta: el nivel de su profundidad en la rama de su padre (C5a ronda 1, C12a)", () => {
    // Su padre servido es Francia, que la jerarquía enumera; de «Países» cuelgan a esa profundidad las
    // comunidades (solo bajo la raíz) y las regiones de los demás: la rama la elige el código del padre.
    expect(nivelDeUbicacion(H, { clave: "id:564216", profundidad: 1, padre: CLAVE_PAIS.FRA }, RAIZ)).toBe("1");
    // Y se abre con su país delante.
    expect(pasosDeUbicacion(H, { clave: "id:564216", padre: CLAVE_PAIS.FRA }, "1")).toEqual([
      { nivel: "pais", codigo: CLAVE_PAIS.FRA },
      { nivel: "1", codigo: "id:564216" },
    ]);
  });

  it("una división más honda de otra cartografía: el nivel de su profundidad fuera de la rama de la raíz, con su padre por su token (C12a)", () => {
    const depto = { clave: "id:570001", profundidad: 2, padre: "id:564216", cartografia: "geoboundaries_cgaz" };
    expect(nivelDeUbicacion(H, depto, RAIZ)).toBe("2");
    // Sin saber su cartografía, no se inventa.
    expect(nivelDeUbicacion(H, { ...depto, cartografia: null }, RAIZ)).toBeNull();
    // Su región no la enumera la jerarquía: va por su token, y se resolverá con su país delante.
    expect(pasosDeUbicacion(H, depto, "2")).toEqual([
      { nivel: "id", codigo: "564216" },
      { nivel: "2", codigo: "id:570001" },
    ]);
  });

  it("de otra cartografía, nunca de la rama de la raíz aunque solo ella tenga un nivel de su profundidad (C12a ronda 1)", () => {
    // La jerarquía de una vista sin país: la escalera de España, sin las divisiones del mundo. Antes,
    // Île-de-France se tomaba por una comunidad autónoma (el único nivel de profundidad 1).
    const sola = buildHierarchy(GRABADA);
    const idf = { clave: "id:564274", profundidad: 1, padre: CLAVE_PAIS.FRA, cartografia: "geoboundaries_cgaz" };
    expect(nivelDeUbicacion(sola, idf, RAIZ)).toBe("1");
    expect(nivelDeUbicacion(sola, { ...idf, clave: "id:583939", profundidad: 2, padre: "id:564274" }, RAIZ)).toBe("2");
    // Sin el listado de la raíz no se sabe cuál es la suya: se espera.
    expect(nivelDeUbicacion(sola, idf, null)).toBeNull();
    // Su nivel aún no está en la jerarquía (llega con Francia en el camino): Francia, por su token, delante.
    expect(pasosDeUbicacion(sola, idf, "1")).toEqual([
      { nivel: "id", codigo: "281571" },
      { nivel: "1", codigo: "id:564274" },
    ]);
  });

  it("del nivel de la vista, dentro de su padre aunque este aún vaya por su token: no se repite (C12a ronda 1)", () => {
    const paris = { nivel: "2", codigo: "id:583939" };
    expect(abrirEnSuPadre(H, [{ nivel: "id", codigo: "564274" }, paris], "id:564274", "2")).toEqual({
      pasos: [{ nivel: "id", codigo: "564274" }],
      seleccion: paris,
    });
  });

  it("un municipio ya reasignado por el escenario se abre con su provincia EFECTIVA delante (C7 verificación, C12a)", () => {
    // Treviño (de Burgos en la BD) movido a Álava: la jerarquía efectiva le conoce el padre nuevo.
    const efectiva = buildHierarchy(
      conDivisiones({
        ...GRABADA,
        edges: [...GRABADA.edges, { hijoCodigo: "id:283977", hijoNivel: "municipio", padreCodigo: "id:283136", padreNivel: "provincia" }],
        nivelesEnumerados: [...new Set(GRABADA.edges.map((e) => e.hijoNivel))],
      }),
    );
    expect(pasosDeUbicacion(efectiva, { clave: "id:283977", padre: "id:283101" }, "municipio")).toEqual([
      { nivel: "provincia", codigo: "id:283136" },
      { nivel: "municipio", codigo: "id:283977" },
    ]);
  });

  it("un país o una subregión, por su profundidad (la de un solo nivel), sin mirar el listado", () => {
    expect(nivelDeUbicacion(H, RAIZ.ambito!, null)).toBe("pais");
    expect(nivelDeUbicacion(H, { clave: "id:281387", profundidad: -1 }, null)).toBe("subregion");
  });
});

describe("un nivel por su profundidad con el ámbito en una comunidad (C5a, ronda 1)", () => {
  const cyl = [{ nivel: "ccaa", codigo: CLAVE_COMUNIDAD["07"] }];

  it("`n=2` son sus provincias y `n=3` sus municipios, bajando por su rama; `n=1`, nada", () => {
    expect(nivelBajoLaRaiz(H, cyl, "2")).toBe("provincia");
    expect(nivelBajoLaRaiz(H, cyl, "3")).toBe("municipio");
    expect(nivelBajoLaRaiz(H, cyl, "1")).toBeNull();
  });

  it("confirmarNivel lo prefiere aunque la jerarquía conozca la profundidad por los niveles del mundo", () => {
    expect(CONOCIDOS.has("2")).toBe(true);
    const estado = {
      nivel: "2", nivelPorConfirmar: { nivel: "2", siNoExiste: "provincia" }, drillPath: cyl,
      fuenteFronteras: null, seleccion: null,
    } as unknown as Parameters<typeof confirmarNivel>[0];
    expect(confirmarNivel(estado, CONOCIDOS, (n, c) => nivelBajoLaRaiz(H, c, n))).toMatchObject({ nivel: "provincia", nivelPorConfirmar: null });
  });

  it("en un país que no es la raíz (Francia) la profundidad se queda: es su nivel servido", () => {
    const estado = {
      nivel: "1", nivelPorConfirmar: { nivel: "1", siNoExiste: "provincia" }, drillPath: [{ nivel: "pais", codigo: CLAVE_PAIS.FRA }],
      fuenteFronteras: null, seleccion: null,
    } as unknown as Parameters<typeof confirmarNivel>[0];
    expect(confirmarNivel(estado, CONOCIDOS, (n, c) => nivelBajoLaRaiz(H, c, n))).toEqual({ nivelPorConfirmar: null });
  });
});

describe("un nivel por su profundidad con el ámbito en la raíz", () => {
  it("España por `n=1`: sus comunidades; por `n=2`, sus provincias (bajando por su rama)", () => {
    const camino = [{ nivel: "pais", codigo: CLAVE_PAIS.ESP }];
    expect(nivelBajoLaRaiz(H, camino, "1")).toBe("ccaa");
    expect(nivelBajoLaRaiz(H, camino, "2")).toBe("provincia");
  });

  it("fuera de la raíz, un nivel por su profundidad es el servido (no se traduce)", () => {
    expect(nivelBajoLaRaiz(H, [{ nivel: "pais", codigo: CLAVE_PAIS.FRA }], "1")).toBeNull();
    expect(nivelBajoLaRaiz(H, [], "1")).toBeNull();
    expect(nivelBajoLaRaiz(H, [{ nivel: "pais", codigo: CLAVE_PAIS.ESP }], "ccaa")).toBeNull();
  });

  it("confirmarNivel lo usa antes de caer en el de un enlace sin `n=`", () => {
    // Con el ámbito en España no se piden niveles servidos (su escalera es la del catálogo): la
    // jerarquía no conoce «1».
    const sola = buildHierarchy(GRABADA);
    const conocidos = clavesDeNivel(GRABADA, sola)!;
    expect(conocidos.has("1")).toBe(false);
    const estado = {
      nivel: "1", nivelPorConfirmar: { nivel: "1", siNoExiste: "provincia" }, drillPath: [{ nivel: "pais", codigo: CLAVE_PAIS.ESP }],
      fuenteFronteras: null, seleccion: null,
    } as unknown as Parameters<typeof confirmarNivel>[0];
    expect(confirmarNivel(estado, conocidos, (n, c) => nivelBajoLaRaiz(sola, c, n))).toMatchObject({ nivel: "ccaa", nivelPorConfirmar: null });
    // Sin el alias, como antes: el de un enlace sin `n=`.
    expect(confirmarNivel(estado, conocidos)).toMatchObject({ nivel: "provincia" });
  });

  it("la jerarquía del catálogo sola (sin niveles servidos) también lo resuelve", () => {
    const sola = buildHierarchy(GRABADA);
    expect(nivelBajoLaRaiz(sola, [{ nivel: "pais", codigo: CLAVE_PAIS.ESP }], "1")).toBe("ccaa");
  });
});
