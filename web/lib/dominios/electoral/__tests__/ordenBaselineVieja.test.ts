// EL ORDEN ENTRE PARTIDOS EMPATADOS A ESCAÑOS que daba `/api/simulador-baseline` (fase 5, P11): la ruta se
// borró y su orden (el de un GROUP BY sin ordenar de la BD) no se puede rehacer desde `/api/datos`. Para que
// la decisión 27 del dueño (qué orden enseñan Reparto y Pactos entre empatados) siga siendo decidible, el
// «antes» queda congelado en `fixtures/simulacion/orden-baseline-vieja.tsv` (grabado de producción antes de
// borrarla) y este test fija cómo se lee: la primera aparición de cada sigla recorriendo las
// circunscripciones en su orden y, en cada una, sus partidos en el orden de `votos_por_partido`; la lista,
// ordenada de forma estable por escaños, es la de antes. Los dos casos que P7b vio cambiar sin escenario
// salen como salían.

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const FIXTURE = path.join(__dirname, "fixtures", "simulacion", "orden-baseline-vieja.tsv");

interface Fila {
  eleccion: string;
  clave: string;
  siglas: string[];
}

function leer(): Fila[] {
  return readFileSync(FIXTURE, "utf8")
    .split("\n")
    .filter((l) => l && !l.startsWith("#") && !l.startsWith("eleccion\t"))
    .map((l) => {
      const [eleccion, clave, , siglas] = l.split("\t");
      return { eleccion: eleccion!, clave: clave!, siglas: siglas ? siglas.split("|") : [] };
    });
}

/** El orden de antes de las siglas de una elección: su primera aparición por circunscripción. */
function ordenViejo(filas: readonly Fila[], eleccion: string): string[] {
  const out: string[] = [];
  const vistas = new Set<string>();
  for (const f of filas) {
    if (f.eleccion !== eleccion || f.clave === "*") continue;
    for (const s of f.siglas) {
      if (!vistas.has(s)) {
        vistas.add(s);
        out.push(s);
      }
    }
  }
  return out;
}

/** Antes de `b` en el orden viejo de la elección. */
const antes = (filas: readonly Fila[], eleccion: string, a: string, b: string) => {
  const o = ordenViejo(filas, eleccion);
  expect(o.indexOf(a), a).toBeGreaterThanOrEqual(0);
  expect(o.indexOf(b), b).toBeGreaterThanOrEqual(0);
  return o.indexOf(a) < o.indexOf(b);
};

describe("el orden de antes de /api/simulador-baseline, congelado (decisión 27)", () => {
  const filas = leer();

  it("están las 10 generales, cada una con sus 52 circunscripciones y su lista de partidos", () => {
    const porEleccion = new Map<string, Fila[]>();
    for (const f of filas) porEleccion.set(f.eleccion, [...(porEleccion.get(f.eleccion) ?? []), f]);
    expect(porEleccion.size).toBe(10);
    for (const [e, fs] of porEleccion) {
      expect(fs.filter((f) => f.clave === "*"), e).toHaveLength(1);
      expect(new Set(fs.filter((f) => f.clave !== "*").map((f) => f.clave)).size, e).toBe(52);
      for (const f of fs) expect(f.siglas.length, `${e} ${f.clave}`).toBeGreaterThan(0);
    }
  });

  it("los dos empates que P7b vio cambiar sin escenario: JUNTS antes que ERC (2023, 7 y 7) y ERC antes que IC-V (2000, 1 y 1)", () => {
    expect(antes(filas, "generales-2023-07-23", "JUNTS", "ERC")).toBe(true);
    expect(antes(filas, "generales-2000-03-12", "ERC", "IC-V")).toBe(true);
  });
});
