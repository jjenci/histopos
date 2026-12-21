import { describe, expect, it } from "vitest";
import {
  anioAlCambiarDeMapa,
  aniosDeCobertura,
  anioDelCursor,
  anioVacio,
  aplicarAnio,
  coberturaDe,
  colorDeDataset,
  construirEje,
  esMarca,
  expresionCasa,
  fuentesDeAnio,
  fuentesDelTick,
  lecturaDeMarcas,
  marcasDe,
  ORIGEN_ANIO,
  siguienteMarca,
  N_COLORES_FUENTE,
  type CoberturaFuente,
  type ContextoEje,
  type TickEje,
} from "@/lib/core/ejeTiempo";
import { ordenEfectivo } from "@/lib/core/resolucionFuente";
import {
  eleccionesHermanas,
  eleccionesPorFecha,
  eleccionVigente,
  marcasTiempoElectoral,
} from "@/lib/dominios/electoral/tiempo";
import type { Eleccion, IndicadorCobertura, IndicadorDisponible } from "@/lib/types";

// Desde D10 (fase 4) el eje no tiene modos: las elecciones son marcas que declara el dominio electoral
// (`marcasTiempoElectoral`, por `Dominio.marcasTiempo`) y el cursor lo lleva su `cursor` mirando una
// elección. Estas pruebas son las de antes con el contrato nuevo: mismas entradas, mismos resultados.

/** Las marcas y el cursor del dominio electoral con estas elecciones y esta activa. */
const electoral = (todas: readonly Eleccion[], activa: string | null = "g2023") =>
  marcasTiempoElectoral({ respuesta: todas, estado: activa });
/** Leer las marcas mirando un dato (el núcleo) o mirando una elección (el electoral). */
const DATOS = lecturaDeMarcas(null, false);
const conElecciones = (todas: readonly Eleccion[] = ELECCIONES, activa: string | null = "g2023") =>
  lecturaDeMarcas(electoral(todas, activa), false);
/** Los ids de las elecciones (o de las hermanas) de un tick. */
const ids = (t: TickEje, hermanas = false) =>
  marcasDe(t, "electoral").filter((m) => !!m.acompana === hermanas).map((m) => m.clave);

const ELECCIONES: Eleccion[] = [
  { id: "g2016", tipo: "generales", fecha: "2016-06-26", denominacion: "Generales 2016",
    jurisdiccion_id: "ES-CD", pais: "ES", vueltas: 1 },
  { id: "g2019a", tipo: "generales", fecha: "2019-04-28", denominacion: "Generales abril 2019",
    jurisdiccion_id: "ES-CD", pais: "ES", vueltas: 1 },
  { id: "g2019n", tipo: "generales", fecha: "2019-11-10", denominacion: "Generales noviembre 2019",
    jurisdiccion_id: "ES-CD", pais: "ES", vueltas: 1 },
  { id: "g2023", tipo: "generales", fecha: "2023-07-23", denominacion: "Generales 2023",
    jurisdiccion_id: "ES-CD", pais: "ES", vueltas: 1 },
];

function fuente(dataset: string, rangos: [number, number][], orden: number): CoberturaFuente {
  return { sourceId: `${dataset}_v`, dataset, estado: "vigente", rangos, orden };
}

const DEUDA = [
  fuente("imf_fm", [[1990, 2031]], 0),
  fuente("imf_weo", [[1980, 2031]], 1),
  fuente("imf_fpp", [[1800, 2024]], 2),
];

function fila(extra: Partial<IndicadorCobertura>): IndicadorCobertura {
  return {
    sourceId: "s", dataset: "d", estado: "vigente", nivel: "pais", variante: "{}",
    expresion: "", rangos: [[2000, 2010]], orden: 0, ...extra,
  };
}

function ficha(extra: Partial<IndicadorDisponible>): IndicadorDisponible {
  return {
    codigo: "x", nombre: "X", unidad: null,
    variantes: [{ clave: "{}", label: "Total", metadata: {}, niveles: [] }],
    expresiones: [], fuentes: [], ...extra,
  };
}

describe("expresionCasa", () => {
  const defecto = { normalizacion: "total", grupo_edad: null };
  it("sin dimensiones pedidas sirve la expresión por defecto y solo esa", () => {
    expect(expresionCasa({ normalizacion: "total" }, null, defecto)).toBe(true);
    expect(expresionCasa({ normalizacion: "por_km2" }, null, defecto)).toBe(false);
    expect(expresionCasa({ normalizacion: "total", grupo_edad: "0_14" }, null, defecto)).toBe(false);
  });
  it("un eje nombrado no lo pisa el defecto", () => {
    expect(expresionCasa({ normalizacion: "por_km2" }, { normalizacion: "por_km2" }, defecto)).toBe(true);
  });
  it("la frecuencia secundaria no casa con la petición a secas", () => {
    expect(expresionCasa({ frecuencia: "trimestral" }, null, null)).toBe(false);
    expect(expresionCasa({ frecuencia: "trimestral" }, { frecuencia: "trimestral" }, null)).toBe(true);
  });
});

/** Una escalera de vista de prueba (la de España en el mundo, en niveles del dato). */
const ESCALERA = ["ccaa", "mundo", "municipio", "nacion", "pais", "provincia", "seccion", "subregion"];

describe("coberturaDe", () => {
  it("recorta al nivel, la variante y la expresión activas y ordena por política", () => {
    const f = ficha({
      expresiones: [
        { clave: "A", label: "", dimensiones: { normalizacion: "total" }, unidad: null, niveles: [] },
        { clave: "B", label: "", dimensiones: { normalizacion: "per_capita" }, unidad: null, niveles: [] },
      ],
      expresionDefecto: { normalizacion: "total" },
      cobertura: [
        fila({ sourceId: "wdi", dataset: "wb_wdi", expresion: "A", orden: 1, rangos: [[1960, 2025]] }),
        fila({ sourceId: "weo", dataset: "imf_weo", expresion: "A", orden: 0, rangos: [[1980, 2031]] }),
        fila({ sourceId: "mpd", dataset: "ggdc_mpd", expresion: "B", orden: 0, rangos: [[1, 2022]] }),
        fila({ sourceId: "eur", dataset: "eurostat", expresion: "A", nivel: "provincia", rangos: [[2000, 2023]] }),
      ],
    });
    expect(coberturaDe(f, { nivel: "pais", escalera: ESCALERA }).map((c) => c.dataset)).toEqual(["imf_weo", "wb_wdi"]);
    expect(
      coberturaDe(f, { nivel: "pais", escalera: ESCALERA, dimensiones: { normalizacion: "per_capita" } }).map((c) => c.dataset),
    ).toEqual(["ggdc_mpd"]);
    expect(coberturaDe(f, { nivel: "provincia", escalera: ESCALERA }).map((c) => c.dataset)).toEqual(["eurostat"]);
  });

  it("no exige la misma variante a todas las fuentes: cada proveedor trae su metadata", () => {
    const f = ficha({
      variantes: [
        { clave: '{"Sexo":"Total"}', label: "Total", metadata: { Sexo: "Total" }, niveles: [] },
        { clave: "{}", label: "Total", metadata: {}, niveles: [] },
      ],
      cobertura: [
        fila({ sourceId: "ine", dataset: "ine", variante: '{"Sexo":"Total"}', rangos: [[1996, 2021]], orden: 0 }),
        fila({ sourceId: "ine", dataset: "ine", variante: '{"Sexo":"Mujeres"}', rangos: [[1996, 2021]], orden: 0 }),
        fila({ sourceId: "eur", dataset: "eurostat", variante: "{}", rangos: [[2014, 2025]], orden: 1 }),
      ],
    });
    // Sin variante elegida casan las dos fuentes, como en el servidor.
    expect(coberturaDe(f, { nivel: "pais", escalera: ESCALERA }).map((c) => c.dataset)).toEqual(["ine", "eurostat"]);
    // Con una variante elegida, solo las series que la contienen.
    expect(coberturaDe(f, { nivel: "pais", escalera: ESCALERA, variante: { Sexo: "Mujeres" } }).map((c) => c.dataset)).toEqual(["ine"]);
  });

  it("si el nivel no publica el dato, enseña lo que hay en los demás", () => {
    const f = ficha({ cobertura: [fila({ nivel: "provincia", rangos: [[2000, 2005]] })] });
    expect(aniosDeCobertura(coberturaDe(f, { nivel: "ccaa", escalera: ESCALERA }))).toEqual([2000, 2001, 2002, 2003, 2004, 2005]);
  });

  it("la reserva sale solo de los niveles de la escalera de la vista (D13a)", () => {
    // El caso de la ficha de población con los asentamientos: un nivel ajeno a toda escalera
    // territorial, con años muy anteriores. No alarga la cinta de un nivel sin dato propio.
    const f = ficha({
      cobertura: [
        fila({ sourceId: "wpp", dataset: "un_wpp", nivel: "pais", rangos: [[1950, 2100]] }),
        fila({ sourceId: "ine", dataset: "ine", nivel: "provincia", rangos: [[1996, 2021]] }),
        fila({ sourceId: "wd", dataset: "wikidata", nivel: "asentamiento", rangos: [[-4501, -4501], [1900, 2026]] }),
      ],
    });
    const cob = coberturaDe(f, { nivel: "municipio", escalera: ESCALERA });
    expect(cob.map((c) => c.dataset)).toEqual(["ine", "un_wpp"]);
    expect(aniosDeCobertura(cob)[0]).toBe(1950);
    // La reserva legítima sigue: con la escalera entera, los dos niveles territoriales.
    expect(aniosDeCobertura(coberturaDe(f, { nivel: "seccion", escalera: ESCALERA })).at(-1)).toBe(2100);
    // Un nivel de la escalera que no está en la de otra vista no le presta años.
    expect(coberturaDe(f, { nivel: "municipio", escalera: ["municipio", "provincia"] }).map((c) => c.dataset)).toEqual(["ine"]);
    // El nivel que se mira, si publica el dato, es el suyo aunque no esté en la escalera.
    expect(coberturaDe(f, { nivel: "asentamiento", escalera: ESCALERA }).map((c) => c.dataset)).toEqual(["wikidata"]);
  });

  it("sin ningún nivel de la escalera que publique el dato, la cinta no tiene años de él", () => {
    const f = ficha({ cobertura: [fila({ nivel: "asentamiento", rangos: [[-4501, 2026]] })] });
    expect(coberturaDe(f, { nivel: "municipio", escalera: ESCALERA })).toEqual([]);
    expect(coberturaDe(f, { nivel: "municipio", escalera: [] })).toEqual([]);
  });

  it("une los tramos de una misma edición", () => {
    const f = ficha({
      cobertura: [
        fila({ rangos: [[2000, 2005]] }),
        fila({ rangos: [[2004, 2010], [2015, 2015]], variante: "{}" }),
      ],
    });
    expect(coberturaDe(f, { nivel: "pais", escalera: ESCALERA })[0].rangos).toEqual([[2000, 2010], [2015, 2015]]);
  });

  it("sin cobertura en el catálogo no inventa nada", () => {
    expect(coberturaDe(ficha({}), { nivel: "pais", escalera: ESCALERA })).toEqual([]);
    expect(coberturaDe(null, { nivel: "pais", escalera: ESCALERA })).toEqual([]);
  });
});

describe("fuentes de un año", () => {
  it("lista los datasets que lo cubren, el que se serviría primero", () => {
    expect(fuentesDeAnio(DEUDA, 2020)).toEqual(["imf_fm", "imf_weo", "imf_fpp"]);
    expect(fuentesDeAnio(DEUDA, 1985)).toEqual(["imf_weo", "imf_fpp"]);
    expect(fuentesDeAnio(DEUDA, 1850)).toEqual(["imf_fpp"]);
    expect(fuentesDeAnio(DEUDA, 1700)).toEqual([]);
  });
  it("la preferencia del usuario pasa delante, pero solo donde cubre", () => {
    const pref = ordenEfectivo(DEUDA, { dataset: "imf_weo" }).orden;
    expect(fuentesDeAnio(pref, 2020)[0]).toBe("imf_weo");
    expect(fuentesDeAnio(pref, 1850)[0]).toBe("imf_fpp");
  });
});

describe("construirEje", () => {
  const base = { dominios: [electoral(ELECCIONES)], aniosHist: [], historicoActivo: false, anioActual: 2026 };

  it("es continuo: todos los años del rango, haya dato o no", () => {
    const eje = construirEje({ ...base, cobertura: [fuente("a", [[2000, 2003], [2010, 2012]], 0)] });
    expect(eje.anios[0]).toBe(2000);
    expect(eje.anios[eje.anios.length - 1]).toBe(2026);
    expect(eje.anios).toHaveLength(27);
    const t2006 = eje.ticks.find((t) => t.anio === 2006)!;
    expect(fuentesDelTick(t2006)).toEqual([]);
    expect(eje.ticks.every((t) => !t.salto)).toBe(true);
  });

  it("el rango no depende de la fuente: lo fijan también las elecciones y el año en curso", () => {
    const sinDato = construirEje({ ...base, cobertura: [] });
    expect(sinDato.anios[0]).toBe(2016);
    expect(sinDato.anios[sinDato.anios.length - 1]).toBe(2026);
  });

  it("un año con dos elecciones lleva las dos, en orden", () => {
    const eje = construirEje({ ...base, cobertura: [] });
    expect(ids(eje.ticks.find((t) => t.anio === 2019)!)).toEqual(["g2019a", "g2019n"]);
    expect(ids(eje.ticks.find((t) => t.anio === 2020)!)).toEqual([]);
  });

  it("antes del tramo denso solo enseña los años con marca, y señala el salto", () => {
    const eje = construirEje({
      ...base, dominios: [],
      cobertura: [fuente("mpd", [[1, 1], [1000, 1000], [1500, 1500], [1990, 2022]], 0)],
    });
    expect(eje.inicioContinuo).toBe(1990);
    expect(eje.anios.slice(0, 4)).toEqual([1, 1000, 1500, 1990]);
    expect(eje.ticks.slice(0, 4).map((t) => t.salto)).toEqual([false, true, true, true]);
    expect(eje.ticks[4]).toMatchObject({ anio: 1991, salto: false });
  });

  it("con el mapa histórico entran sus años, y por décadas el eje sigue año a año", () => {
    const eje = construirEje({
      ...base, cobertura: [], dominios: [], historicoActivo: true,
      aniosHist: [1300, 1400, 1500, 1510, 1520, 1530],
    });
    // 1530 → 2026 son casi 500 años sin marca: tramo disperso hasta el año en curso.
    expect(eje.anios).toEqual([1300, 1400, 1500, 1510, 1520, 1530, 2026]);
    const denso = construirEje({
      ...base, cobertura: [fuente("a", [[1530, 2026]], 0)], dominios: [], historicoActivo: true,
      aniosHist: [1300, 1400, 1500, 1510, 1520, 1530],
    });
    expect(denso.inicioContinuo).toBe(1500);
    expect(denso.ticks.find((t) => t.anio === 1510)!.historico).toBe(true);
    expect(denso.ticks.find((t) => t.anio === 1511)!.historico).toBe(false);
  });

  it("el año del cursor entra en el eje aunque no tenga nada", () => {
    const eje = construirEje({
      ...base, dominios: [], cobertura: [fuente("fpp", [[1800, 2024]], 0)], anioCursor: 1700,
    });
    expect(eje.anios.slice(0, 2)).toEqual([1700, 1800]);
    expect(eje.ticks[0]).toMatchObject({ anio: 1700, marcas: [] });
    expect(eje.ticks[1].salto).toBe(true);
  });

  it("sin el mapa histórico activo sus años no entran", () => {
    const eje = construirEje({ ...base, cobertura: [], aniosHist: [1300, 1400] });
    expect(eje.anios[0]).toBe(2016);
  });
});

describe("marcas", () => {
  const eje = construirEje({
    cobertura: [fuente("a", [[2000, 2003], [2010, 2012]], 0)],
    dominios: [electoral(ELECCIONES)], aniosHist: [], historicoActivo: false, anioActual: 2026,
  });
  it("vacío: con un dato, sin dato; con elecciones, antes de la primera (una elección vale hasta la siguiente)", () => {
    const vacio = (a: number, l = DATOS) => anioVacio(eje.ticks.find((t) => t.anio === a)!, l);
    expect(vacio(2001)).toBe(false);
    expect(vacio(2005)).toBe(true);
    expect(vacio(2005, conElecciones())).toBe(true);
    expect(vacio(2016, conElecciones())).toBe(false);
    expect(vacio(2021, conElecciones())).toBe(false);
    expect(vacio(2016, conElecciones([]))).toBe(true);
  });
  it("⏮ ⏭ saltan a lo que hay en el eje de la cinta", () => {
    const datos = (t: TickEje) => esMarca(t, DATOS);
    const elec = (t: TickEje) => esMarca(t, conElecciones());
    expect(siguienteMarca(eje, 2003, 1, datos)).toBe(2010);
    expect(siguienteMarca(eje, 2010, -1, datos)).toBe(2003);
    expect(siguienteMarca(eje, 2012, 1, datos)).toBeNull();
    expect(siguienteMarca(eje, 2012, 1, elec)).toBe(2016);
    expect(siguienteMarca(eje, 2023, 1, elec)).toBeNull();
  });
});

describe("eleccionVigente", () => {
  it("son las últimas celebradas hasta ese año", () => {
    expect(eleccionVigente(ELECCIONES, 2018)?.id).toBe("g2016");
    expect(eleccionVigente(ELECCIONES, 2019)?.id).toBe("g2019n");
    expect(eleccionVigente(ELECCIONES, 2021)?.id).toBe("g2019n");
    expect(eleccionVigente(ELECCIONES, 2030)?.id).toBe("g2023");
    expect(eleccionVigente(ELECCIONES, 2000)).toBeNull();
  });
});

describe("cursor", () => {
  const ctx: ContextoEje = {
    historicoActivo: false, periodo: null, periodoServido: null, asOf: null, anioEje: null, dominio: null,
  };
  /** Mirando una elección: el cursor del dominio electoral con esta activa. */
  const conEleccion = (id: string, extra: Partial<ContextoEje> = {}): ContextoEje => ({
    ...ctx, dominio: electoral(ELECCIONES, id).cursor, ...extra,
  });

  it("con un dato, es el año de su periodo (o del que sirve el servidor)", () => {
    expect(anioDelCursor({ ...ctx, periodo: "2015" })).toBe(2015);
    expect(anioDelCursor({ ...ctx, periodo: "2015-M03" })).toBe(2015);
    expect(anioDelCursor({ ...ctx, periodoServido: "2031" })).toBe(2031);
    expect(anioDelCursor(ctx)).toBeNull();
  });

  it("con un dato, mover la cinta antes de Cristo deja el cursor en ese año", () => {
    const d = { ...ctx, periodo: "100" };
    const c = aplicarAnio(-500, d);
    expect(anioDelCursor({ ...d, periodo: c.periodo ?? d.periodo })).toBe(-500);
    expect(anioDelCursor({ ...ctx, periodo: "-500" })).toBe(-500);
  });

  it("con elecciones, el año de la activa; `anioEje` afina dentro de la legislatura", () => {
    const e = conEleccion("g2019n");
    expect(anioDelCursor(e)).toBe(2019);
    expect(anioDelCursor({ ...e, anioEje: 2021 })).toBe(2021);
    // Un `anioEje` de otra legislatura (la elección cambió por otra vía) no manda.
    expect(anioDelCursor({ ...e, anioEje: 2024 })).toBe(2019);
  });

  it("con el mapa histórico manda el año del mapa", () => {
    expect(anioDelCursor({ ...ctx, historicoActivo: true, asOf: "1700", periodo: "2015" })).toBe(1700);
  });

  it("mover el cursor con un dato fija el año como periodo", () => {
    expect(aplicarAnio(1990, { ...ctx, periodo: "2015" })).toEqual({ anioEje: 1990, periodo: "1990" });
    // …aunque el dataset elegido no lo cubra: de eso se ocupa el servidor.
    expect(aplicarAnio(1700, ctx)).toEqual({ anioEje: 1700, periodo: "1700" });
  });

  it("…y respeta el mes o trimestre ya elegido dentro del mismo año", () => {
    expect(aplicarAnio(2015, { ...ctx, periodo: "2015-M03" })).toEqual({ anioEje: 2015 });
    expect(aplicarAnio(2016, { ...ctx, periodo: "2015-M03" })).toEqual({ anioEje: 2016, periodo: "2016" });
  });

  it("con elecciones elige las que estaban en vigor ese año", () => {
    const e = conEleccion("g2023");
    expect(aplicarAnio(2021, e)).toEqual({ anioEje: 2021, eleccionId: "g2019n" });
    expect(aplicarAnio(2024, e)).toEqual({ anioEje: 2024 });
    // Antes de las primeras no hay nada que elegir: la activa no se toca.
    expect(aplicarAnio(2000, e)).toEqual({ anioEje: 2000 });
  });

  it("volver a lo electoral desde un dato de 2021 deja el cursor en 2021, no en 2019", () => {
    // Lo que hace `useLineaTemporalUnica` con el año apuntado al dejar el indicador.
    const e = conEleccion("g2023");
    const cambio = aplicarAnio(2021, e);
    const tras = conEleccion(cambio.eleccionId ?? "g2023", { anioEje: cambio.anioEje });
    expect(anioDelCursor(tras)).toBe(2021);
  });

  it("al cambiar de mapa, lo electoral no baja de la primera elección", () => {
    expect(anioAlCambiarDeMapa(1950, electoral(ELECCIONES).cursor)).toBe(2016);
    expect(anioAlCambiarDeMapa(2021, electoral(ELECCIONES).cursor)).toBe(2021);
    expect(anioAlCambiarDeMapa(1950, null)).toBe(1950);
    // Sin la lista no lo sabe: se espera (`resolverPendiente` no mueve nada hasta que llegue).
    expect(anioAlCambiarDeMapa(1950, electoral([]).cursor)).toBeNull();
  });

  it("en un año con dos elecciones conserva la activa si es de ese año", () => {
    expect(aplicarAnio(2019, conEleccion("g2019a"))).toEqual({ anioEje: 2019 });
    expect(aplicarAnio(2019, conEleccion("g2016"))).toEqual({ anioEje: 2019, eleccionId: "g2019n" });
  });

  it("con el mapa histórico mueve el mapa y arrastra el dato aunque nadie lo publique", () => {
    const h = { ...ctx, historicoActivo: true, asOf: "1900", periodo: "2015" };
    expect(aplicarAnio(1700, h)).toEqual({ anioEje: 1700, asOf: "1700", periodo: "1700" });
  });
});

describe("colorDeDataset", () => {
  const datasets = ["imf_fm", "imf_weo", "imf_fpp", "imf_gdd", "eurostat_dissemination"];
  it("es estable y no depende del orden en que llegue la lista", () => {
    const a = datasets.map((d) => colorDeDataset(d, datasets));
    const b = datasets.map((d) => colorDeDataset(d, [...datasets].reverse()));
    expect(a).toEqual(b);
  });
  it("no repite color entre los datasets de un mismo indicador", () => {
    const colores = datasets.map((d) => colorDeDataset(d, datasets));
    expect(new Set(colores).size).toBe(datasets.length);
    for (const c of colores) {
      expect(c).toBeGreaterThanOrEqual(1);
      expect(c).toBeLessThanOrEqual(N_COLORES_FUENTE);
    }
  });
});

describe("años antes de Cristo en el eje del mapa histórico", () => {
  const base = { cobertura: [], historicoActivo: true, anioActual: 2026 };
  // Lo que servirá `/api/hist/anios` tras la ingesta: siglos a. C., el año 1, décadas.
  const aniosHist = [
    ...Array.from({ length: 30 }, (_, i) => -3000 + i * 100),
    1,
    ...Array.from({ length: 149 }, (_, i) => 10 + i * 10),
    ...Array.from({ length: 527 }, (_, i) => 1500 + i),
  ];

  it("ordena los negativos delante, sin año 0, y señala los saltos", () => {
    const eje = construirEje({ ...base, aniosHist });
    expect(eje.anios[0]).toBe(-3000);
    expect(eje.anios).not.toContain(0);
    expect([...eje.anios].sort((a, b) => a - b)).toEqual(eje.anios);
    const i100aC = eje.anios.indexOf(-100);
    expect(eje.anios[i100aC + 1]).toBe(1);
    expect(eje.ticks[i100aC + 1]).toMatchObject({ anio: 1, salto: true, historico: true });
    expect(eje.ticks.find((t) => t.anio === -2500)!.historico).toBe(true);
  });

  it("saltar entre marcas cruza el cambio de era", () => {
    const eje = construirEje({ ...base, aniosHist });
    const marca = (t: { historico: boolean }) => t.historico;
    expect(siguienteMarca(eje, -100, 1, marca)).toBe(1);
    expect(siguienteMarca(eje, 1, -1, marca)).toBe(-100);
  });

  it("mover la cinta a un año a. C. pide ese año al mapa", () => {
    const ctx: ContextoEje = {
      historicoActivo: true, periodo: null, periodoServido: null, asOf: "1900", anioEje: null, dominio: null,
    };
    expect(aplicarAnio(-44, ctx).asOf).toBe("-44");
    expect(aplicarAnio(-3000, ctx).asOf).toBe("-3000");
  });
});

describe("hermanas en la cinta (tarea 11)", () => {
  const SE10N: Eleccion = { id: "senado-2019-11-10", tipo: "senado", fecha: "2019-11-10",
    denominacion: "Senado 10N 2019", jurisdiccion_id: "ES-SE", pais: "ES", vueltas: 1 };
  const EP26M: Eleccion = { id: "europeas-2019-05-26", tipo: "europeas", fecha: "2019-05-26",
    denominacion: "Europeas 26M 2019", jurisdiccion_id: "ES-EP", pais: "ES", vueltas: 1 };
  const EP24: Eleccion = { id: "europeas-2024-06-09", tipo: "europeas", fecha: "2024-06-09",
    denominacion: "Europeas 2024", jurisdiccion_id: "ES-EP", pais: "ES", vueltas: 1 };
  const DE25: Eleccion = { id: "de-2025", tipo: "generales", fecha: "2025-02-23", denominacion: "Bundestag 2025",
    jurisdiccion_id: "DE-BT", pais: "DE", vueltas: 1 };
  const TODAS = [...ELECCIONES, SE10N, EP26M, EP24, DE25];
  const g10n = ELECCIONES.find((e) => e.id === "g2019n")!;

  it("las hermanas son las del mismo país y otra jurisdicción", () => {
    expect(eleccionesHermanas(TODAS, g10n).map((e) => e.id)).toEqual([SE10N.id, EP26M.id, EP24.id]);
    expect(eleccionesHermanas(TODAS, SE10N).map((e) => e.id)).toEqual([...ELECCIONES.map((e) => e.id), EP26M.id, EP24.id]);
    expect(eleccionesHermanas(TODAS, DE25)).toEqual([]);
    expect(eleccionesHermanas(TODAS, null)).toEqual([]);
  });

  it("el 10N: el año lleva el Congreso activo y el Senado como hermana, juntados por fecha", () => {
    // Las de la jurisdicción de la activa son marcas; sus hermanas, acompañantes.
    const marcas = electoral(TODAS, g10n.id);
    const eje = construirEje({
      cobertura: [], dominios: [marcas], aniosHist: [], historicoActivo: false, anioActual: 2026,
    });
    const t2019 = eje.ticks.find((t) => t.anio === 2019)!;
    expect(ids(t2019)).toEqual(["g2019a", "g2019n"]);
    expect(ids(t2019, true)).toEqual([EP26M.id, SE10N.id]);
    const porId = new Map(TODAS.map((e) => [e.id, e]));
    expect(eleccionesPorFecha({ elecciones: ids(t2019).map((x) => porId.get(x)!), otras: ids(t2019, true).map((x) => porId.get(x)!) })).toEqual([
      "Generales abril 2019",
      "Europeas 26M 2019",
      "Generales noviembre 2019 · Senado 10N 2019",
    ]);
    // ⏮ ⏭ no se paran en las hermanas: de 2023 hacia delante no hay más generales,
    // aunque haya europeas en 2024; y de 2019 a 2023 sin pasar por nada.
    // Y la ficha del año lo dice igual.
    expect(marcas.cursor.fichaAnio(t2019, "es")).toEqual([
      "Generales abril 2019",
      "Europeas 26M 2019",
      "Generales noviembre 2019 · Senado 10N 2019",
    ]);
    const elec = (t: TickEje) => esMarca(t, lecturaDeMarcas(marcas, false));
    expect(ids(eje.ticks.find((t) => t.anio === 2024)!, true)).toEqual([EP24.id]);
    expect(siguienteMarca(eje, 2023, 1, elec)).toBeNull();
    expect(siguienteMarca(eje, 2019, 1, elec)).toBe(2023);
    // Y la vigente sigue siendo del tipo elegido.
    expect(eleccionVigente(ELECCIONES, 2024)?.id).toBe("g2023");
  });
});

describe("lente gobierno: datos sin indicador", () => {
  const ctx: ContextoEje = {
    historicoActivo: false, periodo: null, periodoServido: null, asOf: null, anioEje: null, sinIndicador: true,
    dominio: null,
  };

  it("el cursor es anioEje y moverlo no toca el periodo", () => {
    expect(anioDelCursor(ctx)).toBeNull();
    expect(anioDelCursor({ ...ctx, anioEje: 1996, periodo: "2015" })).toBe(1996);
    expect(aplicarAnio(1996, ctx)).toEqual({ anioEje: 1996 });
    // Con el mapa histórico, el año del mapa sigue mandando y moviéndose.
    expect(aplicarAnio(1996, { ...ctx, historicoActivo: true, asOf: "1900" })).toEqual({ anioEje: 1996, asOf: "1996" });
  });

  it("los años extra son marca de datos y entran en el eje", () => {
    const eje = construirEje({
      cobertura: [], aniosHist: [], historicoActivo: false, anioActual: 1960,
      aniosExtra: Array.from({ length: 51 }, (_, k) => 1900 + k),
    });
    expect(eje.anios[0]).toBe(1900);
    const t1900 = eje.ticks.find((t) => t.anio === 1900)!;
    const t1960 = eje.ticks.find((t) => t.anio === 1960)!;
    expect(marcasDe(t1900, ORIGEN_ANIO)).toHaveLength(1);
    expect(marcasDe(t1960, ORIGEN_ANIO)).toHaveLength(0);
    expect(esMarca(t1900, DATOS)).toBe(true);
    expect(esMarca(t1960, DATOS)).toBe(false);
    // Mirando una elección no cuentan.
    expect(esMarca(t1900, conElecciones())).toBe(false);
  });
});

describe("lente gobierno y hermanas a la vez", () => {
  const SE10N: Eleccion = { id: "senado-2019-11-10", tipo: "senado", fecha: "2019-11-10",
    denominacion: "Senado 10N 2019", jurisdiccion_id: "ES-SE", pais: "ES", vueltas: 1 };
  const EP26M: Eleccion = { id: "europeas-2019-05-26", tipo: "europeas", fecha: "2019-05-26",
    denominacion: "Europeas 26M 2019", jurisdiccion_id: "ES-EP", pais: "ES", vueltas: 1 };
  const EP24: Eleccion = { id: "europeas-2024-06-09", tipo: "europeas", fecha: "2024-06-09",
    denominacion: "Europeas 2024", jurisdiccion_id: "ES-EP", pais: "ES", vueltas: 1 };
  const g10n = ELECCIONES.find((e) => e.id === "g2019n")!;

  it("con años de gobierno y una elección con hermanas, el eje lleva las dos cosas", () => {
    const marcas = electoral([...ELECCIONES, SE10N, EP26M, EP24], g10n.id);
    const eje = construirEje({
      cobertura: [], dominios: [marcas], aniosHist: [], historicoActivo: false, anioActual: 2026,
      aniosExtra: Array.from({ length: 2026 - 1900 + 1 }, (_, k) => 1900 + k),
    });
    expect(eje.anios[0]).toBe(1900);
    const t = (a: number) => eje.ticks.find((x) => x.anio === a)!;
    // Datos: los años de gobierno son marcas, también los de elecciones.
    const datos = (x: TickEje) => esMarca(x, DATOS);
    expect(marcasDe(t(1950), ORIGEN_ANIO)).toHaveLength(1);
    expect(datos(t(1950))).toBe(true);
    expect(marcasDe(t(2019), ORIGEN_ANIO)).toHaveLength(1);
    expect(siguienteMarca(eje, 2019, 1, datos)).toBe(2020);
    // Elecciones: las hermanas acompañan y no son marcas; los años de gobierno tampoco.
    const elec = (x: TickEje) => esMarca(x, lecturaDeMarcas(marcas, false));
    expect(ids(t(2019))).toEqual(["g2019a", "g2019n"]);
    expect(ids(t(2019), true)).toEqual([EP26M.id, SE10N.id]);
    expect(ids(t(2024), true)).toEqual([EP24.id]);
    expect(elec(t(1950))).toBe(false);
    expect(elec(t(2024))).toBe(false);
    expect(siguienteMarca(eje, 2019, 1, elec)).toBe(2023);
    expect(siguienteMarca(eje, 2023, 1, elec)).toBeNull();
    expect(eleccionVigente(ELECCIONES, 2024)?.id).toBe("g2023");
  });
});
