import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import {
  bboxDePuntos,
  EJE_ASENTAMIENTOS,
  candidatosDeColor,
  colorDePunto,
  colorearPuntos,
  coloresDeMatch,
  coloresPoblacionPropia,
  esPoblacionTotal,
  esTotalPorTerritorio,
  fichaDePunto,
  propsDeFeaturePunto,
  rejillaDeZoom,
  zoomDePuntos,
  type PropsPunto,
  type PuntosFC,
} from "@/lib/core/puntos";
import { NO_DATA, NO_DATA_GRIS, coloresMatchExpression } from "@/lib/colors";
import { RAMPA_SECUENCIAL } from "@/lib/map/rampas";
import { fechaDeAsOf, fechaPostgres } from "@/lib/core/asOf";
import { textoAnio } from "@/lib/core/historico";
import { claveAsentamientos, urlAsentamientos } from "@/lib/query/useAsentamientos";
import type { ContenidoFicha } from "@/lib/core/tooltip";

vi.mock("@/lib/queries", () => ({ getAsentamientos: vi.fn() }));
import { getAsentamientos } from "@/lib/queries";
import { GET } from "@/app/api/asentamientos/route";

/** Una capital de municipio del Nomenclátor, como la sirve `/api/asentamientos`. */
const getafe = (extra: Partial<PropsPunto> = {}): PropsPunto => ({
  clave: "ine_entidad_poblacion:28065000101",
  nombre: "Getafe",
  clase: "capital_municipio",
  clase_etiqueta: "Capital de municipio",
  poblacion: 185180,
  poblacion_anyo: null,
  rango: 4,
  // Sus contenedores en la cartografía pintada, de la más honda a la raíz (fase 6, H10:
  // `geo.contenedores_de`): municipio, provincia, comunidad, país, subregión y región, todos `id:N`.
  contenedores: ["id:290011", "id:283130", "id:283081", "id:281531", "id:281387", "id:281370"],
  vigencia_desde: null,
  vigencia_hasta: null,
  precision: null,
  sin_fecha: false,
  fuentes: ["ign_cnig_nomenclator"],
  ...extra,
});

const fc = (...props: PropsPunto[]): PuntosFC => ({
  type: "FeatureCollection",
  features: props.map((p) => ({
    type: "Feature",
    id: p.clave,
    properties: p,
    geometry: { type: "Point", coordinates: [-3.73, 40.31] },
  })),
});

describe("puntos: de dónde sale el color de un asentamiento", () => {
  it("los candidatos van del propio al más lejano: su clave y sus contenedores, del más hondo a la raíz", () => {
    // Sin nombres de nivel: el orden lo da la respuesta (fase 6, H10).
    expect(candidatosDeColor(getafe())).toEqual([
      "ine_entidad_poblacion:28065000101",
      "id:290011", "id:283130", "id:283081", "id:281531", "id:281387", "id:281370",
    ]);
    // Sin contenedores (un punto en el mar, o una cartografía que no lo coloca), solo el propio.
    expect(candidatosDeColor(getafe({ contenedores: [] }))).toEqual(["ine_entidad_poblacion:28065000101"]);
  });

  it("un contenedor de cualquier profundidad vale, también uno que el código no conoce", () => {
    // Un punto fuera de España con dos niveles por debajo del país (geoBoundaries): hereda del más hondo
    // que el mapa pinte, sin que la app sepa qué nivel es.
    const p = getafe({ clave: "wikidata:Q90", contenedores: ["id:9003", "id:9002", "id:9001"] });
    expect(colorDePunto(p, new Map([["id:9002", "#2"], ["id:9001", "#1"]])).origen).toBe("id:9002");
    expect(colorDePunto(p, new Map([["id:9001", "#1"]])).origen).toBe("id:9001");
  });

  it("lee los pares de una expresión `match`, también los de etiqueta múltiple, y no el resto", () => {
    const expr = ["match", ["get", "clave"], "28", "#111111", ["08", "09"], "#222222", NO_DATA];
    const m = coloresDeMatch(expr);
    expect(m.get("28")).toBe("#111111");
    expect(m.get("08")).toBe("#222222");
    expect(m.get("09")).toBe("#222222");
    expect(m.size).toBe(3);
    expect(coloresDeMatch(["case", true, "#000", "#fff"]).size).toBe(0);
    expect(coloresDeMatch(null).size).toBe(0);
  });

  it("sirve con la expresión real que pinta las áreas", () => {
    const expr = coloresMatchExpression([{ clave: "id:290011", color: "#0d9488" }]);
    expect(colorDePunto(getafe(), coloresDeMatch(expr))).toEqual({
      color: "#0d9488", origen: "id:290011", heredado: true, sin_dato: false,
    });
  });

  it("el dato propio manda sobre el del territorio que lo contiene", () => {
    const colores = new Map([["ine_entidad_poblacion:28065000101", "#aa0000"], ["id:290011", "#00aa00"]]);
    expect(colorDePunto(getafe(), colores)).toMatchObject({ color: "#aa0000", heredado: false });
  });

  it("hereda del territorio MÁS PEQUEÑO que el mapa esté pintando", () => {
    // Por municipios, el suyo.
    expect(colorDePunto(getafe(), new Map([["id:290011", "#0"], ["id:283130", "#1"]])).origen).toBe("id:290011");
    // Por provincias: hereda de Madrid provincia.
    expect(colorDePunto(getafe(), new Map([["id:283130", "#1"], ["id:281531", "#2"]])).origen).toBe("id:283130");
    // Por comunidades, la suya por su clave.
    expect(colorDePunto(getafe(), new Map([["id:283081", "#4"], ["id:281531", "#2"]])).origen).toBe("id:283081");
    // Con la CCAA fundida por la frontera de detalle, el código del mapa es el de agregado.
    expect(colorDePunto(getafe(), new Map([["AGG:ccaa:id:283081", "#3"], ["id:281531", "#2"]])).origen).toBe(
      "AGG:ccaa:id:283081",
    );
    // Lo agrupado no cuenta si el dato es un total (solo el propio).
    expect(colorDePunto(getafe(), new Map([["AGG:ccaa:id:283081", "#3"]]), false).origen).toBeNull();
    // En el mapa mundial (y en la nación como una sola unidad), el país, por su clave.
    expect(colorDePunto(getafe(), new Map([["id:281531", "#2"]])).origen).toBe("id:281531");
  });

  it("sin nada que heredar, neutro y dicho", () => {
    expect(colorDePunto(getafe(), new Map())).toEqual({
      color: NO_DATA_GRIS, origen: null, heredado: false, sin_dato: true,
    });
  });

  it("colorear conserva las propiedades y la geometría", () => {
    const pintado = colorearPuntos(fc(getafe()), new Map([["id:283130", "#123456"]]));
    expect(pintado.features[0].properties).toMatchObject({ nombre: "Getafe", color: "#123456", heredado: true });
    expect(pintado.features[0].geometry.coordinates).toEqual([-3.73, 40.31]);
  });
});

describe("puntos: lo que devuelve MapLibre en un evento", () => {
  it("devuelve las listas serializadas y los nulos omitidos a su forma", () => {
    const p = propsDeFeaturePunto({
      clave: "ine_entidad_poblacion:28065000101",
      nombre: "Getafe",
      clase: "capital_municipio",
      rango: 4,
      contenedores: '["id:290011","id:283130"]',
      fuentes: '["ign_cnig_nomenclator","wikidata_asentamientos"]',
      color: "#123456",
      origen: "id:290011",
      heredado: true,
      sin_dato: false,
    });
    expect(p.fuentes).toEqual(["ign_cnig_nomenclator", "wikidata_asentamientos"]);
    expect(p.contenedores).toEqual(["id:290011", "id:283130"]);
    expect(p.poblacion).toBeNull();
    expect(p.poblacion_anyo).toBeNull();
    expect(p.clase_etiqueta).toBeNull();
    expect(p.heredado).toBe(true);
  });

  it("una feature sin color se lee como sin dato, no como negro", () => {
    expect(propsDeFeaturePunto({ clave: "x" }).color).toBe(NO_DATA_GRIS);
    expect(propsDeFeaturePunto({ clave: "x" }).contenedores).toEqual([]);
  });
});

describe("puntos: qué trozo del mapa se pide", () => {
  it("la rejilla se parte por la mitad con cada nivel de zoom", () => {
    expect(rejillaDeZoom(0)).toBe(90);
    expect(rejillaDeZoom(1)).toBe(45);
    expect(rejillaDeZoom(9.7)).toBe(90 / 512);
    expect(zoomDePuntos(Number.NaN)).toBe(0);
    expect(zoomDePuntos(30)).toBe(22);
  });

  it("un paneo pequeño dentro de la misma celda pide lo mismo", () => {
    const a = bboxDePuntos([-3.80, 40.30, -3.60, 40.50], 8);
    const b = bboxDePuntos([-3.79, 40.31, -3.61, 40.49], 8);
    expect(a).toEqual(b);
  });

  it("el encuadre redondeado contiene siempre el visible", () => {
    const [o, s, e, n] = bboxDePuntos([-3.77, 40.33, -3.62, 40.48], 9);
    expect(o).toBeLessThanOrEqual(-3.77);
    expect(s).toBeLessThanOrEqual(40.33);
    expect(e).toBeGreaterThanOrEqual(-3.62);
    expect(n).toBeGreaterThanOrEqual(40.48);
  });

  it("un mapa más ancho que el mundo pide el mundo una sola vez", () => {
    expect(bboxDePuntos([-400, -100, 400, 100], 0)).toEqual([-180, -90, 180, 90]);
  });

  it("la clave de caché lleva el año siempre, con cualquier cartografía", () => {
    const vista = { bounds: [-3.8, 40.3, -3.6, 40.5] as [number, number, number, number], zoom: 8.4 };
    expect(claveAsentamientos(vista, "1700")).not.toEqual(claveAsentamientos(vista, "1900"));
    expect(claveAsentamientos(vista, null)).toEqual(claveAsentamientos(vista, "basura"));
    expect(urlAsentamientos(vista, "-0044")).toContain("asOf=-0044");
    expect(urlAsentamientos(vista, null)).not.toContain("asOf");
  });

  it("la cartografía pintada va en la clave y en la URL solo cuando la hay", () => {
    const vista = { bounds: [-3.8, 40.3, -3.6, 40.5] as [number, number, number, number], zoom: 8.4 };
    expect(claveAsentamientos(vista, "1900", "es", "carto_x")).not.toEqual(claveAsentamientos(vista, "1900"));
    expect(claveAsentamientos(vista, "1900", "es", null)).toEqual(claveAsentamientos(vista, "1900"));
    expect(urlAsentamientos(vista, "1900", "es", "carto_x")).toContain("cartografia=carto_x");
    expect(urlAsentamientos(vista, "1900")).not.toContain("cartografia");
  });
});

describe("puntos: un total no se hereda", () => {
  it("la población, el PIB y los votos son totales; las tasas y el ganador no", () => {
    expect(esTotalPorTerritorio({ kind: "indicador", codigo: "poblacion" })).toBe(true);
    expect(esTotalPorTerritorio({ kind: "indicador", codigo: "pib" })).toBe(true);
    expect(esTotalPorTerritorio({ kind: "votos_abs", sigla: "PSOE" })).toBe(true);
    expect(esTotalPorTerritorio({ kind: "censo" })).toBe(true);
    expect(esTotalPorTerritorio({ kind: "indicador", codigo: "epa_tasa_paro" })).toBe(false);
    expect(esTotalPorTerritorio({ kind: "pct_votos", sigla: "PSOE" })).toBe(false);
    expect(esTotalPorTerritorio({ kind: "participacion" })).toBe(false);
    expect(esTotalPorTerritorio(null)).toBe(false);
  });

  it("la población por habitante ya no es un total", () => {
    expect(esPoblacionTotal({ kind: "indicador", codigo: "poblacion" })).toBe(true);
    expect(
      esPoblacionTotal({ kind: "indicador", codigo: "poblacion", dimensiones: { normalizacion: "total" } }),
    ).toBe(true);
    expect(
      esPoblacionTotal({ kind: "indicador", codigo: "poblacion", dimensiones: { normalizacion: "densidad" } }),
    ).toBe(false);
    expect(esPoblacionTotal({ kind: "indicador", codigo: "pib" })).toBe(false);
  });

  it("sin heredar, un punto no toma el valor de su país", () => {
    const colores = new Map([["id:281531", "#0d9488"], ["28065", "#123456"]]);
    expect(colorDePunto(getafe(), colores, false)).toEqual({
      color: NO_DATA_GRIS, origen: null, heredado: false, sin_dato: true,
    });
    // Con color propio, sí.
    colores.set("ine_entidad_poblacion:28065000101", "#abcdef");
    expect(colorDePunto(getafe(), colores, false)).toMatchObject({ color: "#abcdef", heredado: false });
  });

  it("la población propia se pinta en escala logarítmica, con la rampa del dato", () => {
    for (const pasos of [RAMPA_SECUENCIAL.claro, RAMPA_SECUENCIAL.oscuro]) {
      const m = coloresPoblacionPropia(
        fc(
          getafe({ clave: "a", poblacion: 100 }),
          getafe({ clave: "b", poblacion: 10_000 }),
          getafe({ clave: "c", poblacion: 1_000_000 }),
          getafe({ clave: "d", poblacion: null }),
        ),
        pasos,
      );
      expect(m.has("d")).toBe(false);
      // Del más pequeño (primer paso) al más grande (último); 10.000 está a mitad de
      // camino entre 100 y 1.000.000 en log: el paso central.
      expect(m.get("a")).toBe(pasos[0]);
      expect(m.get("b")).toBe(pasos[4]);
      expect(m.get("c")).toBe(pasos[8]);
    }
  });

  it("la ficha de un total no atribuido lo dice", () => {
    const p = { ...getafe(), color: NO_DATA_GRIS, origen: null, heredado: false, sin_dato: true };
    expect(fichaDePunto(p, null, { datoTotal: "Población" }).aviso).toMatch(
      /«Población» es un total de cada territorio: no se reparte/,
    );
  });
});

describe("puntos: la ficha", () => {
  const contenedor: ContenidoFicha = {
    titulo: "Getafe",
    subtitulo: "Municipio · 28065",
    filas: [{ label: "Paro registrado", valor: "9.812", destacada: true }],
    extra: [],
  };

  it("un valor heredado lo dice y reutiliza las filas del territorio", () => {
    const p = { ...getafe(), color: "#1", origen: "id:290011", heredado: true, sin_dato: false };
    const f = fichaDePunto(p, contenedor);
    expect(f.titulo).toBe("Getafe");
    expect(f.subtitulo).toBe("Capital de municipio · ine_entidad_poblacion:28065000101");
    expect(f.filas.map((x) => x.label)).toEqual(["Población", "Paro registrado"]);
    // La fila heredada dice de quién es el valor.
    expect(f.filas[1].nota).toBe("de Getafe");
    expect(f.aviso).toMatch(/Valor de Getafe \(Municipio · 28065\).*no es un dato propio/);
  });

  it("la clase se rotula con la etiqueta que sirve la BD, y sin ella con la genérica", () => {
    const pintado = { color: "#1", origen: null, heredado: false, sin_dato: false };
    // Una clase que la app no conoce (fase 6, H10: antes salía «Asentamiento»).
    const historica = getafe({ clase: "ciudad_historica", clase_etiqueta: "Ciudad histórica" });
    expect(fichaDePunto({ ...historica, ...pintado }, null).subtitulo).toBe(
      "Ciudad histórica · ine_entidad_poblacion:28065000101",
    );
    expect(fichaDePunto({ ...getafe({ clase_etiqueta: "Historic city" }), ...pintado }, null, {}, "en").subtitulo).toBe(
      "Historic city · ine_entidad_poblacion:28065000101",
    );
    expect(fichaDePunto({ ...getafe({ clase_etiqueta: null }), ...pintado }, null).subtitulo).toBe(
      "Asentamiento · ine_entidad_poblacion:28065000101",
    );
  });

  it("sin dato también lo dice", () => {
    const p = { ...getafe(), color: NO_DATA_GRIS, origen: null, heredado: false, sin_dato: true };
    expect(fichaDePunto(p, null).aviso).toMatch(/Sin dato/);
  });

  it("un asentamiento fechado enseña su vigencia", () => {
    const p = {
      ...getafe({ vigencia_desde: "0044-01-01 BC", vigencia_hasta: null, precision: "century" }),
      color: NO_DATA_GRIS, origen: null, heredado: false, sin_dato: true,
    };
    expect(fichaDePunto(p, null).filas[0].label).toBe("Vigencia");
  });

  it("sin fecha de fundación lo dice, y dice desde cuándo se dibuja", () => {
    const p = {
      ...getafe({ sin_fecha: true }),
      color: NO_DATA_GRIS, origen: null, heredado: false, sin_dato: true,
    };
    const fila = fichaDePunto(p, null).filas[0];
    expect(fila.valor).toBe("fundación desconocida");
    expect(fila.nota).toMatch(/desde 1900/);
  });

  it("la población dice de qué año es", () => {
    const pintado = { color: "#1", origen: null, heredado: false, sin_dato: false };
    const fila = (extra: Partial<PropsPunto>) =>
      fichaDePunto({ ...getafe(extra), ...pintado }, null).filas.find((x) => x.label === "Población");
    expect(fila({ poblacion: 1_618_435, poblacion_anyo: 1950 })).toMatchObject({
      valor: "1.618.435",
      nota: "dato de 1950",
    });
    expect(fila({ poblacion: 1000, poblacion_anyo: -101 })?.nota).toBe("dato de 101 a. C.");
    // El Nomenclátor no fecha su cifra: es la de hoy, se mire el año que se mire.
    expect(fila({})?.nota).toBe("cifra actual de la fuente");
    // Con serie y el mapa antes de su primera cifra, no hay fila.
    expect(fila({ poblacion: null, poblacion_anyo: null })).toBeUndefined();
  });

  it("el año de la población llega del evento de MapLibre", () => {
    const p = propsDeFeaturePunto({ clave: "wikidata:Q2807", poblacion: 539835, poblacion_anyo: 1900 });
    expect([p.poblacion, p.poblacion_anyo]).toEqual([539835, 1900]);
  });
});

describe("asOf: fechas antes de Cristo para Postgres", () => {
  it("los años positivos no cambian", () => {
    expect(fechaPostgres("1700-07-01")).toBe("1700-07-01");
    expect(fechaPostgres(fechaDeAsOf("6")!)).toBe("0006-07-01");
  });

  it("un año negativo es ese año antes de Cristo, como lo rotula la cinta", () => {
    expect(fechaPostgres(fechaDeAsOf("-0044")!)).toBe("0044-07-01 BC");
    expect(textoAnio(-44)).toBe("44 a. C.");
    expect(fechaPostgres("-3700-07-01")).toBe("3700-07-01 BC");
    // No hay año 0 en esa cuenta: `fechaDeAsOf` no lo da por fecha, y si llega una
    // se lee como el 1 a. C. en vez de fallar.
    expect(fechaDeAsOf("0")).toBeNull();
    expect(fechaPostgres("0000-07-01")).toBe("0001-07-01 BC");
    // Ni años que Postgres no guarda: la consulta no puede tumbarse por un enlace.
    expect(fechaPostgres(fechaDeAsOf("-9999")!)).toBe("4700-07-01 BC");
  });

  it("la cinta de asentamientos baja al 3000 a. C. siglo a siglo y llega a hoy", () => {
    expect(EJE_ASENTAMIENTOS[0]).toBe(-3000);
    expect(EJE_ASENTAMIENTOS).not.toContain(0);
    expect([...EJE_ASENTAMIENTOS].sort((a, b) => a - b)).toEqual([...EJE_ASENTAMIENTOS]);
    expect(EJE_ASENTAMIENTOS[EJE_ASENTAMIENTOS.length - 1]).toBeGreaterThanOrEqual(2026);
  });
});

describe("/api/asentamientos", () => {
  const req = (qs: string) => new NextRequest(new URL(`http://localhost:3000/api/asentamientos?${qs}`));

  beforeEach(() => {
    vi.mocked(getAsentamientos).mockReset();
    vi.mocked(getAsentamientos).mockResolvedValue({ type: "FeatureCollection", features: [] });
  });

  it("sin encuadre o con uno roto es 400, y no pregunta a la base", async () => {
    expect((await GET(req("zoom=8"))).status).toBe(400);
    expect((await GET(req("bbox=a,b,c,d&zoom=8"))).status).toBe(400);
    expect((await GET(req("bbox=-4,40,-3,41&zoom=40"))).status).toBe(400);
    expect((await GET(req("bbox=-4,40,-3,41&zoom=8&asOf=ayer"))).status).toBe(400);
    expect(getAsentamientos).not.toHaveBeenCalled();
  });

  it("pasa encuadre, zoom, fecha completa y el tope por defecto", async () => {
    const r = await GET(req("bbox=-3,41,-4,40&zoom=8&asOf=-0044"));
    expect(r.status).toBe(200);
    expect(getAsentamientos).toHaveBeenCalledWith({
      bbox: [-4, 40, -3, 41],
      zoom: 8,
      // `fechaDeAsOf` ya da la forma de Postgres para antes de Cristo.
      fecha: "0044-07-01 BC",
      limite: 4000,
      cartografia: null,
    });
  });

  it("pasa la cartografía pintada, y una que no es un id es 400", async () => {
    await GET(req("bbox=-4,40,-3,41&zoom=3&cartografia=carto_x"));
    expect(getAsentamientos).toHaveBeenCalledWith(expect.objectContaining({ cartografia: "carto_x" }));
    expect((await GET(req("bbox=-4,40,-3,41&zoom=3&cartografia=a;b"))).status).toBe(400);
  });

  it("sin año pide el de hoy (fecha nula)", async () => {
    await GET(req("bbox=-4,40,-3,41&zoom=3&limite=10"));
    expect(getAsentamientos).toHaveBeenCalledWith(expect.objectContaining({ fecha: null, limite: 10 }));
  });
});
