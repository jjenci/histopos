import { describe, expect, it } from "vitest";
import { LOG_VACIO, acumular, type LineaLog } from "@/lib/ingesta/log";

const l = (id: number, texto = `linea ${id}`): LineaLog => ({
  id,
  ts: "2026-08-04T12:00:00Z",
  stream: "stdout",
  linea: texto,
});

describe("acumular", () => {
  it("añade y avanza el cursor", () => {
    const e = acumular(LOG_VACIO, [l(1), l(2)]);
    expect(e.lineas).toHaveLength(2);
    expect(e.cursor).toBe(2);
  });

  it("encadena lotes sin huecos", () => {
    const e = acumular(acumular(LOG_VACIO, [l(1), l(2)]), [l(3), l(4)]);
    expect(e.lineas.map((x) => x.id)).toEqual([1, 2, 3, 4]);
    expect(e.cursor).toBe(4);
  });

  it("descarta lo ya visto en vez de duplicarlo", () => {
    // Pasa de verdad: un reintento o dos refrescos solapados devuelven líneas
    // que ya están pintadas.
    const primero = acumular(LOG_VACIO, [l(1), l(2), l(3)]);
    const segundo = acumular(primero, [l(2), l(3), l(4)]);
    expect(segundo.lineas.map((x) => x.id)).toEqual([1, 2, 3, 4]);
  });

  it("una respuesta enteramente vieja no cambia el estado", () => {
    const primero = acumular(LOG_VACIO, [l(1), l(2), l(3)]);
    expect(acumular(primero, [l(1), l(2)])).toBe(primero);
  });

  it("un lote vacío no cambia el estado", () => {
    const primero = acumular(LOG_VACIO, [l(1)]);
    expect(acumular(primero, [])).toBe(primero);
  });

  it("el cursor nunca retrocede", () => {
    const primero = acumular(LOG_VACIO, [l(10)]);
    expect(acumular(primero, [l(3)]).cursor).toBe(10);
  });

  it("recorta por la cabeza al pasar del tope", () => {
    // Una ingesta larga escupe decenas de miles de líneas; sin tope la pestaña
    // se arrastra y lo que interesa (el final) es lo que se pierde de vista.
    const muchas = Array.from({ length: 12 }, (_, i) => l(i + 1));
    const e = acumular(LOG_VACIO, muchas, 5);
    expect(e.lineas.map((x) => x.id)).toEqual([8, 9, 10, 11, 12]);
    expect(e.cursor).toBe(12);
  });

  it("conserva el contenido, no solo los ids", () => {
    const e = acumular(LOG_VACIO, [l(1, "✓ 81 series cargadas")]);
    expect(e.lineas[0].linea).toBe("✓ 81 series cargadas");
  });
});
