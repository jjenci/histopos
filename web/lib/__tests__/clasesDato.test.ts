import { describe, it, expect } from "vitest";
import {
  claseDe,
  clasesOrdenadas,
  colorDeClase,
  coloresParaClases,
  coloresPorClase,
  contarPorClase,
  esClasificacionDato,
  generarClases,
  rotuloTramo,
  sanearClasificacionesDato,
  tramosDe,
  type ClaseDato,
} from "@/lib/core/clasesDato";
import { RAMPA_SECUENCIAL } from "@/lib/map/rampas";
import type { ResultadoAmbito } from "@/lib/dominios/electoral/tipos";
import { columnas, conColumnas } from "@/lib/__tests__/_columnas";

const clase = (id: string, hasta: number | null, color = "#000"): ClaseDato => ({ id, label: id, color, hasta });

describe("core/clasesDato · a qué clase pertenece un valor", () => {
  const clases = [clase("alta", null, "#333"), clase("baja", 10, "#aaa"), clase("media", 20, "#777")];

  it("evalúa por límite superior inclusivo, con las abiertas al final, sin importar el orden guardado", () => {
    expect(clasesOrdenadas(clases).map((c) => c.id)).toEqual(["baja", "media", "alta"]);
    expect(claseDe(10, clases)?.id).toBe("baja");
    expect(claseDe(10.5, clases)?.id).toBe("media");
    expect(claseDe(1e9, clases)?.id).toBe("alta");
    expect(claseDe(-5, clases)?.id).toBe("baja");
  });

  it("sin valor, o con un valor que no cae en ningún tramo, no hay clase", () => {
    expect(claseDe(null, clases)).toBeNull();
    expect(claseDe(undefined, clases)).toBeNull();
    expect(claseDe(NaN, clases)).toBeNull();
    // Solo tramos cerrados: lo que supera el último límite se queda fuera.
    expect(claseDe(50, [clase("a", 10), clase("b", 20)])).toBeNull();
  });

  it("los tramos derivan su límite inferior del anterior y se rotulan legibles", () => {
    const fmt = (n: number) => String(n);
    const tramos = tramosDe(clases);
    expect(tramos.map((t) => [t.desde, t.hasta])).toEqual([[null, 10], [10, 20], [20, null]]);
    expect(tramos.map((t) => rotuloTramo(t.desde, t.hasta, fmt))).toEqual(["≤ 10", "10 – 20", "> 20"]);
    expect(rotuloTramo(null, null, fmt)).toBe("todo");
  });
});

describe("core/clasesDato · generar tramos", () => {
  const valores = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

  it("intervalos iguales: la misma anchura entre mínimo y máximo, y la última abierta", () => {
    const c = generarClases(valores, 3, "iguales");
    expect(c).toHaveLength(3);
    expect(c.map((k) => k.hasta)).toEqual([4, 7, null]);
    expect(new Set(c.map((k) => k.id)).size).toBe(3);
  });

  it("cuantiles: el mismo número de ubicaciones por clase", () => {
    const c = generarClases(valores, 2, "cuantiles");
    expect(c.map((k) => k.hasta)).toEqual([5.5, null]);
    const conteo = contarPorClase(valores, c);
    expect([...conteo.values()]).toEqual([5, 5]);
  });

  it("sin valores todavía, genera clases a 0 para que el editor tenga filas", () => {
    const c = generarClases([], 3, "cuantiles");
    expect(c.map((k) => k.hasta)).toEqual([0, 0, null]);
  });

  it("acota el número de clases y da un color distinto y secuencial a cada una", () => {
    expect(generarClases(valores, 0, "iguales")).toHaveLength(1);
    expect(generarClases(valores, 99, "iguales")).toHaveLength(12);
    expect(new Set(coloresParaClases(5)).size).toBe(5);
    expect(new Set(generarClases(valores, 12, "iguales").map((c) => c.color)).size).toBe(12);
    expect(coloresParaClases(0)).toEqual([]);
  });

  it("los colores salen de los pasos de la rampa secuencial (5 → {2,4,5,6,8}), del tema que se pida", () => {
    const claro = RAMPA_SECUENCIAL.claro;
    expect(coloresParaClases(5)).toEqual([claro[1], claro[3], claro[4], claro[5], claro[7]]);
    const oscuro = RAMPA_SECUENCIAL.oscuro;
    expect(coloresParaClases(5, oscuro)).toEqual([oscuro[1], oscuro[3], oscuro[4], oscuro[5], oscuro[7]]);
  });

  it("cada clase generada guarda su paso, y su color de reserva es el del tema claro", () => {
    const c = generarClases(valores, 7, "cuantiles");
    expect(c.map((k) => k.paso)).toEqual([1, 2, 4, 5, 6, 8, 9]);
    expect(c.map((k) => k.color)).toEqual(c.map((k) => RAMPA_SECUENCIAL.claro[k.paso! - 1]));
  });
});

describe("core/clasesDato · colores del mapa", () => {
  it("una clase con paso se resuelve con la rampa del tema; sin paso, manda su color", () => {
    const conPaso: ClaseDato = { ...clase("a", 10, "#abcdef"), paso: 3 };
    expect(colorDeClase(conPaso, RAMPA_SECUENCIAL.oscuro)).toBe(RAMPA_SECUENCIAL.oscuro[2]);
    expect(colorDeClase(conPaso, RAMPA_SECUENCIAL.claro)).toBe(RAMPA_SECUENCIAL.claro[2]);
    // Sin rampa que aplicar, el color guardado.
    expect(colorDeClase(conPaso)).toBe("#abcdef");
    // Un color elegido a mano (sin paso) se conserva en los dos temas.
    expect(colorDeClase(clase("b", 10, "#123456"), RAMPA_SECUENCIAL.oscuro)).toBe("#123456");
  });

  it("coloresPorClase pinta cada clase con el paso del tema", () => {
    const items = [conColumnas({ clave: "08", indicadores: { renta: 5 } })] as unknown as ResultadoAmbito[];
    const clases: ClaseDato[] = [{ ...clase("baja", 10, "#aaa"), paso: 9 }];
    expect(coloresPorClase(items, (it) => columnas(it).indicadores?.renta ?? null, clases, RAMPA_SECUENCIAL.oscuro)).toEqual([
      { clave: "08", color: RAMPA_SECUENCIAL.oscuro[8] },
    ]);
  });

  it("cada ubicación lleva el color de su clase; sin dato o fuera de tramo, se queda fuera", () => {
    const items = [
      conColumnas({ clave: "08", indicadores: { renta: 5 } }),
      conColumnas({ clave: "28", indicadores: { renta: 50 } }),
      conColumnas({ clave: "41", indicadores: {} }),
    ] as unknown as ResultadoAmbito[];
    const clases = [clase("baja", 10, "#aaa"), clase("alta", 20, "#333")];
    const colores = coloresPorClase(items, (it) => columnas(it).indicadores?.renta ?? null, clases);
    expect(colores).toEqual([{ clave: "08", color: "#aaa" }]);
  });
});

describe("core/clasesDato · saneado de lo que llega guardado", () => {
  it("acepta la forma completa y descarta lo roto sin tirar el resto", () => {
    const buena = { id: "c1", label: "Renta", clave: "renta", clases: [clase("a", 10), clase("b", null)] };
    expect(esClasificacionDato(buena)).toBe(true);
    expect(esClasificacionDato({ ...buena, clave: "" })).toBe(false);
    expect(esClasificacionDato({ ...buena, clases: [{ id: "x" }] })).toBe(false);
    expect(esClasificacionDato({ ...buena, clases: [clase("a", Infinity)] })).toBe(false);
    expect(sanearClasificacionesDato([buena, null, 3, { id: "z" }])).toEqual([buena]);
    expect(sanearClasificacionesDato("no")).toEqual([]);
  });

  it("conserva el paso de cada clase; uno que no es un paso de la rampa se quita y queda el color", () => {
    const conPaso = { id: "c1", label: "Renta", clave: "renta", clases: [{ ...clase("a", 10), paso: 2 }, clase("b", null)] };
    const [saneada] = sanearClasificacionesDato([conPaso]);
    expect(saneada.clases[0].paso).toBe(2);
    expect(saneada).toEqual(conPaso);

    const roto = { ...conPaso, clases: [{ ...clase("a", 10, "#abcdef"), paso: "3" }, { ...clase("b", null), paso: 99 }] };
    const [arreglada] = sanearClasificacionesDato([roto]);
    expect(arreglada.clases.map((k) => "paso" in k)).toEqual([false, false]);
    expect(arreglada.clases[0].color).toBe("#abcdef");
  });
});
