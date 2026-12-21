// @vitest-environment node
//
// `GET /api/ubicaciones` (fase 3, S2) con la BD doblada: validación (400 antes de tocar la BD),
// qué se le pide a cada función de la 169 (ámbito, cartografía, profundidad, fecha y el esquema
// del nivel del dato), la forma de la respuesta, el tope (413 sin leer la lista), el idioma, la
// caché y la BD sin las migraciones (503). Y la búsqueda (`q=`, S8): dónde busca, con qué esquemas,
// por qué camino según el tamaño, el idioma y la forma de lo hallado. Las funciones de verdad se
// prueban en la ingesta (`test_niveles_ambito.py`); contra la BD del PC, la red de paridad
// (`paridad.mjs comparar`, con las respuestas de la jerarquía byte a byte) y, la búsqueda,
// `busquedaBd.test.ts`.

import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

interface Consulta {
  texto: string;
  valores: unknown[];
}

const ESP = 281531;
const FRA = 281571;
const P28 = 283130;
const MUNDO = 1516670;
const EUROPA_SUR = 281387;

const nivel = (profundidad: number, extra: Record<string, unknown> = {}) => ({
  profundidad,
  label_sing: null,
  label_plur: null,
  n_unidades: 10,
  con_frontera: true,
  area_km2: 1000,
  zoom_min: null,
  nivel_dato: null,
  esquema: null,
  etiqueta_curada: true,
  ...extra,
});

const bd = vi.hoisted(() => ({
  consultas: [] as Consulta[],
  /** token → entidad */
  tokens: {} as Record<string, number>,
  cartografias: { geoboundaries_cgaz: false, ign_es: false, natural_earth: false, openhistoricalmap: true } as Record<
    string,
    boolean
  >,
  /** Lo que admite cada ámbito: la de defecto si no está. */
  admite: {} as Record<number, string>,
  /** entidad (o "mundo") → niveles */
  niveles: {} as Record<string, unknown[]>,
  ambitos: {} as Record<number, unknown>,
  /** `${base}:${profundidad}` → filas de hijas_de */
  hijas: {} as Record<string, unknown[]>,
  /** Lo que devuelve la búsqueda en la BD (`q=` en un ámbito grande). */
  halladas: [] as unknown[],
  /** Las unidades del índice de un ámbito pequeño y sus antepasados. */
  indice: [] as unknown[],
  /** Las del índice de España (base por `pais_id`), si se dan aparte (la búsqueda general). */
  indiceEspana: null as unknown[] | null,
  /** `geo.ambito_cartografia`: los ámbitos con cartografía propia. */
  propios: [] as unknown[],
  antepasados: [] as unknown[],
  dentro: true,
  /** ¿La BD tiene la 171 (entidad canónica)? */
  con171: false,
  /** canónica → su unidad en la cartografía (con la 171; si no está, la misma) */
  propias: {} as Record<number, number | null>,
  error: null as null | { code: string; message: string },
  /** La búsqueda en la BD no contesta hasta que se cancela (y entonces, 57014). */
  colgada: false,
  canceladas: 0,
  /** Las filas de `geo.ambito_cartografia` de defecto (fase 3, C9b). */
  ambitosPropios: [] as Array<{ entidad: number; cartografia: string }>,
  /**
   * Las consultas que llegan rotas como las dejaba postgres.js 3.4.9 tras un error a mitad de
   * resultado en la misma conexión: sus filas, desplazadas detrás de unos huecos (C9e).
   */
  rota: null as RegExp | null,
}));

/** Las filas de una consulta con tres huecos delante: `[r]` es `undefined`, `.length` miente. */
function conHuecos(filas: unknown[]): unknown[] {
  const rotas: unknown[] = [];
  filas.forEach((f, i) => {
    rotas[3 + i] = f;
  });
  return rotas;
}

/** El texto de una consulta con sus fragmentos dentro, y sus valores en orden. */
function aplanar(strings: readonly string[], valores: unknown[]): Consulta {
  let texto = strings[0];
  const out: unknown[] = [];
  valores.forEach((v, i) => {
    if (v && typeof v === "object" && "__fragmento" in v) {
      const sub = (v as { __fragmento: Consulta }).__fragmento;
      texto += sub.texto;
      out.push(...sub.valores);
    } else {
      texto += "?";
      out.push(v);
    }
    texto += strings[i + 1];
  });
  return { texto: texto.replace(/--.*$/gm, ""), valores: out };
}

const ESCALERAS = [
  { hay_nivel_dato: true, ambito: 281531, cartografia: "ign_es", profundidad: 0, rel: [1], niveles: ["ccaa"], propios: ["nacion", "nacional"] },
];
const NIVELES_DATO = [
  { nivel: "nacion", esquema: "iso_3166_1_alpha2", alias_de: null, prioridad: 10, entidad_fija_id: null },
  { nivel: "nacional", esquema: "iso_3166_1_alpha2", alias_de: "pais", prioridad: 90, entidad_fija_id: null },
  { nivel: "pais", esquema: "iso_3166_1_alpha3", alias_de: null, prioridad: 70, entidad_fija_id: null },
];

function responder({ texto, valores }: Consulta): unknown[] {
  if (bd.error) throw Object.assign(new Error(bd.error.message), { code: bd.error.code });
  // Las escaleras del dato (`leerEscaleras`) y los niveles del dato (`leerGeoCatalogo`): la raíz como
  // una sola unidad que se declara a cada ámbito propio (fase 4, D14).
  if (/AS hay_nivel_dato/.test(texto)) return ESCALERAS;
  if (/ne\.alias_de, ne\.prioridad/.test(texto)) return NIVELES_DATO;
  if (/geo\.cartografia_de\(t\.ambito/.test(texto)) {
    const [ambitoTok, , padreTok, , elegida] = valores as (string | null)[];
    const ambito = ambitoTok == null ? null : (bd.tokens[ambitoTok] ?? null);
    const padre = padreTok == null ? null : (bd.tokens[padreTok] ?? null);
    const conocida = elegida != null && elegida in bd.cartografias;
    const cartografia =
      (ambito != null && bd.admite[ambito]) || (conocida ? (elegida as string) : "geoboundaries_cgaz");
    // Lo escrito (el séptimo valor), plegado «por la BD»: aquí basta con minúsculas.
    const q = valores[6];
    return [
      {
        ambito, padre, cartografia, con_fecha: bd.cartografias[cartografia], elegida_ok: elegida == null || conocida,
        q_plegado: typeof q === "string" ? q.toLowerCase() : null,
        // La 171, en el catálogo (`to_regprocedure`), con el contexto.
        canonica: /to_regprocedure\('geo\.entidad_en_cartografia/.test(texto) && bd.con171,
      },
    ];
  }
  // El ámbito y el padre por su unidad en la cartografía (`enLaCartografia`, solo con la 171).
  if (/AS ambito, coalesce\(geo\.entidad_en_cartografia/.test(texto)) {
    const [ambito, , , , padre] = valores as (number | null)[];
    const unidad = (id: number | null) => (id !== null ? (bd.propias[id] ?? id) : null);
    return [{ ambito: unidad(ambito), padre: unidad(padre) }];
  }
  if (/FROM geo\.niveles_de\(\?::bigint/.test(texto)) return bd.niveles[String(valores[0] ?? "mundo")] ?? [];
  if (/WITH a AS/.test(texto)) {
    // La ficha del ámbito: los números de los valores son su unidad en la cartografía y su id.
    const id = valores.filter((v) => typeof v === "number")[1] as number;
    return bd.ambitos[id] ? [bd.ambitos[id]] : [];
  }
  if (/SELECT EXISTS/.test(texto)) return [{ dentro: bd.dentro }];
  // La de la jerarquía (`leerAmbitosPropios`, C9b): la de la búsqueda general (C12c) es otra.
  if (/ac\.ambito_id AS entidad/.test(texto)) return bd.ambitosPropios;
  if (/candidata AS/.test(texto)) return bd.halladas;
  if (/hijos AS/.test(texto)) {
    const deEspana = /u\.pais_id = \?::bigint/.test(texto) && valores.includes(ESP);
    return deEspana && bd.indiceEspana ? bd.indiceEspana : bd.indice;
  }
  if (/FROM geo\.ambito_cartografia/.test(texto)) return bd.propios;
  if (/SELECT geo\.plegar\(\?::text\) AS q/.test(texto)) return [{ q: String(valores[0]).toLowerCase() }];
  if (/AS x\(id\)/.test(texto)) return bd.antepasados;
  if (/geo\.hijas_de\(/.test(texto)) {
    // reserva(cartografía), hijas_de(base, cartografía, profundidad, fecha), código(fecha, esquema, esquema)
    const [, base, , profundidad] = valores;
    return bd.hijas[`${base}:${profundidad}`] ?? [];
  }
  // El catálogo traducido (`leerCatalogo`).
  if (/FROM meta\.traduccion/.test(texto)) {
    return [
      { ambito: "nivel_local", clave: "Comunidad autónoma", campo: "etiqueta", texto: "Autonomous community" },
      { ambito: "nivel_local", clave: "Comunidades autónomas", campo: "etiqueta", texto: "Autonomous communities" },
    ];
  }
  if (/FROM world\.country/.test(texto)) return [{ iso3: "ESP", nombre: "Spain" }];
  if (/FROM world\.subregion/.test(texto)) {
    return [{ code: "039", nombre: "Southern Europe", nombre_es: "Europa Meridional", region_es: "Europa", region: "Europe" }];
  }
  return [];
}

vi.mock("@/lib/db", () => {
  const sql = (strings: TemplateStringsArray, ...valores: unknown[]) => {
    const consulta = aplanar(strings, valores);
    let cancelar: (e: unknown) => void = () => {};
    // Perezoso: un fragmento no se espera nunca, y solo lo que se espera es una consulta.
    return {
      __fragmento: consulta,
      cancel() {
        bd.canceladas++;
        cancelar(Object.assign(new Error("canceling statement due to user request"), { code: "57014" }));
      },
      then(ok: (filas: unknown[]) => unknown, mal: (e: unknown) => unknown) {
        bd.consultas.push(consulta);
        if (bd.colgada && /candidata AS/.test(consulta.texto)) {
          return new Promise<unknown[]>((_, rechazar) => {
            cancelar = rechazar;
          }).then(ok, mal);
        }
        try {
          const filas = responder(consulta);
          return Promise.resolve(bd.rota?.test(consulta.texto) ? conHuecos(filas) : filas).then(ok, mal);
        } catch (e) {
          return Promise.reject(e).then(ok, mal);
        }
      },
    };
  };
  // Una transacción: la misma función (cada consulta queda en `bd.consultas`).
  sql.begin = (fn: (tx: typeof sql) => unknown) => Promise.resolve().then(() => fn(sql));
  return { sql };
});

import { GET } from "@/app/api/ubicaciones/route";
import { TOPE_UBICACIONES, olvidarBusquedaGeneral } from "@/lib/territorios/ubicaciones";
import { olvidarIndices } from "@/lib/territorios/indiceBusqueda";

const pedir = (qs: string, headers: Record<string, string> = {}) =>
  GET(new NextRequest(`http://x/api/ubicaciones?${qs}`, { headers }));
const consulta = (re: RegExp) => bd.consultas.find((c) => re.test(c.texto));
const llamadasHijas = () => bd.consultas.filter((c) => /geo\.hijas_de\(/.test(c.texto));

const COMUNIDADES = [
  { entidad_id: 283082, nombre: "Andalucía", padre_id: ESP, profundidad: 1, n_hijos: 8, esquema: "ine_ccaa", codigo: "01" },
  { entidad_id: 283089, nombre: "Cataluña/Catalunya", padre_id: ESP, profundidad: 1, n_hijos: 4, esquema: "ine_ccaa", codigo: "09" },
];

beforeEach(() => {
  bd.consultas.length = 0;
  bd.tokens = {
    "iso_3166_1_alpha3:ESP": ESP,
    "iso_3166_1_alpha3:FRA": FRA,
    "ine_provincia:28": P28,
    "id:281531": ESP,
    "un_m49:001": MUNDO,
  };
  bd.admite = { [ESP]: "ign_es", [P28]: "ign_es" };
  bd.niveles = {
    mundo: [nivel(-2, { n_unidades: 6 }), nivel(-1, { n_unidades: 23 }), nivel(0, { n_unidades: 244, nivel_dato: "pais", esquema: "iso_3166_1_alpha3" })],
    [ESP]: [
      nivel(1, { label_sing: "Comunidad autónoma", label_plur: "Comunidades autónomas", n_unidades: 20, nivel_dato: "ccaa", esquema: "ine_ccaa" }),
      nivel(2, { label_sing: "Provincia", label_plur: "Provincias", n_unidades: 52, zoom_min: 5, nivel_dato: "provincia", esquema: "ine_provincia" }),
      nivel(3, { label_sing: "Municipio", label_plur: "Municipios", n_unidades: 8132, zoom_min: 7.2, nivel_dato: "municipio", esquema: "ine_municipio" }),
      nivel(4, { label_sing: "Sección censal", label_plur: "Secciones censales", n_unidades: 36446, zoom_min: 10, nivel_dato: "seccion", esquema: "ine_seccion" }),
    ],
    [P28]: [nivel(3, { n_unidades: 179, nivel_dato: "municipio", esquema: "ine_municipio" }), nivel(4, { n_unidades: 4479 })],
    [FRA]: [
      nivel(1, { label_sing: "Región", label_plur: "Regiones", n_unidades: 13 }),
      nivel(2, { n_unidades: TOPE_UBICACIONES }),
      // La de una fuente (geoBoundaries): no se enseña.
      nivel(3, { label_sing: "Arrondissement", label_plur: "Arrondissement", n_unidades: 332, etiqueta_curada: false }),
    ],
  };
  bd.ambitos = {
    [ESP]: {
      id: ESP, nombre: "España", clase: "pais", profundidad: 0, esquema: "iso_3166_1_alpha3", codigo: "ESP",
      oeste: -18.1610331, sur: 27.63885, este: 4.327784, norte: 43.79238,
    },
    [FRA]: { id: FRA, nombre: "Francia", clase: "pais", profundidad: 0, esquema: null, codigo: null, oeste: null, sur: null, este: null, norte: null },
    // Su padre en la cartografía, el que da su fila de `geo.ubicacion_nivel` (fase 3, C7).
    [P28]: { id: P28, nombre: "Madrid", clase: "division", profundidad: 2, padre_id: 283079, esquema: "ine_provincia", codigo: "28", oeste: -4.6, sur: 39.9, este: -3.1, norte: 41.2 },
    [MUNDO]: { id: MUNDO, nombre: "Mundo", clase: "mundo", profundidad: -3, esquema: "un_m49", codigo: "001", oeste: null, sur: null, este: null, norte: null, mundo: true },
  };
  bd.hijas = {
    "null:-2": [{ entidad_id: 281370, nombre: "Europa", padre_id: null, profundidad: -2, n_hijos: 4, esquema: "un_m49", codigo: "150" }],
    "null:-1": [{ entidad_id: EUROPA_SUR, nombre: "Europa Meridional", padre_id: 281370, profundidad: -1, n_hijos: 16, esquema: "un_m49", codigo: "039" }],
    "null:0": [{ entidad_id: ESP, nombre: "España", padre_id: EUROPA_SUR, profundidad: 0, n_hijos: 20, esquema: "iso_3166_1_alpha3", codigo: "ESP" }],
    [`${ESP}:1`]: COMUNIDADES,
    [`${P28}:3`]: [{ entidad_id: 289062, nombre: "Ajalvir", padre_id: P28, profundidad: 3, n_hijos: 2, esquema: "ine_municipio", codigo: "28002" }],
    [`${FRA}:2`]: [],
  };
  bd.halladas = [];
  bd.indice = [];
  bd.indiceEspana = null;
  bd.propios = [];
  bd.antepasados = [];
  olvidarIndices();
  olvidarBusquedaGeneral();
  bd.dentro = true;
  bd.con171 = false;
  bd.propias = {};
  bd.error = null;
  bd.colgada = false;
  bd.canceladas = 0;
  bd.ambitosPropios = [{ entidad: ESP, cartografia: "ign_es" }];
  bd.rota = null;
});

describe("400 sin tocar la BD", () => {
  it.each([
    "ambito=id:abc",
    "ambito=ID:1",
    "ambito=",
    "ambito=%C2%A0id:1",
    "padre=provincia",
    "nivel=1.5",
    "nivel=abc",
    "nivel=",
    "nivel=123",
    "asOf=abc",
    "asOf=0",
    "asOf=2024-13-45",
    "asOf=-0",
    "asOf=12345",
    "asOf=--5",
    "lang=fr",
    "cartografia=CGAZ",
    "q=m",
    "q=%20m%20",
    `q=${"x".repeat(81)}`,
    "limite=5",
    "q=madrid&limite=0",
    "q=madrid&limite=51",
    // `campos` (C9c): solo campos de una ubicación, y sin `q`.
    "campos=nombre,bbox",
    "campos=",
    "campos=padre,",
    "q=madrid&campos=padre",
    // `propios` (C9c): un número de niveles, en el mundo (sin ámbito, padre ni `q`).
    "propios=4",
    "propios=-1",
    "propios=x",
    "ambito=id:281531&propios=1",
    "padre=id:281531&propios=1",
    "q=madrid&propios=1",
  ])("%s", async (qs) => {
    const r = await pedir(qs);
    expect(r.status).toBe(400);
    expect((await r.json()).error).toBe("bad_request");
    expect(bd.consultas).toEqual([]);
  });
});

describe("la respuesta", () => {
  it("sin ámbito: el mundo, sus niveles y sus raíces, con la cartografía de defecto", async () => {
    const r = await pedir("");
    expect(r.status).toBe(200);
    const j = await r.json();
    expect(j.ambito).toBeNull();
    expect(j.cartografia).toEqual({ id: "geoboundaries_cgaz", conFecha: false });
    expect(j.niveles.map((n: { clave: string }) => n.clave)).toEqual(["-2", "-1", "0"]);
    expect(j.ubicaciones).toEqual([
      { clave: "id:281370", nombre: "Europa", codigo: "150", esquema: "un_m49", padre: null, nHijos: 4, profundidad: -2 },
    ]);
    // Los ámbitos con cartografía propia, solo si se piden (`propios`, C9c).
    expect(j.ambitosPropios).toBeUndefined();
    expect(consulta(/ac\.ambito_id AS entidad/)).toBeUndefined();
    // Los tokens y la elegida llegan como null; las raíces, al primer nivel del mundo.
    expect(consulta(/geo\.cartografia_de/)?.valores).toEqual([null, null, null, null, null, null, null, null]);
    expect(llamadasHijas()[0].valores.slice(1, 5)).toEqual([null, "geoboundaries_cgaz", -2, null]);
  });

  it("`propios=0`: los ámbitos con cartografía propia, por su clave, también con `nivel` (los países); sin ninguno, la lista vacía", async () => {
    const paises = await (await pedir("nivel=0&propios=0")).json();
    // Con su vista como una sola unidad, de lo que declara la BD (D14): la clave de la vista, el propio
    // que no es otro nombre de nada; el nivel del dato, el del mismo esquema que sí lo es.
    expect(paises.ambitosPropios).toEqual([{ clave: "id:281531", cartografia: "ign_es", nivel: "nacion", nivelDato: "nacional" }]);
    expect(consulta(/ac\.ambito_id AS entidad/)?.texto).toMatch(/WHERE ac\.defecto\s+ORDER BY ac\.ambito_id/);
    expect(paises.ubicaciones.map((u: { clave: string }) => u.clave)).toEqual(["id:281531"]);
    // Se guardan un rato (cambian con una carga): la segunda vez, ni se leen.
    bd.consultas.length = 0;
    expect((await (await pedir("propios=0")).json()).ambitosPropios).toHaveLength(1);
    expect(consulta(/ac\.ambito_id AS entidad/)).toBeUndefined();
    bd.ambitosPropios = [];
    olvidarBusquedaGeneral();
    expect((await (await pedir("propios=0")).json()).ambitosPropios).toEqual([]);
  });

  it("`propios=2` (la jerarquía del cliente, C9c): cada ámbito propio con lo que servirían `?ambito=<él>` y su segundo nivel", async () => {
    const j = await (await pedir("nivel=0&propios=2&lang=en")).json();
    expect(j.ambitosPropios).toHaveLength(1);
    const [esp] = j.ambitosPropios;
    expect(esp.clave).toBe("id:281531");
    // Las mismas respuestas que las rutas: la del ámbito en el idioma pedido; la del nivel, sin él.
    const ambito = await (await pedir("ambito=id:281531&lang=en")).json();
    const segundo = await (await pedir("ambito=id:281531&nivel=2")).json();
    expect(esp.respuestas.ambito).toEqual(ambito);
    expect(esp.respuestas.porNivel).toEqual({ "2": segundo });
    // Con 1, solo la del ámbito.
    const uno = await (await pedir("propios=1")).json();
    expect(Object.keys(uno.ambitosPropios[0].respuestas.porNivel)).toEqual([]);
  });

  it("`propios`: un ámbito propio cuya respuesta no se puede leer va sin `respuestas` (el cliente la pide)", async () => {
    bd.ambitosPropios = [{ entidad: 999999, cartografia: "ign_es" }];
    const j = await (await pedir("propios=2")).json();
    // Sin escalera, sin vista como una sola unidad.
    expect(j.ambitosPropios).toEqual([{ clave: "id:999999", cartografia: "ign_es" }]);
  });

  it("`campos`: de cada ubicación solo su clave y lo pedido (sin repetir); sin `campos`, enteras", async () => {
    const entera = await (await pedir("nivel=0")).json();
    const j = await (await pedir("nivel=0&campos=padre,padre")).json();
    expect(j.ubicaciones).toEqual(entera.ubicaciones.map((u: { clave: string; padre: string | null }) => ({ clave: u.clave, padre: u.padre })));
    // Lo demás de la respuesta, igual.
    expect({ ...j, ubicaciones: [] }).toEqual({ ...entera, ubicaciones: [] });
    const dos = await (await pedir("nivel=0&campos=codigo,nHijos")).json();
    expect(Object.keys(dos.ubicaciones[0]).sort()).toEqual(["clave", "codigo", "nHijos"]);
  });

  it("España: la cartografía que admite, sus niveles por profundidad y sus comunidades con el código del INE", async () => {
    const r = await pedir("ambito=iso_3166_1_alpha3:ESP&cartografia=geoboundaries_cgaz");
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({
      ambito: {
        clave: "id:281531", nombre: "España", codigo: "ESP", esquema: "iso_3166_1_alpha3", clase: "pais",
        profundidad: 0, padre: null, bbox: [-18.16103, 27.63885, 4.32778, 43.79238],
      },
      cartografia: { id: "ign_es", conFecha: false },
      niveles: [
        // Con el esquema del código de sus unidades (fase 3, C12a, NIV-35).
        { clave: "1", etiqueta: "Comunidad autónoma", etiquetaPlural: "Comunidades autónomas", nUnidades: 20, conFrontera: true, areaKm2: 1000, zoomMin: null, nivelDato: "ccaa", esquema: "ine_ccaa" },
        { clave: "2", etiqueta: "Provincia", etiquetaPlural: "Provincias", nUnidades: 52, conFrontera: true, areaKm2: 1000, zoomMin: 5, nivelDato: "provincia", esquema: "ine_provincia" },
        { clave: "3", etiqueta: "Municipio", etiquetaPlural: "Municipios", nUnidades: 8132, conFrontera: true, areaKm2: 1000, zoomMin: 7.2, nivelDato: "municipio", esquema: "ine_municipio" },
        { clave: "4", etiqueta: "Sección censal", etiquetaPlural: "Secciones censales", nUnidades: 36446, conFrontera: true, areaKm2: 1000, zoomMin: 10, nivelDato: "seccion", esquema: "ine_seccion" },
      ],
      ubicaciones: [
        { clave: "id:283082", nombre: "Andalucía", codigo: "01", esquema: "ine_ccaa", padre: "id:281531", nHijos: 8, profundidad: 1 },
        { clave: "id:283089", nombre: "Cataluña/Catalunya", codigo: "09", esquema: "ine_ccaa", padre: "id:281531", nHijos: 4, profundidad: 1 },
      ],
    });
    // Niveles, ficha e hijas, con la cartografía resuelta y no la pedida.
    expect(consulta(/FROM geo\.niveles_de\(\?::bigint/)?.valores).toEqual([ESP, "ign_es", null]);
    const hijas = llamadasHijas()[0].valores;
    expect(hijas.slice(0, 5)).toEqual(["ign_es", ESP, "ign_es", 1, null]);
    // El paso 1 de la regla del código: el esquema del nivel del dato de ese nivel.
    expect(hijas).toContain("ine_ccaa");
  });

  it("nivel=3: los municipios, con el esquema de su nivel del dato", async () => {
    bd.hijas[`${ESP}:3`] = [];
    await pedir("ambito=id:281531&nivel=3");
    const hijas = llamadasHijas()[0].valores;
    expect(hijas.slice(1, 4)).toEqual([ESP, "ign_es", 3]);
    expect(hijas).toContain("ine_municipio");
    expect(hijas).not.toContain("ine_ccaa");
  });

  it("padre: las unidades bajo él, con su recuento; los niveles siguen siendo los del ámbito", async () => {
    const j = await (await pedir("ambito=iso_3166_1_alpha3:ESP&padre=ine_provincia:28&nivel=3")).json();
    expect(j.ambito.clave).toBe("id:281531");
    expect(j.niveles).toHaveLength(4);
    expect(j.ubicaciones).toEqual([
      { clave: "id:289062", nombre: "Ajalvir", codigo: "28002", esquema: "ine_municipio", padre: "id:283130", nHijos: 2, profundidad: 3 },
    ]);
    expect(consulta(/SELECT EXISTS/)?.valores.slice(0, 2)).toEqual(["ign_es", P28]);
  });

  it("el ámbito dice su padre por su clave (fase 3, C7): el padre servido de una unidad suelta", async () => {
    const j = await (await pedir("ambito=ine_provincia:28")).json();
    expect(j.ambito).toMatchObject({ clave: `id:${P28}`, codigo: "28", padre: "id:283079" });
    // Una raíz (o lo que no está en la cartografía): sin padre.
    const r = await (await pedir("ambito=iso_3166_1_alpha3:ESP")).json();
    expect(r.ambito.padre).toBeNull();
  });

  it("padre fuera del ámbito: 400 sin leer la lista", async () => {
    bd.dentro = false;
    const r = await pedir("ambito=iso_3166_1_alpha3:ESP&padre=ine_provincia:28&nivel=3");
    expect(r.status).toBe(400);
    expect(llamadasHijas()).toEqual([]);
  });

  it("un nivel que no está bajo el ámbito: lista vacía, sin preguntar", async () => {
    const j = await (await pedir("ambito=iso_3166_1_alpha3:ESP&nivel=7")).json();
    expect(j.ubicaciones).toEqual([]);
    expect(j.niveles).toHaveLength(4);
    expect(llamadasHijas()).toEqual([]);
  });

  it("asOf llega a todas las lecturas como fecha de Postgres (año = 1 de julio; a. C.)", async () => {
    await pedir("ambito=iso_3166_1_alpha3:ESP&asOf=1900");
    expect(consulta(/FROM geo\.niveles_de\(\?::bigint/)?.valores).toEqual([ESP, "ign_es", "1900-07-01"]);
    expect(llamadasHijas()[0].valores.slice(1, 5)).toEqual([ESP, "ign_es", 1, "1900-07-01"]);
    bd.consultas.length = 0;
    await pedir("asOf=-44");
    expect(consulta(/geo\.cartografia_de/)?.valores[1]).toBe("0044-07-01 BC");
  });

  it("una cartografía con fecha lo dice", async () => {
    const j = await (await pedir("ambito=iso_3166_1_alpha3:FRA&cartografia=openhistoricalmap")).json();
    expect(j.cartografia).toEqual({ id: "openhistoricalmap", conFecha: true });
  });
});

describe("la entidad canónica (migración 171): antes y después", () => {
  const USA = 281473;
  const CALIFORNIA_NE = 568414;
  const CALIFORNIA_CGAZ = 566823;
  const ALAMEDA_CGAZ = 700001;

  beforeEach(() => {
    bd.tokens["iso_3166_1_alpha3:USA"] = USA;
    // Con la 171, la clave de un estado de CGAZ resuelve a la canónica (la de Natural Earth).
    bd.tokens[`id:${CALIFORNIA_CGAZ}`] = CALIFORNIA_CGAZ;
    bd.niveles[USA] = [nivel(1, { n_unidades: 52, esquema: "world_admin_area" }), nivel(2, { n_unidades: 3200 })];
    bd.niveles[CALIFORNIA_CGAZ] = [nivel(2, { n_unidades: 58, esquema: "world_admin_area" })];
    bd.niveles[CALIFORNIA_NE] = bd.niveles[CALIFORNIA_CGAZ];
    bd.ambitos[CALIFORNIA_CGAZ] = {
      id: CALIFORNIA_CGAZ, nombre: "California", clase: "division", profundidad: 1, esquema: "world_admin_area", codigo: "151",
      oeste: -124.4, sur: 32.5, este: -114.1, norte: 42,
    };
    bd.ambitos[CALIFORNIA_NE] = { ...(bd.ambitos[CALIFORNIA_CGAZ] as object), id: CALIFORNIA_NE, codigo: "6911" };
    const alameda = { entidad_id: ALAMEDA_CGAZ, nombre: "Alameda", profundidad: 2, n_hijos: 0, esquema: "world_admin_area", codigo: "9" };
    bd.hijas[`${CALIFORNIA_CGAZ}:2`] = [{ ...alameda, padre_id: CALIFORNIA_CGAZ }];
    bd.hijas[`${CALIFORNIA_NE}:2`] = [{ ...alameda, padre_id: CALIFORNIA_NE }];
  });

  const fichaAmbito = () => consulta(/WITH a AS/)!;
  const traduccion = () => consulta(/AS ambito, coalesce\(geo\.entidad_en_cartografia/);

  it("sin la 171: el padre, el ámbito y su ficha por la entidad tal cual, sin traducir nada", async () => {
    const r = await pedir(`ambito=iso_3166_1_alpha3:USA&padre=id:${CALIFORNIA_CGAZ}&nivel=2`);
    expect(r.status).toBe(200);
    expect(traduccion()).toBeUndefined();
    expect(consulta(/SELECT EXISTS/)?.valores.slice(0, 2)).toEqual(["geoboundaries_cgaz", CALIFORNIA_CGAZ]);
    expect(consulta(/SELECT EXISTS/)?.valores).toContain(USA);
    bd.consultas.length = 0;
    const j = await (await pedir(`ambito=id:${CALIFORNIA_CGAZ}&nivel=2`)).json();
    expect(j.ambito).toMatchObject({ clave: `id:${CALIFORNIA_CGAZ}`, codigo: "151" });
    expect(traduccion()).toBeUndefined();
    // La ficha: la unidad en la cartografía es la propia entidad.
    expect(fichaAmbito().valores.filter((v) => typeof v === "number")).toEqual([CALIFORNIA_CGAZ, CALIFORNIA_CGAZ]);
    expect(fichaAmbito().texto).toMatch(/JOIN geo\.entidad p ON p\.id = \?::bigint/);
    expect(fichaAmbito().texto).toMatch(/u\.entidad_id = p\.id/);
    expect(fichaAmbito().texto).toMatch(/f\.entidad_id IN \(a\.propia, a\.id\)/);
  });

  it("con la 171: el padre canónico está dentro del ámbito por su unidad en la cartografía (antes, 400)", async () => {
    bd.con171 = true;
    bd.tokens[`id:${CALIFORNIA_CGAZ}`] = CALIFORNIA_NE;
    bd.propias = { [CALIFORNIA_NE]: CALIFORNIA_CGAZ };
    const r = await pedir(`ambito=iso_3166_1_alpha3:USA&padre=id:${CALIFORNIA_CGAZ}&nivel=2`);
    expect(r.status).toBe(200);
    const t = traduccion()!;
    expect(t.texto).toMatch(/coalesce\(geo\.entidad_en_cartografia\(\?::bigint, \?::text, \?::date\), \?::bigint\) AS padre/);
    expect(t.valores).toEqual([USA, "geoboundaries_cgaz", null, USA, CALIFORNIA_NE, "geoboundaries_cgaz", null, CALIFORNIA_NE]);
    // geo.ubicacion_nivel, por la unidad de CGAZ; las funciones de la 169, por la canónica.
    expect(consulta(/SELECT EXISTS/)?.valores.slice(0, 2)).toEqual(["geoboundaries_cgaz", CALIFORNIA_CGAZ]);
    expect(bd.consultas.some((c) => /FROM geo\.niveles_de/.test(c.texto) && c.valores[0] === CALIFORNIA_NE)).toBe(true);
    expect(llamadasHijas()[0].valores.slice(1, 4)).toEqual([CALIFORNIA_NE, "geoboundaries_cgaz", 2]);
    const j = await r.json();
    expect(j.ubicaciones.map((u: { clave: string; padre: string }) => [u.clave, u.padre])).toEqual([[`id:${ALAMEDA_CGAZ}`, `id:${CALIFORNIA_NE}`]]);
  });

  it("con la 171: la ficha del ámbito, con la clave de la canónica y su unidad en la cartografía para país, nombre y contorno", async () => {
    bd.con171 = true;
    bd.tokens[`id:${CALIFORNIA_CGAZ}`] = CALIFORNIA_NE;
    bd.propias = { [CALIFORNIA_NE]: CALIFORNIA_CGAZ };
    const j = await (await pedir(`ambito=id:${CALIFORNIA_CGAZ}&nivel=2`)).json();
    expect(j.ambito).toMatchObject({ clave: `id:${CALIFORNIA_NE}`, codigo: "6911", nombre: "California" });
    expect(fichaAmbito().valores.filter((v) => typeof v === "number")).toEqual([CALIFORNIA_CGAZ, CALIFORNIA_NE]);
    expect(traduccion()!.valores.slice(0, 2)).toEqual([CALIFORNIA_NE, "geoboundaries_cgaz"]);
  });

  it("con la 171: la búsqueda bajo el padre, desde su unidad en la cartografía", async () => {
    bd.con171 = true;
    bd.tokens[`id:${CALIFORNIA_CGAZ}`] = CALIFORNIA_NE;
    bd.propias = { [CALIFORNIA_NE]: CALIFORNIA_CGAZ };
    await pedir(`ambito=iso_3166_1_alpha3:USA&padre=id:${CALIFORNIA_CGAZ}&q=alam`);
    const { texto, valores } = bd.consultas.find((c) => /hijos AS/.test(c.texto))!;
    expect(texto).toContain("u.camino @> ARRAY[?::bigint]");
    expect(valores).toContain(CALIFORNIA_CGAZ);
    expect(valores).not.toContain(CALIFORNIA_NE);
  });

  it("con la 171: lo hallado sale por su entidad canónica, también su padre y su camino (S2b, C12c)", async () => {
    bd.con171 = true;
    bd.indice = [
      { id: ALAMEDA_CGAZ, canonica: ALAMEDA_CGAZ, nombre: "Alameda", mostrado: "Alameda", plegado: "alameda", codigo: "9",
        esquema: "world_admin_area", codigo_min: null, profundidad: 2, padre: CALIFORNIA_CGAZ, padre_canonica: CALIFORNIA_NE,
        pais_id: USA, n_hijos: 0, camino: [USA, CALIFORNIA_CGAZ], orden: 1 },
      { id: CALIFORNIA_CGAZ, canonica: CALIFORNIA_NE, nombre: "California", mostrado: "California", plegado: "california",
        codigo: "151", esquema: "world_admin_area", codigo_min: null, profundidad: 1, padre: USA, padre_canonica: USA,
        pais_id: USA, n_hijos: 58, camino: [USA], orden: 2 },
    ];
    bd.antepasados = [
      { id: USA, canonica: USA, nombre: "Estados Unidos", codigo: "USA", esquema: "iso_3166_1_alpha3", profundidad: 0 },
      { id: CALIFORNIA_CGAZ, canonica: CALIFORNIA_NE, nombre: "California", codigo: "151", esquema: "world_admin_area", profundidad: 1 },
    ];
    const j = await (await pedir("ambito=iso_3166_1_alpha3:USA&q=al")).json();
    const [alameda, california] = j.ubicaciones;
    expect(alameda).toMatchObject({ clave: `id:${ALAMEDA_CGAZ}`, padre: `id:${CALIFORNIA_NE}` });
    expect(alameda.camino.map((a: { clave: string }) => a.clave)).toEqual([`id:${USA}`, `id:${CALIFORNIA_NE}`]);
    expect(california.clave).toBe(`id:${CALIFORNIA_NE}`);
    // La canónica sale de la fila de `geo.entidad`, con y sin la 171 (`to_jsonb`).
    expect(consulta(/hijos AS/)!.texto).toContain("coalesce((to_jsonb(e)->>'canonica_id')::bigint, e.id) AS canonica");
    expect(consulta(/AS x\(id\)/)!.texto).toContain("coalesce((to_jsonb(e)->>'canonica_id')::bigint, e.id) AS canonica");
  });

  it("con la 171, una canónica sin unidad en la cartografía se mira tal cual (fuera: 400, como antes)", async () => {
    bd.con171 = true;
    bd.tokens[`id:${CALIFORNIA_CGAZ}`] = CALIFORNIA_NE;
    bd.propias = { [CALIFORNIA_NE]: null };
    bd.dentro = false;
    const r = await pedir(`ambito=iso_3166_1_alpha3:USA&padre=id:${CALIFORNIA_CGAZ}&nivel=2`);
    expect(r.status).toBe(400);
    expect(consulta(/SELECT EXISTS/)?.valores.slice(0, 2)).toEqual(["geoboundaries_cgaz", CALIFORNIA_NE]);
    expect(llamadasHijas()).toEqual([]);
  });
});

describe("búsqueda (q=)", () => {
  const enBd = () => bd.consultas.find((c) => /candidata AS/.test(c.texto));
  const indice = () => bd.consultas.find((c) => /hijos AS/.test(c.texto));
  const camino = [
    { id: ESP, canonica: ESP, nombre: "España", codigo: "ESP", esquema: "iso_3166_1_alpha3", profundidad: 0 },
    { id: 283093, canonica: 283093, nombre: "Comunidad de Madrid", codigo: "13", esquema: "ine_ccaa", profundidad: 1 },
    { id: P28, canonica: P28, nombre: "Madrid", codigo: "28", esquema: "ine_provincia", profundidad: 2 },
  ];
  const caminoClaves = [
    { clave: "id:281531", nombre: "España", codigo: "ESP", esquema: "iso_3166_1_alpha3", profundidad: 0 },
    { clave: "id:283093", nombre: "Comunidad de Madrid", codigo: "13", esquema: "ine_ccaa", profundidad: 1 },
    { clave: "id:283130", nombre: "Madrid", codigo: "28", esquema: "ine_provincia", profundidad: 2 },
  ];
  /** Una unidad del índice, como la da la BD. */
  const unidad = (id: number, nombre: string, codigo: string, orden: number, extra: Record<string, unknown> = {}) => ({
    id, canonica: id, nombre, mostrado: nombre, plegado: nombre.toLowerCase(), codigo, esquema: "ine_municipio",
    codigo_min: codigo.toLowerCase(), profundidad: 3, padre: P28, padre_canonica: P28, pais_id: ESP, n_hijos: 2,
    camino: [ESP, 283093, P28], orden, ...extra,
  });

  it("en un país entero: el índice de sus niveles de arriba que caben en el tope (hasta los municipios)", async () => {
    await pedir("ambito=iso_3166_1_alpha3:ESP&q=ajal");
    const { texto, valores } = indice()!;
    expect(enBd()).toBeUndefined();
    // 1 + 20 + 52 + 8.132 caben; con las 36.446 secciones, no: hasta la profundidad 3.
    expect(texto).toContain("u.profundidad <= ?::int");
    expect(texto).not.toContain("u.profundidad >= ?::int");
    expect(valores).toContain(3);
    expect(valores).not.toContain(4);
  });

  it("un nivel por encima del tope: en la BD, acotada, con su tope de tiempo; lo hallado con su camino", async () => {
    bd.halladas = [
      { entidad_id: 289062, canonica: 289062, nombre: "Ajalvir", mostrado: "Ajalvir", padre_id: P28, padre_canonica: P28,
        pais_id: ESP, profundidad: 3, n_hijos: 2, esquema: "ine_municipio", codigo: "28002", exacto: false, prefijo: true,
        camino: camino.map(({ canonica, ...a }) => ({ ...a, id: canonica })) },
    ];
    const r = await pedir("ambito=iso_3166_1_alpha3:ESP&nivel=4&q=%20ajal%20");
    expect(r.status).toBe(200);
    const j = await r.json();
    expect(llamadasHijas()).toEqual([]);
    expect(indice()).toBeUndefined();
    expect(j.ubicaciones).toEqual([
      {
        clave: "id:289062", nombre: "Ajalvir", codigo: "28002", esquema: "ine_municipio", padre: "id:283130",
        nHijos: 2, profundidad: 3, camino: caminoClaves, etiqueta: "Municipio", exacto: false, prefijo: true,
      },
    ]);
    // El tope de tiempo, en su transacción, antes de la búsqueda.
    const i = bd.consultas.findIndex((c) => /candidata AS/.test(c.texto));
    expect(bd.consultas[i - 1]).toMatchObject({ texto: expect.stringContaining("set_config('statement_timeout'"), valores: ["3s"] });
    const { texto, valores } = enBd()!;
    // Lo escrito, recortado; la base es el país (por pais_id); los nombres, acotados antes de nada.
    expect(valores).toContain("ajal");
    expect(texto).toContain("u.pais_id = ?::bigint");
    expect(texto).toMatch(/FETCH FIRST \(\?::int\) ROWS WITH TIES/);
    expect(valores).toContain(50);
    expect(valores).toContainEqual([1, 2, 3, 4, 0]);
    expect(valores).toContain(20);
  });

  it.each(["q=28", "q=san", "q=a%20b%20c%20d"])(
    "en un nivel por encima del tope, sin cuatro letras o cifras seguidas: 400 sin buscar (%s)",
    async (qs) => {
      const r = await pedir(`ambito=iso_3166_1_alpha3:ESP&nivel=4&${qs}`);
      expect(r.status).toBe(400);
      expect((await r.json()).message).toContain("al menos 4");
      expect(enBd()).toBeUndefined();
    },
  );

  it("tiempo agotado en la BD: 503 con Retry-After y sin caché", async () => {
    bd.error = { code: "57014", message: "canceling statement due to statement timeout" };
    const r = await pedir("ambito=iso_3166_1_alpha3:ESP&nivel=4&q=ajal");
    expect(r.status).toBe(503);
    expect(r.headers.get("retry-after")).toBe("5");
    expect(r.headers.get("cache-control")).toBe("no-store");
  });

  it("si quien pide se va, la búsqueda en la BD se cancela", async () => {
    bd.colgada = true;
    const ctl = new AbortController();
    const respuesta = GET(new NextRequest("http://x/api/ubicaciones?ambito=iso_3166_1_alpha3:ESP&nivel=4&q=ajal", { signal: ctl.signal }));
    await vi.waitFor(() => expect(enBd()).toBeDefined());
    ctl.abort();
    expect((await respuesta).status).toBe(503);
    expect(bd.canceladas).toBe(1);
  });

  it("la caché de una búsqueda es corta (la del índice)", async () => {
    const r = await pedir("ambito=iso_3166_1_alpha3:ESP&q=ajal&nivel=3");
    expect(r.headers.get("cache-control")).toBe("public, max-age=60, s-maxage=600");
  });

  it("en un nivel pequeño: el índice, construido una vez; casa por nombre o código y ordena", async () => {
    bd.indice = [
      unidad(289100, "Valdemorillo", "28160", 3),
      unidad(289062, "Ajalvir", "28002", 1),
      unidad(289070, "Madrid", "28079", 2),
      unidad(289200, "Pozuelo", "28115", 4),
    ];
    bd.antepasados = camino;
    let j = await (await pedir("ambito=iso_3166_1_alpha3:ESP&q=Madrid&nivel=3&limite=7")).json();
    const { texto, valores } = indice()!;
    expect(texto).toContain("ambito AS MATERIALIZED");
    expect(texto).toContain("u.profundidad >= ?::int");
    expect(texto).toContain("u.pais_id = ?::bigint");
    expect(valores.filter((v) => v === 3).length).toBeGreaterThanOrEqual(2);
    expect(enBd()).toBeUndefined();
    // «madrid» (plegado por la BD): el nombre que empieza por lo escrito primero.
    expect(j.ubicaciones.map((u: { nombre: string }) => u.nombre)).toEqual(["Madrid"]);
    expect(j.ubicaciones[0]).toMatchObject({ clave: "id:289070", codigo: "28079", nHijos: 2, camino: caminoClaves });
    // Otra búsqueda en el mismo ámbito no vuelve a construirlo; el código exacto va primero, y el tope.
    bd.consultas.length = 0;
    j = await (await pedir("ambito=iso_3166_1_alpha3:ESP&q=28&nivel=3&limite=3")).json();
    expect(indice()).toBeUndefined();
    expect(j.ubicaciones.map((u: { codigo: string }) => u.codigo)).toEqual(["28002", "28079", "28160"]);
    j = await (await pedir("ambito=iso_3166_1_alpha3:ESP&q=28002&nivel=3")).json();
    expect(j.ubicaciones.map((u: { codigo: string }) => u.codigo)).toEqual(["28002"]);
  });

  it("bajo un padre: la base es el padre, por su camino", async () => {
    await pedir("ambito=iso_3166_1_alpha3:ESP&padre=ine_provincia:28&q=ajal");
    const { texto, valores } = indice()!;
    expect(texto).not.toContain("u.pais_id = ?::bigint");
    expect(texto).toContain("u.camino @> ARRAY[?::bigint]");
    expect(valores).toContain(P28);
    expect(valores).not.toContain(ESP);
  });

  it("el mundo (sin ámbito o con la entidad del mundo): toda la cartografía", async () => {
    await pedir("q=europa");
    expect(indice()!.texto).not.toContain("u.camino @>");
    bd.consultas.length = 0;
    olvidarIndices();
    await pedir("ambito=un_m49:001&q=europa");
    const { texto, valores } = indice()!;
    expect(texto).not.toContain("u.camino @>");
    expect(valores).not.toContain(MUNDO);
  });

  it("en inglés: el índice lleva el catálogo y lo hallado, el nombre traducido", async () => {
    bd.indice = [
      { id: ESP, canonica: ESP, nombre: "España", mostrado: "Spain", plegado: "spain", codigo: "ESP", esquema: "iso_3166_1_alpha3",
        codigo_min: "esp", profundidad: 0, padre: EUROPA_SUR, padre_canonica: EUROPA_SUR, pais_id: ESP, n_hijos: 20,
        camino: [281370, EUROPA_SUR], orden: 1 },
    ];
    bd.antepasados = [
      { id: 281370, canonica: 281370, nombre: "Europa", codigo: "150", esquema: "un_m49", profundidad: -2 },
      { id: EUROPA_SUR, canonica: EUROPA_SUR, nombre: "Europa Meridional", codigo: "039", esquema: "un_m49", profundidad: -1 },
    ];
    const j = await (await pedir("q=spain&nivel=0&lang=en")).json();
    expect(j.ubicaciones[0]).toMatchObject({ nombre: "Spain", codigo: "ESP" });
    expect(j.ubicaciones[0].camino.map((a: { nombre: string }) => a.nombre)).toEqual(["Europe", "Southern Europe"]);
    const { valores } = indice()!;
    // Las tablas del catálogo: país por ISO-3, zona por su nombre.
    expect(valores).toContainEqual(["ESP"]);
    expect(valores).toContainEqual(["Spain"]);
    expect(valores).toContainEqual(["Europa", "Europa Meridional"]);
  });

  it("en español no se toca el catálogo", async () => {
    await pedir("ambito=iso_3166_1_alpha3:ESP&q=ajal");
    expect(bd.consultas.some((c) => /meta\.traduccion/.test(c.texto))).toBe(false);
  });
  it("lo hallado lleva la etiqueta de su nivel (la de los niveles de su país) y sus marcas de orden (C12c)", async () => {
    bd.indice = [unidad(289070, "Madrid", "28079", 2), unidad(289062, "Ajalvir", "28002", 1)];
    bd.antepasados = camino;
    let j = await (await pedir("ambito=iso_3166_1_alpha3:ESP&q=madrid&nivel=3")).json();
    expect(j.ubicaciones[0]).toMatchObject({ nombre: "Madrid", etiqueta: "Municipio", exacto: false, prefijo: true });
    j = await (await pedir("ambito=iso_3166_1_alpha3:ESP&q=28002&nivel=3")).json();
    expect(j.ubicaciones[0]).toMatchObject({ nombre: "Ajalvir", exacto: true, prefijo: false });
    // Los niveles del país se leen una vez y se guardan: la segunda búsqueda no los vuelve a pedir.
    const nivelesDeEspana = () => bd.consultas.filter((c) => /FROM geo\.niveles_de\(\?::bigint/.test(c.texto) && c.valores[0] === ESP);
    const antes = nivelesDeEspana().length;
    await pedir("ambito=iso_3166_1_alpha3:ESP&q=ajal&nivel=3");
    expect(nivelesDeEspana().length).toBe(antes);
  });

  it("por el código solo si es primario: el índice y la búsqueda en la BD (C12c)", async () => {
    await pedir("ambito=iso_3166_1_alpha3:ESP&q=ajal");
    expect(indice()!.texto).toContain("CASE WHEN x.primario THEN lower(x.codigo) END AS codigo_min");
    await pedir("ambito=iso_3166_1_alpha3:ESP&nivel=4&q=ajal");
    const { texto } = enBd()!;
    expect(texto).toContain("AND k.primario");
    expect(texto).toContain("coalesce(f.codigo_primario AND lower(f.codigo) = q.q, false) AS exacto");
    expect(texto).toContain("OR (f.codigo_primario AND lower(f.codigo) LIKE");
  });
});

describe("la búsqueda general (sin ámbito, padre ni nivel; el buscador, C12c)", () => {
  const ESPANA_CGAZ = { id: ESP, canonica: ESP, nombre: "España", mostrado: "España", plegado: "espana", codigo: "ESP",
    esquema: "iso_3166_1_alpha3", codigo_min: "esp", profundidad: 0, padre: EUROPA_SUR, padre_canonica: EUROPA_SUR, pais_id: ESP,
    n_hijos: 20, camino: [281370, EUROPA_SUR], orden: 1 };
  const fila = (id: number, nombre: string, profundidad: number, camino: number[], orden: number, extra: Record<string, unknown> = {}) => ({
    id, canonica: id, nombre, mostrado: nombre, plegado: nombre.toLowerCase(), codigo: null, esquema: null, codigo_min: null,
    profundidad, padre: camino.at(-1) ?? null, padre_canonica: camino.at(-1) ?? null, pais_id: profundidad > 0 ? camino[2] : null,
    n_hijos: 0, camino, orden, ...extra,
  });

  beforeEach(() => {
    bd.propios = [{ ambito: ESP, cartografia: "ign_es" }];
    bd.indiceEspana = [
      { ...ESPANA_CGAZ, camino: [] },
      fila(283081, "Comunidad de Madrid", 1, [ESP], 2, { pais_id: ESP }),
      fila(P28, "Madrid", 2, [ESP, 283081], 3, { pais_id: ESP, codigo: "28", codigo_min: "28" }),
    ];
    bd.indice = [
      ESPANA_CGAZ,
      // La misma comunidad en CGAZ: cuelga de España, se busca en su cartografía.
      fila(283081, "Comunidad de Madrid", 1, [281370, EUROPA_SUR, ESP], 2),
      fila(FRA, "Francia", 0, [281370, 281390], 3, { codigo: "FRA", codigo_min: "fra" }),
      fila(564216, "Madrid Bretagne", 1, [281370, 281390, FRA], 4),
    ];
    bd.antepasados = [
      { id: 281370, canonica: 281370, nombre: "Europa", codigo: "150", esquema: "un_m49", profundidad: -2 },
      { id: EUROPA_SUR, canonica: EUROPA_SUR, nombre: "Europa Meridional", codigo: "039", esquema: "un_m49", profundidad: -1 },
      { id: 281390, canonica: 281390, nombre: "Europa Occidental", codigo: "155", esquema: "un_m49", profundidad: -1 },
      { id: ESP, canonica: ESP, nombre: "España", codigo: "ESP", esquema: "iso_3166_1_alpha3", profundidad: 0 },
      { id: FRA, canonica: FRA, nombre: "Francia", codigo: "FRA", esquema: "iso_3166_1_alpha3", profundidad: 0 },
      { id: 283081, canonica: 283081, nombre: "Comunidad de Madrid", codigo: "13", esquema: "ine_ccaa", profundidad: 1 },
    ];
  });

  it("el mundo y los ámbitos con cartografía propia, en la suya: España antes, sin lo suyo del mundo ni repetir", async () => {
    const j = await (await pedir("q=madrid")).json();
    // A igual coincidencia, primero lo del ámbito propio (en su orden) y luego el mundo.
    expect(j.ubicaciones.map((u: { nombre: string; prefijo: boolean }) => [u.nombre, u.prefijo])).toEqual([
      ["Madrid", true],
      ["Comunidad de Madrid", false],
      ["Madrid Bretagne", true],
    ].sort((a, b) => Number(b[1]) - Number(a[1])));
    // La de España por su cartografía, con su camino desde España.
    const cm = j.ubicaciones.find((u: { nombre: string }) => u.nombre === "Comunidad de Madrid");
    expect(cm.camino.map((a: { nombre: string }) => a.nombre)).toEqual(["España"]);
    expect(cm.etiqueta).toBe("Comunidad autónoma");
    // La de España por la cartografía que admite (la de la fila de `geo.ambito_cartografia`).
    expect(bd.consultas.some((c) => /FROM geo\.ambito_cartografia/.test(c.texto))).toBe(true);
    expect(bd.consultas.some((c) => /hijos AS/.test(c.texto) && c.valores.includes("ign_es"))).toBe(true);
  });

  it("España sale una vez (en el sitio de la de su cartografía, con el camino del mundo); Francia, del mundo", async () => {
    let j = await (await pedir("q=espa")).json();
    expect(j.ubicaciones.map((u: { clave: string }) => u.clave)).toEqual([`id:${ESP}`]);
    // En su búsqueda (de la que es la base) no tiene camino; sale con el del mundo, para abrirla en su subregión.
    expect(j.ubicaciones[0].camino.map((a: { nombre: string }) => a.nombre)).toEqual(["Europa", "Europa Meridional"]);
    j = await (await pedir("q=fra")).json();
    expect(j.ubicaciones[0]).toMatchObject({ clave: `id:${FRA}`, exacto: true, profundidad: 0 });
  });

  it("con un ámbito, un padre o un nivel, no: solo lo pedido", async () => {
    await pedir("q=madrid&nivel=0");
    expect(bd.consultas.some((c) => /FROM geo\.ambito_cartografia/.test(c.texto))).toBe(false);
    await pedir("ambito=iso_3166_1_alpha3:FRA&q=madrid");
    expect(bd.consultas.some((c) => /FROM geo\.ambito_cartografia/.test(c.texto))).toBe(false);
  });

  it("con cada tecla, sin ir a la BD: el contexto del mundo guardado y lo escrito en ASCII plegado aquí", async () => {
    const contexto = () => bd.consultas.filter((c) => /geo\.cartografia_de\(t\.ambito/.test(c.texto));
    const plegar = () => bd.consultas.filter((c) => /SELECT geo\.plegar\(\?::text\) AS q/.test(c.texto));
    // En mayúsculas casa igual: lo escrito en ASCII se pliega aquí (minúsculas), como `geo.plegar`.
    const j = await (await pedir("q=MADRID")).json();
    expect(j.ubicaciones.map((u: { nombre: string }) => u.nombre)).toContain("Madrid");
    await pedir("q=madri");
    expect(contexto()).toHaveLength(1);
    expect(plegar()).toHaveLength(0);
    // Con una tilde o una ñ, la BD pliega (`geo.plegar`), como siempre.
    await pedir(`q=${encodeURIComponent("Ávila")}`);
    expect(plegar()).toHaveLength(1);
    expect(contexto()).toHaveLength(1);
  });

  it("los ámbitos propios se leen una vez y se guardan", async () => {
    await pedir("q=madrid");
    await pedir("q=franc");
    expect(bd.consultas.filter((c) => /FROM geo\.ambito_cartografia/.test(c.texto))).toHaveLength(1);
  });
});

describe("tope", () => {
  it("por encima: 413 con la cuenta, decidido con el recuento del nivel y sin leer la lista", async () => {
    const r = await pedir("ambito=iso_3166_1_alpha3:ESP&nivel=4");
    expect(r.status).toBe(413);
    expect(await r.json()).toEqual({
      error: "demasiadas_ubicaciones",
      message: expect.stringContaining("pídelas por padre"),
      n: 36446,
      tope: TOPE_UBICACIONES,
      nivel: "4",
    });
    expect(llamadasHijas()).toEqual([]);
  });

  it("justo en el tope se sirve", async () => {
    const r = await pedir("ambito=iso_3166_1_alpha3:FRA&nivel=2");
    expect(r.status).toBe(200);
    expect(llamadasHijas()).toHaveLength(1);
  });

  it("con padre cuenta el recuento bajo el padre, no el del ámbito", async () => {
    const r = await pedir("ambito=iso_3166_1_alpha3:ESP&padre=ine_provincia:28&nivel=4");
    expect(r.status).toBe(200);
  });
});

describe("no encontrado", () => {
  it("ámbito o padre que no resuelven: 404; cartografía que no existe: 400", async () => {
    expect((await pedir("ambito=pais:QZQ")).status).toBe(404);
    expect((await pedir("ambito=iso_3166_1_alpha3:ESP&padre=provincia:8")).status).toBe(404);
    const r = await pedir("cartografia=no_existe");
    expect(r.status).toBe(400);
    expect((await r.json()).message).toContain("no_existe");
  });
});

describe("idioma", () => {
  it("lang=en: el país por su ISO-3, la zona por su nombre, la etiqueta del nivel por su texto", async () => {
    let j = await (await pedir("nivel=0&lang=en")).json();
    expect(j.ubicaciones[0].nombre).toBe("Spain");
    j = await (await pedir("nivel=-1&lang=en")).json();
    expect(j.ubicaciones[0].nombre).toBe("Southern Europe");
    j = await (await pedir("ambito=iso_3166_1_alpha3:ESP&lang=en")).json();
    expect(j.ambito.nombre).toBe("Spain");
    expect(j.niveles[0]).toMatchObject({ etiqueta: "Autonomous community", etiquetaPlural: "Autonomous communities" });
    // Lo que no tiene traducción sale como está; los topónimos, también.
    expect(j.niveles[1].etiqueta).toBe("Provincia");
    expect(j.ubicaciones.map((u: { nombre: string }) => u.nombre)).toEqual(["Andalucía", "Cataluña/Catalunya"]);
  });

  it("solo las etiquetas curadas: la de una fuente sale null (el cliente pone la genérica), en los dos idiomas", async () => {
    for (const lang of ["", "&lang=en"]) {
      const j = await (await pedir(`ambito=iso_3166_1_alpha3:FRA&nivel=1${lang}`)).json();
      expect(j.niveles.map((n: { clave: string; etiqueta: string | null; etiquetaPlural: string | null }) => [n.clave, n.etiqueta, n.etiquetaPlural])).toEqual([
        ["1", "Región", "Regiones"],
        ["2", null, null],
        ["3", null, null],
      ]);
    }
    // La regla es del dato: la columna `fuente_id` de `geo.nivel_local`, no una lista de fuentes.
    expect(consulta(/FROM geo\.niveles_de\(\?::bigint/)?.texto).toMatch(/l\.fuente_id = ''/);
  });

  it("en español no se toca nada", async () => {
    const j = await (await pedir("nivel=0")).json();
    expect(j.ubicaciones[0].nombre).toBe("España");
    expect(bd.consultas.some((c) => /meta\.traduccion/.test(c.texto))).toBe(false);
  });
});

describe("caché", () => {
  it("como la geometría: pública una hora, gzip y ETag con 304", async () => {
    const r = await pedir("ambito=iso_3166_1_alpha3:ESP", { "accept-encoding": "gzip" });
    expect(r.headers.get("cache-control")).toBe("public, max-age=3600, s-maxage=86400");
    expect(r.headers.get("content-encoding")).toBe("gzip");
    const etag = r.headers.get("etag") as string;
    expect(etag).toMatch(/^W\//);
    const r304 = await pedir("ambito=iso_3166_1_alpha3:ESP", { "if-none-match": etag });
    expect(r304.status).toBe(304);
  });

  it("los errores no se cachean como respuesta", async () => {
    const r = await pedir("ambito=iso_3166_1_alpha3:ESP&nivel=4");
    expect(r.headers.get("cache-control")).toBeNull();
  });
});

describe("la BD que no llega: 503 con Retry-After en todas las formas, nunca un 500 (C9e)", () => {
  // Las del aterrizaje (la jerarquía y lo de encima del país), la de un ámbito y la búsqueda.
  const FORMAS = ["nivel=0&campos=padre&propios=2", "nivel=-1", "ambito=iso_3166_1_alpha3:ESP", "q=madrid"];
  const esNoDisponible = async (r: Response) => {
    expect(r.status).toBe(503);
    expect(r.headers.get("retry-after")).toBe("5");
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(await r.json()).toEqual({ error: "ubicaciones_no_disponibles" });
  };

  describe.each([
    ["tiempo agotado (57014)", { code: "57014", message: "canceling statement due to statement timeout" }],
    ["conexión cerrada (postgres.js)", { code: "CONNECTION_CLOSED", message: "write CONNECTION_CLOSED db:5432" }],
    ["conexión rechazada (Node)", { code: "ECONNREFUSED", message: "connect ECONNREFUSED 172.18.0.2:5432" }],
    ["demasiadas conexiones (53300)", { code: "53300", message: "sorry, too many clients already" }],
  ])("%s", (_, error) => {
    it.each(FORMAS)("%s", async (qs) => {
      bd.error = error;
      await esNoDisponible(await pedir(qs));
    });
  });

  // El fallo de postgres.js 3.4.9 (lo corrige `patches/`): tras una consulta que falla a mitad de sus
  // filas, la siguiente de esa conexión llegaba con huecos delante. Antes, `[r]` era `undefined` y la
  // ruta caía en un TypeError (500), o leía «no hay ámbito» y daba un 200 sin él.
  it.each(FORMAS)("resultado roto en el contexto (la primera lectura de todas): %s", async (qs) => {
    bd.rota = /geo\.cartografia_de\(t\.ambito/;
    await esNoDisponible(await pedir(qs));
  });

  it.each([
    ["los niveles", "nivel=-1", /FROM geo\.niveles_de\(\?::bigint/],
    ["las unidades", "nivel=0&campos=padre&propios=2", /geo\.hijas_de\(/],
    ["los ámbitos propios de la jerarquía", "nivel=0&campos=padre&propios=2", /ac\.ambito_id AS entidad/],
    ["la ficha del ámbito (antes, un 200 sin ámbito)", "ambito=iso_3166_1_alpha3:ESP", /WITH a AS/],
    ["el padre dentro del ámbito", "ambito=iso_3166_1_alpha3:ESP&padre=ine_provincia:28", /SELECT EXISTS/],
  ])("resultado roto en %s: 503", async (_, qs, re) => {
    bd.rota = re;
    await esNoDisponible(await pedir(qs));
  });

  it("la jerarquía que falló no se queda guardada: la siguiente petición, entera", async () => {
    bd.error = { code: "57014", message: "canceling statement due to statement timeout" };
    await esNoDisponible(await pedir("nivel=0&campos=padre&propios=2"));
    bd.error = null;
    const r = await pedir("nivel=0&campos=padre&propios=2");
    expect(r.status).toBe(200);
    const { ambitosPropios } = await r.json();
    expect(ambitosPropios).toEqual([expect.objectContaining({ clave: `id:${ESP}`, respuestas: expect.any(Object) })]);
  });
});

describe("BD sin las migraciones 167-169", () => {
  it("falta una función o una tabla suya: 503 con el aviso", async () => {
    bd.error = { code: "42883", message: "function geo.ubicacion_de(text, date) does not exist" };
    let r = await pedir("ambito=iso_3166_1_alpha3:ESP");
    expect(r.status).toBe(503);
    expect(await r.json()).toEqual({ error: "esquema_pendiente", message: expect.stringContaining("167-169") });
    bd.error = { code: "42P01", message: 'relation "geo.ubicacion_nivel" does not exist' };
    r = await pedir("");
    expect(r.status).toBe(503);
  });

  it("otro error no se disfraza", async () => {
    bd.error = { code: "42501", message: "permission denied for table ubicacion_nivel" };
    await expect(pedir("")).rejects.toThrow("permission denied");
  });
});
