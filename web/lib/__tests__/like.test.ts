import { describe, expect, it } from "vitest";
import { escaparLike, patronContiene } from "@/lib/core/like";

const literal = (c: string) => c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** LIKE mínimo (%, _ y escape con barra invertida) para comprobar el SIGNIFICADO
 *  del patrón y no solo su texto. */
function casaLike(valor: string, patron: string): boolean {
  let re = "";
  for (let i = 0; i < patron.length; i++) {
    const c = patron[i];
    if (c === "\\" && i + 1 < patron.length) re += literal(patron[++i]);
    else if (c === "%") re += ".*";
    else if (c === "_") re += ".";
    else re += literal(c);
  }
  return new RegExp(`^${re}$`, "s").test(valor);
}

describe("escaparLike", () => {
  it("deja intacto el texto sin comodines", () => {
    expect(escaparLike("madrid")).toBe("madrid");
  });

  it("escapa %, _ y el propio escape", () => {
    expect(escaparLike("%")).toBe("\\%");
    expect(escaparLike("_")).toBe("\\_");
    expect(escaparLike("\\")).toBe("\\\\");
    expect(escaparLike("50%_a\\b")).toBe("50\\%\\_a\\\\b");
  });

  it("«%%» y «__» ya no casan con todo", () => {
    expect(casaLike("Sevilla", "%%%%")).toBe(true); // el fallo: sin escapar
    expect(casaLike("Sevilla", patronContiene("%%"))).toBe(false);
    expect(casaLike("Sevilla", patronContiene("__"))).toBe(false);
  });

  it("los comodines se buscan como caracteres", () => {
    expect(casaLike("renta_media", patronContiene("a_m"))).toBe(true);
    expect(casaLike("rentaXmedia", patronContiene("a_m"))).toBe(false);
    expect(casaLike("el 50% del PIB", patronContiene("50%"))).toBe(true);
    expect(casaLike("a\\b", patronContiene("\\"))).toBe(true);
    expect(casaLike("ab", patronContiene("\\"))).toBe(false);
  });
});
