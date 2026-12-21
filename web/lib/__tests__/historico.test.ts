import { describe, expect, it } from "vitest";
import { ANIO_DEFECTO_CON_FECHA } from "@/lib/core/cartografia";
import {
  anioDeAsOf,
  asOfDeAnio,
  asOfEfectivo,
  asOfQS,
  claveGeom,
  esAsOfValido,
  fechaDeAsOf,
} from "@/lib/core/asOf";
import {
  anioMasCercano,
  formatearPct,
  motivoDeAusencia,
  rotuloCobertura,
  textoAnio,
  textoRangoAnios,
} from "@/lib/core/historico";
import { FUENTE_FRONTERAS_HIST } from "@/lib/__tests__/fixtures/cartografiasConFecha";

describe("asOf: el año del mapa, leído y normalizado", () => {
  it("acepta un año suelto y una fecha completa", () => {
    expect(esAsOfValido("1700")).toBe(true);
    expect(esAsOfValido("1697-09-20")).toBe(true);
    expect(esAsOfValido("6")).toBe(true); // la base tiene lindes desde el año 6
  });

  it("rechaza lo que no es un año", () => {
    for (const malo of ["", "ayer", "17000", "1700-9-2", "1700-13-01x", null, undefined, 1700]) {
      expect(esAsOfValido(malo)).toBe(false);
    }
  });

  it("un año suelto se pregunta a mitad de año, no el 1 de enero", () => {
    // Un año es un intervalo: preguntar por su primer día deja fuera todo lo que
    // empezó ese mismo año. Tiene que coincidir con `hist.cobertura_anual`.
    expect(fechaDeAsOf("1700")).toBe("1700-07-01");
  });

  it("una fecha completa se respeta: no se le inventa precisión", () => {
    expect(fechaDeAsOf("1697-09-20")).toBe("1697-09-20");
  });

  it("una fecha inválida no llega a la BD", () => {
    expect(fechaDeAsOf("pfff")).toBeNull();
    expect(fechaDeAsOf(null)).toBeNull();
  });

  it("el año sale con cuatro cifras: Postgres lee `6-07-01` como mes-día-año", () => {
    expect(fechaDeAsOf("6")).toBe("0006-07-01");
    expect(fechaDeAsOf("20")).toBe("0020-07-01");
    expect(fechaDeAsOf("150")).toBe("0150-07-01");
    expect(fechaDeAsOf("6-03-15")).toBe("0006-03-15");
  });

  it("los años negativos van como los escribe Postgres, y el año 0 no existe", () => {
    expect(fechaDeAsOf("-0044")).toBe("0044-07-01 BC");
    expect(fechaDeAsOf("-44")).toBe("0044-07-01 BC");
    expect(fechaDeAsOf("0")).toBeNull();
    // …y el año se sigue pudiendo leer de la fecha que sale hacia la BD.
    expect(anioDeAsOf(fechaDeAsOf("-0044"))).toBe(-44);
    expect(anioDeAsOf(fechaDeAsOf("6"))).toBe(6);
  });

  it("una fecha con forma de fecha pero imposible no llega a la BD", () => {
    expect(fechaDeAsOf("1700-13-45")).toBeNull();
    expect(fechaDeAsOf("1700-02-30")).toBeNull();
  });

  it("saca el año, con signo", () => {
    expect(anioDeAsOf("1700-07-01")).toBe(1700);
    expect(anioDeAsOf("1700")).toBe(1700);
    expect(anioDeAsOf("-0044")).toBe(-44);
    expect(anioDeAsOf("nada")).toBeNull();
  });

  it("ida y vuelta año → asOf → año", () => {
    expect(anioDeAsOf(asOfDeAnio(1789))).toBe(1789);
  });
});

describe("asOf y la caché: el año solo cuenta con la fuente histórica", () => {
  it("con una fuente moderna el año NO entra en la clave", () => {
    // Si entrara, mover la cinta con CGAZ puesta partiría la caché en trozos
    // idénticos y volvería a pedir el mismo mapa una y otra vez.
    expect(asOfEfectivo("geoboundaries_cgaz", "1700")).toBeNull();
    expect(asOfQS("geoboundaries_cgaz", "1700")).toBe("");
    expect(claveGeom(["geom", "pais"], "geoboundaries_cgaz", "1700")).toEqual([
      "geom", "pais", "geoboundaries_cgaz", null,
    ]);
  });

  it("con la fuente histórica el año SÍ entra en la clave", () => {
    // LA trampa del bloque: las geometrías se cachean con `staleTime: Infinity`, así
    // que una clave sin año serviría el mapa del año anterior para siempre y sin
    // ningún error visible.
    expect(asOfEfectivo(FUENTE_FRONTERAS_HIST, "1700")).toBe("1700");
    expect(asOfQS(FUENTE_FRONTERAS_HIST, "1700")).toBe("&asOf=1700");
    expect(claveGeom(["geom", "pais"], FUENTE_FRONTERAS_HIST, "1700")).toEqual([
      "geom", "pais", FUENTE_FRONTERAS_HIST, "1700",
    ]);
  });

  it("dos años distintos son dos claves distintas", () => {
    expect(claveGeom(["geom", "pais"], FUENTE_FRONTERAS_HIST, "1700")).not.toEqual(
      claveGeom(["geom", "pais"], FUENTE_FRONTERAS_HIST, "1900"),
    );
  });

  it("un año basura no ensucia la clave", () => {
    expect(asOfEfectivo(FUENTE_FRONTERAS_HIST, "ayer")).toBeNull();
  });
});

describe("anioMasCercano: un enlace a un año que no está en el eje no se pierde", () => {
  const eje = [1700, 1710, 1720];

  it("elige el más próximo", () => {
    expect(anioMasCercano(eje, 1712)).toBe(1710);
    expect(anioMasCercano(eje, 1500)).toBe(1700);
    expect(anioMasCercano(eje, 3000)).toBe(1720);
  });

  it("en un empate elige siempre el mismo, para que ir y volver no derive", () => {
    expect(anioMasCercano(eje, 1705)).toBe(1700);
    expect(anioMasCercano(eje, 1705)).toBe(anioMasCercano(eje, 1705));
  });

  it("eje vacío no inventa un año", () => {
    expect(anioMasCercano([], 1700)).toBeNull();
  });
});

describe("rotuloCobertura: lo que el mapa histórico confiesa", () => {
  it("dice el año, la cobertura y las entidades que NO se muestran", () => {
    expect(
      rotuloCobertura({ anio: 1700, pct: 58.3, km2: 85_451_685, nLindes: 158, nSinFecha: 105 }),
    ).toBe("Lindes de 1700 · cobertura 58,3 % · 105 entidades sin fecha conocida no se muestran");
  });

  it("sin entidades ocultas, no menciona las que no hay", () => {
    expect(rotuloCobertura({ anio: 1900, pct: 90, km2: null, nLindes: 200, nSinFecha: 0 })).toBe(
      "Lindes de 1900 · cobertura 90 %",
    );
  });

  it("una sola entidad oculta se dice en singular", () => {
    expect(
      rotuloCobertura({ anio: 1900, pct: 90, km2: null, nLindes: 200, nSinFecha: 1 }),
    ).toContain("1 entidad sin fecha conocida no se muestra");
  });

  it("matview sin poblar: cobertura DESCONOCIDA, nunca cero", () => {
    // Decir «cobertura 0 %» de un mapa que está dibujando 158 lindes sería mentir.
    expect(
      rotuloCobertura({ anio: 1700, pct: null, km2: null, nLindes: null, nSinFecha: null }),
    ).toBe("Lindes de 1700 · cobertura no calculada");
  });

  it("sin cobertura ninguna, no se inventa un número", () => {
    expect(rotuloCobertura(null)).toBe("Mapa histórico");
  });
});

describe("formato de años y porcentajes", () => {
  it("los años antes de Cristo se dicen como tales", () => {
    expect(textoAnio(1700)).toBe("1700");
    expect(textoAnio(-44)).toBe("44 a. C.");
  });

  it("el porcentaje redondo no arrastra decimal", () => {
    expect(formatearPct(90)).toBe("90");
    expect(formatearPct(58.34)).toBe("58,3");
  });
});

describe("textoRangoAnios: un daterange de Postgres en años", () => {
  it("un rango cerrado se lee como «desde – hasta», con el último día que incluye", () => {
    expect(textoRangoAnios("[1607-01-01,1898-12-31)")).toBe("1607 – 1898");
    // Semiabierto en un 1 de enero: el último día incluido es de 1898, no de 1899.
    expect(textoRangoAnios("[1898-01-01,1899-01-01)")).toBe("1898");
    expect(textoRangoAnios("[1912-03-30,1956-04-07]")).toBe("1912 – 1956");
  });

  it("los extremos abiertos se dicen con palabras", () => {
    expect(textoRangoAnios("[1982-05-30,)")).toBe("desde 1982");
    expect(textoRangoAnios("(,1898-06-12)")).toBe("hasta 1898");
    expect(textoRangoAnios("[1949-04-04,infinity)")).toBe("desde 1949");
    expect(textoRangoAnios("(,)")).toBe("—");
    expect(textoRangoAnios("empty")).toBe("—");
  });

  it("cubre los años antes de Cristo, entrecomillados como los devuelve Postgres", () => {
    expect(textoRangoAnios('["0044-03-15 BC","0014-08-19")')).toBe("44 a. C. – 14");
    expect(textoRangoAnios('["0500-01-01 BC","0400-01-01 BC")')).toBe("500 a. C. – 401 a. C.");
    // No hay año 0: un rango que acaba el 1 de enero del año 1 acaba en el 1 a. C.
    expect(textoRangoAnios('["0010-01-01 BC",0001-01-01)')).toBe("10 a. C. – 1 a. C.");
  });

  it("un inicio excluido en Nochevieja empieza al año siguiente", () => {
    expect(textoRangoAnios("(1899-12-31,1902-06-01)")).toBe("1900 – 1902");
  });

  it("lo que no sabe leer lo devuelve tal cual", () => {
    expect(textoRangoAnios("1898")).toBe("1898");
    expect(textoRangoAnios("[ayer,mañana)")).toBe("[ayer,mañana)");
  });
});

describe("motivoDeAusencia: «no existía» no es «sin dato»", () => {
  it("en el mapa histórico, lo que no está en el año NO EXISTÍA", () => {
    expect(motivoDeAusencia(true, false)).toBe("no_existia");
  });

  it("lo que está en el mapa y no tiene valor sí es un hueco de dato", () => {
    expect(motivoDeAusencia(true, true)).toBe("sin_dato");
  });

  it("sin fuente histórica, una ausencia es una ausencia", () => {
    expect(motivoDeAusencia(false, false)).toBe("sin_dato");
  });
});

describe("el año por defecto de la fuente histórica", () => {
  it("es un año válido y NO es el actual", () => {
    // «Hoy» enseñaría casi el mismo mapa que CGAZ y el usuario no vería qué eligió.
    expect(esAsOfValido(String(ANIO_DEFECTO_CON_FECHA))).toBe(true);
    expect(anioDeAsOf(String(ANIO_DEFECTO_CON_FECHA))).toBeLessThan(new Date().getFullYear());
  });
});

describe("eje de reserva y fechas antes de Cristo", () => {
  it("el eje de reserva empieza en el 3000 a. C., va ordenado y no tiene año 0", async () => {
    const { EJE_HIST_RESERVA } = await import("@/lib/core/historico");
    expect(EJE_HIST_RESERVA[0]).toBe(-3000);
    expect(EJE_HIST_RESERVA).toContain(-100);
    expect(EJE_HIST_RESERVA).not.toContain(0);
    expect([...EJE_HIST_RESERVA].sort((a, b) => a - b)).toEqual([...EJE_HIST_RESERVA]);
    expect(new Set(EJE_HIST_RESERVA).size).toBe(EJE_HIST_RESERVA.length);
    expect(EJE_HIST_RESERVA[EJE_HIST_RESERVA.length - 1]).toBe(2030);
  });

  it("un año a. C. del eje viaja a la base como fecha `BC` y se rotula como tal", () => {
    expect(fechaDeAsOf(asOfDeAnio(-3000))).toBe("3000-07-01 BC");
    expect(fechaDeAsOf(asOfDeAnio(-44))).toBe("0044-07-01 BC");
    expect(anioDeAsOf("0044-07-01 BC")).toBe(-44);
    expect(textoAnio(-3000)).toBe("3000 a. C.");
    // El año 0 no existe: no se manda a la base.
    expect(fechaDeAsOf(asOfDeAnio(0))).toBeNull();
  });
});

describe("textoFechaHist: los extremos de una vigencia, con su precisión", () => {
  it("el fin de año se lee igual con fin inclusivo (31-dic) y exclusivo (1-ene siguiente)", async () => {
    const { textoFechaHist } = await import("@/lib/core/historico");
    expect(textoFechaHist("1959-12-31", "year", "fin")).toBe("1959");
    expect(textoFechaHist("1960-01-01", "year", "fin")).toBe("1959");
    expect(textoFechaHist("1671-01-01", "year", "inicio")).toBe("1671");
  });

  it("el mes, igual: del último día o del primero fuera sale el mismo mes", async () => {
    const { textoFechaHist } = await import("@/lib/core/historico");
    expect(textoFechaHist("1959-12-31", "month", "fin")).toBe("dic 1959");
    expect(textoFechaHist("1960-01-01", "month", "fin")).toBe("dic 1959");
    expect(textoFechaHist("1959-03-01", "month", "inicio")).toBe("mar 1959");
  });

  it("con precisión de día el fin exclusivo enseña el último día en que valía", async () => {
    const { textoFechaHist } = await import("@/lib/core/historico");
    expect(textoFechaHist("1953-08-01", "day", "fin")).toBe("1953-07-31");
    expect(textoFechaHist("1923-09-12", "day", "inicio")).toBe("1923-09-12");
    expect(textoFechaHist("2000-03-01", "day", "fin")).toBe("2000-02-29");
  });

  it("antes de Cristo, y el paso del 1 d. C. al 1 a. C.", async () => {
    const { textoFechaHist } = await import("@/lib/core/historico");
    expect(textoFechaHist("0044-03-15 BC", "day", "inicio")).toBe("15 mar 44 a. C.");
    expect(textoFechaHist("-0044-03-15", "year", "inicio")).toBe("44 a. C.");
    expect(textoFechaHist("0001-01-01", "year", "fin")).toBe("1 a. C.");
    expect(textoFechaHist("0001-01-01", "day", "fin")).toBe("31 dic 1 a. C.");
    expect(textoFechaHist("0027-01-01 BC", "year", "fin")).toBe("28 a. C.");
  });

  it("lo que no sabe leer, o sin precisión, sale tal cual", async () => {
    const { textoFechaHist, textoVigenciaHist } = await import("@/lib/core/historico");
    expect(textoFechaHist("1959-12-31", "unknown", "fin")).toBe("1959-12-31");
    expect(textoFechaHist("1959-12-31", null, "fin")).toBe("1959-12-31");
    expect(textoFechaHist("ayer", "year", "fin")).toBe("ayer");
    expect(textoVigenciaHist({ desde: "1895-01-01", hasta: "1980-04-19", precision: "day" })).toBe(
      "1895-01-01 → 1980-04-18",
    );
    expect(textoVigenciaHist({ desde: null, hasta: "0007-01-01", precision: "year" })).toBe("? → 6");
    expect(textoVigenciaHist({ desde: null, hasta: null, precision: "year" })).toBe("sin fecha conocida");
  });
});
