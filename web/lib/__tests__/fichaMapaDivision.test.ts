// @vitest-environment node
//
// «Ver en el mapa» de una división del mundo y de un país desde su ficha (`fichaAgente` →
// `mapaDeDivision`, fase 3, C2b y C3). La división, por la jerarquía de su cartografía
// (`geo.ubicacion_nivel`, el modelo único: NIV-72): su nivel servido es su profundidad, su código la
// clave de su entidad (`id:N`) y el ámbito el camino hasta ella: su país por su clave en el nivel de
// los países (un dato de la BD) y, debajo, sus divisiones ancestras de arriba abajo por su clave. Un
// país, por su clave. Lo que el mapa no puede abrir (sin fila, sin país ni divisiones por encima) es
// `null`. La BD va doblada: cada consulta por su texto.

import { beforeEach, describe, expect, it, vi } from "vitest";

interface FilaDiccionario {
  nivel: string;
  esquema: string;
  prioridad: number;
  alias_de?: string;
}

interface FilaDivision {
  profundidad: number;
  nivel_pais: string | null;
  pais: number | null;
  ancestros: Array<{ profundidad: number; entidad: number }>;
}

const bd = vi.hoisted(() => ({
  /** La entidad (canónica) que resuelve `geo.ubicacion_de('id:N')`. */
  ambito: 600 as number | null,
  /** La fila de la división en la jerarquía de la cartografía (la de `mapaDeDivision`). */
  division: null as null | FilaDivision,
  /**
   * El par (nivel, código) del diccionario nivel → esquema, y si el esquema del código lo comparten
   * varios niveles (`compartido`: los cinco `adm*`). `undefined`: lo calcula el doble con la regla de
   * la consulta (`parDelDiccionario`) sobre `diccionario` y `codigos`.
   */
  par: { nivel: "adm2", codigo: "27694", compartido: true } as { nivel: string; codigo: string; compartido?: boolean } | null | undefined,
  /** Las filas de `indicadores.nivel_esquema`. */
  diccionario: [] as FilaDiccionario[],
  /** Los códigos vigentes de la entidad (`geo.entidad_codigo`). */
  codigos: [] as Array<{ esquema: string; codigo: string }>,
  /** El texto de la consulta del diccionario. */
  textoPar: "",
  /** Si la entidad es un país del mundo (la profundidad del país en `geo.ubicacion_nivel`). */
  esPais: false,
  /** Su fila en la jerarquía de la raíz y cuántas hay de su nivel bajo ella (`ambitoSiNoCabe`, C8). */
  bajoLaRaiz: null as null | { n_raiz: number; padre: number; profundidad: number },
  filasPedidas: [] as unknown[][],
}));

vi.mock("@/lib/db", () => {
  const sql = (s: TemplateStringsArray | string, ...valores: unknown[]) => {
    // `sql("id")`: un identificador, no una consulta.
    if (!Array.isArray(s)) return { identificador: s };
    const texto = s.join("?");
    if (/geo\.ubicacion_de/.test(texto)) {
      return Promise.resolve([{ ambito: bd.ambito, padre: null, cartografia: "cgaz", con_fecha: false, elegida_ok: true, q_plegado: null, canonica: false }]);
    }
    if (/AS es_pais/.test(texto)) return Promise.resolve([{ nivel: "pais", es_pais: bd.esPais }]);
    if (/AS n_raiz/.test(texto)) return Promise.resolve(bd.bajoLaRaiz ? [bd.bajoLaRaiz] : []);
    // `mapaPorClave` (fase 4, D5): su profundidad en la escalera de la raíz. Estas entidades no están en
    // ella (lo prueba `fichaEnlace.test.ts`).
    if (/FROM geo\.ubicacion_nivel u\b/.test(texto) && !/nivel_pais/.test(texto)) return Promise.resolve([]);
    if (/FROM geo\.ubicacion_nivel u\b/.test(texto)) {
      bd.filasPedidas.push(valores);
      return Promise.resolve(bd.division ? [bd.division] : []);
    }
    if (/^\s*SELECT \?\s+FROM/.test(texto)) return Promise.resolve([{ id: 600, nombre: "Côtes-d'Armor" }]);
    if (/JOIN indicadores\.nivel_esquema ne/.test(texto)) {
      bd.textoPar = texto;
      if (bd.par === undefined) return Promise.resolve(parDelDiccionario(texto));
      return Promise.resolve(bd.par ? [bd.par] : []);
    }
    return Promise.resolve([]);
  };
  sql.unsafe = (t: string) => ({ unsafe: t });
  /**
   * La consulta del diccionario sobre `bd.diccionario` y `bd.codigos`, con lo que diga SU texto: el
   * par de menor prioridad (y menor código) y, si la consulta lo pide, `compartido` = cuántas filas
   * tienen su esquema (sin las de `alias_de` si lo dice) frente al umbral que diga.
   */
  function parDelDiccionario(texto: string) {
    const plano = texto.replace(/\s+/g, " ");
    const sinAlias = /to_jsonb\(o\) ->> 'alias_de' IS NULL/.test(plano);
    const umbral = /\) > (\d+) AS compartido/.exec(plano)?.[1];
    const pares = bd.codigos
      .flatMap((k) => bd.diccionario.filter((ne) => ne.esquema === k.esquema).map((ne) => ({ ne, k })))
      .sort((a, b) => a.ne.prioridad - b.ne.prioridad || a.k.codigo.localeCompare(b.k.codigo));
    const f = pares[0];
    if (!f) return [];
    const n = bd.diccionario.filter((o) => o.esquema === f.ne.esquema && !(sinAlias && o.alias_de)).length;
    return [{ nivel: f.ne.nivel, codigo: f.k.codigo, ...(umbral === undefined ? {} : { compartido: n > Number(umbral) }) }];
  }
  return { sql };
});
vi.mock("@/lib/territorios/fronterasEn", () => ({ mapaHistDeEntidad: async () => null }));
// La escalera bajo la raíz que el mapa nombra por su clave (`nivelesPorClave`, C5a-C8).
vi.mock("@/lib/territorios/jerarquiaVieja", () => ({
  leerRaizVieja: async () => ({ entidad: 281531, cartografia: "ign_es", profundidad: 0, desfase: 1 }),
  nivelesPorClave: async () => ["ccaa", "provincia", "municipio", "seccion"],
  leerEscaleraVieja: async () => ({
    reserva: [],
    pasos: ["ccaa", "provincia", "municipio", "seccion"].map((n, i) => ({ profundidad: i + 1, nivel: n, escalera: n, esquema: null })),
  }),
}));
vi.mock("@/lib/agentes/facetas", () => ({ contarFaceta: async () => 0 }));
vi.mock("@/lib/agentes/registro", () => ({
  TIPO_ENTIDAD: "entidad",
  origenTipo: () => "geo.entidad",
  publico: (t: unknown) => t,
  columnasFicha: () => ["id", "nombre"],
  tipoClave: () => "bigint",
}));

import { fichaAgente } from "@/lib/agentes/ficha";
import type { AgenteResuelto } from "@/lib/agentes/registro";

const ENTIDAD = {
  tipo: { clave: "entidad", pk: "id", campo_etiqueta: "nombre", facetas: [] },
  pk: 600,
  urnCanonico: "entidad:id:600",
} as unknown as AgenteResuelto;
const mapa = async () => (await fichaAgente(ENTIDAD, {} as never)).mapa;

beforeEach(() => {
  bd.ambito = 610;
  bd.division = null;
  bd.par = { nivel: "adm2", codigo: "27694", compartido: true };
  bd.diccionario = [];
  bd.codigos = [];
  bd.esPais = false;
  bd.bajoLaRaiz = null;
  bd.filasPedidas = [];
});

describe("fichaAgente · el mapa de una división del mundo, por la jerarquía de su cartografía", () => {
  it("nivel = su profundidad, código = su entidad y el ámbito: el país por su clave y sus divisiones de arriba abajo", async () => {
    bd.division = { profundidad: 2, nivel_pais: "pais", pais: 281571, ancestros: [{ profundidad: 1, entidad: 500 }] };
    expect(await mapa()).toEqual({
      nivel: "2",
      codigo: "id:610",
      ambito: [
        { nivel: "pais", codigo: "id:281571" },
        { nivel: "1", codigo: "id:500" },
      ],
    });
    // Se pregunta por la fila de la entidad en la cartografía (no por `world.admin_area`).
    expect(bd.filasPedidas[0]).toContain("cgaz");
    expect(bd.filasPedidas[0]).toContain(610);
  });

  it("una de nivel 3 lleva sus dos divisiones por encima, en orden; el nivel del país es el que dice la BD", async () => {
    bd.division = {
      profundidad: 3, nivel_pais: "nivel_de_los_paises", pais: 281571,
      ancestros: [{ profundidad: 1, entidad: 500 }, { profundidad: 2, entidad: 610 }],
    };
    expect((await mapa())?.ambito).toEqual([
      { nivel: "nivel_de_los_paises", codigo: "id:281571" },
      { nivel: "1", codigo: "id:500" },
      { nivel: "2", codigo: "id:610" },
    ]);
  });

  it("sin país, una de nivel 2 se abre desde la división de la que cuelga; una de nivel 1, no", async () => {
    bd.division = { profundidad: 2, nivel_pais: "pais", pais: null, ancestros: [{ profundidad: 1, entidad: 500 }] };
    expect(await mapa()).toEqual({ nivel: "2", codigo: "id:610", ambito: [{ nivel: "1", codigo: "id:500" }] });
    bd.division = { profundidad: 1, nivel_pais: "pais", pais: null, ancestros: [] };
    expect(await mapa()).toBeNull();
  });

  it("sin fila en la jerarquía (Kosovo y las zonas disputadas no la tienen) o sin entidad, el mapa no la sabe abrir", async () => {
    bd.division = null;
    expect(await mapa()).toBeNull();
    bd.ambito = null;
    bd.division = { profundidad: 2, nivel_pais: "pais", pais: 281571, ancestros: [] };
    expect(await mapa()).toBeNull();
  });

  // Desde D5 el enlace sale de la POSICIÓN (`fichaEnlace.test.ts`): primero se pregunta a la jerarquía y,
  // sin posición (ni mapa histórico), se cae al par del diccionario como antes.
  it("una entidad sin posición se abre con su par del diccionario", async () => {
    // Una provincia, por su clave: el mapa la nombra así desde C6a (por su INE, `sel=28`, el enlace no
    // seleccionaba nada; corregido en C7 con los municipios).
    bd.par = { nivel: "provincia", codigo: "28" };
    expect(await mapa()).toEqual({ nivel: "provincia", codigo: "id:600" });
    bd.par = { nivel: "otro", codigo: "28" };
    expect(await mapa()).toEqual({ nivel: "otro", codigo: "28" });
  });

  it("un país (la profundidad del país en la jerarquía) se abre por su clave en el nivel de los países, no por su par del diccionario (C3)", async () => {
    // El diccionario da antes el par de la nación a un país con ISO-2 (`nacion`, FR).
    bd.par = { nivel: "nacion", codigo: "FR" };
    bd.esPais = true;
    expect(await mapa()).toEqual({ nivel: "pais", codigo: "id:600" });
    expect(bd.filasPedidas).toEqual([]);
  });
});

describe("fichaAgente · el mapa de una unidad de la escalera que se nombra por su clave (C7)", () => {
  it("un municipio se selecciona por su clave, no por su código INE (con él no casaría con nada)", async () => {
    bd.par = { nivel: "municipio", codigo: "09059" };
    // Los municipios de España caben enteros en una petición: sin ámbito.
    bd.bajoLaRaiz = { n_raiz: 8132, padre: 599, profundidad: 3 };
    expect(await mapa()).toEqual({ nivel: "municipio", codigo: "id:600" });
  });

  it("una sección, por su clave (C8) y dentro de su municipio: las de toda España no caben de una vez", async () => {
    bd.par = { nivel: "seccion", codigo: "0905901001" };
    bd.bajoLaRaiz = { n_raiz: 36446, padre: 599, profundidad: 4 };
    expect(await mapa()).toEqual({ nivel: "seccion", codigo: "id:600", ambito: [{ nivel: "municipio", codigo: "id:599" }] });
    // Sin su fila en la jerarquía de la raíz, sin ámbito.
    bd.bajoLaRaiz = null;
    expect(await mapa()).toEqual({ nivel: "seccion", codigo: "id:600" });
  });
});

describe("fichaAgente · el enlace sale de lo que el mapa abre, no de las filas del diccionario (fase 4, D5a)", () => {
  it("el diccionario marca un esquema compartido por varios niveles, sin contar los que son otro nombre de uno (alias_de)", async () => {
    await mapa();
    const texto = bd.textoPar.replace(/\s+/g, " ");
    expect(texto).toMatch(
      /\(SELECT count\(\*\) FROM indicadores\.nivel_esquema o WHERE o\.esquema = ne\.esquema AND to_jsonb\(o\) ->> 'alias_de' IS NULL\) > 1 AS compartido/,
    );
    expect(texto).toMatch(/ORDER BY ne\.prioridad, k\.codigo LIMIT 1/);
  });

  it("una unidad del esqueleto por encima de los países: sin enlace con el diccionario de antes (sin par) y con un par de esquema compartido", async () => {
    // Antes de la 175: su esquema no es de ningún nivel.
    bd.par = null;
    expect(await mapa()).toBeNull();
    // Con dos niveles nuevos del mismo esquema: el código no dice el nivel, y la jerarquía no la
    // tiene por debajo de un país (`mapaDeDivision` no encuentra fila): el mismo `null`.
    bd.par = { nivel: "nivel_nuevo_a", codigo: "150", compartido: true };
    bd.division = null;
    expect(await mapa()).toBeNull();
    // Desde D5, cada ficha pregunta su posición: una vez por llamada.
    expect(bd.filasPedidas).toHaveLength(2);
  });

  it("un par de esquema compartido nunca se enlaza tal cual, aunque el nivel sea uno que el mapa nombra por su clave", async () => {
    bd.par = { nivel: "provincia", codigo: "28", compartido: true };
    bd.division = null;
    expect(await mapa()).toBeNull();
    // El mismo par sin compartir: por su clave, como siempre.
    bd.par = { nivel: "provincia", codigo: "28", compartido: false };
    expect(await mapa()).toEqual({ nivel: "provincia", codigo: "id:600" });
  });

  it("un país sigue por su clave aunque su código sea de un esquema compartido", async () => {
    bd.par = { nivel: "nivel_nuevo_a", codigo: "724", compartido: true };
    bd.esPais = true;
    expect(await mapa()).toEqual({ nivel: "pais", codigo: "id:600" });
    expect(bd.filasPedidas).toEqual([]);
  });
});

describe("fichaAgente · el mismo enlace con el diccionario de hoy y con dos niveles más de un mismo esquema (fase 4, D5a)", () => {
  // El diccionario de hoy (la 174) y el de después de la 175: dos niveles nuevos con un esquema que
  // hasta ahora no era de ninguno. Por la regla de la consulta (el doble la sigue por su texto).
  const HOY: FilaDiccionario[] = [
    { nivel: "nacion", esquema: "iso_3166_1_alpha2", prioridad: 10 },
    { nivel: "ccaa", esquema: "ine_ccaa", prioridad: 20 },
    { nivel: "provincia", esquema: "ine_provincia", prioridad: 30 },
    { nivel: "municipio", esquema: "ine_municipio", prioridad: 40 },
    { nivel: "asentamiento", esquema: "asentamiento", prioridad: 45 },
    { nivel: "seccion", esquema: "ine_seccion", prioridad: 50 },
    { nivel: "pais", esquema: "iso_3166_1_alpha3", prioridad: 70 },
    ...[1, 2, 3, 4, 5].map((n) => ({ nivel: `adm${n}`, esquema: "world_admin_area", prioridad: 70 + n })),
    { nivel: "mundo", esquema: "agregado_bm", prioridad: 80 },
    { nivel: "nacional", esquema: "iso_3166_1_alpha2", prioridad: 90, alias_de: "pais" },
  ];
  const CON_LA_175: FilaDiccionario[] = [
    ...HOY,
    { nivel: "nivel_de_encima_a", esquema: "esquema_de_encima", prioridad: 85 },
    { nivel: "nivel_de_encima_b", esquema: "esquema_de_encima", prioridad: 86 },
  ];
  const DIVISION: FilaDivision = { profundidad: 2, nivel_pais: "pais", pais: 281571, ancestros: [{ profundidad: 1, entidad: 500 }] };
  const casos: Array<{
    que: string;
    codigos: Array<{ esquema: string; codigo: string }>;
    esPais?: boolean;
    division?: FilaDivision;
    hoy: unknown;
  }> = [
    { que: "una unidad de encima de los países (sin fila bajo un país)", codigos: [{ esquema: "esquema_de_encima", codigo: "150" }], hoy: null },
    {
      que: "el Mundo, con su código del nivel y otro del esquema nuevo",
      codigos: [{ esquema: "agregado_bm", codigo: "WLD" }, { esquema: "esquema_de_encima", codigo: "001" }],
      hoy: { nivel: "mundo", codigo: "WLD" },
    },
    {
      que: "un país",
      codigos: [{ esquema: "iso_3166_1_alpha2", codigo: "FR" }, { esquema: "iso_3166_1_alpha3", codigo: "FRA" }],
      esPais: true,
      hoy: { nivel: "pais", codigo: "id:600" },
    },
    {
      que: "una división del mundo",
      codigos: [{ esquema: "world_admin_area", codigo: "27694" }],
      division: DIVISION,
      hoy: { nivel: "2", codigo: "id:610", ambito: [{ nivel: "pais", codigo: "id:281571" }, { nivel: "1", codigo: "id:500" }] },
    },
    { que: "una provincia", codigos: [{ esquema: "ine_provincia", codigo: "09" }], hoy: { nivel: "provincia", codigo: "id:600" } },
    {
      que: "una entidad con ISO-2 que no es un país (el alias no hace compartido su esquema)",
      // Sin posición (desde D5, con una fila en la jerarquía mandaría su división: `fichaEnlace.test.ts`).
      codigos: [{ esquema: "iso_3166_1_alpha2", codigo: "XK" }],
      hoy: { nivel: "nacion", codigo: "XK" },
    },
    { que: "un asentamiento", codigos: [{ esquema: "asentamiento", codigo: "0905901" }], hoy: { nivel: "asentamiento", codigo: "0905901" } },
  ];

  it.each(casos)("$que", async (c) => {
    bd.par = undefined;
    bd.codigos = c.codigos;
    bd.esPais = c.esPais ?? false;
    bd.division = c.division ?? null;
    bd.diccionario = HOY;
    const hoy = await mapa();
    expect(hoy).toEqual(c.hoy);
    bd.diccionario = CON_LA_175;
    expect(await mapa()).toEqual(hoy);
  });
});
