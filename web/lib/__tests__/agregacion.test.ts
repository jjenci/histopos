/**
 * La regla única de cierre (`lib/core/agregacion.ts`, fase 4, D1a) frente a las tres agregaciones
 * de hoy: `combinarRollup` (el cierre del servidor sobre los acumuladores del SQL), `agregarValores`
 * y `agregar()` (las del cliente). Las mismas entradas pasan por las cuatro y la cifra tiene que
 * ser la misma, bit a bit, con las reglas que sirve la BD (`fixtures/metaDato.json`).
 *
 * Donde las de hoy NO coinciden entre sí, el test lo deja escrito como «diferencia actual», con
 * el caso. Desde D1b las tres cierran con `cerrar` y esas diferencias se conservan a propósito,
 * como variantes con nombre (tabla de la cabecera de `lib/core/agregacion.ts`): corregirlas cambia
 * cifras que se ven y lo decide el dueño.
 */
import { describe, expect, it } from "vitest";
import { acumular, acumuladorVacio, cerrar, combinar, enLaCifra, type Acumulador } from "@/lib/core/agregacion";
import { agregarValores } from "@/lib/core/agregado";
import { agregar } from "@/lib/core/ambito";
import type { Fila } from "@/lib/core/fila";
import { indicadorAgg } from "@/lib/core/indicadores";
import type { Procedencia } from "@/lib/core/procedencia";
import { combinarRollup } from "@/lib/core/rollup";
import type { ObservacionRollup } from "@/lib/types";
import { columnas, conColumnas } from "@/lib/__tests__/_columnas";

// Una medida de cada regla, del catálogo de la BD.
const SUMA = "defunciones";
const MEDIA = "esperanza_vida";
const PESO = "poblacion";
const INDICE = "idh";

/** Un miembro: su valor (o nada) y su peso (o nada). */
type Miembro = { v?: number | null; w?: number | null; proc?: Procedencia };

function filaDe(cod: string, i: number, m: Miembro): Fila {
  const indicadores: Record<string, number> = {};
  if (m.v != null) indicadores[cod] = m.v;
  if (m.w != null) indicadores[PESO] = m.w;
  return conColumnas({
    id: i,
    clave: `M${i}`,
    nombre: `M${i}`,
    ...(Object.keys(indicadores).length > 0 ? { indicadores } : {}),
    ...(m.proc ? { indicadoresProcedencia: { [cod]: m.proc } } : {}),
  });
}

/** Lo que el SQL del autocompletado devuelve para un padre con estos acumuladores. */
function filaRollup(acc: Acumulador, nHijos: number): ObservacionRollup[] {
  // `HAVING count(s.scnt) > 0`: sin ningún hijo con dato, el SQL no emite fila.
  if (acc.scnt === 0) return [];
  return [{
    clave: "P", wnum: acc.wnum, wden: acc.wden, snum: acc.snum, scnt: acc.scnt,
    nivel_origen: "hijo", n_hijos: nHijos, n_hijos_total: nHijos, cobertura_peso: null,
  }];
}

/** Los miembros acumulados en orden, como los recorre `agregarValores`. */
function acumulado(cod: string, miembros: readonly Miembro[]): Acumulador {
  const pondera = indicadorAgg(cod).modo === "media_ponderada";
  const acc = acumuladorVacio();
  for (const m of miembros) if (m.v != null) acumular(acc, m.v, pondera ? m.w : null);
  return acc;
}

/** La cifra de las cuatro maneras. */
function cuatro(cod: string, miembros: readonly Miembro[]) {
  const filas = miembros.map((m, i) => filaDe(cod, i, m));
  const acc = acumulado(cod, miembros);
  return {
    cerrar: cerrar(acc, indicadorAgg(cod)),
    agregarValores: columnas(agregarValores(filas, {})).indicadores?.[cod] ?? null,
    agregar: columnas(agregar(filas, { id: -1, clave: "G", nombre: "G" }))?.indicadores?.[cod] ?? null,
    combinarRollup: combinarRollup(cod, filaRollup(acc, miembros.filter((m) => m.v != null).length))[0]?.valor ?? null,
  };
}

const CASOS: Record<string, Miembro[]> = {
  "un solo miembro con peso": [{ v: 80.5, w: 1000 }],
  "un solo miembro sin peso": [{ v: 80.5 }],
  "varios con peso": [{ v: 80.1, w: 1000 }, { v: 78.3, w: 2500 }, { v: 82.7, w: 300 }, { v: 0.1, w: 7 }],
  "ninguno con peso": [{ v: 80.1 }, { v: 78.3 }, { v: 82.7 }],
  "peso cero en uno": [{ v: 80, w: 0 }, { v: 70, w: 100 }],
  "peso cero en todos": [{ v: 80, w: 0 }, { v: 70, w: 0 }],
  "peso negativo": [{ v: 80, w: -5 }, { v: 70, w: 100 }],
  "unos con peso y otros sin él": [{ v: 80 }, { v: 70, w: 100 }, { v: 60, w: 300 }],
  "con peso pero sin valor": [{ w: 5000 }, { v: 70, w: 100 }],
  "todo nulo": [{ w: 100 }, {}, { v: null, w: 3 }],
  "sin miembros": [],
  "valores con decimales que no cierran en binario": [{ v: 0.1, w: 0.2 }, { v: 0.7, w: 0.3 }, { v: 1e-9, w: 3.3 }],
};

describe("cerrar reproduce las tres agregaciones de hoy, cifra a cifra", () => {
  it("las reglas de las medidas del test son las que dice su nombre", () => {
    expect(indicadorAgg(SUMA).modo).toBe("suma");
    expect(indicadorAgg(MEDIA)).toEqual({ modo: "media_ponderada", peso: PESO });
    expect(indicadorAgg(INDICE).modo).toBe("no_agregable");
  });

  for (const [nombre, miembros] of Object.entries(CASOS)) {
    for (const cod of [SUMA, MEDIA]) {
      it(`${nombre} · ${indicadorAgg(cod).modo}`, () => {
        const r = cuatro(cod, miembros);
        expect(r.agregarValores).toBe(r.cerrar);
        expect(r.agregar).toBe(r.cerrar);
        expect(r.combinarRollup).toBe(r.cerrar);
      });
    }
  }

  it("las cifras esperadas de algunos casos, a mano", () => {
    expect(cuatro(MEDIA, CASOS["un solo miembro con peso"]!).cerrar).toBe(80.5);
    expect(cuatro(MEDIA, CASOS["ninguno con peso"]!).cerrar).toBe((80.1 + 78.3 + 82.7) / 3);
    expect(cuatro(MEDIA, CASOS["peso cero en uno"]!).cerrar).toBe(70);
    expect(cuatro(MEDIA, CASOS["peso cero en todos"]!).cerrar).toBe(75);
    expect(cuatro(MEDIA, CASOS["peso negativo"]!).cerrar).toBe(70);
    expect(cuatro(MEDIA, CASOS["unos con peso y otros sin él"]!).cerrar).toBe((70 * 100 + 60 * 300) / 400);
    expect(cuatro(SUMA, CASOS["unos con peso y otros sin él"]!).cerrar).toBe(210);
    expect(cuatro(MEDIA, CASOS["todo nulo"]!).cerrar).toBeNull();
    expect(cuatro(SUMA, CASOS["sin miembros"]!).cerrar).toBeNull();
  });

  it("una medida que no se agrega no tiene cifra en el cliente ni en cerrar", () => {
    const r = cuatro(INDICE, CASOS["varios con peso"]!);
    expect(r.cerrar).toBeNull();
    expect(r.agregarValores).toBeNull();
    expect(r.agregar).toBeNull();
  });

  it("diferencia actual: combinarRollup SUMA una medida que no se agrega (la ruta no lo llama: esAutocompletable)", () => {
    const r = cuatro(INDICE, CASOS["varios con peso"]!);
    expect(r.combinarRollup).toBe(80.1 + 78.3 + 82.7 + 0.1);
  });
});

describe("mezcla de observado y reconstruido", () => {
  // B se reconstruye de tres hijas: dos con valor y peso, una con peso y sin valor.
  const hijasB: Miembro[] = [{ v: 20000.3, w: 500 }, { v: 30000.7, w: 1500 }, { w: 1000 }];
  const A: Miembro = { v: 25000.1, w: 4000 };

  // Cliente: B es el agregado de sus hijas (con su cobertura) y luego entra como un miembro más.
  const filaB: Fila = {
    id: 2, clave: "B", nombre: "B",
    ...agregarValores(hijasB.map((m, i) => filaDe(MEDIA, 10 + i, m)), { nivelMiembros: "hijo", nMiembrosTotal: 3 }),
  };
  const filas = [filaDe(MEDIA, 1, A), filaB];
  const cliente = columnas(agregarValores(filas, {})).indicadores?.[MEDIA] ?? null;

  it("cerrar con el peso que cubre reproduce al cliente bit a bit", () => {
    const proc = columnas(filaB).indicadoresProcedencia?.[MEDIA];
    const cubre = proc && proc.tipo === "reconstruido" ? (proc.coberturaPeso ?? 1) : 1;
    expect(cubre).toBe(2000 / 3000);
    const acc = acumuladorVacio();
    acumular(acc, A.v!, A.w);
    acumular(acc, columnas(filaB).indicadores![MEDIA]!, columnas(filaB).indicadores![PESO]! * cubre);
    expect(cerrar(acc, indicadorAgg(MEDIA))).toBe(cliente);
    expect(columnas(agregar(filas, { id: -1, clave: "G", nombre: "G" }))?.indicadores?.[MEDIA]).toBe(cliente);
  });

  it("cerrar con los acumuladores que suben enteros reproduce al servidor bit a bit", () => {
    const acc = combinar(acumulado(MEDIA, [A]), acumulado(MEDIA, hijasB));
    const servidor = combinarRollup(MEDIA, filaRollup(acc, 2))[0]?.valor ?? null;
    expect(cerrar(acc, indicadorAgg(MEDIA))).toBe(servidor);
    // Cliente y servidor dicen la misma media ponderada, salvo el redondeo de dividir y volver a
    // multiplicar en el cliente (v·peso·cobertura frente a Σ v·w).
    expect(Math.abs(servidor! - cliente!) / cliente!).toBeLessThan(1e-12);
  });

  it("diferencia actual: sin ningún peso, el servidor promedia HOJAS y el cliente MIEMBROS", () => {
    // B se reconstruye de [1, 2, 3] sin peso (media simple 2); A observa 10 sin peso.
    const hijas: Miembro[] = [{ v: 1 }, { v: 2 }, { v: 3 }];
    const B: Fila = {
      id: 2, clave: "B", nombre: "B",
      ...agregarValores(hijas.map((m, i) => filaDe(MEDIA, 10 + i, m)), { nivelMiembros: "hijo" }),
    };
    expect(columnas(B).indicadores?.[MEDIA]).toBe(2);
    const cliente = columnas(agregarValores([filaDe(MEDIA, 1, { v: 10 }), B], {})).indicadores?.[MEDIA];
    const acc = combinar(acumulado(MEDIA, [{ v: 10 }]), acumulado(MEDIA, hijas));
    const servidor = combinarRollup(MEDIA, filaRollup(acc, 2))[0]?.valor;
    expect(cliente).toBe(6);   // (2 + 10) / 2
    expect(servidor).toBe(4);  // (1 + 2 + 3 + 10) / 4
    expect(cerrar(acc, indicadorAgg(MEDIA))).toBe(servidor);
  });
});

describe("enLaCifra: los miembros que entran en la cifra", () => {
  it("en una media ponderada con peso, solo los que lo traen (como la cobertura del cliente)", () => {
    const miembros: Miembro[] = [{ v: 10, w: 100 }, { v: 20 }];
    const acc = acumulado(MEDIA, miembros);
    expect(acc.scnt).toBe(2);
    expect(enLaCifra(acc, indicadorAgg(MEDIA))).toBe(1);
    const proc = columnas(agregarValores(miembros.map((m, i) => filaDe(MEDIA, i, m)), { nivelMiembros: "hijo" }))
      .indicadoresProcedencia?.[MEDIA];
    expect(proc).toMatchObject({ tipo: "reconstruido", nHijos: 1, nHijosTotal: 2 });
    // Diferencia actual: el SQL del autocompletado cuenta `n_hijos = count(s.scnt)`, las dos hijas
    // con valor, aunque la media salga de una sola (hallazgo 2; se conserva: el cliente usa
    // `enLaCifra` y el servidor el `n_hijos` del SQL).
  });

  it("un miembro de peso 0 junto a otros con peso queda fuera de la cifra", () => {
    const miembros: Miembro[] = [{ v: 10, w: 100 }, { v: 20, w: 0 }, { v: 30, w: 50 }];
    const acc = acumulado(MEDIA, miembros);
    expect(enLaCifra(acc, indicadorAgg(MEDIA))).toBe(2);
    const proc = columnas(agregarValores(miembros.map((m, i) => filaDe(MEDIA, i, m)), { nivelMiembros: "hijo" }))
      .indicadoresProcedencia?.[MEDIA];
    expect(proc).toMatchObject({ nHijos: 2, nHijosTotal: 3 });
  });

  it("sin peso, o en una suma, todos; sin cifra, ninguno", () => {
    expect(enLaCifra(acumulado(MEDIA, [{ v: 10 }, { v: 20 }]), indicadorAgg(MEDIA))).toBe(2);
    expect(enLaCifra(acumulado(SUMA, [{ v: 10, w: 1 }, { v: 20 }]), indicadorAgg(SUMA))).toBe(2);
    expect(enLaCifra(acumulado(INDICE, [{ v: 10 }]), indicadorAgg(INDICE))).toBe(0);
    expect(enLaCifra(acumuladorVacio(), indicadorAgg(SUMA))).toBe(0);
  });
});

describe("las variantes de cierre (VarianteCierre)", () => {
  it("sinMiembros: con scnt 0 una suma da su snum y una media ponderada solo cierra con peso (combinarRollup)", () => {
    const vacia = { wnum: 6, wden: 2, snum: 0, scnt: 0 };
    expect(cerrar(vacia, indicadorAgg(SUMA))).toBeNull();
    expect(cerrar(vacia, indicadorAgg(SUMA), { sinMiembros: true })).toBe(0);
    expect(cerrar({ ...vacia, snum: 5 }, indicadorAgg(SUMA), { sinMiembros: true })).toBe(5);
    expect(cerrar(vacia, indicadorAgg(MEDIA))).toBeNull();
    expect(cerrar(vacia, indicadorAgg(MEDIA), { sinMiembros: true })).toBe(3);
    expect(cerrar({ ...vacia, wden: 0, snum: 4 }, indicadorAgg(MEDIA), { sinMiembros: true })).toBeNull();
    expect(cerrar(vacia, indicadorAgg(INDICE), { sinMiembros: true })).toBeNull();
    // Con miembros, la variante no cambia nada.
    const acc = acumulado(MEDIA, CASOS["unos con peso y otros sin él"]!);
    expect(cerrar(acc, indicadorAgg(MEDIA), { sinMiembros: true })).toBe(cerrar(acc, indicadorAgg(MEDIA)));
  });

  it("noFinitos: lo que no es un número finito se acumula y la cifra sale tal cual (agregarValores)", () => {
    const variante = { noFinitos: true };
    const acc = acumular(acumular(acumuladorVacio(), 1, 1, variante), Number.NaN, 2, variante);
    expect(acc).toEqual({ wnum: Number.NaN, wden: 3, snum: Number.NaN, scnt: 2, npeso: 2 });
    expect(cerrar(acc, indicadorAgg(MEDIA), variante)).toBeNaN();
    expect(cerrar(acc, indicadorAgg(MEDIA))).toBeNull();
    const grande = acumular(acumular(acumuladorVacio(), 1e308, null, variante), 1e308, null, variante);
    expect(cerrar(grande, indicadorAgg(SUMA), variante)).toBe(Number.POSITIVE_INFINITY);
    expect(enLaCifra(grande, indicadorAgg(SUMA), variante)).toBe(2);
    expect(enLaCifra(grande, indicadorAgg(SUMA))).toBe(0);
    // Sin miembros sigue sin haber cifra.
    expect(cerrar(acumuladorVacio(), indicadorAgg(SUMA), variante)).toBeNull();
  });
});

describe("acumular", () => {
  it("un valor que no es un número finito no se acumula", () => {
    const acc = acumuladorVacio();
    acumular(acc, Number.NaN, 10);
    acumular(acc, Number.POSITIVE_INFINITY);
    expect(acc).toEqual(acumuladorVacio());
  });

  it("una cifra que desborda no es una cifra", () => {
    const acc = acumular(acumular(acumuladorVacio(), 1e308), 1e308);
    expect(acc.snum).toBe(Number.POSITIVE_INFINITY);
    expect(cerrar(acc, indicadorAgg(SUMA))).toBeNull();
    const pond = acumular(acumular(acumuladorVacio(), 1e308, 10), 1e308, 10);
    expect(cerrar(pond, indicadorAgg(MEDIA))).toBeNull();
  });

  it("combinar suma campo a campo", () => {
    const a = acumular(acumular(acumuladorVacio(), 2, 3), 5);
    const b = acumular(acumuladorVacio(), 7, 1);
    expect(combinar({ ...a }, b)).toEqual({ wnum: 13, wden: 4, snum: 14, scnt: 3, npeso: 2 });
  });
});
