// Qué contornos efectivos se piden al servidor (`/api/geom/efectiva`) para cada escenario: una
// unidad por cada una cuyo contenido cambia (origen, destino, ancestros que no comparten) y por cada
// virtual viva, con `sin`/`con` = las salidas/entradas profundas. Desde la fase 3, C10, toda unidad
// se pide igual, por su CLAVE y en la cartografía de sus piezas (la de la raíz para las de su rama, la
// elegida para las del mundo), y sin escalera escrita en el cliente. Desde C11b, con la tolerancia de
// la capa en la que se dibuja (`toleranciasDeCapas`, de las colecciones de la caché). Lo que no se pide
// se queda con el respaldo en cliente. Y cómo se indexa lo servido.

import { describe, expect, it } from "vitest";
import { QueryClient, QueryObserver } from "@tanstack/react-query";
import {
  claveContorno,
  conToleranciaDeCapa,
  geometriaDeRespuesta,
  peticionesContorno,
  soloAplicadas,
  toleranciasDeCapas,
  urlContorno,
  type PeticionContorno,
} from "@/lib/query/useContornoEfectivo";
import { aplicarReasignaciones, SIN_AFECTADOS } from "@/lib/core/reasignacion";
import { buildHierarchy } from "@/lib/core/hierarchy";
import { MAX_PIEZAS } from "@/lib/core/contornoEfectivo";
import { FUENTE_FRONTERAS_HIST } from "@/lib/__tests__/fixtures/cartografiasConFecha";
import type { GeoFeatureCollection, HierarchyData, Miembro, UbicacionReasignada, UbicacionVirtual } from "@/lib/types";
import { conDivisiones } from "./_nivelesServidos";
import { conPadresServidos, municipiosDe, seccionesDe } from "./_padresServidos";

// Las unidades por su clave, como las nombran desde C3-C8 el mapa, el escenario y las aristas.
const ESP = "id:281531";
const PRT = "id:281539";
const FRA = "id:281571";
const S039 = "id:281387";
const S155 = "id:281390";
const CYL = "id:283077";
const PV = "id:283095";
const RIOJA = "id:283088";
const BURGOS = "id:283101";
const LEON = "id:283121";
const LA_RIOJA_P = "id:283124";
const ALAVA = "id:283136";
const TREVINO = "id:283977";
const ABAJAS = "id:283925";
const BURGOS_M = "id:283955";
const VITORIA = "id:284000";
const SECCION = "id:298610";
const BRETANA = "id:564216";
const NORMANDIA = "id:564217";
const FINISTERE = "id:583897";

// España mínima (la raíz por su clave, como desde C9a) con secciones, en un mundo con Portugal y
// Francia; las subregiones por su clave.
const RAW: HierarchyData = {
  niveles: [
    { key: "subregion", depth: -2, entityType: "subregion", labelSing: "Subregión", labelPlur: "Subregiones" },
    { key: "nacion", depth: -1, entityType: "nacion", labelSing: "País", labelPlur: "Países" },
    { key: "ccaa", depth: 0, entityType: "ca", labelSing: "CCAA", labelPlur: "CCAA" },
    { key: "provincia", depth: 1, entityType: "provincia", labelSing: "Prov", labelPlur: "Provs" },
    { key: "municipio", depth: 2, entityType: "municipio", labelSing: "Muni", labelPlur: "Munis" },
    { key: "seccion", depth: 3, entityType: "seccion", labelSing: "Sec", labelPlur: "Secs" },
  ],
  edges: [
    { hijoCodigo: BURGOS, hijoNivel: "provincia", padreCodigo: CYL, padreNivel: "ccaa" },
    { hijoCodigo: LEON, hijoNivel: "provincia", padreCodigo: CYL, padreNivel: "ccaa" },
    { hijoCodigo: LA_RIOJA_P, hijoNivel: "provincia", padreCodigo: RIOJA, padreNivel: "ccaa" },
    { hijoCodigo: ALAVA, hijoNivel: "provincia", padreCodigo: PV, padreNivel: "ccaa" },
    { hijoCodigo: CYL, hijoNivel: "ccaa", padreCodigo: ESP, padreNivel: "nacion" },
    { hijoCodigo: PV, hijoNivel: "ccaa", padreCodigo: ESP, padreNivel: "nacion" },
    { hijoCodigo: RIOJA, hijoNivel: "ccaa", padreCodigo: ESP, padreNivel: "nacion" },
    { hijoCodigo: ESP, hijoNivel: "nacion", padreCodigo: S039, padreNivel: "subregion" },
    { hijoCodigo: PRT, hijoNivel: "pais", padreCodigo: S039, padreNivel: "subregion" },
    { hijoCodigo: FRA, hijoNivel: "pais", padreCodigo: S155, padreNivel: "subregion" },
  ],
  raiz: { codigo: ESP, nombre: "España", nivel: "nacion", codigoPais: "ESP" },
};
// Los padres de sus municipios y secciones, servidos (fase 3, C7: ya no se cortan sus códigos).
const LEON_M = "id:284100";
const SERVIDOS = [
  ...municipiosDe([[TREVINO, BURGOS], [ABAJAS, BURGOS], [BURGOS_M, BURGOS], [VITORIA, ALAVA], [LEON_M, LEON]]),
  ...seccionesDe([[SECCION, BURGOS_M]]),
];
const DATA = conPadresServidos(conDivisiones(RAW)!, SERVIDOS);
const BASE = buildHierarchy(DATA);

let n = 0;
const reas = (hijo: Miembro, padre: Miembro, extra: Partial<UbicacionReasignada> = {}): UbicacionReasignada => ({
  id: `r${++n}`, hijo, padre, ...extra,
});
const m = (nivel: string, codigo: string): Miembro => ({ nivel, codigo });

function peticiones(
  reasignaciones: UbicacionReasignada[],
  o: { virtuales?: UbicacionVirtual[]; fuente?: string | null } = {},
): PeticionContorno[] {
  const virtuales = o.virtuales ?? [];
  const { data, afectados } = aplicarReasignaciones({ data: DATA, base: BASE, reasignaciones, virtuales, anio: null });
  return peticionesContorno(afectados, virtuales, BASE, o.fuente === undefined ? null : o.fuente);
}

/** Resumen legible de una petición: `nivel:ubicacion −sin +con`. */
const resumen = (ps: PeticionContorno[]) =>
  ps
    .map((p) => `${p.nivel}:${p.ubicacion} −[${p.sin.map((x) => x.codigo).join(",")}] +[${p.con.map((x) => x.codigo).join(",")}]`)
    .sort();
const urls = (ps: PeticionContorno[]) => ps.map(urlContorno).sort();
/** Lo esperado, en el orden de `resumen`. */
const orden = (xs: string[]) => [...xs].sort();
const E = (s: string) => encodeURIComponent(s);

describe("peticionesContorno: toda unidad por su clave", () => {
  it("sin nada vigente no pide nada (la misma lista vacía)", () => {
    const a = peticionesContorno(SIN_AFECTADOS, [], BASE, null);
    expect(a).toEqual([]);
    expect(peticionesContorno(SIN_AFECTADOS, [], BASE, "natural_earth")).toBe(a);
  });

  it("Burgos → La Rioja: las dos comunidades por su clave, la provincia por la suya, sin tolerancia ni cartografía", () => {
    const ps = peticiones([reas(m("provincia", BURGOS), m("ccaa", RIOJA))], { fuente: "natural_earth" });
    expect(resumen(ps)).toEqual(orden([`ccaa:${CYL} −[${BURGOS}] +[]`, `ccaa:${RIOJA} −[] +[${BURGOS}]`]));
    // La rama de la raíz se dibuja con su cartografía con cualquier `fr=`: la de la ubicación.
    expect(urls(ps)).toEqual([
      `/api/geom/efectiva?ubicacion=${E(CYL)}&sin=${BURGOS}`,
      `/api/geom/efectiva?ubicacion=${E(RIOJA)}&con=${BURGOS}`,
    ]);
  });

  it("Treviño → Álava: las dos provincias y sus comunidades; España no", () => {
    const ps = peticiones([reas(m("municipio", TREVINO), m("provincia", ALAVA))]);
    expect(resumen(ps)).toEqual(orden([
      `ccaa:${CYL} −[${TREVINO}] +[]`,
      `ccaa:${PV} −[] +[${TREVINO}]`,
      `provincia:${ALAVA} −[] +[${TREVINO}]`,
      `provincia:${BURGOS} −[${TREVINO}] +[]`,
    ]));
  });

  it("Burgos → La Rioja y Treviño → Álava: La Rioja pide `con` Burgos y `sin` Treviño (se suma y luego se resta)", () => {
    const r = resumen(peticiones([reas(m("provincia", BURGOS), m("ccaa", RIOJA)), reas(m("municipio", TREVINO), m("provincia", ALAVA))]));
    expect(r).toContain(`ccaa:${RIOJA} −[${TREVINO}] +[${BURGOS}]`);
    expect(r).toContain(`provincia:${ALAVA} −[] +[${TREVINO}]`);
    expect(r).toContain(`provincia:${BURGOS} −[${TREVINO}] +[]`);
  });

  it("una sección a un municipio de su provincia: solo los dos municipios", () => {
    expect(resumen(peticiones([reas(m("seccion", SECCION), m("municipio", ABAJAS))]))).toEqual(orden([
      `municipio:${ABAJAS} −[] +[${SECCION}]`,
      `municipio:${BURGOS_M} −[${SECCION}] +[]`,
    ]));
  });

  it("una sección a un municipio de otra provincia: los municipios, las provincias y las comunidades", () => {
    expect(resumen(peticiones([reas(m("seccion", SECCION), m("municipio", VITORIA))]))).toEqual(orden([
      `ccaa:${CYL} −[${SECCION}] +[]`,
      `ccaa:${PV} −[] +[${SECCION}]`,
      `municipio:${BURGOS_M} −[${SECCION}] +[]`,
      `municipio:${VITORIA} −[] +[${SECCION}]`,
      `provincia:${ALAVA} −[] +[${SECCION}]`,
      `provincia:${BURGOS} −[${SECCION}] +[]`,
    ]));
  });

  it("una comunidad a un país virtual: la raíz por su clave del MAPA (no `ES`) y la virtual con la profundidad del país", () => {
    const CAT: UbicacionVirtual = { id: "cat", nivel: "pais", label: "Cat", color: "#123456", padre: m("subregion", S039) };
    const ps = peticiones([reas(m("ccaa", PV), m("pais", "VIR:cat"))], { virtuales: [CAT], fuente: "natural_earth" });
    expect(resumen(ps)).toEqual(orden([`pais:${ESP} −[${PV}] +[]`, `pais:VIR:cat −[] +[${PV}]`]));
    expect(urls(ps)).toEqual([
      `/api/geom/efectiva?ubicacion=VIR%3Acat&nivel=0&con=${PV}`,
      `/api/geom/efectiva?ubicacion=${E(ESP)}&sin=${PV}`,
    ]);
  });

  it("una región de Francia a Portugal: los dos países y las dos subregiones, en la cartografía elegida", () => {
    const ps = peticiones([reas(m("1", BRETANA), m("pais", PRT), { origen: m("pais", FRA) })], { fuente: "natural_earth" });
    expect(resumen(ps)).toEqual(orden([
      `pais:${FRA} −[${BRETANA}] +[]`,
      `pais:${PRT} −[] +[${BRETANA}]`,
      `subregion:${S039} −[] +[${BRETANA}]`,
      `subregion:${S155} −[${BRETANA}] +[]`,
    ]));
    expect(ps.every((p) => p.cartografia === "natural_earth")).toBe(true);
    const u = new URL(urlContorno(ps.find((p) => p.ubicacion === FRA)!), "http://x");
    expect(Object.fromEntries(u.searchParams)).toEqual({ ubicacion: FRA, cartografia: "natural_earth", sin: BRETANA });
    // Con la de defecto, sin `cartografia`: la de la ubicación.
    const def = peticiones([reas(m("1", BRETANA), m("pais", PRT), { origen: m("pais", FRA) })]);
    expect(def.every((p) => p.cartografia === null)).toBe(true);
  });

  it("una región de Francia que entra en España: la raíz por su clave del mapa y en la cartografía del mundo (C10)", () => {
    const ps = peticiones([reas(m("1", BRETANA), m("pais", ESP), { origen: m("pais", FRA) })], { fuente: "geoboundaries_cgaz" });
    expect(resumen(ps)).toContain(`pais:${ESP} −[] +[${BRETANA}]`);
    expect(urls(ps)).toContain(`/api/geom/efectiva?ubicacion=${E(ESP)}&cartografia=geoboundaries_cgaz&con=${BRETANA}`);
  });

  it("un país a otra subregión: las dos subregiones por su clave; la raíz como pieza, por su clave del mapa", () => {
    const ps = peticiones([reas(m("pais", PRT), m("subregion", S155))]);
    expect(resumen(ps)).toEqual(orden([`subregion:${S039} −[${PRT}] +[]`, `subregion:${S155} −[] +[${PRT}]`]));
    expect(urls(ps)).toContain(`/api/geom/efectiva?ubicacion=${E(S039)}&sin=${PRT}`);
    expect(resumen(peticiones([reas(m("pais", ESP), m("subregion", S155))]))).toEqual(orden([
      `subregion:${S039} −[${ESP}] +[]`,
      `subregion:${S155} −[] +[${ESP}]`,
    ]));
    // A una subregión virtual: con la profundidad declarada de su nivel (−1).
    const NUEVA: UbicacionVirtual = { id: "s1", nivel: "subregion", label: "Nueva", color: "#123456", padre: null };
    const vir = peticiones([reas(m("pais", PRT), m("subregion", "VIR:s1"))], { virtuales: [NUEVA] }).find((p) => p.ubicacion === "VIR:s1")!;
    expect(vir).toMatchObject({ ubicacion: "VIR:s1", profundidad: -1, sin: [], con: [m("pais", PRT)] });
    expect(urlContorno(vir)).toBe(`/api/geom/efectiva?ubicacion=VIR%3As1&nivel=-1&con=${PRT}`);
  });

  it("una división que pasa a otra: las dos por su clave", () => {
    const ps = peticiones([reas(m("2", FINISTERE), m("1", NORMANDIA), { origen: m("1", BRETANA) })], { fuente: "geoboundaries_cgaz" });
    expect(resumen(ps)).toEqual(orden([`1:${BRETANA} −[${FINISTERE}] +[]`, `1:${NORMANDIA} −[] +[${FINISTERE}]`]));
    expect(ps.every((p) => p.cartografia === "geoboundaries_cgaz" && p.profundidad === undefined)).toBe(true);
  });

  it("con la cartografía histórica no se pide nada (sus lindes son de un año)", () => {
    expect(peticiones([reas(m("1", BRETANA), m("pais", PRT), { origen: m("pais", FRA) })], { fuente: FUENTE_FRONTERAS_HIST })).toEqual([]);
    expect(peticiones([reas(m("provincia", BURGOS), m("ccaa", RIOJA))], { fuente: FUENTE_FRONTERAS_HIST })).toEqual([]);
  });

  it("piezas de las dos cartografías a la vez no se piden (la del mundo y la de la raíz): respaldo", () => {
    const MIXTO: UbicacionVirtual = { id: "mix", nivel: "pais", label: "Mixto", color: "#123456", padre: m("subregion", S155) };
    const ps = peticiones(
      [reas(m("ccaa", PV), m("pais", "VIR:mix")), reas(m("1", BRETANA), m("pais", "VIR:mix"), { origen: m("pais", FRA) })],
      { virtuales: [MIXTO] },
    );
    expect(ps.some((p) => p.ubicacion === "VIR:mix")).toBe(false);
    // Las que sí son de una sola: España sin el País Vasco, Francia sin Bretaña.
    expect(resumen(ps)).toContain(`pais:${ESP} −[${PV}] +[]`);
    expect(resumen(ps)).toContain(`pais:${FRA} −[${BRETANA}] +[]`);
  });

  it("una virtual solo lleva `con`, con su profundidad; si pierde piezas no se pide", () => {
    const ENCLAVE: UbicacionVirtual = { id: "v1", nivel: "provincia", label: "Enclave", color: "#123456", padre: m("ccaa", PV) };
    const vir = peticiones([reas(m("municipio", TREVINO), m("provincia", "VIR:v1"))], { virtuales: [ENCLAVE] }).find(
      (p) => p.ubicacion === "VIR:v1",
    )!;
    expect(vir).toMatchObject({ nivel: "provincia", profundidad: 2, sin: [], con: [m("municipio", TREVINO)], cartografia: null });

    const LEONV: UbicacionVirtual = { id: "leon", nivel: "ccaa", label: "León", color: "#123456", padre: m("pais", ESP) };
    const conSalida = peticiones(
      [reas(m("provincia", LEON), m("ccaa", "VIR:leon")), reas(m("municipio", LEON_M), m("provincia", BURGOS))],
      { virtuales: [LEONV] },
    );
    expect(conSalida.some((p) => p.ubicacion === "VIR:leon")).toBe(false);

    // Un id que no es el del contrato (alfanumérico): no se pide, el endpoint diría 400.
    const RARA: UbicacionVirtual = { ...ENCLAVE, id: "c5a-leon" };
    const rara = peticiones([reas(m("municipio", TREVINO), m("provincia", "VIR:c5a-leon"))], { virtuales: [RARA] });
    expect(rara.some((p) => p.ubicacion.startsWith("VIR:"))).toBe(false);
    expect(resumen(rara)).toContain(`provincia:${BURGOS} −[${TREVINO}] +[]`);
    // El resto sí: Burgos gana el municipio.
    expect(resumen(conSalida)).toContain(`provincia:${BURGOS} −[] +[${LEON_M}]`);
  });

  it("una unidad o una pieza sin clave (un código de antes) no se pide", () => {
    const ps = peticiones([reas(m("municipio", "09109"), m("provincia", ALAVA), { origen: m("provincia", BURGOS) })]);
    expect(ps).toEqual([]);
  });

  it(`más de ${MAX_PIEZAS} piezas: sin petición (el endpoint diría 400)`, () => {
    const muchos = Array.from({ length: MAX_PIEZAS + 1 }, (_, i) =>
      reas(m("municipio", `id:${900000 + i}`), m("provincia", ALAVA), { origen: m("provincia", BURGOS) }),
    );
    const ps = peticiones(muchos);
    expect(ps.some((p) => p.nivel === "provincia")).toBe(false);
    expect(ps.some((p) => p.nivel === "ccaa")).toBe(false);
  });
});

describe("claveContorno / urlContorno", () => {
  const p: PeticionContorno = {
    nivel: "provincia",
    ubicacion: ALAVA,
    cartografia: null,
    sin: [m("municipio", "id:20"), m("municipio", "id:10")],
    con: [m("seccion", "id:40"), m("municipio", "id:30")],
  };
  it("estable al reordenar `sin`/`con`, y empieza por «geom» (la invalida la versión de territorios)", () => {
    const q = { ...p, sin: [...p.sin].reverse(), con: [...p.con].reverse() };
    expect(claveContorno({ ...q, sin: [...q.sin].sort((a, b) => a.codigo.localeCompare(b.codigo)), con: [...q.con].sort((a, b) => a.codigo.localeCompare(b.codigo)) }))
      .toEqual(claveContorno({ ...p, sin: [...p.sin].sort((a, b) => a.codigo.localeCompare(b.codigo)), con: [...p.con].sort((a, b) => a.codigo.localeCompare(b.codigo)) }));
    expect(claveContorno(p)).toEqual(["geom", "efectiva", ALAVA, null, null, "id:20,id:10", "id:40,id:30", null]);
    expect(claveContorno({ ...p, tolerancia: 0.0006 }).at(-1)).toBe(0.0006);
  });
  it("la URL: la ubicación por su clave, la cartografía y la profundidad si las hay, `sin`/`con` con `:` y `,` literales", () => {
    const u = new URL(urlContorno({ ...p, sin: [], cartografia: "natural_earth", profundidad: 2 }), "http://x");
    expect(u.pathname).toBe("/api/geom/efectiva");
    expect(Object.fromEntries(u.searchParams)).toEqual({ ubicacion: ALAVA, cartografia: "natural_earth", nivel: "2", con: "id:40,id:30" });
    expect(urlContorno({ ...p, con: [] })).toBe(`/api/geom/efectiva?ubicacion=${E(ALAVA)}&sin=id:20,id:10`);
    expect(urlContorno(p)).not.toMatch(/simplify|tolerancia|codigo=|fuente=/);
    // La tolerancia de su capa (C11b), como `tolerancia=` (no `simplify`: esa no baja del suelo).
    expect(urlContorno({ ...p, con: [], tolerancia: 0.0006 })).toBe(`/api/geom/efectiva?ubicacion=${E(ALAVA)}&tolerancia=0.0006&sin=id:20,id:10`);
  });
});

describe("la tolerancia de la capa en la que se dibuja (fase 3, C11b)", () => {
  const coleccion = (tolerancia: number | undefined, ...claves: string[]): GeoFeatureCollection => ({
    type: "FeatureCollection",
    ...(tolerancia === undefined ? {} : { tolerancia }),
    features: claves.map((c) => ({ type: "Feature", id: c, properties: { clave: c, nombre: c }, geometry: { type: "Point", coordinates: [0, 0] } })),
  });
  // Algo la está mirando (un observador habilitado; con el dato ya en la caché y sin caducar, no pide).
  const activa = (client: QueryClient, clave: readonly unknown[]) =>
    new QueryObserver(client, { queryKey: clave, staleTime: Infinity, queryFn: () => Promise.reject(new Error("no se pide")) }).subscribe(() => {});

  it("de las colecciones de la caché que traen la unidad: la más fina de las activas; sin activas, de las demás", () => {
    const client = new QueryClient();
    // La nación (el ámbito mismo, a 0,01) y los países del mundo (0,05), las dos en la vista.
    client.setQueryData(["geom", "0", ESP], coleccion(0.01, ESP));
    client.setQueryData(["geom", "pais", null], coleccion(0.05, ESP, FRA, PRT));
    // Las secciones de una provincia (0,0006), de otra vista: no activa.
    client.setQueryData(["geom", "4", "id:283130"], coleccion(0.0006, "id:1", "id:2"));
    // Un contorno efectivo y una colección sin tolerancia (por padres) no cuentan.
    client.setQueryData(["geom", "efectiva", ESP], coleccion(0.0002, ESP));
    client.setQueryData(["geom", "3", "id:283130"], coleccion(undefined, "id:1"));
    const quitar = [activa(client, ["geom", "0", ESP]), activa(client, ["geom", "pais", null])];
    expect(toleranciasDeCapas(client, [ESP, FRA, "id:1", "id:9"])).toEqual(new Map([[ESP, 0.01], [FRA, 0.05], ["id:1", 0.0006]]));
    // Fuera de la vista de la nación (solo el mundo activo), España se dibuja a 0,05.
    quitar[0]();
    expect(toleranciasDeCapas(client, [ESP]).get(ESP)).toBe(0.05);
    expect(toleranciasDeCapas(client, [])).toEqual(new Map());
  });

  it("las peticiones con la de su capa; las mismas sin ninguna", () => {
    const ps: PeticionContorno[] = [
      { nivel: "pais", ubicacion: ESP, cartografia: null, sin: [], con: [] },
      { nivel: "pais", ubicacion: FRA, cartografia: null, sin: [], con: [] },
    ];
    expect(conToleranciaDeCapa(ps, "")).toBe(ps);
    expect(conToleranciaDeCapa(ps, `${ESP}=0.01`).map((p) => p.tolerancia)).toEqual([0.01, undefined]);
  });
});

describe("geometrías servidas", () => {
  const poli: GeoJSON.Polygon = { type: "Polygon", coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] };
  const mp: GeoJSON.MultiPolygon = { type: "MultiPolygon", coordinates: [poli.coordinates] };
  const fc = (g: GeoJSON.Geometry | null): GeoFeatureCollection => ({
    type: "FeatureCollection",
    features: g ? [{ type: "Feature", id: ALAVA, properties: { clave: ALAVA, nombre: "Álava" }, geometry: g }] : [],
  });

  it("la respuesta da un MultiPolygon (también de un Polygon) o `null` si viene vacía", () => {
    expect(geometriaDeRespuesta(fc(mp))).toBe(mp);
    expect(geometriaDeRespuesta(fc(poli))).toEqual(mp);
    expect(geometriaDeRespuesta(fc(null))).toBeNull();
  });

  it("`soloAplicadas` quita las de unidades con una pieza por padre sin aplicar; la MISMA si no", () => {
    const ps: PeticionContorno[] = [
      { nivel: "provincia", ubicacion: ALAVA, cartografia: null, sin: [], con: [m("municipio", TREVINO)] },
      { nivel: "ccaa", ubicacion: RIOJA, cartografia: null, sin: [], con: [m("provincia", BURGOS)] },
    ];
    const g = new Map([[ALAVA, mp], [RIOJA, mp]]);
    expect(soloAplicadas(g, ps, new Map([[`municipio:${TREVINO}`, "aplicado"]]))).toBe(g);
    const sin = soloAplicadas(g, ps, new Map([[`municipio:${TREVINO}`, "cargando"]]));
    expect([...sin.keys()]).toEqual([RIOJA]);
  });

});
