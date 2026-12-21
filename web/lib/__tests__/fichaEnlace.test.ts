// @vitest-environment node
//
// El enlace de una ficha al mapa sale de la POSICIÓN de la entidad (fase 4, D5; el hueco de
// generalidad que dejó D5a): un país del mundo → el mapa por países; una unidad de la escalera de la
// raíz que el mapa nombra por su clave → por su clave, según su profundidad; algo que cuelga de un
// país → su división; sin posición → el histórico y, si no lo hay, el par del diccionario como
// antes (mesas, asentamientos, el Mundo). Un mundo de mentira: el diccionario (`nivel_esquema`), los
// códigos y las posiciones de cada entidad. Lo que se fija: hoy cada una tiene su enlace, y «el caso
// de mañana» (un nivel nuevo con un esquema propio que case con códigos, o que comparta el de otro
// nivel) no mueve ninguno.

import { beforeEach, describe, expect, it, vi } from "vitest";

interface FilaNivelEsquema {
  nivel: string;
  esquema: string;
  prioridad: number;
  alias_de?: string;
}

const mundo = vi.hoisted(() => ({
  niveles: [] as FilaNivelEsquema[],
  /** entidad → [esquema, código] vigentes, en el orden de `entidad_codigo`. */
  codigos: new Map<number, Array<[string, string]>>(),
  paises: new Set<number>(),
  /** Posición en la escalera de la raíz (cartografía `ign_es`, colgando de España): profundidad. */
  enEscalera: new Map<number, number>(),
  /** Una división que cuelga de un país: lo que devuelve su fila de `ubicacion_nivel`. */
  divisiones: new Map<number, { profundidad: number; pais: number }>(),
  historicas: new Map<number, { codigo: string; asOf: string }>(),
}));

const NIVELES_DE_HOY: FilaNivelEsquema[] = [
  { nivel: "nacion", esquema: "iso_3166_1_alpha2", prioridad: 10 },
  { nivel: "ccaa", esquema: "ine_ccaa", prioridad: 20 },
  { nivel: "provincia", esquema: "ine_provincia", prioridad: 30 },
  { nivel: "municipio", esquema: "ine_municipio", prioridad: 40 },
  { nivel: "asentamiento", esquema: "asentamiento", prioridad: 45 },
  { nivel: "mesa", esquema: "ine_mesa", prioridad: 60 },
  { nivel: "pais", esquema: "iso_3166_1_alpha3", prioridad: 70 },
  { nivel: "adm1", esquema: "world_admin_area", prioridad: 71 },
  { nivel: "adm2", esquema: "world_admin_area", prioridad: 72 },
  { nivel: "mundo", esquema: "agregado_bm", prioridad: 80 },
  { nivel: "region", esquema: "un_m49", prioridad: 85 },
  { nivel: "subregion", esquema: "un_m49", prioridad: 86 },
  { nivel: "nacional", esquema: "iso_3166_1_alpha2", prioridad: 90, alias_de: "pais" },
];

/** La consulta del diccionario de `enlacesDeEntidad`, sobre el mundo de mentira. */
function diccionario(id: number) {
  const cods = mundo.codigos.get(id) ?? [];
  const casan = mundo.niveles
    .flatMap((ne) => cods.filter(([e]) => e === ne.esquema).map(([, codigo]) => ({ ne, codigo })))
    .sort((a, b) => a.ne.prioridad - b.ne.prioridad || (a.codigo < b.codigo ? -1 : 1));
  const m = casan[0];
  if (!m) return [];
  const compartido = mundo.niveles.filter((o) => o.esquema === m.ne.esquema && !o.alias_de).length > 1;
  return [{ nivel: m.ne.nivel, codigo: m.codigo, compartido }];
}

vi.mock("@/lib/db", () => {
  const sql = (strings: TemplateStringsArray, ...valores: unknown[]) => {
    const texto = strings.join("?");
    const id = Number(valores.find((v) => typeof v === "number"));
    if (texto.includes("JOIN indicadores.nivel_esquema ne")) return Promise.resolve(diccionario(id));
    if (texto.includes("AS es_pais")) return Promise.resolve([{ nivel: "pais", es_pais: mundo.paises.has(Number(valores[1])) }]);
    // `mapaPorClave`: su profundidad en la cartografía de la raíz, colgando de ella.
    if (texto.includes("ANY (u.camino)") && !texto.includes("AS nivel_pais")) {
      const e = Number(valores[1]);
      return Promise.resolve(mundo.enEscalera.has(e) ? [{ profundidad: mundo.enEscalera.get(e) }] : []);
    }
    // `ambitoSiNoCabe`: cabe entera (no hace falta abrirla dentro de su padre).
    if (texto.includes("AS n_raiz")) return Promise.resolve([]);
    // `mapaDeDivision`: la fila de la división en su cartografía.
    if (texto.includes("AS nivel_pais")) {
      const e = Number(valores.find((v) => typeof v === "number" && mundo.divisiones.has(v)));
      const d = mundo.divisiones.get(e);
      return Promise.resolve(d ? [{ profundidad: d.profundidad, nivel_pais: "pais", pais: d.pais, ancestros: [] }] : []);
    }
    return Promise.resolve([]);
  };
  return { sql: Object.assign(sql, { unsafe: () => Promise.resolve([]), json: (x: unknown) => x }) };
});

vi.mock("@/lib/territorios/fronterasEn", () => ({
  mapaHistDeEntidad: async (id: number) => {
    const h = mundo.historicas.get(id);
    return h ? { codigo: h.codigo, asOf: h.asOf } : null;
  },
}));

vi.mock("@/lib/territorios/jerarquiaVieja", () => ({
  leerRaizVieja: async () => ({ entidad: 281531, cartografia: "ign_es", profundidad: 0, desfase: 1 }),
  leerEscaleraVieja: async () => ({
    pasos: [
      { profundidad: 1, escalera: "ccaa" },
      { profundidad: 2, escalera: "provincia" },
      { profundidad: 3, escalera: "municipio" },
      { profundidad: 4, escalera: "seccion" },
    ],
    reserva: [],
  }),
  nivelesPorClave: async () => ["ccaa", "provincia", "municipio", "seccion"],
}));

vi.mock("@/lib/territorios/ubicaciones", () => ({
  leerContexto: async (p: { ambito: string }) => {
    const id = Number(p.ambito.replace("id:", ""));
    return mundo.divisiones.has(id)
      ? { ambito: id, padre: null, cartografia: "geoboundaries_cgaz", con_fecha: false, canonica: false }
      : { ambito: id, padre: null, cartografia: null, con_fecha: false, canonica: false };
  },
  enLaCartografia: async (ctx: { ambito: number }) => ({ ambito: ctx.ambito, padre: null }),
}));

import { enlacesDeEntidad } from "@/lib/agentes/ficha";
import { nivelConTolerancia } from "@/lib/territorios/contornoEfectivo";

const ESPANA = 281531;
const BURGOS = 283101;
const BURGOS_CIUDAD = 300001;
const CALIFORNIA = 600001;
const EEUU = 281700;
const YUGOSLAVIA = 900001;
const KOSOVA = 282954;
const MESA = 700001;
const ASENTAMIENTO = 800001;
const MUNDO = 1516670;
const CERDEDO = 568708;
const EUROPA = 281370;

beforeEach(() => {
  mundo.niveles = [...NIVELES_DE_HOY];
  mundo.codigos = new Map([
    [ESPANA, [["iso_3166_1_alpha2", "ES"], ["iso_3166_1_alpha3", "ESP"], ["hist_polity", "u-es"]]],
    [BURGOS, [["ine_provincia", "09"], ["world_admin_area", "ESP-09"]]],
    [BURGOS_CIUDAD, [["ine_municipio", "09059"], ["asentamiento", "a-09059"]]],
    [CALIFORNIA, [["world_admin_area", "USA-CA"]]],
    [YUGOSLAVIA, [["hist_polity", "u-yu"]]],
    [KOSOVA, [["hist_polity", "u-xk"], ["iso_3166_1_alpha2", "XK"]]],
    [MESA, [["ine_mesa", "09059-01-001-A"]]],
    [ASENTAMIENTO, [["asentamiento", "a-123"]]],
    [MUNDO, [["agregado_bm", "WLD"]]],
    [CERDEDO, [["ine_municipio", "36011"]]],
    [EUROPA, [["un_m49", "150"]]],
  ]);
  mundo.paises = new Set([ESPANA, EEUU]);
  mundo.enEscalera = new Map([[BURGOS, 2], [BURGOS_CIUDAD, 3]]);
  mundo.divisiones = new Map([[CALIFORNIA, { profundidad: 1, pais: EEUU }]]);
  mundo.historicas = new Map([
    [ESPANA, { codigo: "id:281531", asOf: "2025-06-01" }],
    [YUGOSLAVIA, { codigo: "id:900001", asOf: "1950-06-01" }],
    [KOSOVA, { codigo: "id:282954", asOf: "2010-06-01" }],
  ]);
});

const TODAS = [ESPANA, BURGOS, BURGOS_CIUDAD, CALIFORNIA, YUGOSLAVIA, KOSOVA, MESA, ASENTAMIENTO, MUNDO, CERDEDO, EUROPA];

async function enlaces(): Promise<Record<number, unknown>> {
  const out: Record<number, unknown> = {};
  for (const id of TODAS) out[id] = await enlacesDeEntidad(id);
  return out;
}

describe("el enlace sale de la posición", () => {
  it("cada clase con su enlace", async () => {
    const e = await enlaces();
    // Un país: por su clave en el nivel de los países (y su histórico al lado).
    expect(e[ESPANA]).toEqual({
      mapa: { nivel: "pais", codigo: "id:281531" },
      mapaHist: { nivel: "pais", codigo: "id:281531", fuente: expect.any(String) },
    });
    // La escalera de la raíz, por su profundidad (no por el código: Burgos tiene dos).
    expect(e[BURGOS]).toEqual({ mapa: { nivel: "provincia", codigo: "id:283101" }, mapaHist: null });
    expect(e[BURGOS_CIUDAD]).toEqual({ mapa: { nivel: "municipio", codigo: "id:300001" }, mapaHist: null });
    // Una división que cuelga de un país.
    expect(e[CALIFORNIA]).toEqual({
      mapa: { nivel: "1", codigo: "id:600001", ambito: [{ nivel: "pais", codigo: "id:281700" }] },
      mapaHist: null,
    });
    // Sin posición: el histórico, si lo dibuja.
    expect((e[YUGOSLAVIA] as { mapa: unknown }).mapa).toEqual({ nivel: "pais", codigo: "id:900001", fuente: expect.any(String), asOf: "1950-06-01" });
    expect((e[KOSOVA] as { mapa: { asOf?: string } }).mapa.asOf).toBe("2010-06-01");
    // Sin posición ni histórico: el par del diccionario, como antes (mesas, asentamientos, el Mundo).
    expect(e[MESA]).toEqual({ mapa: { nivel: "mesa", codigo: "09059-01-001-A" }, mapaHist: null });
    expect(e[ASENTAMIENTO]).toEqual({ mapa: { nivel: "asentamiento", codigo: "a-123" }, mapaHist: null });
    expect(e[MUNDO]).toEqual({ mapa: { nivel: "mundo", codigo: "WLD" }, mapaHist: null });
    // Un municipio que ya no tiene posición pero sí código: el de la escalera, por su clave, como antes.
    expect(e[CERDEDO]).toEqual({ mapa: { nivel: "municipio", codigo: "id:568708" }, mapaHist: null });
    // Un esquema compartido (región y subregión) sin posición bajo un país: sin enlace.
    expect(e[EUROPA]).toEqual({ mapa: null, mapaHist: null });
  });
});

describe("el caso de mañana: un nivel nuevo en `nivel_esquema` no mueve ningún enlace", () => {
  it("un nivel con un esquema PROPIO que casa con códigos (los de las entidades históricas), delante de todos", async () => {
    const hoy = await enlaces();
    mundo.niveles.push({ nivel: "entidad_historica", esquema: "hist_polity", prioridad: 5 });
    expect(await enlaces()).toEqual(hoy);
  });

  it("un nivel que COMPARTE el esquema de uno existente (las provincias), delante de todos", async () => {
    const hoy = await enlaces();
    mundo.niveles.push({ nivel: "provincia_bis", esquema: "ine_provincia", prioridad: 1 });
    expect(await enlaces()).toEqual(hoy);
  });

  it("los dos a la vez, y uno más que comparte el de los países", async () => {
    const hoy = await enlaces();
    mundo.niveles.push(
      { nivel: "entidad_historica", esquema: "hist_polity", prioridad: 5 },
      { nivel: "provincia_bis", esquema: "ine_provincia", prioridad: 1 },
      { nivel: "estado", esquema: "iso_3166_1_alpha3", prioridad: 2 },
    );
    expect(await enlaces()).toEqual(hoy);
  });
});

describe("la tolerancia del contorno (hueco de D5a)", () => {
  it("es la del PRIMER candidato que la tiene, no la del último", () => {
    expect(nivelConTolerancia(["sin_tolerancia", "provincia", "municipio"])).toBe("provincia");
    expect(nivelConTolerancia(["municipio", "provincia"])).toBe("municipio");
    expect(nivelConTolerancia(["sin_tolerancia", "otro"])).toBeNull();
  });
});

describe("el mapa histórico de la ficha es la cartografía del modelo que declara la BD (fase 4, D9)", () => {
  it("con la foto de la BD, OHM; con otra cartografía del modelo declarada, esa; sin ninguna, sin histórico", async () => {
    const { registrarCartografias, cartografiasConFecha } = await import("@/lib/core/cartografias");
    const foto = [...cartografiasConFecha()];
    try {
      expect((await enlacesDeEntidad(ESPANA)).mapaHist?.fuente).toBe("openhistoricalmap");
      registrarCartografias([{ id: "atlas_del_modelo", interpretacion: null, esquemas: [] }, ...foto.filter((c) => c.interpretacion)]);
      expect((await enlacesDeEntidad(ESPANA)).mapaHist?.fuente).toBe("atlas_del_modelo");
      registrarCartografias(foto.filter((c) => c.interpretacion));
      expect((await enlacesDeEntidad(ESPANA)).mapaHist).toBeNull();
    } finally {
      registrarCartografias(foto);
    }
  });
});
