/**
 * De dónde sale un dato electoral (fase 5, P6c): la fuente de los resultados de una elección sale de
 * `/api/datos` con `procedencia=1` (`medidas[].fuentes`), como la de un indicador, no de
 * `/api/procedencia?kind=electoral`. Una petición por elección; la ruta vieja solo para el índice (si el
 * catálogo dice que la elección tiene uno) y para las elecciones cuyo resultado tampoco va por la
 * general.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import { leerPeticion, urlDatos } from "@/lib/core/datos";
import type { FuenteDataset } from "@/lib/types";
import { registrarCatalogoElectoral, vaciarCatalogoElectoral, type PeriodoCatalogo } from "../catalogo";
import { consultaProcedenciaEleccion, peticionProcedenciaEleccion, procedenciaCampoElectoral } from "../procedencia";
import { CREDITOS_ELECTORALES } from "../creditos";
import { JURISDICCIONES_BD, periodoMinimo, vocabularioBd } from "./_catalogoElectoral";

const ID = "generales-2023-07-23";
const INTERIOR: FuenteDataset = {
  sourceId: "mir_infoelectoral_resultados",
  nombre: "InfoElectoral resultados electorales",
  proveedor: "Ministerio del Interior",
  urlOficial: "https://infoelectoral.interior.gob.es/",
  estado: "candidate",
  licencia: {
    texto: "RISP",
    atribucion: "Ministerio del Interior · InfoElectoral resultados electorales",
    requerida: true,
    flags: { redistribuible: true, derivable: true, comercial: true, copyleft: false, clasificacion: "manual" },
  },
};
const POLIWAVE = { ...INTERIOR, sourceId: "poliwave_sources_index", proveedor: "Poliwave", nombre: "Índice" };

/** Lo de la jurisdicción en la fila de la lista de elecciones (su país y su raíz), como lo sirve el catálogo. */
const ELECCION_ES = { jurisdiccion_id: "ES-CD", pais: "ES", pais_iso3: "ESP", pais_clave: "id:281531", sistema: "lista_pr", camara: "Congreso" };
const UBICACIONES = {
  ambito: { clave: "id:281531" },
  cartografia: { id: "ign_es", conFecha: false },
  niveles: [
    { clave: "1", nivelDato: "ccaa", esquema: "ine_ccaa" },
    { clave: "2", nivelDato: "provincia", esquema: "ine_provincia" },
  ],
  ubicaciones: [],
};

/** El catálogo registrado: el mismo que sirve `/api/catalogo` (de él sale la lista de elecciones, P11). */
let catalogo: unknown = null;

function registrar(p: Partial<PeriodoCatalogo>): void {
  const periodo: PeriodoCatalogo = {
    ...periodoMinimo(ID, "2023-07-23"),
    fuente: INTERIOR.sourceId,
    capacidades: { simulable: true, motivo: null },
    ...p,
  };
  const c = {
    periodos: JURISDICCIONES_BD.map((j) => (j.id === "ES-CD" ? { ...j, eleccion: ELECCION_ES, periodos: [periodo] } : j)),
    vocabulario: vocabularioBd(),
  };
  catalogo = c;
  registrarCatalogoElectoral(c);
}

let pedidas: string[];
let datos: unknown;

beforeEach(() => {
  pedidas = [];
  // La respuesta de `/api/datos` con `procedencia=1`: la fuente va en `medidas[].fuentes`, con la
  // atribución de la serie (la que ahora declara el proveedor electoral).
  datos = { v: 1, periodos: [], ubicaciones: [], series: [], medidas: [{ fuentes: [INTERIOR] }], filas: { s: [], p: [], v: [] } };
  vi.stubGlobal("fetch", async (url: string) => {
    pedidas.push(url);
    if (url.startsWith("/api/catalogo")) return catalogo ? new Response(JSON.stringify({ dominios: { electoral: catalogo } })) : new Response("{}", { status: 503 });
    // La jerarquía del arranque trae la raíz con sus niveles (`ambitosPropios`): no hace falta pedirla aparte.
    if (url.startsWith("/api/ubicaciones?nivel=0")) {
      return new Response(JSON.stringify({ ambito: null, niveles: [], ubicaciones: [], ambitosPropios: [{ clave: "id:281531", respuestas: { ambito: UBICACIONES, porNivel: {} } }] }));
    }
    if (url.startsWith("/api/ubicaciones")) return new Response(JSON.stringify(UBICACIONES));
    if (url.startsWith("/api/datos")) return datos === null ? new Response("{}", { status: 503 }) : new Response(JSON.stringify(datos));
    if (url.includes("kind=electoral")) return new Response(JSON.stringify({ fuente: { ...INTERIOR, nombre: "vieja" }, indice: POLIWAVE }));
    return new Response("{}", { status: 404 });
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vaciarCatalogoElectoral();
  catalogo = null;
});

const pedir = (id = ID) => new QueryClient({ defaultOptions: { queries: { retry: false } } }).fetchQuery(consultaProcedenciaEleccion(id));
const deDatos = () => pedidas.filter((u) => u.startsWith("/api/datos"));
const viejas = () => pedidas.filter((u) => u.includes("kind=electoral"));

describe("la procedencia de una elección, por /api/datos", () => {
  it("la fuente sale de la respuesta general (una petición), sin la ruta vieja", async () => {
    registrar({});
    expect(await pedir()).toEqual({ fuente: INTERIOR });
    expect(deDatos()).toHaveLength(1);
    expect(viejas()).toEqual([]);
    // La raíz sale de la jerarquía del arranque (la que la app ya pide), sin pedirla aparte.
    expect(pedidas.filter((u) => u.startsWith("/api/ubicaciones?ambito"))).toEqual([]);
    // Lo que se pide: los votos de su jurisdicción, en su fecha, en el primer nivel de la raíz, con procedencia.
    const p = leerPeticion(new URL(deDatos()[0]!, "http://x").searchParams);
    expect(p.ok && p.peticion).toMatchObject({
      medidas: [{ indicador: "votos", dimensiones: { jurisdiccion: "ES-CD" } }],
      ambito: "id:281531", cartografia: "ign_es", nivel: "ccaa", completar: true, procedencia: true,
    });
  });

  it("el índice, solo si el catálogo dice que la elección tiene uno, de la ruta vieja", async () => {
    registrar({ fuente_indice: POLIWAVE.sourceId });
    expect(await pedir()).toEqual({ fuente: INTERIOR, indice: POLIWAVE });
    expect(deDatos()).toHaveLength(1);
    expect(viejas()).toHaveLength(1);
  });

  it("sin fuente declarada, nada que acreditar y nada que pedir", async () => {
    registrar({ fuente: null });
    expect(await pedir()).toEqual({ fuente: null });
    expect(deDatos()).toEqual([]);
    expect(viejas()).toEqual([]);
  });

  it("por la ruta vieja si el resultado tampoco va por la general, si falla o si no nombra la fuente, o sin catálogo", async () => {
    const vieja = { fuente: { ...INTERIOR, nombre: "vieja" }, indice: POLIWAVE };
    registrar({ capacidades: { simulable: false, motivo: "no_reproduce" } });
    expect(await pedir()).toEqual(vieja);
    expect(deDatos()).toEqual([]);
    registrar({});
    datos = null;
    expect(await pedir()).toEqual(vieja);
    datos = { v: 1, periodos: [], ubicaciones: [], series: [], medidas: [{ fuentes: [] }], filas: { s: [], p: [], v: [] } };
    expect(await pedir()).toEqual(vieja);
    vaciarCatalogoElectoral();
    catalogo = null;
    pedidas = [];
    expect(await pedir()).toEqual(vieja);
    expect(deDatos()).toEqual([]);
  });

  it("los créditos y la ficha de linaje comparten la consulta (la misma clave)", () => {
    expect(CREDITOS_ELECTORALES.consulta({ eleccionId: ID })?.queryKey).toEqual(consultaProcedenciaEleccion(ID).queryKey);
    expect(CREDITOS_ELECTORALES.procedenciaCampo({ fuente: INTERIOR })).toEqual(procedenciaCampoElectoral({ fuente: INTERIOR }));
    expect(procedenciaCampoElectoral(undefined).fuente).toBeNull();
  });

  it("la petición es una URL válida del contrato", () => {
    const p = peticionProcedenciaEleccion({ jurisdiccion: null, fecha: "1996-03-03", raiz: "id:1", cartografia: "c", nivel: "n" })!;
    expect(p.medidas).toEqual([{ indicador: "votos" }]);
    const l = leerPeticion(new URL(urlDatos(p), "http://x").searchParams);
    expect(l.ok).toBe(true);
    expect(peticionProcedenciaEleccion({ jurisdiccion: null, fecha: "no", raiz: "id:1", cartografia: "c", nivel: "n" })).toBeNull();
  });
});
