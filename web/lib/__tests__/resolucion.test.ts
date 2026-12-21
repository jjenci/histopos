// Tolerancia, zoom y grosor de un nivel sin su nombre (`lib/core/resolucion.ts`, fase 3, § B.3).
// Los casos «de la BD» son los recuentos y los vértices de `geo.niveles_de` y
// `geo.puntos_resolucion` en la BD del PC tras la migración 170 (2026-11-11): con ellos la regla
// tiene que dar lo que pedían las tablas por nivel del camino viejo (fuera desde C14a), también las
// secciones de una provincia: 0,0006 por el encuadre (fase 3, C11b; desde C8 iban a 0,0002, la más
// fina que cabía).

import { describe, expect, it } from "vitest";
import {
  FRACCION_TOLERANCIA,
  KM_POR_GRADO,
  PIXELES_ENCUADRE,
  PRESUPUESTO_VERTICES,
  TOPE_UNIDADES,
  redondearArribaAlCatalogo,
  bboxExcesivo,
  faltaAcotar,
  ladoAmbito,
  ladoNivel,
  rangoFrontera,
  toleranciaDeEncuadre,
  toleranciaGeom,
  toleranciaPorPresupuesto,
  unidadesEnBbox,
  zoomDeLado,
  zoomNivel,
  type PuntosResolucion,
} from "@/lib/core/resolucion";
import { TOPE_UBICACIONES } from "@/lib/territorios/ubicaciones";

/** `geo.resolucion` (migración 170). */
const CATALOGO = [0.05, 0.02, 0.01, 0.005, 0.003, 0.0025, 0.002, 0.00125, 0.0008, 0.000625, 0.0006, 0.0002];

/** `geo.puntos_resolucion` de un conjunto: los puntos en el orden del catálogo (de grueso a fino). */
const puntos = (...ps: number[]): PuntosResolucion[] =>
  ps.map((p, i) => ({ tolerancia: CATALOGO[i], unidades: 1, puntos: p }));

describe("lado de un nivel", () => {
  it("es la raíz del área media por unidad, en grados", () => {
    // Comunidades del IGN: 505.560 km² entre 20.
    expect(ladoNivel(505_560, 20)).toBeCloseTo(Math.sqrt(505_560 / 20) / KM_POR_GRADO, 12);
    expect(ladoNivel(505_560, 20)).toBeCloseTo(1.428, 3);
  });

  it.each([
    [null, 20],
    [505_560, null],
    [0, 20],
    [505_560, 0],
    [-1, 20],
    [undefined, 20],
    [Number.NaN, 20],
  ])("sin área o sin unidades no hay lado (%s, %s)", (area, n) => {
    expect(ladoNivel(area, n)).toBeNull();
  });
});

describe("redondear hacia arriba al catálogo", () => {
  it.each([
    // la más fina de las que no bajan de t
    [0.00714, 0.01],
    [0.00443, 0.005],
    [0.0348, 0.05],
    [0.0034, 0.005],
    [0.000167, 0.0002],
    [0.00061, 0.000625],
    // exactas, y con ruido de redondeo por debajo (el margen de geo.resolucion_de)
    [0.0006, 0.0006],
    [0.00059999999, 0.0006],
    [0.05, 0.05],
    // por encima de todas, la más gruesa; por debajo, la más fina
    [0.3, 0.05],
    [0.00001, 0.0002],
  ])("%s → %s", (t, esperada) => {
    expect(redondearArribaAlCatalogo(t, CATALOGO)).toBe(esperada);
  });

  it("sin catálogo, nada", () => {
    expect(redondearArribaAlCatalogo(0.01, [])).toBeNull();
  });

  it("una tolerancia del catálogo se queda como está: con ella da igual que geo.resolucion_de redondee hacia abajo", () => {
    // geo.resolucion_de (SQL, 170): la más gruesa que no pasa de t (con margen 1e-6).
    const resolucionDe = (t: number) => Math.max(...CATALOGO.filter((c) => c <= t * (1 + 1e-6)));
    for (const t of CATALOGO) {
      expect(redondearArribaAlCatalogo(t, CATALOGO)).toBe(t);
      expect(resolucionDe(redondearArribaAlCatalogo(t, CATALOGO)!)).toBe(t);
    }
    // Entre dos del catálogo, las dos reglas se separan: por eso la lectora recibe siempre una exacta.
    expect(redondearArribaAlCatalogo(0.004, CATALOGO)).toBe(0.005);
    expect(resolucionDe(0.004)).toBe(0.003);
  });
});

describe("presupuesto de vértices", () => {
  it("la más fina que cabe", () => {
    // Municipios de España (8.132): 0,005 son 139.751 vértices; 0,01, 95.159.
    const m = puntos(61_624, 72_933, 95_159, 139_751, 193_623, 193_851, 194_008, 194_200, 194_299, 194_361, 194_366, 194_434);
    expect(toleranciaPorPresupuesto(m)).toBe(0.01);
    expect(toleranciaPorPresupuesto(m, 200_000)).toBe(0.0002);
    expect(toleranciaPorPresupuesto(m, PRESUPUESTO_VERTICES)).toBe(0.01);
  });

  it("si ni la más gruesa cabe, ninguna; justo el presupuesto cabe", () => {
    expect(toleranciaPorPresupuesto(puntos(130_000, 140_000))).toBeNull();
    expect(toleranciaPorPresupuesto(puntos(PRESUPUESTO_VERTICES, PRESUPUESTO_VERTICES + 1))).toBe(0.05);
    expect(toleranciaPorPresupuesto([])).toBeNull();
  });

  it("no depende del orden en que lleguen las filas", () => {
    const m = puntos(10, 20, 30, 200_000);
    expect(toleranciaPorPresupuesto([...m].reverse())).toBe(0.01);
  });
});

describe("tolerancia de una petición: los casos de la BD del PC", () => {
  // [caso, área km², unidades, puntos por resolución (de 0,05 a 0,0002), tolerancia de la vieja]
  const CASOS: [string, number, number, number[], number][] = [
    ["comunidades (IGN)", 505_560, 20, [22_261, 23_492, 23_543, 23_569, 23_582, 23_588, 23_598, 23_607, 23_615, 23_620, 23_622, 23_649], 0.01],
    ["provincias (IGN)", 506_115, 52, [22_919, 25_087, 28_281, 34_122, 34_180, 34_195, 34_213, 34_262, 34_291, 34_309, 34_310, 34_347], 0.005],
    ["municipios de España", 504_622, 8_132, [61_624, 72_933, 95_159, 139_751, 193_623, 193_851, 194_008, 194_200, 194_299, 194_361, 194_366, 194_434], 0.01],
    ["países CGAZ", 146_646_534, 244, [76_407, 168_181, 311_914, 573_265, 6e5, 6e5, 6e5, 6e5, 6e5, 6e5, 6e5, 6e5], 0.05],
    ["departamentos de Francia (CGAZ)", 548_441, 96, [3_069, 6_625, 12_518, 23_068, 35_798, 41_663, 50_100, 73_110, 102_891, 124_160, 127_877, 2e5], 0.005],
    // Las secciones de un bbox de pantalla de Madrid: el lado de las de España, 18.870 vértices.
    ["secciones de un bbox", 504_468, 36_446, [9e3, 9e3, 9e3, 9e3, 9e3, 10_170, 10_469, 11_521, 13_021, 13_927, 14_106, 18_870], 0.0002],
  ];

  it.each(CASOS)("%s: la de siempre", (_caso, area, n, ps, vieja) => {
    const t = toleranciaGeom({ lado: ladoNivel(area, n), catalogo: CATALOGO, puntos: puntos(...ps) });
    expect(t).toEqual({ ok: true, tolerancia: vieja });
  });

  it("secciones de la provincia 28 entera: 0,0006 por el encuadre, como la vieja; por bbox, sin encuadre, 0,0002", () => {
    const sec28 = puntos(1e4, 1e4, 1e4, 1e4, 2e4, 23_420, 25_034, 29_710, 35_765, 39_683, 40_331, 63_468);
    const lado = ladoNivel(8_031, 4_479);
    expect(toleranciaGeom({ lado, catalogo: CATALOGO, puntos: sec28, extension: ladoAmbito(8_031) })).toEqual({ ok: true, tolerancia: 0.0006 });
    expect(toleranciaGeom({ lado, catalogo: CATALOGO, puntos: sec28 })).toEqual({ ok: true, tolerancia: 0.0002 });
    expect(toleranciaGeom({ lado, catalogo: CATALOGO, puntos: sec28, extension: null })).toEqual({ ok: true, tolerancia: 0.0002 });
  });

  it("el lado manda cuando la geometría cabe más fina de lo que el nivel necesita", () => {
    // Comunidades: caben a 0,0002, pero una comunidad típica mide 1,43°: 1,43/200 → 0,01.
    const lado = ladoNivel(505_560, 20)!;
    expect(lado / FRACCION_TOLERANCIA).toBeGreaterThan(0.005);
    expect(toleranciaGeom({ lado, catalogo: CATALOGO, puntos: puntos(...Array(12).fill(1_000)) })).toEqual({ ok: true, tolerancia: 0.01 });
  });

  it("el presupuesto manda cuando el lado pide más detalle del que cabe", () => {
    expect(toleranciaGeom({ lado: 0.001, catalogo: CATALOGO, puntos: puntos(1e4, 1e5, 2e5, 3e5) })).toEqual({ ok: true, tolerancia: 0.02 });
  });

  it("si ni la más gruesa cabe, un error con los vértices de la más gruesa", () => {
    const t = toleranciaGeom({ lado: 0.01, catalogo: CATALOGO, puntos: puntos(150_000, 400_000) });
    expect(t).toMatchObject({ ok: false, puntos: 150_000, tope: PRESUPUESTO_VERTICES });
    expect(t.ok ? "" : t.mensaje).toMatch(/150000 vértices aun a 0\.05/);
  });

  it("sin puntos (lo que no se materializa), solo el lado; sin lado, solo el presupuesto; sin nada, la más gruesa", () => {
    expect(toleranciaGeom({ lado: ladoNivel(146_646_534, 244), catalogo: CATALOGO, puntos: null })).toEqual({ ok: true, tolerancia: 0.05 });
    expect(toleranciaGeom({ lado: null, catalogo: CATALOGO, puntos: puntos(1, 2, 3) })).toEqual({ ok: true, tolerancia: 0.01 });
    expect(toleranciaGeom({ lado: null, catalogo: CATALOGO, puntos: null })).toEqual({ ok: true, tolerancia: 0.05 });
    expect(toleranciaGeom({ lado: null, catalogo: CATALOGO, puntos: [] })).toEqual({ ok: true, tolerancia: 0.05 });
  });

  it("la que sale es siempre una del catálogo, exacta", () => {
    for (const lado of [1e-5, 3e-4, 0.07, 0.9, 1.4, 7, 50]) {
      const t = toleranciaGeom({ lado, catalogo: CATALOGO, puntos: null });
      expect(t.ok && CATALOGO.includes(t.tolerancia), String(lado)).toBe(true);
    }
  });

  it("un catálogo vacío es un fallo de la BD, no una tolerancia", () => {
    expect(() => toleranciaGeom({ lado: 1, catalogo: [], puntos: null })).toThrow(/catálogo/);
  });
});

describe("el encuadre de una petición entera (fase 3, C11b)", () => {
  // [caso, área del ámbito km², unidades del nivel bajo él, tolerancia de hoy (BD del PC, 2026-11-24)]
  const SIN_CAMBIO: [string, number, number, number][] = [
    // lo que no pide la más fina no cambia, aunque el ámbito sea grande
    ["municipios de Castilla y León", 94_136, 2_248, 0.0006],
    ["municipios de Andalucía", 87_724, 785, 0.0006],
    ["municipios de Burgos", 14_302, 371, 0.0006],
    ["municipios de Badajoz", 21_765, 165, 0.0006],
    ["provincias de España", 506_115, 52, 0.005],
    ["comunidades de España", 505_553, 19, 0.01],
    // la pide, pero el ámbito se ve a ella
    ["municipios de Bizkaia", 2_220, 113, 0.0002],
    ["secciones del municipio de Madrid", 604, 2_443, 0.0002],
    ["secciones del municipio de Cáceres (el lado ya da 0,0006)", 1_749, 74, 0.0006],
    ["secciones de Bizkaia", 2_220, 933, 0.0002],
  ];

  it.each(SIN_CAMBIO)("%s: la de siempre", (_caso, area, n, hoy) => {
    const t = toleranciaGeom({ lado: ladoNivel(area, n), catalogo: CATALOGO, puntos: null, extension: ladoAmbito(area) });
    expect(t).toEqual({ ok: true, tolerancia: hoy });
  });

  it.each([
    ["Madrid", 8_031, 4_479],
    ["Barcelona", 7_736, 3_638],
    ["Valencia", 10_808, 1_820],
    ["Sevilla", 14_022, 1_362],
    ["Asturias", 10_593, 832],
    ["Burgos", 14_302, 582],
  ])("secciones de la provincia de %s entera: 0,0006, la de antes de C8", (_p, area, n) => {
    const t = toleranciaGeom({ lado: ladoNivel(area, n), catalogo: CATALOGO, puntos: null, extension: ladoAmbito(area) });
    expect(t).toEqual({ ok: true, tolerancia: 0.0006 });
  });

  it("E / 2.560 píxeles, ajustada hacia arriba; sin lado, nada", () => {
    expect(PIXELES_ENCUADRE).toBe(2_560);
    expect(ladoAmbito(8_031)).toBeCloseTo(Math.sqrt(8_031) / KM_POR_GRADO, 12);
    expect(toleranciaDeEncuadre(ladoAmbito(8_031), CATALOGO)).toBe(0.0006);
    expect(toleranciaDeEncuadre(ladoAmbito(604), CATALOGO)).toBe(0.0002);
    expect(toleranciaDeEncuadre(ladoAmbito(94_136), CATALOGO)).toBe(0.00125);
    expect(toleranciaDeEncuadre(null, CATALOGO)).toBeNull();
    expect(ladoAmbito(null)).toBeNull();
  });

  it("el presupuesto sigue mandando si pide más grueso que el encuadre", () => {
    // Secciones de Andalucía: el lado cae en la más fina, el encuadre da 0,00125 y el presupuesto 0,0008.
    const t = toleranciaGeom({
      lado: ladoNivel(87_724, 6_002),
      catalogo: CATALOGO,
      puntos: puntos(1e4, 2e4, 3e4, 4e4, 5e4, 6e4, 7e4, 9e4, 111_466, 130_000, 131_000, 180_000),
      extension: ladoAmbito(87_724),
    });
    expect(t).toEqual({ ok: true, tolerancia: 0.00125 });
    const fino = toleranciaGeom({ lado: 0.0001, catalogo: CATALOGO, puntos: puntos(1e4, 1e5, 2e5, 3e5), extension: 0.01 });
    expect(fino).toEqual({ ok: true, tolerancia: 0.02 });
  });
});

describe("tope de unidades", () => {
  it("más de 20.000 sin bbox no se piden enteras; con bbox, sí (decide el presupuesto)", () => {
    expect(TOPE_UNIDADES).toBe(20_000);
    expect(faltaAcotar(TOPE_UNIDADES, false)).toBeNull();
    expect(faltaAcotar(TOPE_UNIDADES + 1, false)).toMatch(/20001 unidades.*padre o por bbox/);
    expect(faltaAcotar(36_446, true)).toBeNull();
  });

  it("es el mismo tope que el de /api/ubicaciones: lo que no se lista no se dibuja", () => {
    expect(TOPE_UBICACIONES).toBe(TOPE_UNIDADES);
  });
});

describe("unidades típicas en un bbox", () => {
  const SECCION = ladoNivel(504_468, 36_446)!;

  it("área del bbox (corregida por la latitud) entre la de una unidad típica", () => {
    // En el ecuador, un bbox de 10 × 10 lados son 100 unidades; a 60°, la mitad.
    expect(unidadesEnBbox([0, -0.5, 10 * SECCION, -0.5 + 10 * SECCION], SECCION)).toBeCloseTo(100, 0);
    expect(unidadesEnBbox([0, 60 - 5 * SECCION, 10 * SECCION, 60 + 5 * SECCION], SECCION)).toBeCloseTo(50, 0);
  });

  it("una pantalla de secciones pasa; media España no (el viejo tope de secciones eran 25 grados²)", () => {
    expect(bboxExcesivo([-3.8, 40.35, -3.6, 40.5], SECCION)).toBeNull();
    expect(bboxExcesivo([-6, 38, -1, 42], SECCION)).toBeNull();
    expect(bboxExcesivo([-10, 36, 4, 44], SECCION)).toMatch(/unas \d+ unidades.*tope es 20000/);
    // ~29 grados² a 40° de latitud son unas 20.000 secciones típicas.
    const lado = Math.sqrt(28);
    expect(bboxExcesivo([-3 - lado / 2, 40 - lado / 2, -3 + lado / 2, 40 + lado / 2], SECCION)).toBeNull();
    expect(bboxExcesivo([-3 - 3, 40 - 3, -3 + 3, 40 + 3], SECCION)).not.toBeNull();
  });

  it("sin lado no se para aquí", () => {
    expect(bboxExcesivo([-180, -90, 180, 90], null)).toBeNull();
  });
});

describe("zoom de un nivel", () => {
  it("z = log2(23·360/(256·lado)): el zoom al que una unidad típica mide 23 px", () => {
    // Provincias (0,886°) desde ~5,2, secciones de España (0,033°) desde ~9,9: lo que siembra el
    // catálogo para España (5 y 10).
    expect(zoomDeLado(ladoNivel(506_115, 52)!)).toBeCloseTo(5.19, 2);
    expect(zoomDeLado(ladoNivel(504_468, 36_446)!)).toBeCloseTo(9.92, 2);
    const lado = 0.5;
    expect(256 * 2 ** zoomDeLado(lado) * (lado / 360)).toBeCloseTo(23, 9);
  });

  it("entre 0 y 24", () => {
    expect(zoomDeLado(1_000)).toBe(0);
    expect(zoomDeLado(1e-9)).toBe(24);
  });

  it("el catálogo lo fija como dato cuando lo dice", () => {
    expect(zoomNivel({ zoomMin: 7.2, lado: ladoNivel(504_622, 8_132) })).toBe(7.2);
    expect(zoomNivel({ zoomMin: null, lado: ladoNivel(504_622, 8_132) })).toBeCloseTo(8.84, 2);
    expect(zoomNivel({ zoomMin: undefined, lado: null })).toBeNull();
    expect(zoomNivel({ zoomMin: 0, lado: null })).toBe(0);
  });
});

describe("grosor de frontera", () => {
  it.each([
    [-2, 0],
    [-1, 0],
    [0, 0],
    [1, 1],
    [3, 3],
    [4, 4],
    [5, 4],
    [9, 4],
  ])("profundidad %s → rango %s", (prof, rango) => {
    expect(rangoFrontera(prof)).toBe(rango);
  });
});
