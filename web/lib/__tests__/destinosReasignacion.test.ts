// De qué ubicación se listan los destinos de una reasignación (fase 3, C12a, NIV-27): una sola regla
// para cualquier nivel, sin un conjunto de niveles «con lista» por su nombre (`NIVELES_CON_LISTA`).
import { describe, expect, it } from "vitest";
import { MAX_DESTINOS, ambitoDeDestinos } from "@/lib/query/useReasignacion";

const ESPANA = { nivel: "pais", codigo: "id:281531" };
const BURGOS = { nivel: "provincia", codigo: "id:283101" };

describe("ambitoDeDestinos", () => {
  it("un nivel a la altura de los países o por encima (países, subregiones): los del mundo", () => {
    expect(ambitoDeDestinos({ enElMundo: true, delPadre: null, enElPais: undefined, abuelo: null })).toBeNull();
  });

  it("uno por debajo: los del país entero si caben (las 52 provincias para un municipio: Treviño a Álava)", () => {
    expect(ambitoDeDestinos({ enElMundo: false, delPadre: ESPANA, enElPais: 52, abuelo: BURGOS })).toBe(ESPANA);
    expect(ambitoDeDestinos({ enElMundo: false, delPadre: ESPANA, enElPais: MAX_DESTINOS, abuelo: BURGOS })).toBe(ESPANA);
  });

  it("si no caben en un desplegable, los de la unidad de encima del padre (los municipios de la provincia para una sección)", () => {
    expect(ambitoDeDestinos({ enElMundo: false, delPadre: ESPANA, enElPais: 8132, abuelo: BURGOS })).toBe(BURGOS);
    expect(ambitoDeDestinos({ enElMundo: false, delPadre: ESPANA, enElPais: MAX_DESTINOS + 1, abuelo: BURGOS })).toBe(BURGOS);
  });

  it("mientras no se sabe (sin país, sin su recuento o sin abuelo), nada", () => {
    expect(ambitoDeDestinos({ enElMundo: false, delPadre: null, enElPais: 52, abuelo: BURGOS })).toBeUndefined();
    expect(ambitoDeDestinos({ enElMundo: false, delPadre: ESPANA, enElPais: undefined, abuelo: BURGOS })).toBeUndefined();
    expect(ambitoDeDestinos({ enElMundo: false, delPadre: ESPANA, enElPais: 8132, abuelo: null })).toBeUndefined();
  });
});
