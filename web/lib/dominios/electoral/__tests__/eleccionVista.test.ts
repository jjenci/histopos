/**
 * La elección que se ve, derivada del tiempo y del catálogo, y la elección por defecto por regla
 * (fase 5, P8a1). La red grande es la prueba diferencial del tiempo (`lib/__tests__/tiempoDiferencial.test.ts`,
 * que comprueba en cada paso de sus secuencias que la derivada es la guardada); aquí, las reglas una a
 * una y lo que pasa ANTES de tener el catálogo.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createStore } from "zustand";
import { TIEMPO_ULTIMO, tiempoDeAnio } from "@/lib/core/tiempo";
import { createTiempoSlice } from "@/lib/store/tiempoSlice";
import { eleccionPorDefecto } from "@/lib/store/tiempo";
import type { AppState } from "@/lib/store/types";
import type { Eleccion } from "@/lib/types";
import { paramsAVista, vistaAParams, type EstadoVista } from "@/lib/vista/urlVista";
import { DATO_INICIAL } from "@/lib/core/datoActivo";
import entorno from "@/lib/__tests__/fixtures/tiempoHoy/entorno.json";
import { registrarCatalogoElectoral, vaciarCatalogoElectoral, type JurisdiccionCatalogo, type PeriodoCatalogo } from "../catalogo";
import { ELECCION_GUARDADA_SI_DISCREPA } from "../conservar";
import {
  eleccionDelTiempo,
  eleccionPorDefectoDe,
  eleccionPorDefectoRegistrada,
  eleccionVistaDe,
} from "../eleccionVista";
import { instalarPorDefectoDePruebas, soloElCatalogo } from "@/lib/__tests__/_eleccionPorDefecto";

const REALES = entorno.elecciones as unknown as Eleccion[];
const HOY = "generales-2023-07-23";

/** Un catálogo con las elecciones dadas, agrupadas por jurisdicción (de la más reciente a la más antigua). */
function catalogoDe(elecciones: readonly Pick<Eleccion, "id" | "fecha" | "jurisdiccion_id">[]) {
  const por = new Map<string, PeriodoCatalogo[]>();
  for (const e of [...elecciones].sort((a, b) => (a.fecha < b.fecha ? 1 : -1))) {
    const j = e.jurisdiccion_id ?? "ES-CD";
    por.set(j, [...(por.get(j) ?? []), { id: e.id, fecha: e.fecha } as PeriodoCatalogo]);
  }
  const periodos = [...por].map(([id, ps]) => ({ id, periodos: ps }) as unknown as JurisdiccionCatalogo);
  return { periodos, vocabulario: {} };
}

/** Las de hoy y, para que la regla no dependa del orden ni de otras cámaras, unas más recientes de fuera. */
const CON_OTRAS = [
  ...REALES,
  { id: "senado-2025-01-01", fecha: "2025-01-01", jurisdiccion_id: "ES-SE" },
  { id: "de-bundestag-2025-02-23", fecha: "2025-02-23", jurisdiccion_id: "DE-BT" },
];

const PERIODOS_CD = REALES.map((e) => ({ id: e.id, fecha: e.fecha }));
const tiempoSlice = () => createStore<AppState>()((...a) => ({ ...createTiempoSlice(...a) }) as AppState);

describe("la elección por defecto, por regla", () => {
  afterEach(() => {
    vaciarCatalogoElectoral();
    instalarPorDefectoDePruebas();
  });

  it("es la última de la jurisdicción por defecto: hoy, las generales de 2023", () => {
    expect(eleccionPorDefectoDe(PERIODOS_CD)).toBe(HOY);
    expect(eleccionPorDefectoDe([...PERIODOS_CD].reverse())).toBe(HOY);
    expect(eleccionPorDefectoDe([])).toBeNull();
    registrarCatalogoElectoral(catalogoDe(CON_OTRAS));
    expect(eleccionPorDefectoRegistrada()).toBe(HOY);
    expect(eleccionPorDefecto()).toBe(HOY);
  });

  it("sin catálogo no se sabe (desde P11 la lista de elecciones también sale del catálogo)", () => {
    vaciarCatalogoElectoral();
    soloElCatalogo();
    expect(eleccionPorDefectoRegistrada()).toBeNull();
    expect(eleccionPorDefecto()).toBe("");
  });

  it("una nueva del Congreso cargada pasa a ser la por defecto (sin tocar el código)", () => {
    registrarCatalogoElectoral(catalogoDe([...REALES, { id: "generales-2027-06-01", fecha: "2027-06-01", jurisdiccion_id: "ES-CD" }]));
    expect(eleccionPorDefecto()).toBe("generales-2027-06-01");
  });
});

describe("antes de tener el catálogo", () => {
  beforeEach(() => {
    vaciarCatalogoElectoral();
    soloElCatalogo();
  });
  afterEach(() => {
    vaciarCatalogoElectoral();
    instalarPorDefectoDePruebas();
  });

  const estado = (eleccionId: string): EstadoVista => ({
    eleccionId, nivel: "provincia", lens: { kind: "ganador" }, dato: DATO_INICIAL, autocompletar: true,
    drillPath: [], expandidas: [], colapsadas: [], modoLibre: false, fuenteFronteras: null, asOf: null,
    representacion: "areas", fronterasVisibles: true, comparacion: null, selectedCodigo: null,
  });

  it("el store nace con la caché sin resolver y la rellena al llegar el catálogo", () => {
    const st = tiempoSlice();
    expect(st.getState().eleccionId).toBe("");
    expect(eleccionVistaDe(st.getState())).toBe("");
    registrarCatalogoElectoral(catalogoDe(REALES));
    expect(st.getState().eleccionId).toBe(HOY);
    expect(eleccionVistaDe(st.getState())).toBe(HOY);
  });

  it("si el catálogo falla, sigue sin resolver: la lista de elecciones sale del catálogo (P11; lo de antes cuando fallaban las dos rutas)", () => {
    const st = tiempoSlice();
    expect(st.getState().eleccionId).toBe("");
    expect(eleccionVistaDe(st.getState())).toBe("");
  });

  it("una elección fijada antes (un enlace con `el=`) no la pisa la por defecto", () => {
    const st = tiempoSlice();
    // Lo que hace aplicar un enlace (`aplicarWorkspace` → `tiempoDeVista`).
    st.setState({ eleccionId: "generales-2015-12-20" });
    expect(st.getState().eleccionId).toBe("generales-2015-12-20");
    registrarCatalogoElectoral(catalogoDe(REALES));
    expect(st.getState().eleccionId).toBe("generales-2015-12-20");
  });

  it("la URL: sin `el=` se lee sin resolver y no escribe nada; con el catálogo, igual que con el literal de antes", () => {
    expect(paramsAVista(new URLSearchParams("n=ccaa")).vista.eleccionId).toBe("");
    expect(vistaAParams(estado("")).has("el")).toBe(false);
    registrarCatalogoElectoral(catalogoDe(REALES));
    expect(paramsAVista(new URLSearchParams("n=ccaa")).vista.eleccionId).toBe(HOY);
    expect(paramsAVista(new URLSearchParams("el=generales-2019-04-28")).vista.eleccionId).toBe("generales-2019-04-28");
    expect(vistaAParams(estado(HOY)).has("el")).toBe(false);
    expect(vistaAParams(estado("generales-2019-04-28")).get("el")).toBe("generales-2019-04-28");
  });

  it("un store nacido con el catálogo ya registrado no escucha: nace resuelto", () => {
    registrarCatalogoElectoral(catalogoDe(REALES));
    expect(tiempoSlice().getState().eleccionId).toBe(HOY);
  });
});

describe("la elección que dice el tiempo", () => {
  const t = tiempoDeAnio;
  it("sin año, la guardada (el cursor lo deriva ella)", () => {
    expect(eleccionDelTiempo(PERIODOS_CD, "generales-2008-03-09", TIEMPO_ULTIMO, HOY)).toEqual({ id: "generales-2008-03-09", por: "sinAnio" });
  });
  it("con año, la vigente: 2021 es la legislatura de noviembre de 2019", () => {
    expect(eleccionDelTiempo(PERIODOS_CD, "generales-2019-11-10", t(2021), HOY)).toEqual({ id: "generales-2019-11-10", por: "tiempo" });
    expect(eleccionDelTiempo(PERIODOS_CD, "generales-2023-07-23", t(2023), HOY)).toEqual({ id: "generales-2023-07-23", por: "tiempo" });
  });
  it("dos el mismo año: la guardada desempata (abril de 2019 en 2019)", () => {
    expect(eleccionDelTiempo(PERIODOS_CD, "generales-2019-04-28", t(2019), HOY)).toEqual({ id: "generales-2019-04-28", por: "mismoAnio" });
  });
  it("el tiempo dice otra: la del año, o ninguna antes de la primera", () => {
    expect(eleccionDelTiempo(PERIODOS_CD, HOY, t(2010), HOY)).toEqual({ id: "generales-2008-03-09", por: "discrepa" });
    expect(eleccionDelTiempo(PERIODOS_CD, HOY, t(1990), HOY)).toEqual({ id: null, por: "discrepa" });
  });
  it("sin resolver, la por defecto; fuera del catálogo, la guardada", () => {
    expect(eleccionDelTiempo(PERIODOS_CD, "", t(2010), HOY)).toEqual({ id: HOY, por: "defecto" });
    expect(eleccionDelTiempo(PERIODOS_CD, "no-existe-2000", t(2010), HOY)).toEqual({ id: "no-existe-2000", por: "sinCatalogo" });
    expect(eleccionDelTiempo(null, HOY, t(2010), HOY)).toEqual({ id: HOY, por: "sinCatalogo" });
  });
});

describe("la elección que se ve", () => {
  beforeEach(() => registrarCatalogoElectoral(catalogoDe(CON_OTRAS)));
  afterEach(() => vaciarCatalogoElectoral());
  const s = (eleccionId: string, anio: number | null) => ({ eleccionId, tiempo: anio === null ? TIEMPO_ULTIMO : tiempoDeAnio(anio) });

  it("hoy se ve la guardada aunque el tiempo diga otra (lo de hoy, hasta la decisión 15)", () => {
    expect(ELECCION_GUARDADA_SI_DISCREPA).toBe(true);
    expect(eleccionVistaDe(s(HOY, 2010))).toBe(HOY);
    expect(eleccionVistaDe(s(HOY, 2010), false)).toBe("generales-2008-03-09");
  });
  it("la jurisdicción es la de la guardada: otra cámara o una de fuera no salta al Congreso", () => {
    expect(eleccionVistaDe(s("senado-2025-01-01", 2025), false)).toBe("senado-2025-01-01");
    expect(eleccionVistaDe(s("de-bundestag-2025-02-23", 2026), false)).toBe("de-bundestag-2025-02-23");
  });
  it("sin el slice del tiempo (un estado a medias), la guardada; sin resolver, la por defecto", () => {
    expect(eleccionVistaDe({ eleccionId: "generales-2016-06-26" })).toBe("generales-2016-06-26");
    expect(eleccionVistaDe({ eleccionId: "" })).toBe(HOY);
  });
});
