// @vitest-environment node
//
// EL ENLACE DE LAS ENTIDADES SIN POSICIÓN, contra la BD REAL, OPT-IN (`DATABASE_URL_DATOS_TEST=postgres://…`,
// como `datosBd.test.ts`; solo lee). Fase 4, D5.
//
// El enlace de una ficha al mapa sale de la posición de la entidad (`enlacesDeEntidad`, `lib/agentes/
// ficha.ts`; `fichaEnlace.test.ts` lo prueba con un mundo de mentira). Las que NO tienen posición en
// ninguna jerarquía (273.331 el 2026-11-30: mesas, asentamientos, el Mundo, las históricas…) se
// enlazan con el histórico o, si no lo tienen, con el par (nivel, código) del diccionario
// `indicadores.nivel_esquema`, como antes de D5. Para ellas el diccionario sigue mandando: un nivel
// nuevo que comparta el esquema de uno de ellos (un segundo nivel con `ine_mesa` dejaría sin enlace
// a 87.478 mesas) o uno con menos prioridad sobre un esquema que llevan les cambiaría el enlace.
//
// ANTES DE AÑADIR FILAS A `indicadores.nivel_esquema` (una migración de la ingesta), CORRE ESTE TEST
// con la migración aplicada en una copia de la BD: fija el enlace de hoy de una entidad real de cada
// clase sin posición. Si alguno cambia, la migración mueve enlaces de fichas.

import { describe, expect, it, vi } from "vitest";

const conBd = !!process.env.DATABASE_URL_DATOS_TEST;

vi.mock("@/lib/db", async (importOriginal) => {
  if (process.env.DATABASE_URL_DATOS_TEST) process.env.DATABASE_URL = process.env.DATABASE_URL_DATOS_TEST;
  return importOriginal();
});

import { enlacesDeEntidad } from "@/lib/agentes/ficha";

const HIST = { nivel: "pais", fuente: "openhistoricalmap" };

/** Una entidad real de cada clase sin posición, con su enlace del 2026-11-30. */
const CLASES: Array<{ que: string; id: number; mapa: Record<string, unknown> | null; conHistorico?: boolean }> = [
  { que: "una mesa electoral (ine_mesa)", id: 327727, mapa: { nivel: "mesa", codigo: "0400301002U" } },
  { que: "un asentamiento del INE", id: 415205, mapa: { nivel: "asentamiento", codigo: "ine_entidad_poblacion:04053011399" } },
  { que: "un asentamiento de OpenHistoricalMap/Wikidata", id: 1519014, mapa: { nivel: "asentamiento", codigo: "wikidata:Q13695" } },
  { que: "el Mundo (entidad fija)", id: 1516670, mapa: { nivel: "mundo", codigo: "WLD" } },
  { que: "una histórica con forma", id: 281645, mapa: { ...HIST, codigo: "id:281645", asOf: "1958-01-16" }, conHistorico: true },
  { que: "otra histórica con forma", id: 281651, mapa: { ...HIST, codigo: "id:281651", asOf: "1901-10-12" }, conHistorico: true },
  { que: "una histórica con ISO-3 de época", id: 282132, mapa: { ...HIST, codigo: "id:282132", asOf: "1944-03-31" }, conHistorico: true },
  { que: "una histórica sin forma", id: 1558415, mapa: null },
  { que: "una división de natural_earth sin fila en la jerarquía (esquema compartido)", id: 645751, mapa: null },
  { que: "una división de geoBoundaries sin fila en la jerarquía (esquema compartido)", id: 561029, mapa: null },
  { que: "una isla suelta con ISO-2 (Bouvet)", id: 281623, mapa: { nivel: "nacion", codigo: "id:281623" } },
  { que: "un municipio fusionado con código vigente (Cerdedo)", id: 568708, mapa: { nivel: "municipio", codigo: "id:568708" } },
  { que: "los territorios no asociados a ninguna autonomía", id: 283080, mapa: { nivel: "ccaa", codigo: "id:283080" } },
];

describe.skipIf(!conBd)("el enlace de cada clase de entidad sin posición (BD real)", () => {
  it.each(CLASES)("$que ($id)", async (c) => {
    const e = await enlacesDeEntidad(c.id);
    expect(e.mapa).toEqual(c.mapa);
    expect(e.mapaHist !== null).toBe(c.conHistorico === true);
  }, 60_000);

  // Kosova (sin posición, con histórico y con ISO-2 vigente): desde D5, el histórico antes que el
  // diccionario. La fecha es la de hoy porque su tramo en OHM sigue abierto (como otras 5 fichas).
  it("Kosova: el mapa histórico, en la fecha de hoy", async () => {
    const e = await enlacesDeEntidad(282954);
    expect(e.mapa).toEqual({ ...HIST, codigo: "id:282954", asOf: new Date().toISOString().slice(0, 10) });
  }, 60_000);
});
