// Qué pide una petición de `/api/geom` (`lib/core/peticionGeom.ts`): desde la fase 3, C14a, solo la
// forma general; lo que es de la vieja (un nivel por su nombre) o no pide nada es un 400 que lo dice.

import { describe, expect, it } from "vitest";
import { esPeticionGeneral } from "@/lib/core/peticionGeom";

type Params = Record<string, string>;
const VIEJA = "vieja";
const NADA = "nada";

const CASOS: [string, Params, true | typeof VIEJA | typeof NADA][] = [
  // La forma vieja: el nivel por su nombre, con el ámbito por parámetro, par o clave, o con cartografía.
  ["nivel por nombre", { nivel: "provincia" }, VIEJA],
  ["nivel por nombre y parámetro por nivel", { nivel: "municipio", provincia: "28" }, VIEJA],
  ["nivel por nombre y par", { nivel: "municipio", ambitoNivel: "provincia", ambitoCodigo: "28" }, VIEJA],
  ["nivel por nombre y clave (S6)", { nivel: "municipio", ambito: "id:283130" }, VIEJA],
  ["adm por nombre y clave (S6)", { nivel: "adm2", ambito: "id:564274" }, VIEJA],
  ["país viejo con fuente", { nivel: "pais", fuente: "natural_earth" }, VIEJA],
  ["país histórico viejo", { nivel: "pais", fuente: "openhistoricalmap", asOf: "1900" }, VIEJA],
  ["circunscripciones viejas", { nivel: "circunscripcion", eleccion: "x", tier: "1" }, VIEJA],
  ["cartografía y nivel por nombre", { cartografia: "geoboundaries_cgaz", nivel: "adm2" }, VIEJA],
  ["cartografía, ámbito y nivel por nombre", { cartografia: "ign_es", ambito: "id:283130", nivel: "municipio" }, VIEJA],
  ["cartografía y país por nombre", { cartografia: "openhistoricalmap", nivel: "pais", asOf: "1900" }, VIEJA],
  // Nada que pedir: ni ámbito, ni cartografía, ni nivel.
  ["sin nada", {}, NADA],
  ["solo el ámbito de la forma vieja", { provincia: "28" }, NADA],
  ["solo el par", { ambitoNivel: "provincia", ambitoCodigo: "28" }, NADA],
  ["solo bbox", { bbox: "-3.8,40.35,-3.6,40.5" }, NADA],
  ["solo padre", { padre: "id:283130" }, NADA],
  ["solo la versión de la caché", { gv: "1" }, NADA],
  ["solo las sueltas (`fuera`, C11b)", { fuera: "1" }, NADA],
  // Un nivel entero sin ámbito ni cartografía: la profundidad en el mundo, en la cartografía de
  // defecto (los países con `nivel=0`, fase 3, C3). La general decide si cabe.
  ["profundidad sola", { nivel: "1" }, true],
  ["países del mundo", { nivel: "0" }, true],
  ["profundidad y bbox", { nivel: "4", bbox: "-3.8,40.35,-3.6,40.5" }, true],
  // La general: ámbito con el nivel ausente o entero, o cualquier cartografía.
  ["ámbito solo", { ambito: "id:281531" }, true],
  ["ámbito y profundidad", { ambito: "id:281531", nivel: "1" }, true],
  ["ámbito y profundidad negativa", { ambito: "un_m49:001", nivel: "-1" }, true],
  ["ámbito, profundidad 0", { ambito: "un_m49:001", nivel: "0" }, true],
  ["ámbito, profundidad y padre", { ambito: "id:281531", nivel: "4", padre: "ine_provincia:28" }, true],
  ["ámbito, profundidad y bbox", { ambito: "id:281531", nivel: "4", bbox: "-3.8,40.35,-3.6,40.5" }, true],
  // Las sueltas (`fuera`, fase 3, C11b): un parámetro más del camino general.
  ["ámbito, profundidad y las sueltas", { ambito: "iso_3166_1_alpha3:FRA", nivel: "5", fuera: "1" }, true],
  ["cartografía sola", { cartografia: "geoboundaries_cgaz" }, true],
  ["cartografía y profundidad", { cartografia: "geoboundaries_cgaz", nivel: "0" }, true],
  ["cartografía con fecha", { cartografia: "openhistoricalmap", asOf: "1900" }, true],
  ["cartografía, ámbito y profundidad", { cartografia: "geoboundaries_cgaz", ambito: "iso_3166_1_alpha3:FRA", nivel: "2" }, true],
  // Un nivel que no es ni entero ni nombre va por la general y allí es un 400 de validación.
  ["cartografía y nivel mal formado", { cartografia: "ign_es", nivel: "1.5" }, true],
  ["cartografía y nivel vacío", { cartografia: "ign_es", nivel: "" }, true],
  ["ámbito y nivel decimal", { ambito: "id:281531", nivel: "1.5" }, true],
  ["ámbito y nivel en mayúsculas", { ambito: "id:281531", nivel: "Provincia" }, true],
  ["nivel con signo raro", { nivel: "+1" }, true],
];

describe("esPeticionGeneral", () => {
  it.each(CASOS)("%s", (_caso, params, esperado) => {
    const r = esPeticionGeneral(params);
    if (esperado === VIEJA) {
      expect(r).toEqual({ error: expect.stringMatching(/profundidad.*no por nombre.*forma vieja/) });
    } else if (esperado === NADA) {
      expect(r).toEqual({ error: expect.stringMatching(/^nada que pedir/) });
    } else {
      expect(r).toBe(true);
    }
  });

  it("el 400 dice el nivel que llegó", () => {
    expect(esPeticionGeneral({ cartografia: "ign_es", nivel: "provincia" })).toEqual({
      error: expect.stringContaining("(provincia)"),
    });
  });

  it("solo miran `cartografia`, `ambito` y `nivel`: el resto de parámetros no cambia lo que se pide", () => {
    for (const [, params, esperado] of CASOS) {
      if (esperado === NADA) continue;
      const conMas = { ...params, lang: "en", asOf: "2020", tier: "1", eleccion: "x", fuente: "f", simplify: "0" };
      const r = esPeticionGeneral(conMas);
      expect(r === true ? true : VIEJA).toBe(esperado);
    }
  });
});
