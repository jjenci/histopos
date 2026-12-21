// La parte pura del comparador de dos builds (`e2e/compararDif.mjs`), y en concreto la HUELLA de una
// diferencia (fase 3, C5a, ronda 1): es la de lo que cambia entero, no la del texto recortado del
// informe, y una regla que la fija aprueba esa diferencia y ninguna otra en la misma ruta.
import { describe, expect, it } from "vitest";
import {
  aprobar,
  diferencias,
  huellaDe,
  huellaDeConjunto,
  paraComparar,
  reglaQueAprueba,
  reglasDe,
} from "../../e2e/compararDif.mjs";

const veinte = (desde: number) => Array.from({ length: 20 }, (_, i) => String(desde + i));

describe("la huella de una diferencia", () => {
  it("sha1: y 12 hex, la misma para el mismo contenido", () => {
    expect(huellaDe(["a", 1])).toMatch(/^sha1:[0-9a-f]{12}$/);
    expect(huellaDe(["a", 1])).toBe(huellaDe(["a", 1]));
    expect(huellaDe(["a", 1])).not.toBe(huellaDe(["a", 2]));
  });

  it("de una lista, la de lo que entra y sale entero: dos cambios que el informe recorta igual tienen huellas distintas", () => {
    // Veinte que salen y veinte que entran: el informe enseña las doce primeras de cada lado.
    const base = { padres: veinte(100) };
    const [x] = diferencias(base, { padres: [...veinte(500).slice(0, 19), "999"] });
    const [y] = diferencias(base, { padres: [...veinte(500).slice(0, 19), "998"] });
    expect(x.ruta).toBe("padres");
    expect([x.a, x.b]).toEqual([y.a, y.b]);
    expect(x.huella).not.toBe(y.huella);
    // Una hoja: la de sus dos valores.
    const [h] = diferencias({ leyenda: "1,1 M" }, { leyenda: "661,5 mil" });
    expect(h.huella).toBe(huellaDe(["1,1 M", "661,5 mil"]));
  });
});

describe("las reglas de comparar-aprobadas.json", () => {
  const padres = { vista: "provincia España · *", ruta: "padres", motivo: "fase 3, C5a: la capa de padres por la clave" };
  const [d] = diferencias({ padres: ["01", "02"] }, { padres: ["id:1", "id:2"] });

  it("sin huella, una regla aprueba cualquier diferencia de su vista y su ruta", () => {
    const reglas = reglasDe([padres]);
    expect(reglaQueAprueba(reglas, "provincia España · null · poblacion total", d)?.i).toBe(0);
    expect(reglaQueAprueba(reglas, "comunidades · población (suma)", d)).toBeUndefined();
  });

  it("con huella, solo la diferencia exacta (una o una lista de huellas)", () => {
    const [otra] = diferencias({ padres: ["01", "02"] }, { padres: ["id:1", "id:3"] });
    for (const huella of [d.huella, [d.huella, huellaDe("x")]]) {
      const reglas = reglasDe([{ ...padres, huella }]);
      expect(reglaQueAprueba(reglas, "provincia España · null · poblacion total", d)?.i).toBe(0);
      expect(reglaQueAprueba(reglas, "provincia España · null · poblacion total", otra)).toBeUndefined();
    }
  });

  it("una huella mal formada, o una regla sin motivo, no se cargan", () => {
    expect(() => reglasDe([{ ...padres, huella: "abc" }])).toThrow(/huella mal formada/);
    expect(() => reglasDe([{ ...padres, huella: [] }])).toThrow(/huella mal formada/);
    expect(() => reglasDe([{ ...padres, motivo: " " }])).toThrow(/motivo/);
    expect(() => reglasDe([{ ...padres, huellaDelConjunto: "abc" }])).toThrow(/huella del conjunto/);
    expect(() => reglasDe([{ ...padres, huella: d.huella, huellaDelConjunto: d.huella }])).toThrow(/huella del conjunto/);
  });

  describe("con huella del conjunto (C8, ronda 1): todas las de su ruta a la vez, y solo esas exactas", () => {
    // Un cambio de nivel entero: las filas de A (municipios) salen y entran las de B (secciones).
    const a = { fichas: { nivel: "Municipios" }, filas: { m1: { valor: 1 }, m2: { valor: 2 } } };
    const b = { fichas: { nivel: "Secciones" }, filas: { s1: { valor: 1 }, s2: { valor: 1 }, s3: { valor: 1 } } };
    const difs = diferencias(a, b);
    const filas = difs.filter((x) => x.ruta.startsWith("filas."));
    const nivel = difs.find((x) => x.ruta === "fichas.nivel")!;
    const reglas = reglasDe([
      { vista: "C8 · *", ruta: "filas.*", motivo: "un nivel por otro", huellaDelConjunto: huellaDeConjunto(filas) },
      { vista: "C8 · *", ruta: "fichas.nivel", motivo: "su rótulo", huella: nivel.huella },
    ]);

    it("las aprueba todas, y lo demás va por su regla de siempre", () => {
      const r = aprobar(reglas, "C8 · secciones de España", difs);
      expect(r.pendientes).toEqual([]);
      expect(r.aprobadas.filter((x) => x.regla === 0)).toHaveLength(filas.length);
      expect(r.aprobadas.filter((x) => x.regla === 1)).toHaveLength(1);
      // Una sola de esas diferencias no la aprueba la regla de conjunto por su cuenta.
      expect(reglaQueAprueba(reglas, "C8 · secciones de España", filas[0])).toBeUndefined();
      // Ni en otra vista.
      expect(aprobar(reglas, "C7 · municipios", difs).pendientes).toHaveLength(difs.length);
    });

    it("una fila de más, de menos o con otro valor y no aprueba ninguna; el informe dice la huella que tendría", () => {
      for (const otra of [
        { ...b, filas: { ...b.filas, s4: { valor: 1 } } },
        { ...b, filas: { s1: { valor: 1 }, s2: { valor: 1 } } },
        { ...b, filas: { ...b.filas, s3: { valor: 2 } } },
      ]) {
        const ds = diferencias(a, otra);
        const r = aprobar(reglas, "C8 · secciones de España", ds);
        expect(r.pendientes.map((x) => x.ruta).sort()).toEqual(ds.filter((x) => x.ruta.startsWith("filas.")).map((x) => x.ruta).sort());
        expect(r.conjuntos).toEqual([
          { regla: 0, ruta: "filas.*", n: r.pendientes.length, huella: huellaDeConjunto(r.pendientes) },
        ]);
      }
    });
  });

  it("con equivalencias, los códigos de A se traducen a los de B antes de comparar (C6a)", () => {
    const vista = { id: "v", url: "/?n=provincia" };
    const eq = new Map([["09", "283101"], ["24", "283121"]]);
    const a = {
      filas: { "09": { nombre: "Burgos", valor: 1 }, "24": { nombre: "León", valor: 2 } },
      features: { P: ["09", "24"] }, padres: ["24"], camino: ["09"],
    };
    const b = {
      filas: { "283101": { nombre: "Burgos", valor: 1 }, "283121": { nombre: "León", valor: 2 } },
      features: { P: ["283101", "283121"] }, padres: ["283121"], camino: ["283101"],
    };
    expect(diferencias(...paraComparar(vista, a, b, eq))).toEqual([]);
    // Sin ellas, por código: todo distinto.
    expect(diferencias(...paraComparar(vista, a, b)).length).toBeGreaterThan(0);
    // Y una diferencia de verdad (otro valor) se sigue viendo.
    const b2 = { ...b, filas: { ...b.filas, "283101": { nombre: "Burgos", valor: 9 } } };
    expect(diferencias(...paraComparar(vista, a, b2, eq)).map((d) => d.ruta)).toEqual(["filas.283101.valor"]);
    // Una vista por nombre: el camino de A, con su equivalente.
    const porNombre = { id: "w", url: "/?n=municipio&a=provincia:id:283101", urlA: "/?n=municipio&a=provincia:09", identidad: "nombre" };
    const ma = { filas: { "09059": { nombre: "Burgos", valor: 1 } }, features: {}, padres: ["09"], camino: ["09"] };
    const mb = { filas: { "09059": { nombre: "Burgos", valor: 1 } }, features: {}, padres: ["283101"], camino: ["283101"] };
    expect(diferencias(...paraComparar(porNombre, ma, mb, eq))).toEqual([]);
  });

  it("por nombre, las filas se comparan por el nombre de cada unidad y no por su código", () => {
    const vista = { id: "v", url: "/?n=ccaa", identidad: "nombre" };
    const a = { filas: { "07": { nombre: "Castilla y León", valor: 1 } }, features: { C: ["07"] }, padres: [], camino: [] };
    const b = { filas: { "id:283077": { nombre: "Castilla y León", valor: 1 } }, features: { C: ["id:283077"] }, padres: [], camino: [] };
    expect(diferencias(...paraComparar(vista, a, b))).toEqual([]);
  });
});
