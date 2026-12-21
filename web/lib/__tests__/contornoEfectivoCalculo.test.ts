// @vitest-environment node
//
// El contorno efectivo por entidad y cartografía (`lib/territorios/contornoEfectivo.ts`, fase 3,
// S10 y C10) con la BD doblada: cómo se resuelven las claves (y en qué cartografía), qué se rechaza (y
// con qué estado), cómo se agrupan las piezas por profundidad con las fuentes de cada una, de dónde
// sale la geometría, la tolerancia por defecto y su suelo, y la forma de la respuesta. Contra la BD
// del PC y la consulta por tablas de antes, `contornoEfectivoBd.test.ts` (opt-in).

import { beforeEach, describe, expect, it, vi } from "vitest";

interface Consulta {
  texto: string;
  valores: unknown[];
}

interface Unidad {
  entidad: number | null;
  propia?: number | null;
  profundidad: number | null;
  nombre?: string | null;
  /** El nivel del dato de su profundidad (el que da la tolerancia por defecto). */
  nivel?: string | null;
  /** Sus candidatos a nivel del dato (`nivelesDato`); sin decirlo, el nivel solo. */
  niveles?: string[];
  /** ¿Es su nivel del dato uno del mundo hasta el primero bajo el país (el que da el suelo)? */
  mundo?: boolean;
  /** Solo está en estas cartografías (sin decirlo, en todas). */
  soloEn?: string[];
}

const POLIGONO = '{"type":"MultiPolygon","coordinates":[[[[0,0],[1,0],[1,1],[0,0]]]]}';

const bd = vi.hoisted(() => ({
  consultas: [] as Consulta[],
  /** clave → su unidad en la cartografía */
  unidades: {} as Record<string, Unidad>,
  /** cartografías que existen → ¿con fecha? */
  cartografias: { ign_es: false, geoboundaries_cgaz: false, natural_earth: false, openhistoricalmap: true } as Record<
    string,
    boolean
  >,
  /** la que da `geo.cartografia_de` a la primera clave */
  cartografiaDe: "ign_es",
  /** ¿queda contorno? */
  geojson: null as string | null,
  /** El nivel del dato de la profundidad declarada de una virtual. */
  nivelVirtual: null as string | null,
  /** Los candidatos de la virtual; sin decirlo, el nivel solo. */
  nivelesVirtual: null as string[] | null,
  mundoVirtual: false,
  /** La de `geo.cartografia_de` por la primera clave, si no es `cartografiaDe`. */
  cartografiaDePor: {} as Record<string, string>,
}));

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
  if (/geo\.ubicacion_de\(x\.clave\)/.test(texto)) {
    const [claves, elegida] = valores as [string[], string | null];
    const c = elegida ?? bd.cartografiaDePor[claves[0]] ?? bd.cartografiaDe;
    if (!(c in bd.cartografias)) return [];
    return claves.map((clave, k) => {
      const u = bd.unidades[clave] ?? { entidad: null, profundidad: null };
      const propia = u.entidad === null ? null : (u.propia === undefined ? u.entidad : u.propia);
      const aqui = propia !== null && (!u.soloEn || u.soloEn.includes(c));
      return {
        i: k + 1,
        entidad: u.entidad,
        propia,
        cartografia: c,
        con_fecha: bd.cartografias[c],
        profundidad: aqui ? u.profundidad : null,
        nombre: !aqui || u.profundidad === null ? null : (u.nombre ?? `ent ${propia}`),
        nivel_dato: aqui ? (u.nivel ?? null) : null,
        niveles_dato: !aqui ? [] : (u.niveles ?? (u.nivel ? [u.nivel] : [])),
        nivel_virtual: bd.nivelVirtual,
        niveles_virtual: bd.nivelesVirtual ?? (bd.nivelVirtual ? [bd.nivelVirtual] : []),
        mundo: aqui && (u.mundo ?? false),
        mundo_virtual: bd.mundoVirtual,
      };
    });
  }
  if (/ST_AsGeoJSON\(fin\.g, 6\)/.test(texto)) return bd.geojson === null ? [] : [{ geojson: bd.geojson }];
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
          return Promise.resolve(responder(consulta)).then(ok, mal);
        } catch (e) {
          return Promise.reject(e).then(ok, mal);
        }
      },
    };
  };
  return { sql };
});

const otros = vi.hoisted(() => ({
  hayCanonica: vi.fn(async () => true),
  // Las fuentes de una profundidad: la del IGN hasta 3, la del INE en 4; en el mundo, la de la cartografía.
  fuentesDeNivel: vi.fn(async (cartografia: string, profundidad: number) =>
    cartografia === "ign_es" ? [profundidad >= 4 ? "ine" : "ign"] : [cartografia],
  ),
}));
vi.mock("@/lib/territorios/canonica", () => ({ hayCanonica: otros.hayCanonica }));
vi.mock("@/lib/territorios/geometria", () => ({ fuentesDeNivel: otros.fuentesDeNivel }));

import { leerContornoEfectivo } from "@/lib/territorios/contornoEfectivo";

const CYL = 283077;
const BURGOS = 283101;
const RIOJA = 283124;
const TREVINO = 283977;
const SECCION = 298610;

const resoluciones = () => bd.consultas.filter((c) => /geo\.ubicacion_de\(x\.clave\)/.test(c.texto));
const calculo = () => bd.consultas.find((c) => /ST_AsGeoJSON\(fin\.g, 6\)/.test(c.texto));

/** Los pares (fuentes, entidades) de la consulta de la geometría, en orden: base, sin y con. */
function grupos(c: Consulta | undefined): [string[], number[]][] {
  const out: [string[], number[]][] = [];
  const v = c?.valores ?? [];
  for (let i = 0; i + 1 < v.length; i++) {
    if (Array.isArray(v[i]) && Array.isArray(v[i + 1]) && typeof (v[i + 1] as unknown[])[0] === "number") {
      out.push([v[i] as string[], v[i + 1] as number[]]);
    }
  }
  return out;
}

const general = (o: Partial<Parameters<typeof leerContornoEfectivo>[0]>) =>
  leerContornoEfectivo({ ubicacion: `id:${CYL}`, cartografia: null, profundidad: null, sin: [], con: [], tolerancia: 0.01, ...o });

beforeEach(() => {
  bd.consultas = [];
  bd.cartografiaDe = "ign_es";
  bd.geojson = POLIGONO;
  bd.nivelVirtual = null;
  bd.nivelesVirtual = null;
  bd.mundoVirtual = false;
  bd.cartografiaDePor = {};
  bd.unidades = {
    [`id:${CYL}`]: { entidad: CYL, profundidad: 1, nombre: "Castilla y León" },
    [`id:${BURGOS}`]: { entidad: BURGOS, profundidad: 2, nombre: "Burgos" },
    "provincia:09": { entidad: BURGOS, profundidad: 2, nombre: "Burgos" },
    "ccaa:07": { entidad: CYL, profundidad: 1, nombre: "Castilla y León" },
    "provincia:26": { entidad: RIOJA, profundidad: 2, nombre: "La Rioja" },
    [`id:${TREVINO}`]: { entidad: TREVINO, profundidad: 3, nombre: "Condado de Treviño" },
    "municipio:09109": { entidad: TREVINO, profundidad: 3 },
    [`id:${SECCION}`]: { entidad: SECCION, profundidad: 4 },
    "seccion:0905901001": { entidad: SECCION, profundidad: 4 },
    // Un estado de EE. UU.: la clave da la canónica (Natural Earth) y la cartografía tiene la suya.
    "adm1:139": { entidad: 562579, propia: 564070, profundidad: 1, nombre: "Louisiana" },
    "pais:FRA": { entidad: 281571, profundidad: 0, nombre: "Francia" },
    "adm1:505": { entidad: 567893, profundidad: 1 },
    "id:281387": { entidad: 281387, profundidad: -1, nombre: "Europa Meridional" },
    "pais:PRT": { entidad: 281539, profundidad: 0 },
  };
  for (const f of Object.values(otros)) f.mockClear();
});

describe("leerContornoEfectivo · la forma general", () => {
  it("resuelve la ubicación y sus piezas de una vez, en la cartografía de la ubicación, y agrupa por profundidad", async () => {
    const r = await general({ sin: [`id:${BURGOS}`, `id:${SECCION}`], con: [`id:${TREVINO}`] });
    expect(r.ok).toBe(true);
    const [res] = resoluciones();
    expect(res.valores.slice(0, 2)).toEqual([[`id:${CYL}`, `id:${BURGOS}`, `id:${SECCION}`, `id:${TREVINO}`], null]);
    // Base, las dos de `sin` (cada una con las fuentes de su profundidad) y la de `con`.
    expect(grupos(calculo())).toEqual([
      [["ign"], [CYL]],
      [["ign"], [BURGOS]],
      [["ine"], [SECCION]],
      [["ign"], [TREVINO]],
    ]);
    // Las fuentes, una vez por profundidad.
    expect(otros.fuentesDeNivel.mock.calls.map(([c, p]) => `${c}:${p}`).sort()).toEqual(["ign_es:1", "ign_es:2", "ign_es:3", "ign_es:4"]);
  });

  it("la respuesta: cartografía, tolerancia y la feature de la entidad canónica con su clave", async () => {
    const r = await general({ sin: [`id:${BURGOS}`] });
    if (!r.ok) throw new Error(r.mensaje);
    expect(JSON.parse(r.fc)).toEqual({
      type: "FeatureCollection",
      cartografia: { id: "ign_es", conFecha: false },
      tolerancia: 0.01,
      features: [
        {
          type: "Feature",
          id: CYL,
          properties: { clave: `id:${CYL}`, nombre: "Castilla y León", profundidad: 1, efectiva: true, sin: 1, con: 0 },
          geometry: JSON.parse(POLIGONO),
        },
      ],
    });
  });

  it("la geometría: la de trabajo de cada frontera (geom_simple o la cruda) de geo.entidad_frontera; una sola, tal cual", async () => {
    await general({ sin: [`id:${BURGOS}`] });
    const texto = calculo()!.texto;
    expect(texto).toMatch(/coalesce\(f\.geom_simple, f\.geom\)/);
    expect(texto).toMatch(/FROM geo\.entidad_frontera|JOIN geo\.entidad_frontera/);
    expect(texto).not.toMatch(/frontera_resolucion|geo\.comunidad_autonoma|world\.country_boundary/);
    expect(texto).toMatch(/CASE WHEN cardinality\(x\.gs\) = 1 THEN x\.gs\[1\] ELSE ST_Union\(x\.gs\) END/);
  });

  it("un estado de EE. UU.: la geometría por su unidad en la cartografía, la feature con la canónica", async () => {
    bd.cartografiaDe = "geoboundaries_cgaz";
    const r = await general({ ubicacion: "adm1:139", cartografia: "geoboundaries_cgaz" });
    if (!r.ok) throw new Error(r.mensaje);
    expect(grupos(calculo())).toEqual([[["geoboundaries_cgaz"], [564070]]]);
    const f = JSON.parse(r.fc).features[0];
    expect(f.id).toBe(562579);
    expect(f.properties).toMatchObject({ clave: "id:562579", nombre: "Louisiana" });
  });

  it("sin contorno que quede: la colección sin features", async () => {
    bd.geojson = null;
    const r = await general({ sin: [`id:${BURGOS}`] });
    expect(r.ok && JSON.parse(r.fc).features).toEqual([]);
  });

  it.each([
    ["la ubicación no resuelve", { ubicacion: "id:1" }, 404, /ubicación no encontrada: id:1/],
    ["la ubicación no está en la cartografía", { ubicacion: "pais:FRA", cartografia: "ign_es" }, 400, /no está en la cartografía ign_es/],
    ["una pieza no resuelve", { sin: ["id:2"] }, 404, /pieza no encontrada: id:2/],
    ["una pieza no está por debajo", { con: ["ccaa:07"] }, 400, /no está por debajo/],
    ["una cartografía que no existe", { cartografia: "inventada" }, 400, /cartografía desconocida: inventada/],
    ["una cartografía con fecha", { cartografia: "openhistoricalmap" }, 400, /tiene fecha/],
    ["`sin` en una virtual", { ubicacion: "VIR:x", sin: [`id:${BURGOS}`] }, 400, /virtual no admite «sin»/],
    ["`nivel` sin virtual", { profundidad: 1 }, 400, /nivel solo acompaña a una unidad virtual/],
  ] as const)("%s: %i", async (_q, o, estado, mensaje) => {
    bd.unidades["pais:FRA"] = { entidad: 281571, propia: null, profundidad: null };
    const r = await general(o as never);
    expect(r).toMatchObject({ ok: false, estado, mensaje: expect.stringMatching(mensaje) });
    expect(calculo()).toBeUndefined();
  });

  it("una virtual: sin base, sus piezas en la cartografía de la primera, y la profundidad declarada", async () => {
    const r = await general({ ubicacion: "VIR:leon", profundidad: 1, con: [`id:${BURGOS}`, `id:${TREVINO}`] });
    if (!r.ok) throw new Error(r.mensaje);
    expect(resoluciones()[0].valores.slice(0, 2)).toEqual([[`id:${BURGOS}`, `id:${TREVINO}`], null]);
    expect(calculo()!.texto).toMatch(/base AS \(SELECT NULL::geometry AS g\)/);
    expect(grupos(calculo())).toEqual([
      [["ign"], [BURGOS]],
      [["ign"], [TREVINO]],
    ]);
    expect(JSON.parse(r.fc).features[0]).toMatchObject({
      id: "VIR:leon",
      properties: { clave: "VIR:leon", nombre: null, profundidad: 1, sin: 0, con: 2 },
    });
    // Una pieza a la profundidad declarada (o por encima) no cuelga de ella.
    const mal = await general({ ubicacion: "VIR:leon", profundidad: 2, con: [`id:${BURGOS}`] });
    expect(mal).toMatchObject({ ok: false, estado: 400 });
  });

  it("el suelo de la tolerancia pedida: 0,01 si la ubicación o una pieza es de un nivel del mundo hasta el primero bajo el país", async () => {
    bd.cartografiaDe = "geoboundaries_cgaz";
    bd.unidades["pais:FRA"] = { entidad: 281571, profundidad: 0, nombre: "Francia", nivel: "pais", mundo: true };
    bd.unidades["adm1:505"] = { entidad: 567893, profundidad: 1, nivel: "adm1", mundo: true };
    bd.unidades["adm2:27602"] = { entidad: 600001, profundidad: 2, nivel: "adm2" };
    // Un país: 400 por debajo, con el suelo.
    const bajo = await general({ ubicacion: "pais:FRA", sin: ["adm2:27602"], tolerancia: 0 });
    expect(bajo).toMatchObject({ ok: false, estado: 400, mensaje: expect.stringMatching(/simplify mínimo para pais:FRA .*: 0\.01$/) });
    expect(calculo()).toBeUndefined();
    expect((await general({ ubicacion: "pais:FRA", sin: ["adm2:27602"], tolerancia: 0.01 })).ok).toBe(true);
    // El primer nivel bajo el país, el mismo suelo (también como pieza); el segundo, ninguno.
    expect((await general({ ubicacion: "adm1:505", sin: ["adm2:27602"], tolerancia: 0.005 })).ok).toBe(false);
    bd.unidades["adm3:1"] = { entidad: 600002, profundidad: 3, nivel: "adm3" };
    expect((await general({ ubicacion: "adm2:27602", sin: ["adm3:1"], tolerancia: 0 })).ok).toBe(true);
    // España en el IGN: sus comunidades, sin suelo.
    bd.cartografiaDe = "ign_es";
    bd.unidades[`id:${CYL}`].nivel = "ccaa";
    expect((await general({ sin: [`id:${BURGOS}`], tolerancia: 0 })).ok).toBe(true);
    // Una virtual, el de su profundidad declarada; sin declararla, solo el de sus piezas.
    bd.nivelVirtual = "pais";
    bd.mundoVirtual = true;
    const virtual = await general({ ubicacion: "VIR:p", profundidad: 0, con: [`id:${BURGOS}`], tolerancia: 0.005 });
    expect(virtual).toMatchObject({ ok: false, estado: 400 });
    expect((await general({ ubicacion: "VIR:p", con: [`id:${BURGOS}`], tolerancia: 0.005 })).ok).toBe(true);
    // La profundidad declarada viaja a la consulta (su nivel del dato se busca en el país de la primera pieza).
    expect(resoluciones().at(-2)!.valores).toContain(0);
  });

  it("qué nivel es «del mundo» lo dice la cartografía: los de `geo.niveles_de` sin ámbito hasta el primero bajo el país", async () => {
    await general({ sin: [`id:${BURGOS}`] });
    const texto = resoluciones()[0].texto.replace(/\s+/g, " ");
    expect(texto).toMatch(/w AS \( SELECT n\.profundidad, n\.nivel_dato FROM c CROSS JOIN LATERAL geo\.niveles_de\(NULL::bigint, c\.id, NULL::date\) n \)/);
    expect(texto).toMatch(/EXISTS \(SELECT 1 FROM w WHERE w\.nivel_dato = r\.nivel_dato AND w\.profundidad <= \?::int\) AS mundo/);
    expect(texto).toMatch(/EXISTS \(SELECT 1 FROM w WHERE w\.nivel_dato = r\.nivel_virtual AND w\.profundidad <= \?::int\) AS mundo_virtual/);
    // El país (0) y su primer nivel (1).
    expect(resoluciones()[0].valores.filter((v) => v === 1)).toHaveLength(2);
  });

  it("sin tolerancia pedida, la del nivel del dato de la ubicación (la de la capa en la que se dibuja)", async () => {
    bd.unidades[`id:${CYL}`].nivel = "ccaa";
    const r = await general({ sin: [`id:${BURGOS}`], tolerancia: null });
    if (!r.ok) throw new Error(r.mensaje);
    expect(JSON.parse(r.fc).tolerancia).toBe(0.01);
    expect(calculo()!.valores).toContain(0.01);
    // Un municipio, una provincia, España y una división de segundo nivel: las de siempre de su nivel.
    const casos: [string, number][] = [
      ["municipio", 0.0008],
      ["provincia", 0.005],
      ["seccion", 0.0002],
      ["pais", 0.05],
      ["adm2", 0.005],
    ];
    for (const [k, [nivel, t]] of casos.entries()) {
      bd.unidades[`id:${700000 + k}`] = { entidad: 700000 + k, profundidad: 0, nivel };
      const x = await general({ ubicacion: `id:${700000 + k}`, tolerancia: null });
      expect(x.ok && JSON.parse(x.fc).tolerancia, nivel).toBe(t);
    }
    // Una virtual: la de su profundidad declarada.
    bd.nivelVirtual = "ccaa";
    const v = await general({ ubicacion: "VIR:leon", profundidad: 1, con: [`id:${BURGOS}`], tolerancia: null });
    expect(v.ok && JSON.parse(v.fc).tolerancia).toBe(0.01);
    // Sin nivel del dato (o una virtual sin profundidad declarada), hay que pedirla.
    bd.unidades[`id:${CYL}`].nivel = null;
    expect(await general({ sin: [`id:${BURGOS}`], tolerancia: null })).toMatchObject({
      ok: false, estado: 400, mensaje: expect.stringMatching(/nivel del dato del que tomar la tolerancia/),
    });
    expect((await general({ ubicacion: "VIR:leon", con: [`id:${BURGOS}`], tolerancia: null })).ok).toBe(false);
  });

  it("un nivel del dato sin tolerancia propia no cuenta: la del siguiente candidato, la MISMA respuesta que sin él (fase 4, D5a)", async () => {
    // Una región M49 (profundidad −2) del mundo. Antes de que `geo.nivel_local` le diera nivel del
    // dato, su primer candidato era el de los países; después, el suyo (sin tolerancia) y el de las
    // subregiones. La respuesta, byte a byte igual, sin un 400 nuevo.
    const REGION = 281370;
    bd.cartografiaDe = "geoboundaries_cgaz";
    bd.geojson = null;
    bd.unidades[`id:${REGION}`] = { entidad: REGION, profundidad: -2, nombre: "Europa", nivel: "pais", niveles: ["pais"], mundo: true };
    const antes = await general({ ubicacion: `id:${REGION}`, tolerancia: null });
    bd.unidades[`id:${REGION}`] = {
      entidad: REGION, profundidad: -2, nombre: "Europa", nivel: "nivel_sin_tolerancia",
      niveles: ["nivel_sin_tolerancia", "subregion", "pais"], mundo: true,
    };
    const despues = await general({ ubicacion: `id:${REGION}`, tolerancia: null });
    if (!antes.ok || !despues.ok) throw new Error("se esperaba 200");
    expect(despues.fc).toBe(antes.fc);
    expect(JSON.parse(despues.fc).tolerancia).toBe(0.05);
    // Solo candidatos sin tolerancia: el 400 de siempre (hay que pedirla).
    bd.unidades[`id:${REGION}`].niveles = ["nivel_sin_tolerancia", "otro_sin_tolerancia"];
    expect(await general({ ubicacion: `id:${REGION}`, tolerancia: null })).toMatchObject({
      ok: false, estado: 400, mensaje: expect.stringMatching(/nivel del dato del que tomar la tolerancia/),
    });
    // Una virtual, igual: la del primer candidato de su profundidad declarada que la tiene.
    bd.cartografiaDe = "ign_es";
    bd.geojson = POLIGONO;
    bd.nivelVirtual = "nivel_sin_tolerancia";
    bd.nivelesVirtual = ["nivel_sin_tolerancia", "ccaa"];
    const v = await general({ ubicacion: "VIR:leon", profundidad: 1, con: [`id:${BURGOS}`], tolerancia: null });
    expect(v.ok && JSON.parse(v.fc).tolerancia).toBe(0.01);
  });

  it("dar nivel del dato a las profundidades de encima del país no cambia ninguna respuesta (la 175 con niveles-load, fase 4, D5a)", async () => {
    // Los niveles del mundo de la cartografía (`w`) antes y después de `niveles-load`: las dos
    // profundidades de encima del país pasan de no tener nivel del dato a tener uno sin tolerancia
    // propia (la −2) y otro con la misma que el país (la −1). Candidatos y «del mundo» con la regla de
    // la consulta (`nivelesDato`, `delMundo`; su texto lo fija el test de abajo).
    type Mundo = Record<number, string | null>;
    const ANTES: Mundo = { [-2]: null, [-1]: null, 0: "pais", 1: "adm1" };
    const DESPUES: Mundo = { [-2]: "nivel_de_encima_sin_tolerancia", [-1]: "subregion", 0: "pais", 1: "adm1" };
    const candidatos = (w: Mundo, prof: number) =>
      Object.entries(w)
        .map(([p, n]) => [Number(p), n] as const)
        .filter(([p, n]) => n !== null && p >= prof && p <= Math.max(prof, 0))
        .sort((a, b) => a[0] - b[0])
        .map(([, n]) => n as string);
    const unidad = (w: Mundo, entidad: number, profundidad: number): Unidad => {
      const niveles = candidatos(w, profundidad);
      const nivel = niveles[0] ?? null;
      const mundo = Object.entries(w).some(([p, n]) => n !== null && n === nivel && Number(p) <= 1);
      return { entidad, profundidad, nombre: `ent ${entidad}`, nivel, niveles, mundo };
    };
    const ARRIBA = 281370, MEDIO = 281387, PAIS = 281571, DIVISION = 563958;
    const responder = async (w: Mundo) => {
      bd.unidades[`id:${ARRIBA}`] = unidad(w, ARRIBA, -2);
      bd.unidades[`id:${MEDIO}`] = unidad(w, MEDIO, -1);
      bd.unidades[`id:${PAIS}`] = unidad(w, PAIS, 0);
      bd.unidades[`id:${DIVISION}`] = unidad(w, DIVISION, 1);
      const pedidas = [
        { ubicacion: `id:${ARRIBA}` },
        { ubicacion: `id:${MEDIO}` },
        { ubicacion: `id:${PAIS}` },
        { ubicacion: `id:${DIVISION}` },
        { ubicacion: `id:${ARRIBA}`, sin: [`id:${PAIS}`] },
        { ubicacion: `id:${MEDIO}`, con: [`id:${DIVISION}`] },
        { ubicacion: `id:${ARRIBA}`, tolerancia: 0.001 },
      ];
      return Promise.all(pedidas.map((o) => general({ tolerancia: null, ...o })));
    };
    bd.cartografiaDe = "geoboundaries_cgaz";
    const antes = await responder(ANTES);
    // Hoy: todas sirven (la de encima y la del medio con la de los países, 0,05), menos la pedida bajo el suelo.
    expect(antes.map((r) => (r.ok ? JSON.parse(r.fc).tolerancia : r.estado))).toEqual([0.05, 0.05, 0.05, 0.01, 0.05, 0.05, 400]);
    expect(await responder(DESPUES)).toEqual(antes);
  });

  it("los candidatos salen de la BD en orden: el del país en su cartografía y luego los del mundo hacia el país; el nivel del dato es el primero", async () => {
    await general({ sin: [`id:${BURGOS}`] });
    const texto = resoluciones()[0].texto.replace(/\s+/g, " ");
    expect(texto).toMatch(/array_remove\(ARRAY\[ \(SELECT l\.nivel_dato FROM geo\.nivel_local l/);
    expect(texto).toMatch(/\|\| ARRAY\(SELECT w\.nivel_dato FROM w WHERE w\.nivel_dato IS NOT NULL AND w\.profundidad BETWEEN q\.profundidad AND greatest\(q\.profundidad, 0\) ORDER BY w\.profundidad\)/);
    expect(texto).toMatch(/n\.niveles_dato\[1\] AS nivel_dato, n\.niveles_virtual\[1\] AS nivel_virtual/);
  });

  it("con la de la capa (fase 3, C11b): esa, la de las hijas y la de la unidad sin escenario; subida al suelo, sin 400", async () => {
    bd.unidades[`id:${CYL}`].nivel = "ccaa";
    // Las secciones de una provincia, a 0,0006: el contorno del municipio que gana una, igual.
    const r = await general({ sin: [`id:${BURGOS}`], tolerancia: null, toleranciaCapa: 0.0006 });
    if (!r.ok) throw new Error(r.mensaje);
    expect(JSON.parse(r.fc).tolerancia).toBe(0.0006);
    expect(calculo()!.valores).toContain(0.0006);
    // España en la vista de la nación (su capa, a 0,01; la del nivel del dato `pais` sería 0,05).
    bd.unidades["id:281531"] = { entidad: 281531, profundidad: 0, nombre: "España", nivel: "pais", mundo: true };
    const espana = await general({ ubicacion: "id:281531", sin: [`id:${CYL}`], tolerancia: null, toleranciaCapa: 0.01 });
    expect(espana.ok && JSON.parse(espana.fc).tolerancia).toBe(0.01);
    const sinCapa = await general({ ubicacion: "id:281531", sin: [`id:${CYL}`], tolerancia: null });
    expect(sinCapa.ok && JSON.parse(sinCapa.fc).tolerancia).toBe(0.05);
    // Por debajo del suelo (un país, 0,01): se sube a él, no es un 400 (la pedida sí lo sería).
    const bajo = await general({ ubicacion: "id:281531", sin: [`id:${CYL}`], tolerancia: null, toleranciaCapa: 0.002 });
    expect(bajo.ok && JSON.parse(bajo.fc).tolerancia).toBe(0.01);
    expect(await general({ ubicacion: "id:281531", sin: [`id:${CYL}`], tolerancia: 0.002 })).toMatchObject({ ok: false, estado: 400 });
    // La pedida (`simplify`) manda sobre la de la capa.
    const pedida = await general({ sin: [`id:${BURGOS}`], tolerancia: 0.02, toleranciaCapa: 0.0006 });
    expect(pedida.ok && JSON.parse(pedida.fc).tolerancia).toBe(0.02);
  });

  it("sin cartografía pedida y con una pieza que no está en la de la ubicación: la de esa pieza, si todo está en ella", async () => {
    // España (su cartografía propia, la del IGN) que gana una región de Francia del mapa del mundo.
    bd.unidades["id:281531"] = { entidad: 281531, profundidad: 0, nombre: "España", nivel: "pais" };
    bd.unidades["id:564216"] = { entidad: 564216, profundidad: 1, nivel: "adm1", soloEn: ["geoboundaries_cgaz"] };
    bd.cartografiaDePor["id:564216"] = "geoboundaries_cgaz";
    const r = await general({ ubicacion: "id:281531", con: ["id:564216"], tolerancia: null });
    if (!r.ok) throw new Error(r.mensaje);
    expect(resoluciones().map((c) => c.valores.slice(0, 2))).toEqual([
      [["id:281531", "id:564216"], null],
      [["id:564216"], null],
      [["id:281531", "id:564216"], "geoboundaries_cgaz"],
    ]);
    expect(JSON.parse(r.fc)).toMatchObject({ cartografia: { id: "geoboundaries_cgaz" }, tolerancia: 0.05 });
    expect(grupos(calculo())).toEqual([
      [["geoboundaries_cgaz"], [281531]],
      [["geoboundaries_cgaz"], [564216]],
    ]);
    // Con la cartografía pedida, no se busca otra: la pieza no está en ella (400).
    bd.consultas = [];
    expect(await general({ ubicacion: "id:281531", cartografia: "ign_es", con: ["id:564216"], tolerancia: null })).toMatchObject({
      ok: false, estado: 400, mensaje: expect.stringMatching(/no está en la cartografía ign_es/),
    });
    expect(resoluciones()).toHaveLength(1);
    // Si la ubicación no está en la de la pieza, se queda la suya (y el 400 de la pieza).
    bd.unidades["id:281531"].soloEn = ["ign_es"];
    expect((await general({ ubicacion: "id:281531", con: ["id:564216"], tolerancia: null })).ok).toBe(false);
  });

  it("el área del padre con la que se juzgan los restos se calcula una vez (`resta` materializada: el 503 de la sección movida)", async () => {
    await general({ con: [`id:${SECCION}`] });
    const texto = calculo()!.texto;
    expect(texto).toMatch(/resta AS MATERIALIZED \(/);
    expect(texto).toMatch(/COALESCE\(ST_Area\(relleno\.g::geography\), 0\) AS area_base/);
  });

  it("una virtual sin `con`: la colección vacía, sin consultar nada", async () => {
    const r = await general({ ubicacion: "VIR:leon" });
    expect(r.ok && JSON.parse(r.fc)).toEqual({ type: "FeatureCollection", cartografia: null, tolerancia: 0.01, features: [] });
    expect(bd.consultas).toEqual([]);
  });
});
