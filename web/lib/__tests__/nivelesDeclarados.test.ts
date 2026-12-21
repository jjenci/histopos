// Los niveles del dato sin nombres crudos ni casos a medida en el cliente (generalización, fase 4, D14):
// la raíz como una sola unidad sale de lo que declara la BD (`unidadDeLaRaiz`), el nombre de un nivel
// de un solo sitio (`nombreDeNivel`) y una fuente no se ofrece donde no publica (`ofrecidasEnElMapa`).
import { describe, expect, it } from "vitest";
import "@/lib/i18n/en/registro";
import { unidadDeLaRaiz, type NivelDeclarado } from "@/lib/territorios/escaleraDato";
import { listaDeNiveles, nombreDeNivel } from "@/lib/core/nombreNivel";
import { ofrecidasEnElMapa, type DatasetFuente } from "@/lib/core/fuentes";
import { buildHierarchy, jerarquiaDeUbicaciones } from "@/lib/core/hierarchy";
import { nivelDelCatalogo, nivelDelDato } from "@/lib/query/useIndicadorData";
import { dondeDeLaVista } from "@/lib/query/datosVista";
import type { RespuestaUbicaciones } from "@/lib/territorios/ubicaciones";

// Los niveles del dato de la BD de hoy que importan aquí (`indicadores.nivel_esquema`).
const NIVELES = new Map<string, NivelDeclarado>([
  ["nacion", { esquema: "iso_3166_1_alpha2", aliasDe: null, prioridad: 10 }],
  ["pais", { esquema: "iso_3166_1_alpha3", aliasDe: null, prioridad: 70 }],
  ["nacional", { esquema: "iso_3166_1_alpha2", aliasDe: "pais", prioridad: 90 }],
  ["otro_alias", { esquema: "otro", aliasDe: "pais", prioridad: 95 }],
]);

describe("unidadDeLaRaiz: la raíz como una sola unidad, de lo declarado", () => {
  it("la vista se nombra por el propio que no es otro nombre de nada; el dato, por el alias del mismo esquema", () => {
    expect(unidadDeLaRaiz(["nacional", "nacion"], NIVELES)).toEqual({ nivel: "nacion", nivelDato: "nacional" });
  });
  it("un alias de otro esquema no es el dato de la raíz; sin alias, el mismo nivel", () => {
    expect(unidadDeLaRaiz(["nacion", "otro_alias"], NIVELES)).toEqual({ nivel: "nacion", nivelDato: "nacion" });
  });
  it("solo un alias: la vista y el dato con él; sin propios declarados, ninguna", () => {
    expect(unidadDeLaRaiz(["nacional"], NIVELES)).toEqual({ nivel: "nacional", nivelDato: "nacional" });
    expect(unidadDeLaRaiz([], NIVELES)).toBeNull();
    expect(unidadDeLaRaiz(["no_declarado"], NIVELES)).toBeNull();
  });
});

// Un mundo con un país con escalera propia, como lo sirve `/api/ubicaciones` (con `propios=1`).
const AMBITO = { clave: "id:7", nombre: "Utopía", codigo: "UTO", esquema: "iso3", clase: "pais", profundidad: 0, bbox: null };
const nivel = (clave: string, etiqueta: string | null, nivelDato: string | null) => ({
  clave, etiqueta, etiquetaPlural: etiqueta && `${etiqueta}s`, nUnidades: 1, conFrontera: true, areaKm2: null, zoomMin: null, nivelDato,
});
const RAIZ: RespuestaUbicaciones = {
  ambito: AMBITO, cartografia: { id: "propia", conFecha: false }, niveles: [nivel("1", "Comarca", "comarca")], ubicaciones: [],
} as unknown as RespuestaUbicaciones;
const mundo = (unidad: { nivel?: string; nivelDato?: string }): RespuestaUbicaciones =>
  ({
    ambito: null,
    cartografia: { id: "carto", conFecha: false },
    niveles: [nivel("-1", "Zona", null), nivel("0", "Estado", "estado")],
    ubicaciones: [{ clave: "id:7", padre: "id:1" }],
    ambitosPropios: [{ clave: "id:7", cartografia: "propia", ...unidad, respuestas: { ambito: RAIZ, porNivel: {} } }],
  }) as unknown as RespuestaUbicaciones;

describe("la raíz como una sola unidad en el cliente", () => {
  const conUnidad = mundo({ nivel: "vista_raiz", nivelDato: "dato_raiz" });
  const h = buildHierarchy(jerarquiaDeUbicaciones({ mundo: conUnidad, raiz: RAIZ }));

  it("la jerarquía la toma del mundo: la clave de la vista, el nivel del dato y el nombre del nivel de los países", () => {
    expect(h.raiz).toMatchObject({ codigo: "id:7", nivelComoUnidad: "vista_raiz", nivelDato: "dato_raiz", etiqueta: "Estado", etiquetaPlural: "Estados" });
  });

  it("se PIDE con su nivel del dato y por entidad; el catálogo la nombra aún con la clave de la vista", () => {
    expect(nivelDelDato("vista_raiz", h)).toEqual({ nivel: "dato_raiz", porEntidad: true });
    expect(nivelDelCatalogo("vista_raiz", h)).toBe("vista_raiz");
    expect(nivelDelCatalogo("comarca", h)).toBe("comarca");
  });

  it("su nivel del dato se pide en su ámbito y su cartografía", () => {
    expect(dondeDeLaVista("dato_raiz", conUnidad, null)).toEqual({ ambito: "id:7", cartografia: "propia", nivel: "dato_raiz" });
  });

  it("sin declaración, la raíz no tiene esa vista (ningún nombre inventado)", () => {
    const sin = buildHierarchy(jerarquiaDeUbicaciones({ mundo: mundo({}), raiz: RAIZ }));
    expect(sin.raiz?.nivelComoUnidad).toBeUndefined();
    expect(sin.raiz?.nivelDato).toBeUndefined();
  });

  it("su nombre, por la clave de la vista o por su nivel del dato", () => {
    expect(nombreDeNivel("vista_raiz", { hierarchy: h })).toBe("Estado");
    expect(nombreDeNivel("dato_raiz", { hierarchy: h, numero: "plur" })).toBe("Estados");
  });
});

describe("nombreDeNivel: nunca el código crudo", () => {
  it("la curada, la servida, el mundo o el catálogo traducido; si nadie lo nombra, null (no se inventa)", () => {
    expect(nombreDeNivel("x", { curada: "Provincia" })).toBe("Provincia");
    expect(nombreDeNivel("mundo")).toBe("Mundo");
    expect(nombreDeNivel("mundo", { locale: "en" })).toBe("World");
    expect(nombreDeNivel("asentamiento")).toBeNull();
    expect(nombreDeNivel("asentamiento", { locale: "en" })).toBeNull();
  });
  it("una lista de niveles calla los que nadie nombra", () => {
    expect(listaDeNiveles(["mundo", "asentamiento"])).toBe("Mundo");
    expect(listaDeNiveles(["asentamiento"])).toBe("");
  });
});

describe("ofrecidasEnElMapa: una fuente no se ofrece donde no publica", () => {
  const ds = (codigo: string, niveles: string[]): DatasetFuente => ({
    codigo, nombre: codigo, niveles, ediciones: [{ sourceId: `${codigo}_1` } as DatasetFuente["ediciones"][number]],
  });
  const TODAS = [ds("estadistica", ["pais", "provincia"]), ds("puntos", ["puntual"]), ds("sin_niveles", [])];
  const TERRITORIALES = ["pais", "provincia"];

  it("fuera la que solo publica en niveles que no son territoriales", () => {
    expect(ofrecidasEnElMapa(TODAS, TERRITORIALES).map((d) => d.codigo)).toEqual(["estadistica", "sin_niveles"]);
  });
  it("la ya elegida se queda (por su dataset o por su edición fijada)", () => {
    expect(ofrecidasEnElMapa(TODAS, TERRITORIALES, { dataset: "puntos" }).map((d) => d.codigo)).toContain("puntos");
    expect(ofrecidasEnElMapa(TODAS, TERRITORIALES, { sourceId: "puntos_1" }).map((d) => d.codigo)).toContain("puntos");
  });
  it("sin la lista del catálogo, todas, como antes", () => {
    expect(ofrecidasEnElMapa(TODAS, null)).toHaveLength(3);
    expect(ofrecidasEnElMapa(TODAS, [])).toHaveLength(3);
  });
});
