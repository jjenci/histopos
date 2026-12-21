// @vitest-environment jsdom
/**
 * Las familias de siglas y los valores por defecto de las plantillas de consulta salen de la BD (fase 5,
 * P10b; migración 183), no de tablas en el código:
 *  - `normalizeSigla` con las reglas que sirve `/api/catalogo` (`fixtures/familias/reglas.json`, la tabla
 *    `elections.familia_sigla` tal cual) da lo mismo que el código de antes en los 1.440 casos que grabó la
 *    ingesta ejecutándolo (`fixtures/familias/casos-normalizeSigla.json`, I6);
 *  - las plantillas, con los valores por defecto del Congreso (`v_consulta_defecto`), son las de antes,
 *    cadena a cadena y consulta a consulta, en español y en inglés (`fixtures/familias/plantillas-hoy.json`,
 *    grabado con el código de antes);
 *  - el lienzo no arranca sin las reglas: `EsperarCartografias` espera el catálogo (una sola petición, que
 *    recoge después la consulta del catálogo) y, si falla, sigue.
 */
import { act, render, screen } from "@testing-library/react";
import { Suspense } from "react";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import "@/lib/i18n/en/registro";
import {
  familiaDeSigla,
  normalizeSigla,
  olvidarReglasFamilia,
  registrarReglasFamilia,
  reglasFamiliaRegistradas,
  type ReglasFamilia,
} from "@/lib/clasificacion/normalize";
import { EsperarCartografias } from "@/lib/query/EsperarCartografias";
import { REGISTRO } from "@/lib/dominios/registro";
import {
  consultaDefectoDe,
  esperaDeArranqueElectoral,
  fetchCatalogoElectoral,
  olvidarArranqueElectoral,
  registrarCatalogoElectoral,
  URL_CATALOGO_ELECTORAL,
  vaciarCatalogoElectoral,
  type FamiliasCatalogo,
} from "../catalogo";
import { plantillasElectorales } from "../plantillas";
import { familiasDeFilas, jurisdiccionesDePeriodos, type FilaPeriodo } from "../servidor/catalogo";
import reglasBd from "@/lib/__tests__/fixtures/familias/reglas.json";
import casos from "@/lib/__tests__/fixtures/familias/casos-normalizeSigla.json";
import hoy from "@/lib/__tests__/fixtures/familias/plantillas-hoy.json";
import { CONSULTA_DEFECTO_BD, JURISDICCIONES_BD, periodoMinimo, registrarCatalogoConPlantillas, vocabularioBd } from "./_catalogoElectoral";

const FAMILIAS = reglasBd as unknown as FamiliasCatalogo[];
const GENERALES: ReglasFamilia = FAMILIAS.find((f) => f.jurisdiccion === null)!;

afterEach(() => {
  vi.unstubAllGlobals();
  registrarReglasFamilia(GENERALES);
  olvidarArranqueElectoral();
  vaciarCatalogoElectoral();
});

describe("familias de siglas: las reglas de la BD", () => {
  it("son las 36 exactas y los 21 prefijos de siempre, en su orden, todas de todas las jurisdicciones", () => {
    expect(FAMILIAS.map((f) => f.jurisdiccion)).toEqual([null]);
    expect(GENERALES.exactas).toHaveLength(36);
    expect(GENERALES.prefijos).toHaveLength(21);
  });

  it("dan lo mismo que el código de antes en los 1.440 casos (ejecutado por la ingesta)", () => {
    const lista = (casos as unknown as { casos: [string, string, string][] }).casos;
    expect(lista).toHaveLength(1440);
    const distintos = lista.filter(([sigla, esperada]) => familiaDeSigla(sigla, GENERALES) !== esperada);
    expect(distintos).toEqual([]);
    // Y la registrada (la de toda la app) es la misma.
    expect(lista.filter(([sigla, esperada]) => normalizeSigla(sigla) !== esperada)).toEqual([]);
  });

  it("las exactas van antes que los prefijos, y los prefijos en su orden", () => {
    const r: ReglasFamilia = { exactas: [["IUX", "OTRA"]], prefijos: [["IU", "IU"], ["IUX", "NUNCA"]] };
    expect(familiaDeSigla("I.U.X.", r)).toBe("OTRA");
    expect(familiaDeSigla("IUXY", r)).toBe("IU");
    expect(familiaDeSigla("pacma", r)).toBe("PACMA");
  });

  it("sin reglas, cada sigla es su propia familia (compacta); el catálogo las registra al llegar", () => {
    olvidarReglasFamilia();
    expect(reglasFamiliaRegistradas()).toBe(false);
    expect(normalizeSigla("P.S.C.")).toBe("PSC");
    // Un catálogo que no trae la parte no toca las reglas.
    registrarCatalogoElectoral({ periodos: [], vocabulario: {} });
    expect(reglasFamiliaRegistradas()).toBe(false);
    registrarCatalogoElectoral({ periodos: [], vocabulario: {}, familias: FAMILIAS });
    expect(normalizeSigla("P.S.C.")).toBe("PSOE");
  });

  it("el servidor las agrupa por jurisdicción, con las exactas y los prefijos aparte y en el orden de las filas", () => {
    const filas = [
      { jurisdiccion_id: null, tipo: "exacta", clave: "PSC", familia: "PSOE" },
      { jurisdiccion_id: null, tipo: "prefijo", clave: "IU", familia: "IU" },
      { jurisdiccion_id: "PT-AR", tipo: "exacta", clave: "CDS", familia: "CDSPT" },
    ];
    expect(familiasDeFilas(filas)).toEqual([
      { jurisdiccion: null, exactas: [["PSC", "PSOE"]], prefijos: [["IU", "IU"]] },
      { jurisdiccion: "PT-AR", exactas: [["CDS", "CDSPT"]], prefijos: [] },
    ]);
  });
});

describe("plantillas de consulta: los valores por defecto de la jurisdicción", () => {
  beforeAll(registrarCatalogoConPlantillas);
  afterAll(vaciarCatalogoElectoral);

  const vista = (locale: "es" | "en") =>
    plantillasElectorales(locale, consultaDefectoDe(null)).map((p) => ({
      label: p.label,
      description: p.description,
      def: p.build(),
      vox: p.build({ sigla: "VOX" }),
    }));

  /**
   * El dorado, con la elección de las medidas cruzadas en `periodo`: desde la fase 5 (P8c1) la llevan ahí
   * (antes `eleccionId`; lo guardado así se lee igual, `compararPeriodo.test.ts`). El resto, tal cual.
   */
  const conPeriodo = (x: unknown): unknown =>
    JSON.parse(JSON.stringify(x), (_k, v) =>
      v && typeof v === "object" && !Array.isArray(v) && ["ganador_en", "delta_pct_votos", "delta_participacion", "flip_vs"].includes(v.kind) && "eleccionId" in v
        ? Object.fromEntries(Object.entries(v).map(([k, w]) => [k === "eleccionId" ? "periodo" : k, w]))
        : v,
    );

  it("con los del Congreso son las de siempre, cadena a cadena y consulta a consulta, en español y en inglés", () => {
    registrarCatalogoConPlantillas();
    expect(JSON.parse(JSON.stringify(vista("es")))).toEqual(conPeriodo(hoy.es));
    expect(JSON.parse(JSON.stringify(vista("en")))).toEqual(conPeriodo(hoy.en));
    // El dorado sí tiene medidas cruzadas (la traducción no deja la prueba vacía).
    expect(JSON.stringify(hoy.es)).toContain('"eleccionId"');
  });

  it("todas las jurisdicciones de la BD tienen hoy los mismos valores que el Congreso", () => {
    const congreso = CONSULTA_DEFECTO_BD.get("ES-CD");
    for (const j of JURISDICCIONES_BD) expect(j.consulta_defecto).toEqual(congreso);
  });

  it("sin la elección de referencia cargada, no se ofrecen las cruzadas; sin valores, solo las que no los necesitan", () => {
    registrarCatalogoConPlantillas();
    const d = consultaDefectoDe(null)!;
    const sinRef = plantillasElectorales("es", { ...d, eleccion_referencia_cargada: false });
    expect(sinRef).toHaveLength(9);
    expect(sinRef.map((p) => p.build().root)).not.toContainEqual(expect.objectContaining({ kind: "leaf", condition: expect.objectContaining({ metric: expect.objectContaining({ kind: "flip_vs" }) }) }));
    const sinCoalicion = plantillasElectorales("es", { ...d, coaliciones: { bloqueDerecha: ["A", "B"] } });
    expect(sinCoalicion.map((p) => p.label)).toContain("Bloque derecha A+B (> 50 %)");
    expect(sinCoalicion).toHaveLength(11);
    expect(plantillasElectorales("es", null).map((p) => p.build().label)).toEqual([
      "Participación < 60 %",
      "Más de 6 escaños",
      "Gradiente censo",
      "Gradiente participación",
    ]);
  });

  it("la misma lista (misma identidad) para los mismos valores y el mismo idioma", () => {
    registrarCatalogoConPlantillas();
    const d = consultaDefectoDe(null);
    expect(plantillasElectorales("es", d)).toBe(plantillasElectorales("es", d));
    expect(plantillasElectorales("es", null)).toBe(plantillasElectorales("es", null));
  });

  it("el servidor pone a cada jurisdicción sus valores por defecto", () => {
    const fila = { id: "e", jurisdiccion_id: "ES-CD", fecha: "2023-07-23", tiers_rotulo: null, regla: null } as FilaPeriodo;
    const [j] = jurisdiccionesDePeriodos([fila], new Map(), CONSULTA_DEFECTO_BD);
    expect(j.consulta_defecto).toEqual(CONSULTA_DEFECTO_BD.get("ES-CD"));
    expect(jurisdiccionesDePeriodos([{ ...fila, jurisdiccion_id: null }])[0].consulta_defecto).toBeNull();
  });
});

describe("el lienzo no arranca sin las reglas de familia", () => {
  const catalogo = () =>
    new Response(
      JSON.stringify({
        dominios: {
          electoral: {
            periodos: JURISDICCIONES_BD.map((j) => (j.id === "ES-CD" ? { ...j, periodos: [periodoMinimo("generales-2019-11-10", "2019-11-10")] } : j)),
            vocabulario: vocabularioBd(),
            familias: FAMILIAS,
          },
        },
      }),
    );

  function Hijo() {
    // Lo que calcula el lienzo al montar: la familia de una variante histórica.
    return <p>{normalizeSigla("PSC-PSOE")}</p>;
  }
  const montar = () =>
    render(
      <Suspense fallback={<p>esperando</p>}>
        <EsperarCartografias>
          <Hijo />
        </EsperarCartografias>
      </Suspense>,
    );

  it("con las reglas ya registradas no espera ni pide nada", () => {
    const pedir = vi.fn();
    vi.stubGlobal("fetch", pedir);
    expect(REGISTRO.esperaDeArranque()).toBeNull();
    montar();
    expect(screen.getByText("PSOE")).toBeTruthy();
    expect(pedir).not.toHaveBeenCalled();
  });

  it("sin ellas, pide el catálogo, monta cuando llega (con las familias de siempre) y la consulta del catálogo no lo vuelve a pedir", async () => {
    olvidarReglasFamilia();
    let soltar: (r: Response) => void = () => {};
    const pedir = vi.fn(() => new Promise<Response>((r) => (soltar = r)));
    vi.stubGlobal("fetch", pedir);
    montar();
    expect(screen.getByText("esperando")).toBeTruthy();
    expect(screen.queryByText("PSCPSOE")).toBeNull();
    expect(pedir).toHaveBeenCalledTimes(1);
    expect(pedir).toHaveBeenCalledWith(URL_CATALOGO_ELECTORAL);
    const deLaConsulta = fetchCatalogoElectoral();
    await act(async () => {
      soltar(catalogo());
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(await screen.findByText("PSOE")).toBeTruthy();
    expect((await deLaConsulta).familias).toEqual(FAMILIAS);
    expect(pedir).toHaveBeenCalledTimes(1);
    // Y con el catálogo, las plantillas con los valores del Congreso.
    expect(plantillasElectorales("es", consultaDefectoDe(null))).toHaveLength(12);
  });

  it("si el catálogo falla, monta igual (sin reglas, cada sigla es su familia) y no vuelve a esperar", async () => {
    olvidarReglasFamilia();
    const pedir = vi.fn(() => Promise.resolve(new Response("{}", { status: 503 })));
    vi.stubGlobal("fetch", pedir);
    montar();
    expect(await screen.findByText("PSCPSOE")).toBeTruthy();
    expect(esperaDeArranqueElectoral()).toBeNull();
    // La consulta del catálogo recoge el fallo de la petición del arranque (y React Query reintenta).
    await expect(fetchCatalogoElectoral()).rejects.toBeTruthy();
    expect(pedir).toHaveBeenCalledTimes(1);
  });
});
