// Qué fuentes son «el mundo de un año»: de esto dependen el año en la URL y la clave de caché de
// la geometría, que con `staleTime: Infinity` serviría el mapa de otro año para siempre.
import { describe, expect, it } from "vitest";
import { EJE_HIST_RESERVA, EJE_INTERPRETACIONES } from "@/lib/core/historico";
import { EJE_ASENTAMIENTOS } from "@/lib/core/puntos";
import {
  asOfEfectivo,
  asOfQS,
  claveGeom,
  esAsOfValido,
  esFuenteHistInterpretacion,
} from "@/lib/core/asOf";
import { tieneFecha } from "@/lib/core/cartografia";
import { FUENTES_HIST_INTERPRETACION, FUENTE_FRONTERAS_HIST } from "@/lib/__tests__/fixtures/cartografiasConFecha";

describe("tieneFecha y esFuenteHistInterpretacion", () => {
  it("OHM es histórica pero no tiene interpretación propia", () => {
    expect(tieneFecha(FUENTE_FRONTERAS_HIST)).toBe(true);
    expect(esFuenteHistInterpretacion(FUENTE_FRONTERAS_HIST)).toBe(false);
  });

  it("las tres con lindes son las dos cosas", () => {
    expect(FUENTES_HIST_INTERPRETACION).toEqual(["cliopatria", "cshapes_2_0", "historical_basemaps"]);
    for (const f of FUENTES_HIST_INTERPRETACION) {
      expect(tieneFecha(f)).toBe(true);
      expect(esFuenteHistInterpretacion(f)).toBe(true);
    }
  });

  it("ni las modernas, ni ChronoAtlas (sin lindes), ni nada", () => {
    for (const f of ["geoboundaries_cgaz", "natural_earth", "chronoatlas", "", null, undefined]) {
      expect(tieneFecha(f)).toBe(false);
      expect(esFuenteHistInterpretacion(f)).toBe(false);
    }
  });
});

describe("el año entra en la clave y en la URL con cualquier fuente histórica", () => {
  it("una interpretación se comporta como OHM", () => {
    for (const f of ["openhistoricalmap", ...FUENTES_HIST_INTERPRETACION]) {
      expect(asOfEfectivo(f, "1500")).toBe("1500");
      expect(asOfQS(f, "-500")).toBe("&asOf=-500");
      expect(claveGeom(["geom", "pais"], f, "1500")).toEqual(["geom", "pais", f, "1500"]);
    }
  });

  it("dos años de una interpretación son dos claves: el mapa de otro año no se reutiliza", () => {
    expect(claveGeom(["geom"], "cliopatria", "1500")).not.toEqual(claveGeom(["geom"], "cliopatria", "1501"));
  });

  it("con una moderna no entra, para no partir la caché", () => {
    expect(asOfEfectivo("geoboundaries_cgaz", "1500")).toBeNull();
    expect(asOfQS("natural_earth", "1500")).toBe("");
    expect(asOfQS(null, "1500")).toBe("");
  });
});

describe("esAsOfValido deja fuera lo que `/api/geom` rechazaría", () => {
  it("el año 0 y las fechas imposibles", () => {
    for (const malo of ["0", "0000", "-0", "1700-13-45", "1700-02-30"]) {
      expect(esAsOfValido(malo)).toBe(false);
    }
  });

  it("los años de antes de Cristo, con las dos grafías", () => {
    for (const bueno of ["-1", "-44", "-0044", "-3400", "-0044-03-15"]) {
      expect(esAsOfValido(bueno)).toBe(true);
    }
  });
});

describe("el eje de las interpretaciones llega hasta donde llegan sus lindes", () => {
  it("Cliopatria (3401 a. C.) e Historical Basemaps (4000 a. C.) caben en él, sin el año 0", () => {
    const eje = EJE_INTERPRETACIONES;
    expect(eje[0]).toBe(-4000);
    expect(eje).toContain(-3400);
    expect(eje).not.toContain(0);
    expect([...eje].sort((a, b) => a - b)).toEqual([...eje]);
    expect(new Set(eje).size).toBe(eje.length);
  });

  it("el de los asentamientos y el de OHM no se mueven", () => {
    expect(EJE_ASENTAMIENTOS[0]).toBe(-3000);
    expect(EJE_HIST_RESERVA[0]).toBe(-3000);
  });
});
