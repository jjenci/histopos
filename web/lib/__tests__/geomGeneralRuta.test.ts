// @vitest-environment node
//
// `GET /api/geom` por el camino general (fase 3, S3) con la BD doblada: que no sirve otra cosa (la
// forma vieja, fuera desde C14a, es un 400 sin tocar la BD: `esPeticionGeneral`), la validación (400
// antes de tocar la BD), qué se le pide a cada lectora de
// la 170 (fuentes del nivel, entidades, la tolerancia exacta del catálogo), la forma de la
// respuesta (coherente con `/api/ubicaciones`), los topes (400 con la cuenta, sin leer
// geometría), el bbox, las cartografías con fecha (delegan en las funciones históricas) y la BD
// sin las migraciones (503). Contra la BD del PC, `geomGeneralBd.test.ts` (opt-in).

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
const CATALOGO = [0.05, 0.02, 0.01, 0.005, 0.003, 0.0025, 0.002, 0.00125, 0.0008, 0.000625, 0.0006, 0.0002];
const POLIGONO = '{"type":"Polygon","coordinates":[[[0,0],[1,0],[1,1],[0,0]]]}';
const OTRO = '{"type":"Polygon","coordinates":[[[0,0],[2,0],[2,2],[0,0]]]}';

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
  ...extra,
});

const bd = vi.hoisted(() => ({
  consultas: [] as Consulta[],
  tokens: {} as Record<string, number>,
  cartografias: {} as Record<string, boolean>,
  admite: {} as Record<number, string>,
  niveles: {} as Record<string, unknown[]>,
  /** `${cartografía}:${profundidad}` → fuentes con `cubre` */
  fuentes: {} as Record<string, { fuente_id: string; cubre: boolean }[]>,
  hijas: {} as Record<string, unknown[]>,
  /** El ámbito como unidad de su propia profundidad (fase 3, C9a): su fila, o ninguna. */
  misma: [] as unknown[],
  /** vértices de cada entidad a cada tolerancia: la suma es lo que devuelve puntos_resolucion */
  puntosPorEntidad: 1_000,
  /** entidades sin contorno */
  sinContorno: new Set<number>(),
  /** filas del bbox (sin la geometría) */
  bbox: [] as Record<string, unknown>[],
  /** las sueltas (`fuera`, C11b): sus filas, y cuántas dice la cuenta (por defecto, las filas) */
  sueltas: [] as Record<string, unknown>[],
  nSueltas: null as number | null,
  dentro: true,
  /** ¿La BD tiene la 171 (entidad canónica)? */
  con171: false,
  /** canónica → entidad de la cartografía (con la 171) */
  propias: {} as Record<number, number | null>,
  error: null as null | { code: string; message: string },
  /** Las consultas que llegan rotas como las dejaba postgres.js 3.4.9: sus filas tras unos huecos (C9e). */
  rota: null as RegExp | null,
  /** ¿La BD tiene la 189 (soberanía y país de hoy, fase 6, H11)? */
  con189: false,
  /** ¿Y la 190 (`geo.soberanos_de`, la soberanía por lote)? */
  con190: false,
  /** entidad → [soberano de hoy (alfa-3), país de hoy (alfa-3)] de la 189 */
  soberania: {} as Record<number, [string | null, string | null]>,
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

function responder({ texto, valores }: Consulta): unknown[] {
  if (bd.error) throw Object.assign(new Error(bd.error.message), { code: bd.error.code });
  // La 189, en el catálogo, y la soberanía de cada entidad (H11).
  if (/to_regprocedure\('geo\.soberano_en/.test(texto)) return [{ hay: bd.con189, lote: bd.con190 }];
  if (/geo\.soberano_en\(u\.id|geo\.soberanos_de\(/.test(texto)) {
    if (!bd.con189) throw new Error("la 189 no está");
    if (/geo\.soberanos_de\(/.test(texto) && !bd.con190) throw new Error("la 190 no está");
    const conPais = /geo\.v_pais_actual/.test(texto);
    return (valores[0] as number[]).flatMap((id) => {
      const [soberano, pais] = bd.soberania[id] ?? [null, null];
      return [{ entidad_id: String(id), soberano, relacion: soberano ? "dependencia" : null, pais_actual: conPais ? pais : null }];
    });
  }
  if (/FROM unnest\(\?::bigint\[\]\) AS x\(id\)/.test(texto)) {
    const [, , ids] = valores as [string, string | null, number[]];
    return ids.map((id) => ({ entidad_id: id, propia: id in bd.propias ? bd.propias[id] : id }));
  }
  if (/geo\.cartografia_de\(t\.ambito/.test(texto)) {
    const [ambitoTok, , padreTok, , elegida] = valores as (string | null)[];
    const ambito = ambitoTok == null ? null : (bd.tokens[ambitoTok] ?? null);
    const padre = padreTok == null ? null : (bd.tokens[padreTok] ?? null);
    const conocida = elegida != null && elegida in bd.cartografias;
    const cartografia =
      (ambito != null && bd.admite[ambito]) || (conocida ? (elegida as string) : "geoboundaries_cgaz");
    return [
      {
        ambito, padre, cartografia, con_fecha: bd.cartografias[cartografia], elegida_ok: elegida == null || conocida,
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
  // Las sueltas (C11b): la cuenta acotada y la lectura, por el recorrido desde el ámbito.
  if (/WITH RECURSIVE/.test(texto) && /count\(\*\)::int AS n/.test(texto)) {
    const limite = valores.at(-1) as number;
    return [{ n: Math.min(bd.nSueltas ?? bd.sueltas.length, limite) }];
  }
  if (/WITH RECURSIVE/.test(texto)) return bd.sueltas;
  if (/FROM geo\.niveles_de\(\?::bigint/.test(texto)) return bd.niveles[String(valores[0] ?? "mundo")] ?? [];
  if (/FROM geo\.ubicacion_nivel x\s+WHERE x\.cartografia_id = \? AND x\.entidad_id = \?::bigint/.test(texto)) return bd.misma;
  if (/SELECT EXISTS/.test(texto)) return [{ dentro: bd.dentro }];
  if (/bool_or\(cf\.cartografia_id/.test(texto)) return bd.fuentes[`${valores[0]}:${valores[1]}`] ?? [];
  if (/FROM geo\.resolucion r ORDER BY/.test(texto)) return CATALOGO.map((tolerancia) => ({ tolerancia }));
  if (/geo\.hijas_de\(/.test(texto)) {
    const [, base, , profundidad] = valores;
    // Con su unidad en la cartografía (`propia`): con la 171, la de `geo.entidad_en_cartografia`; sin
    // ella, la misma (fase 3, C8: en la misma consulta).
    const conCanonica = /geo\.entidad_en_cartografia\(h\.entidad_id/.test(texto);
    const hijas = (bd.hijas[`${base}:${profundidad}`] ?? []) as { entidad_id: number }[];
    return hijas.map((h) => ({
      ...h,
      propia: conCanonica && h.entidad_id in bd.propias ? bd.propias[h.entidad_id] : h.entidad_id,
    }));
  }
  // El peso a UNA tolerancia (`leerPeso`, C8): la misma cuenta que `geo.puntos_resolucion` a ella.
  if (/AS resolucion,/.test(texto)) {
    const [t, ids] = valores as [number, number[], string[]];
    return [{ resolucion: CATALOGO.includes(t) ? 1 : null, puntos: Math.round(ids.length * bd.puntosPorEntidad * (0.05 / t) ** 0.3), nativas: 0 }];
  }
  if (/geo\.puntos_resolucion\(/.test(texto)) {
    const [, ids] = valores as [string[], number[]];
    // Más fina, más vértices: cada entidad pesa `puntosPorEntidad` · (0,05 / t)^0,3.
    return CATALOGO.map((t) => ({
      tolerancia: t,
      unidades: ids.length,
      puntos: Math.round(ids.length * bd.puntosPorEntidad * (0.05 / t) ** 0.3),
    }));
  }
  if (/ST_MakeEnvelope/.test(texto)) return bd.bbox;
  if (/geo\.geometria_resolucion\(/.test(texto)) {
    // Una fila por fuente y entidad, como si todas las fuentes tuvieran su contorno: la de la
    // primera fuente es POLIGONO; las demás, OTRO.
    const [fuentes, , ids] = valores as [string[], number, number[]];
    return fuentes.flatMap((_f, i) =>
      ids
        .filter((id) => !bd.sinContorno.has(id))
        .map((id) => ({ entidad_id: id, frontera_id: id * 10 + i, orden: i + 1, n_puntos: 4, geojson: i === 0 ? POLIGONO : OTRO })),
    );
  }
  if (/FROM meta\.traduccion/.test(texto)) return [];
  if (/FROM world\.country/.test(texto)) return [{ iso3: "FRA", nombre: "France" }];
  if (/FROM world\.subregion/.test(texto)) return [];
  return [];
}

vi.mock("@/lib/db", () => {
  const sql = (strings: TemplateStringsArray, ...valores: unknown[]) => {
    const consulta = aplanar(strings, valores);
    return {
      __fragmento: consulta,
      then(ok: (filas: unknown[]) => unknown, mal: (e: unknown) => unknown) {
        bd.consultas.push(consulta);
        try {
          const filas = responder(consulta);
          return Promise.resolve(bd.rota?.test(consulta.texto) ? conHuecos(filas) : filas).then(ok, mal);
        } catch (e) {
          return Promise.reject(e).then(ok, mal);
        }
      },
    };
  };
  return { sql };
});

const hist = vi.hoisted(() => ({
  fronterasDelModelo: vi.fn(async (..._a: unknown[]) =>
    JSON.stringify({
      type: "FeatureCollection",
      features: [
        { type: "Feature", id: 282508, properties: { clave: "FRA", entidad_id: 282508, nombre: "Francia" }, geometry: null },
        { type: "Feature", id: "hist_polity:x", properties: { clave: "hist_polity:x", entidad_id: null, nombre: "X" }, geometry: null },
      ],
    }),
  ),
  fronterasDeInterpretacion: vi.fn(async (..._a: unknown[]) =>
    JSON.stringify({
      type: "FeatureCollection",
      fuente: "cliopatria",
      fecha_efectiva: "1500-07-01",
      credito: { sourceId: "cliopatria" },
      features: [
        { type: "Feature", id: "cliopatria:Roman Empire", properties: { clave: "cliopatria:Roman Empire", entidad_id: 7 }, geometry: null },
        { type: "Feature", id: "cliopatria:Nadie", properties: { clave: "cliopatria:Nadie", entidad_id: null }, geometry: null },
      ],
    }),
  ),
  resolverFuenteFronteras: vi.fn(async (nivel: string, pedida: string | null | undefined) =>
    nivel === "pais" && ["openhistoricalmap", "cliopatria", "cshapes_2_0"].includes(pedida ?? "") ? pedida : null,
  ),
}));

// `getEleccion`: la cartografía electoral (su lector, `lib/dominios/servidor.ts`), que aquí no se pide.
vi.mock("@/lib/queries", () => ({ ...hist, getEleccion: vi.fn() }));
// Las fronteras con fecha: `geo.fronteras_en` (fase 6, H4), su único lector.
vi.mock("@/lib/territorios/fronterasEn", () => hist);
// La licencia de una interpretación (fase 6, H2: de la puerta, `lib/territorios/creditoCapa.ts`), sin BD.
vi.mock("@/lib/territorios/creditoCapa", async (original) => ({
  ...(await original<typeof import("@/lib/territorios/creditoCapa")>()),
  esInterpretacionNoComercial: vi.fn(async (f: string) => f === "cshapes_2_0"),
}));

import { GET } from "@/app/api/geom/route";
import { CACHE_NO_COMERCIAL } from "@/lib/licencias";
import { olvidarGeometriaGuardada } from "@/lib/territorios/geometria";
import { TOPE_UNIDADES, olvidarSoberania, soberaniaDe } from "@/lib/territorios/soberania";

const pedir = (qs: string) => GET(new NextRequest(`http://x/api/geom?${qs}`));
const consultas = (re: RegExp) => bd.consultas.filter((c) => re.test(c.texto));
const geometria = () => consultas(/geo\.geometria_resolucion\(/).filter((c) => !/ST_MakeEnvelope/.test(c.texto));
const general = () => consultas(/geo\.cartografia_de\(t\.ambito/);

interface Fc {
  type: string;
  cartografia: { id: string; conFecha: boolean };
  nivel: string | null;
  tolerancia: number | null;
  features: { type: string; id: unknown; properties: Record<string, unknown>; geometry: unknown }[];
  [k: string]: unknown;
}
const fc = async (r: Response) => (await r.json()) as Fc;

const COMUNIDADES = [
  { entidad_id: 283082, nombre: "Andalucía", padre_id: ESP, profundidad: 1, n_hijos: 8, esquema: "ine_ccaa", codigo: "01" },
  { entidad_id: 283089, nombre: "Cataluña/Catalunya", padre_id: ESP, profundidad: 1, n_hijos: 4, esquema: "ine_ccaa", codigo: "09" },
];

beforeEach(() => {
  // El catálogo y las fuentes de cada nivel se guardan en el proceso (fase 3, C8): cada test, los suyos.
  olvidarGeometriaGuardada();
  bd.consultas.length = 0;
  bd.tokens = {
    "iso_3166_1_alpha3:ESP": ESP,
    "iso_3166_1_alpha3:FRA": FRA,
    "ine_provincia:28": P28,
    "id:281531": ESP,
    "un_m49:001": MUNDO,
    "iso_3166_1_alpha3:IND": 281700,
  };
  bd.cartografias = {
    geoboundaries_cgaz: false,
    ign_es: false,
    natural_earth: false,
    openhistoricalmap: true,
    cliopatria: true,
    cshapes_2_0: true,
    chronoatlas: true,
  };
  bd.admite = { [ESP]: "ign_es", [P28]: "ign_es" };
  bd.niveles = {
    mundo: [nivel(-2, { n_unidades: 6, area_km2: null }), nivel(-1, { n_unidades: 23 }), nivel(0, { n_unidades: 244, area_km2: 146_646_534, nivel_dato: "pais", esquema: "iso_3166_1_alpha3" })],
    [ESP]: [
      nivel(1, { n_unidades: 20, area_km2: 505_560, nivel_dato: "ccaa", esquema: "ine_ccaa" }),
      nivel(2, { n_unidades: 52, area_km2: 506_115, nivel_dato: "provincia", esquema: "ine_provincia" }),
      nivel(3, { n_unidades: 8132, area_km2: 504_622, nivel_dato: "municipio", esquema: "ine_municipio" }),
      nivel(4, { n_unidades: 36_446, area_km2: 504_468, nivel_dato: "seccion", esquema: "ine_seccion" }),
    ],
    [P28]: [nivel(3, { n_unidades: 179, area_km2: 8_031 }), nivel(4, { n_unidades: 4479, area_km2: 8_031, esquema: "ine_seccion" })],
    [FRA]: [nivel(1, { n_unidades: 13, area_km2: 549_527 }), nivel(2, { n_unidades: 96, area_km2: 548_441 })],
  };
  bd.fuentes = {
    "ign_es:1": [{ fuente_id: "ign_cnig_lineas_limite", cubre: true }],
    "ign_es:4": [{ fuente_id: "ine_cartografia_seccionado", cubre: true }],
    "geoboundaries_cgaz:0": [
      { fuente_id: "geoboundaries_cgaz", cubre: false },
      { fuente_id: "geoboundaries_gbopen", cubre: false },
      { fuente_id: "un_m49", cubre: false },
    ],
    "geoboundaries_cgaz:2": [
      { fuente_id: "geoboundaries_cgaz", cubre: true },
      { fuente_id: "geoboundaries_gbopen", cubre: false },
    ],
  };
  bd.hijas = {
    [`${ESP}:1`]: COMUNIDADES,
    [`${P28}:4`]: [
      { entidad_id: 400001, nombre: "Acebeda, La — 01 001", padre_id: 289001, profundidad: 4, n_hijos: 0, esquema: "ine_seccion", codigo: "2800101001" },
    ],
    "null:0": [{ entidad_id: 281571, nombre: "Francia", padre_id: 281388, profundidad: 0, n_hijos: 13, esquema: "iso_3166_1_alpha3", codigo: "FRA" }],
    [`${FRA}:2`]: [],
  };
  bd.misma = [];
  bd.puntosPorEntidad = 1_000;
  bd.sinContorno = new Set();
  bd.bbox = [];
  bd.sueltas = [];
  bd.nSueltas = null;
  bd.dentro = true;
  bd.con171 = false;
  bd.propias = {};
  bd.error = null;
  bd.rota = null;
  bd.con189 = false;
  bd.con190 = false;
  bd.soberania = {};
  olvidarSoberania();
  for (const f of Object.values(hist)) f.mockClear();
});

describe("qué camino", () => {
  // La forma vieja se fue en la fase 3, C14a (sin consumidor): lo que es de ella es un 400 que lo dice,
  // sin tocar la BD, nunca otra geometría.
  it.each([
    "nivel=provincia",
    "nivel=provincia&ambito=id:283130",
    "nivel=municipio&ambitoNivel=provincia&ambitoCodigo=09",
    "nivel=seccion&municipio=09059",
    "nivel=nacion",
    "nivel=ccaa",
    "nivel=pais&fuente=natural_earth",
    "nivel=pais&fuente=cliopatria&asOf=1500",
    "nivel=subregion",
    "nivel=adm1&pais=FRA",
    "nivel=adm2&ambito=id:564274",
    "nivel=circunscripcion&eleccion=de-bundestag-2025-02-23&tier=1",
    "cartografia=geoboundaries_cgaz&nivel=adm2",
  ])("la forma vieja (%s): 400 que lo dice, sin tocar la BD", async (qs) => {
    const r = await pedir(qs);
    expect(r.status).toBe(400);
    expect(await r.json()).toEqual({
      error: "bad_request",
      message: expect.stringMatching(/^el nivel va por su profundidad \(0, 1, 2…\), no por nombre \(\w+\): \/api\/geom ya no sirve la forma vieja$/),
    });
    expect(bd.consultas).toHaveLength(0);
  });

  it.each(["", "provincia=28", "ambitoNivel=provincia&ambitoCodigo=28", "bbox=-3.8,40.35,-3.6,40.5", "padre=id:283130"])(
    "sin ámbito, cartografía ni nivel (%s): 400 sin tocar la BD",
    async (qs) => {
      const r = await pedir(qs);
      expect(r.status).toBe(400);
      expect((await r.json()).message).toMatch(/^nada que pedir/);
      expect(bd.consultas).toHaveLength(0);
    },
  );

  it("ámbito con nivel entero o sin nivel, o cartografía: la general", async () => {
    for (const qs of ["ambito=id:281531&nivel=1", "ambito=id:281531", "cartografia=ign_es&ambito=id:281531&nivel=1"]) {
      bd.consultas.length = 0;
      expect((await pedir(qs)).status, qs).toBe(200);
      expect(general(), qs).toHaveLength(1);
    }
  });
});

describe("400 sin tocar la BD", () => {
  it.each([
    "ambito=id:abc",
    "ambito=ID:1&nivel=1",
    "ambito=id:1&padre=provincia",
    "cartografia=CGAZ",
    "cartografia=ign_es&nivel=1.5",
    "cartografia=ign_es&nivel=",
    "cartografia=ign_es&nivel=123",
    "ambito=id:1&nivel=1&asOf=abc",
    "ambito=id:1&nivel=1&asOf=2024-13-45",
    "ambito=id:1&nivel=1&asOf=0",
    "ambito=id:1&nivel=1&asOf=12345",
    "ambito=id:1&nivel=1&asOf=--5",
    "ambito=id:1&nivel=1&lang=fr",
    "ambito=id:1&nivel=1&bbox=1,2,3",
    "ambito=id:1&nivel=1&bbox=1,2,3,NaN",
    "ambito=id:1&nivel=1&bbox=",
    // nada de la forma vieja en la general: lo que nadie leería es un 400
    "ambito=id:1&nivel=1&simplify=0.01",
    "ambito=id:1&nivel=1&fuente=natural_earth",
    "ambito=id:1&nivel=1&provincia=28",
    "cartografia=ign_es&ambitoNivel=provincia&ambitoCodigo=28",
    "ambito=id:1&nivel=1&q=Madrid",
  ])("%s", async (qs) => {
    const r = await pedir(qs);
    expect(r.status).toBe(400);
    expect(bd.consultas).toHaveLength(0);
  });
});

describe("un nivel bajo un ámbito", () => {
  it("las comunidades de España: fuentes del nivel, puntos y geometría por entidades, a la tolerancia exacta", async () => {
    const r = await pedir("ambito=id:281531&nivel=1");
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("public, max-age=3600, s-maxage=86400");
    const cuerpo = await fc(r);
    expect(cuerpo).toMatchObject({ type: "FeatureCollection", cartografia: { id: "ign_es", conFecha: false }, nivel: "1", tolerancia: 0.01 });
    // Las propiedades de una ubicación de /api/ubicaciones, con `id` = la entidad.
    expect(cuerpo.features).toEqual([
      {
        type: "Feature",
        id: 283082,
        properties: { clave: "id:283082", nombre: "Andalucía", codigo: "01", esquema: "ine_ccaa", padre: "id:281531", nHijos: 8, profundidad: 1 },
        geometry: JSON.parse(POLIGONO),
      },
      {
        type: "Feature",
        id: 283089,
        properties: { clave: "id:283089", nombre: "Cataluña/Catalunya", codigo: "09", esquema: "ine_ccaa", padre: "id:281531", nHijos: 4, profundidad: 1 },
        geometry: JSON.parse(POLIGONO),
      },
    ]);
    // Las fuentes del nivel 1 en la cartografía del ámbito.
    expect(consultas(/bool_or\(cf\.cartografia_id/)[0].valores.slice(0, 2)).toEqual(["ign_es", 1]);
    // Unidades: geo.hijas_de del ámbito, con el esquema del nivel del dato.
    const [hijas] = consultas(/geo\.hijas_de\(/);
    expect(hijas.valores.slice(0, 4)).toEqual(["ign_es", ESP, "ign_es", 1]);
    expect(hijas.valores).toContain("ine_ccaa");
    // Presupuesto y geometría, con esas entidades y la tolerancia del catálogo: la del lado del nivel
    // cabe (su peso, sin pesar las demás: fase 3, C8) y es la que sale.
    const [peso] = consultas(/AS resolucion,/);
    expect(peso.valores.slice(0, 3)).toEqual([0.01, [283082, 283089], ["ign_cnig_lineas_limite"]]);
    expect(consultas(/geo\.puntos_resolucion\(/)).toHaveLength(0);
    const [g] = geometria();
    expect(g.valores).toEqual([["ign_cnig_lineas_limite"], 0.01, [283082, 283089], null]);
    // Una pieza → Polygon, como las rutas viejas.
    expect(g.texto).toMatch(/CASE WHEN ST_NumGeometries\(g\.geom\) = 1 THEN ST_GeometryN\(g\.geom, 1\) ELSE g\.geom END, 6\)/);
    expect(g.texto).toMatch(/WITH ORDINALITY AS f\(id, orden\)/);
  });

  it("sin nivel, el primero bajo el ámbito", async () => {
    const cuerpo = await fc(await pedir("ambito=iso_3166_1_alpha3:ESP"));
    expect(cuerpo.nivel).toBe("1");
    expect(cuerpo.features).toHaveLength(2);
  });

  it("una unidad sin contorno en la cartografía no sale; si no sale ninguna, sin caché", async () => {
    bd.sinContorno = new Set([283089]);
    const r = await pedir("ambito=id:281531&nivel=1");
    expect(r.headers.get("cache-control")).toBe("public, max-age=3600, s-maxage=86400");
    expect((await fc(r)).features.map((f) => f.id)).toEqual([283082]);
    bd.sinContorno = new Set([283082, 283089]);
    const vacia = await pedir("ambito=id:281531&nivel=1");
    expect(vacia.headers.get("cache-control")).toBe("no-store");
    expect((await fc(vacia)).features).toEqual([]);
  });

  it("los países del mundo en CGAZ: todas las fuentes de la cartografía, la más cercana primero", async () => {
    const cuerpo = await fc(await pedir("cartografia=geoboundaries_cgaz&nivel=0"));
    expect(cuerpo).toMatchObject({ cartografia: { id: "geoboundaries_cgaz" }, nivel: "0", tolerancia: 0.05 });
    expect(cuerpo.features.map((f) => f.properties.codigo)).toEqual(["FRA"]);
    expect(geometria()[0].valores[0]).toEqual(["geoboundaries_cgaz", "geoboundaries_gbopen", "un_m49"]);
    // El mundo: sin ámbito, niveles y unidades de null.
    expect(consultas(/FROM geo\.niveles_de/)[0].valores[0]).toBeNull();
  });

  it("las fuentes de cada nivel se guardan por cartografía y profundidad: otro nivel de la misma no reutiliza las del primero (C8, ronda 1)", async () => {
    // Las comunidades y luego las secciones de la provincia 28, en el mismo proceso (sin olvidar la caché).
    await pedir("ambito=iso_3166_1_alpha3:ESP&nivel=1");
    await pedir("ambito=ine_provincia:28&nivel=4");
    expect(geometria().map((c) => c.valores[0])).toEqual([["ign_cnig_lineas_limite"], ["ine_cartografia_seccionado"]]);
    // Y la misma petición otra vez ya no pregunta por sus fuentes.
    const antes = consultas(/bool_or\(cf\.cartografia_id/).length;
    await pedir("ambito=ine_provincia:28&nivel=4");
    expect(consultas(/bool_or\(cf\.cartografia_id/)).toHaveLength(antes);
    expect(geometria().at(-1)?.valores[0]).toEqual(["ine_cartografia_seccionado"]);
  });

  it("si solo algunas fuentes cubren la profundidad, solo esas", async () => {
    bd.hijas[`${FRA}:2`] = [{ entidad_id: 583939, nombre: "Paris", padre_id: 564274, profundidad: 2, n_hijos: 1, esquema: "world_admin_area", codigo: "27673" }];
    const cuerpo = await fc(await pedir("ambito=iso_3166_1_alpha3:FRA&cartografia=geoboundaries_cgaz&nivel=2"));
    expect(cuerpo.tolerancia).toBe(0.005);
    expect(geometria()[0].valores[0]).toEqual(["geoboundaries_cgaz"]);
    expect(cuerpo.features[0].properties).toMatchObject({ codigo: "27673", esquema: "world_admin_area", padre: "id:564274" });
  });

  it("de una entidad con contorno en dos fuentes sale uno: el de la primera fuente", async () => {
    bd.hijas[`${FRA}:2`] = [{ entidad_id: 583939, nombre: "Paris", padre_id: 564274, profundidad: 2, n_hijos: 1, esquema: null, codigo: null }];
    bd.fuentes["geoboundaries_cgaz:2"] = [
      { fuente_id: "geoboundaries_cgaz", cubre: true },
      { fuente_id: "geoboundaries_gbopen", cubre: true },
    ];
    const cuerpo = await fc(await pedir("ambito=iso_3166_1_alpha3:FRA&cartografia=geoboundaries_cgaz&nivel=2"));
    expect(geometria()[0].valores[0]).toEqual(["geoboundaries_cgaz", "geoboundaries_gbopen"]);
    expect(cuerpo.features).toHaveLength(1);
    expect(cuerpo.features[0].geometry).toEqual(JSON.parse(POLIGONO));
  });

  it("por padre: unidades y lado del padre; un padre fuera del ámbito es un 400", async () => {
    const cuerpo = await fc(await pedir("ambito=id:281531&nivel=4&padre=ine_provincia:28"));
    // El lado de las secciones cae en la más fina; el padre entero se ve encuadrado: 0,0006 (C11b).
    expect(cuerpo).toMatchObject({ nivel: "4", tolerancia: 0.0006 });
    expect(cuerpo.features.map((f) => f.properties.codigo)).toEqual(["2800101001"]);
    expect(consultas(/FROM geo\.niveles_de/)[0].valores[0]).toBe(P28);
    expect(consultas(/geo\.hijas_de\(/)[0].valores[1]).toBe(P28);
    bd.dentro = false;
    const r = await pedir("ambito=iso_3166_1_alpha3:FRA&nivel=4&padre=ine_provincia:28");
    expect(r.status).toBe(400);
    expect((await r.json()).message).toMatch(/no está dentro del ámbito/);
  });

  it("las sueltas (`fuera`, fase 3, C11b): contadas antes de leer, sin el tope del nivel entero, sin encuadre", async () => {
    // Las secciones de España son 36.446 (más que el tope): enteras, un 400; las sueltas se cuentan y se leen.
    bd.sueltas = [
      { entidad_id: 400002, propia: 400002, nombre: "Suelta", padre_id: ESP, profundidad: 4, n_hijos: 0, esquema: "ine_seccion", codigo: "9999901001" },
    ];
    const cuerpo = await fc(await pedir("ambito=id:281531&nivel=4&fuera=2"));
    expect(cuerpo.features.map((f) => f.properties.codigo)).toEqual(["9999901001"]);
    // La del lado (las secciones caen en la más fina): no son un ámbito entero que se vea encuadrado.
    expect(cuerpo.tolerancia).toBe(0.0002);
    // Primero la cuenta, acotada al tope + 1; después la lectura; nunca el nivel entero (`geo.hijas_de`).
    const recorridos = consultas(/WITH RECURSIVE/);
    expect(recorridos).toHaveLength(2);
    expect(recorridos[0].texto).toMatch(/count\(\*\)::int AS n/);
    expect(recorridos[0].valores.at(-1)).toBe(20_001);
    expect(recorridos[0].texto).toMatch(/n\.padre_id = base\.id/);
    expect(recorridos[0].texto).toMatch(/h\.profundidad <> \?::int/);
    expect(recorridos[0].valores).toContain(2);
    expect(consultas(/geo\.hijas_de\(/)).toHaveLength(0);
  });

  it("las sueltas: más que el tope, el 400 de siempre sin leer unidades ni geometría", async () => {
    bd.nSueltas = 25_000;
    const r = await pedir("ambito=id:281531&nivel=4&fuera=2");
    expect(r.status).toBe(400);
    expect(await r.json()).toMatchObject({ error: "demasiadas_unidades", tope: 20_000, nivel: "4" });
    expect(consultas(/WITH RECURSIVE/)).toHaveLength(1);
    expect(geometria()).toHaveLength(0);
  });

  it.each([
    ["con bbox", "ambito=id:281531&nivel=4&fuera=2&bbox=-4,40,-3,41"],
    ["con padre", "ambito=id:281531&nivel=4&fuera=2&padre=ine_provincia:28"],
    ["la profundidad del nivel", "ambito=id:281531&nivel=4&fuera=4"],
    ["por encima del primer nivel bajo el ámbito", "ambito=id:281531&nivel=4&fuera=0"],
    ["sin ámbito", "nivel=4&fuera=2"],
    ["no es una profundidad", "ambito=id:281531&nivel=4&fuera=x"],
  ])("las sueltas: %s es un 400 sin recorrer nada", async (_c, q) => {
    expect((await pedir(q)).status).toBe(400);
    expect(consultas(/WITH RECURSIVE/)).toHaveLength(0);
  });

  it("un nivel que no hay bajo el ámbito: una colección vacía, sin leer geometría y sin caché", async () => {
    const r = await pedir("ambito=id:281531&nivel=7");
    // Tras un niveles-refrescar puede existir: una caché de un día guardaría el vacío.
    expect(r.headers.get("cache-control")).toBe("no-store");
    const cuerpo = await fc(r);
    expect(cuerpo).toEqual({ type: "FeatureCollection", cartografia: { id: "ign_es", conFecha: false }, nivel: "7", tolerancia: null, features: [] });
    expect(geometria()).toHaveLength(0);
  });

  it("el ámbito mismo (fase 3, C9a): con su propia profundidad, el ámbito como una sola unidad, a la tolerancia de su primer nivel", async () => {
    // España entera en su cartografía: la raíz pintada como una unidad (antes, `/api/geom?nivel=nacion`
    // con una feature `ES`). Su ficha, la de /api/ubicaciones de él (su ISO-3, su padre, sus hijas).
    bd.misma = [
      { entidad_id: ESP, nombre: "España", padre_id: 281387, profundidad: 0, n_hijos: 19, esquema: "iso_3166_1_alpha3", codigo: "ESP", propia: ESP },
    ];
    bd.fuentes["ign_es:0"] = [
      { fuente_id: "ign_cnig_lineas_limite", cubre: false },
      { fuente_id: "ine_cartografia_seccionado", cubre: false },
    ];
    const r = await pedir("ambito=id:281531&nivel=0");
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("public, max-age=3600, s-maxage=86400");
    const cuerpo = await fc(r);
    expect(cuerpo).toMatchObject({ cartografia: { id: "ign_es", conFecha: false }, nivel: "0", tolerancia: 0.01 });
    expect(cuerpo.features).toEqual([
      {
        type: "Feature",
        id: ESP,
        properties: { clave: "id:281531", nombre: "España", codigo: "ESP", esquema: "iso_3166_1_alpha3", padre: "id:281387", nHijos: 19, profundidad: 0 },
        geometry: JSON.parse(POLIGONO),
      },
    ]);
    // Sus fuentes, las de su profundidad en su cartografía (ninguna la cubre: todas, la más cercana
    // primero); su tolerancia, la del lado de su primer nivel (las comunidades: casa con su contorno).
    expect(consultas(/bool_or\(cf\.cartografia_id/)[0].valores.slice(0, 2)).toEqual(["ign_es", 0]);
    const [peso] = consultas(/AS resolucion,/);
    expect(peso.valores.slice(0, 2)).toEqual([0.01, [ESP]]);
    const [g] = geometria();
    expect(g.valores).toEqual([["ign_cnig_lineas_limite", "ine_cartografia_seccionado"], 0.01, [ESP], null]);
    // Sin las unidades de ningún nivel bajo él.
    expect(consultas(/geo\.hijas_de\(/)).toHaveLength(0);
  });

  it("el ámbito mismo solo sin padre ni bbox, y solo si está en la cartografía a esa profundidad", async () => {
    bd.misma = [];
    const vacia = await fc(await pedir("ambito=id:281531&nivel=0"));
    expect(vacia).toMatchObject({ nivel: "0", tolerancia: null, features: [] });
    bd.misma = [
      { entidad_id: ESP, nombre: "España", padre_id: 281387, profundidad: 0, n_hijos: 19, esquema: "iso_3166_1_alpha3", codigo: "ESP", propia: ESP },
    ];
    const conPadre = await fc(await pedir("ambito=id:281531&nivel=0&padre=ine_provincia:28"));
    expect(conPadre.features).toEqual([]);
    expect(geometria()).toHaveLength(0);
  });

  it("ámbito o padre que no existen: 404; cartografía desconocida: 400", async () => {
    expect((await pedir("ambito=id:999&nivel=1")).status).toBe(404);
    expect((await pedir("ambito=id:281531&nivel=1&padre=id:999")).status).toBe(404);
    const r = await pedir("cartografia=inventada&nivel=0");
    expect(r.status).toBe(400);
    expect((await r.json()).message).toMatch(/cartografía desconocida: inventada/);
  });

  it("lang=en: los nombres como en /api/ubicaciones (un país por su ISO-3)", async () => {
    bd.hijas["null:0"] = [{ entidad_id: FRA, nombre: "Francia", padre_id: 281388, profundidad: 0, n_hijos: 13, esquema: "iso_3166_1_alpha3", codigo: "FRA" }];
    const cuerpo = await fc(await pedir("cartografia=geoboundaries_cgaz&nivel=0&lang=en"));
    expect(cuerpo.features[0].properties.nombre).toBe("France");
  });
});

describe("topes: 400 con la cuenta", () => {
  it("más de 20.000 unidades sin bbox, sin leer unidades ni geometría", async () => {
    const r = await pedir("ambito=id:281531&nivel=4");
    expect(r.status).toBe(400);
    expect(await r.json()).toMatchObject({ error: "demasiadas_unidades", n: 36_446, tope: 20_000, nivel: "4" });
    expect(consultas(/geo\.hijas_de\(/)).toHaveLength(0);
    expect(consultas(/geo\.geometria_resolucion\(/)).toHaveLength(0);
  });

  it("más vértices que el presupuesto aun a la más gruesa, sin leer geometría", async () => {
    bd.puntosPorEntidad = 70_000;
    const r = await pedir("ambito=id:281531&nivel=1");
    expect(r.status).toBe(400);
    expect(await r.json()).toMatchObject({ error: "demasiada_geometria", puntos: 140_000, tope: 120_000, nivel: "1" });
    expect(geometria()).toHaveLength(0);
  });

  it("si la fina no cabe, la más fina que quepa", async () => {
    // Dos comunidades a 50.000 vértices a 0,05: 100.000; más finas no caben.
    bd.puntosPorEntidad = 50_000;
    const cuerpo = await fc(await pedir("ambito=id:281531&nivel=1"));
    expect(cuerpo.tolerancia).toBe(0.05);
    expect(geometria()[0].valores[1]).toBe(0.05);
  });
});

describe("por bbox", () => {
  const filaBbox = (id: number, n: number, extra: Record<string, unknown> = {}) => ({
    entidad_id: id, nombre: `S${id}`, padre_id: 289079, profundidad: 4, n_hijos: 0, esquema: "ine_seccion",
    codigo: String(id), frontera_id: id * 10, orden: 1, n_puntos: n, propia: id, ...extra,
  });
  const MADRID = "ambito=id:281531&nivel=4&bbox=-3.8,40.35,-3.6,40.5";

  it("qué unidades del nivel tocan el bbox y cuánto pesan, sin geometría; si caben a la del lado, su contorno a esa", async () => {
    bd.bbox = [filaBbox(1, 10), filaBbox(2, 20)];
    const r = await pedir(MADRID);
    expect(r.status).toBe(200);
    const cuerpo = await fc(r);
    expect(cuerpo).toMatchObject({ nivel: "4", tolerancia: 0.0002 });
    expect(cuerpo.features.map((f) => [f.id, f.properties.codigo])).toEqual([
      [1, "1"],
      [2, "2"],
    ]);
    const [c] = consultas(/ST_MakeEnvelope/);
    expect(c.valores.slice(0, 7)).toEqual([["ine_cartografia_seccionado"], 0.0002, -3.8, 40.35, -3.6, 40.5, null]);
    // Del nivel y bajo la base (o la base es el mundo), por geo.ubicacion_nivel; sin geometría y
    // con tope de filas.
    expect(c.texto).toMatch(/n\.profundidad = \?::int/);
    expect(c.texto).toMatch(/base\.todo OR base\.id = ANY \(n\.camino\)/);
    // Sin la 171, ni canónica ni traducción de la base.
    expect(c.texto).not.toMatch(/geo\.canonica|entidad_en_cartografia|canonica_id/);
    expect(c.texto).not.toMatch(/ST_AsGeoJSON/);
    expect(c.texto).toMatch(/LIMIT \?\s+\),\s+reserva AS/);
    expect(c.valores).toContain(20_001);
    expect(consultas(/geo\.hijas_de\(/)).toHaveLength(0);
    expect(consultas(/geo\.puntos_resolucion\(/)).toHaveLength(0);
    const [g] = geometria();
    expect(g.valores).toEqual([["ine_cartografia_seccionado"], 0.0002, [1, 2], null]);
  });

  it("si no caben, por entidades a la que quepa", async () => {
    bd.bbox = [filaBbox(1, 70_000), filaBbox(2, 70_000)];
    // 2 × 40.000 a 0,05; 105.000 a 0,02; 130.000 a 0,01: la más fina que cabe es 0,02.
    bd.puntosPorEntidad = 40_000;
    const cuerpo = await fc(await pedir(MADRID));
    expect(cuerpo.tolerancia).toBe(0.02);
    const [puntos] = consultas(/geo\.puntos_resolucion\(/);
    expect(puntos.valores[1]).toEqual([1, 2]);
    const [g] = geometria();
    expect(g.valores[1]).toBe(0.02);
    expect(g.valores[2]).toEqual([1, 2]);
  });

  it("con bbox no hay tope de unidades del nivel: decide lo que sale del bbox (vacío, sin caché)", async () => {
    bd.bbox = [];
    const r = await pedir(MADRID);
    expect(r.headers.get("cache-control")).toBe("no-store");
    const cuerpo = await fc(r);
    expect(cuerpo.features).toEqual([]);
    expect(geometria()).toHaveLength(0);
  });

  it.each([
    ["10,10,-10,-10", /invertido o vacío/],
    ["-3.6,40.35,-3.8,40.5", /invertido o vacío/],
    ["-3.8,40.35,-3.8,40.5", /invertido o vacío/],
    ["-200,40,-3.6,40.5", /fuera del mundo/],
    ["1,2,3", /cuatro números/],
  ])("un bbox mal formado (%s) es un 400 que lo dice, sin tocar la BD", async (bbox, mensaje) => {
    const r = await pedir(`ambito=id:281531&nivel=4&bbox=${bbox}`);
    expect(r.status).toBe(400);
    expect((await r.json()).message).toMatch(mensaje);
    expect(bd.consultas).toHaveLength(0);
  });

  it("un bbox donde caben más de 20.000 unidades típicas del nivel: 400 sin leer nada del bbox", async () => {
    // 14° × 8° de secciones (una típica mide 0,033°): unas 76.000.
    const r = await pedir("ambito=id:281531&nivel=4&bbox=-10,36,4,44");
    expect(r.status).toBe(400);
    expect(await r.json()).toMatchObject({ error: "demasiadas_unidades", tope: 20_000, nivel: "4" });
    expect(consultas(/ST_MakeEnvelope/)).toHaveLength(0);
  });

  it("si del bbox salen más de 20.000, 400 sin leer geometría", async () => {
    bd.bbox = Array.from({ length: 20_001 }, (_, i) => filaBbox(i + 1, 4));
    const r = await pedir(MADRID);
    expect(r.status).toBe(400);
    expect((await r.json()).message).toMatch(/más de 20000 unidades en el bbox/);
    expect(geometria()).toHaveLength(0);
  });
});

describe("la entidad canónica (migración 171): antes y después", () => {
  const USA = 281600;
  const CALIFORNIA_NE = 900001;
  const CALIFORNIA_CGAZ = 700001;

  beforeEach(() => {
    bd.tokens["iso_3166_1_alpha3:USA"] = USA;
    bd.niveles[USA] = [nivel(1, { n_unidades: 52, area_km2: 9_500_000, esquema: "world_admin_area" })];
    bd.fuentes["geoboundaries_cgaz:1"] = [{ fuente_id: "geoboundaries_cgaz", cubre: true }];
  });

  it("sin la 171, la entidad es la de la cartografía: no se traduce nada", async () => {
    bd.hijas[`${USA}:1`] = [{ entidad_id: CALIFORNIA_CGAZ, nombre: "California", padre_id: USA, profundidad: 1, n_hijos: 58, esquema: null, codigo: null }];
    const cuerpo = await fc(await pedir("ambito=iso_3166_1_alpha3:USA&cartografia=geoboundaries_cgaz&nivel=1"));
    expect(cuerpo.features.map((f) => f.id)).toEqual([CALIFORNIA_CGAZ]);
    expect(consultas(/to_regprocedure\(.geo\.entidad_en_cartografia/)).toHaveLength(1);
    expect(consultas(/entidad_en_cartografia\(h\.entidad_id/)).toHaveLength(0);
    expect(geometria()[0].valores[2]).toEqual([CALIFORNIA_CGAZ]);
  });

  it("con la 171, geo.hijas_de da la canónica: la geometría por la de la cartografía y la feature con la canónica", async () => {
    bd.con171 = true;
    // Natural Earth es la canónica (la del dato); el polígono de CGAZ, su equivalente.
    bd.hijas[`${USA}:1`] = [{ entidad_id: CALIFORNIA_NE, nombre: "California", padre_id: USA, profundidad: 1, n_hijos: 58, esquema: "world_admin_area", codigo: "1" }];
    bd.propias = { [CALIFORNIA_NE]: CALIFORNIA_CGAZ };
    const cuerpo = await fc(await pedir("ambito=iso_3166_1_alpha3:USA&cartografia=geoboundaries_cgaz&nivel=1"));
    // La unidad en la cartografía, en la consulta de las unidades (fase 3, C8: antes, aparte).
    const [h] = consultas(/geo\.hijas_de\(/);
    // Solo para las que no tienen fila propia en la jerarquía de la cartografía (llamarla en cada una
    // costaba 0,3 s en las secciones de Madrid).
    expect(h.texto).toMatch(/CASE WHEN EXISTS \(SELECT 1 FROM geo\.ubicacion_nivel x/);
    expect(h.texto).toMatch(/ELSE geo\.entidad_en_cartografia\(h\.entidad_id, \?::text, \?::date\) END/);
    expect(consultas(/AS resolucion,/)[0].valores[1]).toEqual([CALIFORNIA_CGAZ]);
    expect(geometria()[0].valores[2]).toEqual([CALIFORNIA_CGAZ]);
    expect(cuerpo.features).toHaveLength(1);
    expect(cuerpo.features[0]).toMatchObject({ id: CALIFORNIA_NE, properties: { clave: `id:${CALIFORNIA_NE}`, nombre: "California" } });
    expect(cuerpo.features[0].geometry).toEqual(JSON.parse(POLIGONO));
  });

  it("sin la 171, el padre está dentro del ámbito por su entidad tal cual, sin traducir nada", async () => {
    bd.tokens[`id:${CALIFORNIA_CGAZ}`] = CALIFORNIA_CGAZ;
    bd.niveles[CALIFORNIA_CGAZ] = [nivel(2, { n_unidades: 58, area_km2: 400_000 })];
    bd.fuentes["geoboundaries_cgaz:2"] = [{ fuente_id: "geoboundaries_cgaz", cubre: true }];
    const r = await pedir(`ambito=iso_3166_1_alpha3:USA&padre=id:${CALIFORNIA_CGAZ}&cartografia=geoboundaries_cgaz&nivel=2`);
    expect(r.status).toBe(200);
    expect(consultas(/AS ambito, coalesce\(geo\.entidad_en_cartografia/)).toHaveLength(0);
    expect(consultas(/SELECT EXISTS/)[0].valores.slice(0, 2)).toEqual(["geoboundaries_cgaz", CALIFORNIA_CGAZ]);
  });

  it("con la 171, el padre canónico está dentro del ámbito por su unidad en la cartografía (antes, 400)", async () => {
    bd.con171 = true;
    bd.tokens[`id:${CALIFORNIA_CGAZ}`] = CALIFORNIA_NE;
    bd.niveles[CALIFORNIA_NE] = [nivel(2, { n_unidades: 58, area_km2: 400_000 })];
    bd.fuentes["geoboundaries_cgaz:2"] = [{ fuente_id: "geoboundaries_cgaz", cubre: true }];
    bd.hijas[`${CALIFORNIA_NE}:2`] = [{ entidad_id: 910001, nombre: "Alameda", padre_id: CALIFORNIA_NE, profundidad: 2, n_hijos: 0, esquema: null, codigo: null }];
    bd.propias = { [CALIFORNIA_NE]: CALIFORNIA_CGAZ, 910001: 710001 };
    const r = await pedir(`ambito=iso_3166_1_alpha3:USA&padre=id:${CALIFORNIA_CGAZ}&cartografia=geoboundaries_cgaz&nivel=2`);
    expect(r.status).toBe(200);
    const [t] = consultas(/AS ambito, coalesce\(geo\.entidad_en_cartografia/);
    expect(t.valores).toEqual([USA, "geoboundaries_cgaz", null, USA, CALIFORNIA_NE, "geoboundaries_cgaz", null, CALIFORNIA_NE]);
    expect(consultas(/SELECT EXISTS/)[0].valores.slice(0, 2)).toEqual(["geoboundaries_cgaz", CALIFORNIA_CGAZ]);
    // El nivel y las unidades, por la canónica (las funciones de la 169 la aceptan).
    expect(consultas(/geo\.hijas_de\(/)[0].valores.slice(1, 4)).toEqual([CALIFORNIA_NE, "geoboundaries_cgaz", 2]);
    expect((await fc(r)).features.map((f) => [f.id, f.properties.padre])).toEqual([[910001, `id:${CALIFORNIA_NE}`]]);
  });

  it("con la 171, una canónica sin unidad en la cartografía no sale", async () => {
    bd.con171 = true;
    bd.hijas[`${USA}:1`] = [{ entidad_id: CALIFORNIA_NE, nombre: "California", padre_id: USA, profundidad: 1, n_hijos: 0, esquema: null, codigo: null }];
    bd.propias = { [CALIFORNIA_NE]: null };
    const cuerpo = await fc(await pedir("ambito=iso_3166_1_alpha3:USA&cartografia=geoboundaries_cgaz&nivel=1"));
    expect(cuerpo.features).toEqual([]);
    expect(geometria()).toHaveLength(0);
  });

  it("con la 171, por bbox: la base por su unidad en la cartografía; unidad y padre canónicos; la geometría por la propia", async () => {
    bd.con171 = true;
    bd.niveles[USA].push(nivel(2, { n_unidades: 3200, area_km2: 9_500_000 }));
    bd.fuentes["geoboundaries_cgaz:2"] = [{ fuente_id: "geoboundaries_cgaz", cubre: true }];
    bd.bbox = [
      { entidad_id: 910001, propia: 710001, nombre: "Alameda", padre_id: CALIFORNIA_NE, profundidad: 2, n_hijos: 0, esquema: null, codigo: null, frontera_id: 1, orden: 1, n_puntos: 10 },
    ];
    const cuerpo = await fc(await pedir("ambito=iso_3166_1_alpha3:USA&cartografia=geoboundaries_cgaz&nivel=2&bbox=-122.4,37.4,-121.5,37.9"));
    const [c] = consultas(/ST_MakeEnvelope/);
    expect(c.texto).toMatch(/coalesce\(geo\.entidad_en_cartografia\(\?::bigint, \?::text, \?::date\), \?::bigint\) AS id/);
    // La canónica, de la fila de geo.entidad de la unidad y de la de su padre (como geo.canonica).
    expect(c.texto).toMatch(/coalesce\(e\.canonica_id, e\.id\) AS entidad_id/);
    expect(c.texto).toMatch(/coalesce\(ep\.canonica_id, ep\.id\) AS padre_id/);
    expect(c.texto).toMatch(/LEFT JOIN geo\.entidad ep ON ep\.id = n\.padre_id/);
    // La base, una vez (no por fila).
    expect(c.texto).toMatch(/base AS MATERIALIZED \(/);
    expect(c.texto).toMatch(/h\.padre_id = u\.propia/);
    expect(geometria()[0].valores[2]).toEqual([710001]);
    expect(cuerpo.features.map((f) => [f.id, f.properties.padre])).toEqual([[910001, `id:${CALIFORNIA_NE}`]]);
  });
});

describe("cartografías con fecha: `geo.fronteras_en`, con id", () => {
  it("OpenHistoricalMap: exige año; la de siempre, con el id de su entidad y su clave del mapa (C14b)", async () => {
    expect((await pedir("cartografia=openhistoricalmap")).status).toBe(400);
    const r = await pedir("cartografia=openhistoricalmap&asOf=1900");
    expect(r.status).toBe(200);
    const cuerpo = await fc(r);
    expect(hist.fronterasDelModelo).toHaveBeenCalledWith({ cartografia: "openhistoricalmap", fecha: "1900-07-01", tolerancia: 0.05, lang: "es" });
    expect(cuerpo).toMatchObject({ cartografia: { id: "openhistoricalmap", conFecha: true }, nivel: "0", tolerancia: 0.05 });
    expect(cuerpo.features.map((f) => [f.id, f.properties.clave ?? null])).toEqual([
      [282508, "FRA"],
      ["hist_polity:x", "hist_polity:x"],
    ]);
    // El catálogo y las licencias, los de la ruta vieja para el nivel del dato de los países.
    expect(hist.resolverFuenteFronteras).toHaveBeenCalledWith("pais", "openhistoricalmap");
    await pedir("cartografia=openhistoricalmap&asOf=1900&lang=en");
    expect(hist.fronterasDelModelo).toHaveBeenLastCalledWith({ cartografia: "openhistoricalmap", fecha: "1900-07-01", tolerancia: 0.05, lang: "en" });
  });

  it("un año antes de Cristo (y de menos de cuatro cifras) llega como la fecha de Postgres (C3, ronda 2)", async () => {
    expect((await pedir("cartografia=cliopatria&asOf=-4500")).status).toBe(200);
    expect(hist.fronterasDeInterpretacion).toHaveBeenLastCalledWith({ cartografia: "cliopatria", fecha: "4500-07-01 BC", tolerancia: 0.05, lang: "es" }, "cliopatria");
    expect((await pedir("cartografia=cliopatria&asOf=-500")).status).toBe(200);
    expect(hist.fronterasDeInterpretacion).toHaveBeenLastCalledWith({ cartografia: "cliopatria", fecha: "0500-07-01 BC", tolerancia: 0.05, lang: "es" }, "cliopatria");
    expect((await pedir("cartografia=openhistoricalmap&asOf=476")).status).toBe(200);
    expect(hist.fronterasDelModelo).toHaveBeenLastCalledWith({ cartografia: "openhistoricalmap", fecha: "0476-07-01", tolerancia: 0.05, lang: "es" });
  });

  it("una interpretación: su función, con id de la entidad si la hay; no comercial sin caché compartida", async () => {
    const cuerpo = await fc(await pedir("cartografia=cliopatria&asOf=1500"));
    expect(hist.fronterasDeInterpretacion).toHaveBeenCalledWith({ cartografia: "cliopatria", fecha: "1500-07-01", tolerancia: 0.05, lang: "es" }, "cliopatria");
    expect(cuerpo).toMatchObject({ fuente: "cliopatria", fecha_efectiva: "1500-07-01", credito: { sourceId: "cliopatria" } });
    expect(cuerpo.features.map((f) => f.id)).toEqual([7, "cliopatria:Nadie"]);
    const r = await pedir("cartografia=cshapes_2_0&asOf=1990");
    expect(r.headers.get("cache-control")).toBe(CACHE_NO_COMERCIAL);
  });

  it("solo los países del mundo; una sin geometría servible (o no permitida), 400", async () => {
    for (const qs of [
      "cartografia=openhistoricalmap&asOf=1900&ambito=iso_3166_1_alpha3:FRA",
      "cartografia=openhistoricalmap&asOf=1900&nivel=1",
      "cartografia=openhistoricalmap&asOf=1900&bbox=1,2,3,4",
      "cartografia=chronoatlas&asOf=1900",
    ]) {
      const r = await pedir(qs);
      expect(r.status, qs).toBe(400);
    }
    expect(hist.fronterasDelModelo).not.toHaveBeenCalled();
  });
});

describe("soberanía y país de hoy de la BD (fase 6, H11)", () => {
  const GRL = 281460;
  beforeEach(() => {
    bd.hijas["null:0"] = [
      ...bd.hijas["null:0"],
      { entidad_id: GRL, nombre: "Groenlandia", padre_id: 281388, profundidad: 0, n_hijos: 0, esquema: "iso_3166_1_alpha3", codigo: "GRL" },
    ];
    bd.soberania = { [GRL]: ["DNK", null], 282508: [null, "RUS"] };
  });

  it("sin la 189, las features salen como antes (sin la propiedad) y no se pregunta nada de ella", async () => {
    const mundo = await fc(await pedir("cartografia=geoboundaries_cgaz&nivel=0"));
    expect(mundo.features.every((f) => !("soberano" in f.properties) && !("relacion" in f.properties))).toBe(true);
    const ohm = await fc(await pedir("cartografia=openhistoricalmap&asOf=1900"));
    expect(ohm.features.every((f) => !("soberano" in f.properties) && !("paisActual" in f.properties))).toBe(true);
    expect(consultas(/geo\.soberano_en\(u\.id/)).toHaveLength(0);
  });

  it("con la 189, un territorio dependiente lleva su soberano de hoy y su relación (los demás, nada); sin país de hoy", async () => {
    bd.con189 = true;
    const mundo = await fc(await pedir("cartografia=geoboundaries_cgaz&nivel=0"));
    expect(mundo.features.map((f) => [f.properties.codigo, f.properties.soberano, f.properties.relacion])).toEqual([
      ["FRA", undefined, undefined],
      ["GRL", "DNK", "dependencia"],
    ]);
    expect("soberano" in mundo.features[0].properties).toBe(false);
    expect(mundo.features.every((f) => !("paisActual" in f.properties))).toBe(true);
    const [q] = consultas(/geo\.soberano_en\(u\.id/);
    expect(q.texto).toMatch(/relacion = 'dependencia'/);
    expect(q.texto).not.toMatch(/v_pais_actual/);
    expect(q.valores[0]).toEqual([281571, GRL]);
  });

  it("con la 189, OpenHistoricalMap lleva soberano y país de hoy donde los hay; las interpretaciones, nada", async () => {
    bd.con189 = true;
    const ohm = await fc(await pedir("cartografia=openhistoricalmap&asOf=1900"));
    expect(ohm.features.map((f) => [f.id, "soberano" in f.properties, f.properties.paisActual])).toEqual([
      [282508, false, "RUS"],
      ["hist_polity:x", false, undefined],
    ]);
    const [q] = consultas(/geo\.soberano_en\(u\.id/);
    expect(q.texto).toMatch(/geo\.v_pais_actual p\s+WHERE p\.entidad_id = u\.id AND p\.metodo <> 'iso'/);
    const clio = await fc(await pedir("cartografia=cliopatria&asOf=1500"));
    expect(clio.features.every((f) => !("soberano" in f.properties) && !("paisActual" in f.properties))).toBe(true);
    expect(consultas(/geo\.soberano_en\(u\.id/)).toHaveLength(1);
  });
  it("con la 190, una sola llamada por lote (`geo.soberanos_de`) y el mismo resultado que una a una", async () => {
    bd.con189 = true;
    const unaAUna = await fc(await pedir("cartografia=geoboundaries_cgaz&nivel=0"));
    const ohmUnaAUna = await fc(await pedir("cartografia=openhistoricalmap&asOf=1900"));
    olvidarSoberania();
    olvidarGeometriaGuardada();
    bd.con190 = true;
    bd.consultas.length = 0;
    const porLote = await fc(await pedir("cartografia=geoboundaries_cgaz&nivel=0"));
    const ohmPorLote = await fc(await pedir("cartografia=openhistoricalmap&asOf=1900"));
    expect(porLote.features).toEqual(unaAUna.features);
    expect(ohmPorLote.features).toEqual(ohmUnaAUna.features);
    expect(consultas(/geo\.soberano_en\(u\.id/)).toHaveLength(0);
    const lotes = consultas(/geo\.soberanos_de\(\?/);
    expect(lotes).toHaveLength(2);
    expect(lotes[0].texto).toMatch(/relacion = 'dependencia' AND s\.alpha3 IS NOT NULL/);
  });

  it("bajo un ámbito no se pregunta (las comunidades de España): sin la propiedad, como antes", async () => {
    bd.con189 = true;
    const r = await fc(await pedir("ambito=id:281531&nivel=1"));
    expect(r.features).toHaveLength(2);
    expect(consultas(/geo\.soberano_en\(u\.id/)).toHaveLength(0);
  });

  it("una colección de más de TOPE_UNIDADES no se pregunta (municipios, secciones): sin la propiedad, como antes", async () => {
    bd.con189 = true;
    const ids = Array.from({ length: TOPE_UNIDADES + 1 }, (_, i) => i + 1);
    expect(await soberaniaDe(ids, false)).toBeNull();
    expect(await soberaniaDe(ids.slice(0, TOPE_UNIDADES), false)).toHaveProperty("size", TOPE_UNIDADES);
    expect(consultas(/geo\.soberano_en\(u\.id/)).toHaveLength(1);
  });
});

describe("la BD sin las migraciones", () => {
  it("sin la 170 (o la 167-169), 503 esquema_pendiente; otro error se relanza", async () => {
    bd.error = { code: "42883", message: "function geo.geometria_resolucion(text, double precision) does not exist" };
    const r = await pedir("ambito=id:281531&nivel=1");
    expect(r.status).toBe(503);
    expect(await r.json()).toMatchObject({ error: "esquema_pendiente", message: expect.stringMatching(/167-170/) });
    bd.error = { code: "42P01", message: 'relation "geo.frontera_resolucion" does not exist' };
    expect((await pedir("ambito=id:281531&nivel=1")).status).toBe(503);
    bd.error = { code: "42601", message: "syntax error at or near" };
    await expect(pedir("ambito=id:281531&nivel=1")).rejects.toThrow(/syntax error/);
  });

  it("la BD que no contesta a tiempo (statement_timeout) o sin conexión: 503 con Retry-After y sin caché, nunca un 500", async () => {
    for (const code of ["57014", "CONNECTION_CLOSED", "53300"]) {
      bd.error = { code, message: "canceling statement due to statement timeout" };
      const r = await pedir("ambito=iso_3166_1_alpha3:IND&cartografia=geoboundaries_cgaz&nivel=4");
      expect(r.status, code).toBe(503);
      expect(r.headers.get("retry-after"), code).toBe("5");
      expect(r.headers.get("cache-control"), code).toBe("no-store");
      expect(await r.json()).toEqual({ error: "bd_no_disponible" });
    }
  });

  // El fallo de postgres.js 3.4.9 (lo corrige `patches/`): tras una consulta que falla a mitad de sus
  // filas, la siguiente de esa conexión llegaba con huecos delante; `[ctx]` era `undefined` y la ruta
  // caía en un TypeError (500). Un resultado así es un 503, y no se guarda en las cachés del proceso.
  it.each([
    ["el contexto", /geo\.cartografia_de\(t\.ambito/],
    ["las fuentes del nivel (guardadas en el proceso)", /bool_or\(cf\.cartografia_id/],
    ["el peso", /AS resolucion,/],
    ["las unidades", /geo\.hijas_de\(/],
    ["la geometría", /geo\.geometria_resolucion\(/],
  ])("un resultado roto en %s: 503 con Retry-After, y la siguiente petición sale entera", async (_, re) => {
    bd.rota = re;
    const r = await pedir("ambito=id:281531&nivel=1");
    expect(r.status).toBe(503);
    expect(r.headers.get("retry-after")).toBe("5");
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(await r.json()).toEqual({ error: "bd_no_disponible" });
    bd.rota = null;
    const bien = await pedir("ambito=id:281531&nivel=1");
    expect(bien.status).toBe(200);
    expect((await fc(bien)).features.map((f) => f.properties.nombre)).toEqual(["Andalucía", "Cataluña/Catalunya"]);
  });
});
