// La expresión por defecto y los alias salen del registro de metadatos del dato: aquí, el
// fixture de la BD del PC que `vitest.setup.ts` registra para toda la suite.
import { afterEach, describe, it, expect } from "vitest";
import fixture from "./fixtures/metaDato.json";
import {
  claveEfectiva,
  partirClaveEfectiva,
  contiene,
  hayDimensiones,
  separarDimensiones,
  cumpleDefecto,
  esExpresionDefecto,
  expresionDefectoDe,
} from "@/lib/core/claveIndicador";
import {
  esAlias,
  metaDatoDe,
  registrarMetaDato,
  resolverAlias,
  vaciarMetaDato,
  type MetaDato,
} from "@/lib/core/metaDato";
import { claveOverride } from "@/lib/core/overrides";

describe("core/claveIndicador — la clave con la que viaja un indicador", () => {
  it("sin dimensiones la clave ES el código pelado", () => {
    // Es lo que hace retrocompatible todo lo demás: ni una clave existente
    // cambia, ni en memoria, ni en los escenarios guardados, ni en los overrides.
    expect(claveEfectiva("pib")).toBe("pib");
    expect(claveEfectiva("pib", null)).toBe("pib");
    expect(claveEfectiva("pib", {})).toBe("pib");
  });

  it("el orden de las dimensiones no cambia la clave", () => {
    const a = claveEfectiva("pib", { moneda: "int$", normalizacion: "per_capita" });
    const b = claveEfectiva("pib", { normalizacion: "per_capita", moneda: "int$" });
    expect(a).toBe(b);
    expect(a).toBe("pib#moneda=int$,normalizacion=per_capita");
  });

  it("se deshace sin perder nada", () => {
    const dims = { conversion: "ppa", normalizacion: "per_capita" };
    expect(partirClaveEfectiva(claveEfectiva("pib", dims))).toEqual({
      codigo: "pib",
      dimensiones: dims,
    });
    expect(partirClaveEfectiva("poblacion")).toEqual({
      codigo: "poblacion",
      dimensiones: null,
    });
  });

  it("convive con el separador de los overrides", () => {
    // `overrides.ts` parte por el PRIMER `@` y el payload de dimensiones no lleva
    // ninguno, así que un override sobre una expresión concreta sigue siendo legible.
    const clave = claveEfectiva("pib", { normalizacion: "per_capita" });
    expect(claveOverride(clave, "2015")).toBe("pib#normalizacion=per_capita@2015");
    expect(clave).not.toContain("@");
  });

  it("`contiene` tiene las mismas semánticas que el `@>` de Postgres", () => {
    const dims = { normalizacion: "per_capita", conversion: "ppa", moneda: "int$" };
    expect(contiene(dims, {})).toBe(true);
    expect(contiene(dims, { conversion: "ppa" })).toBe(true);
    expect(contiene(dims, { conversion: "mercado" })).toBe(false);
    expect(contiene(null, { conversion: "ppa" })).toBe(false);
    expect(contiene(null, {})).toBe(true);
  });

  it("hayDimensiones distingue vacío de ausente", () => {
    expect(hayDimensiones(undefined)).toBe(false);
    expect(hayDimensiones({})).toBe(false);
    expect(hayDimensiones({ moneda: "USD" })).toBe(true);
  });
});

describe("separarDimensiones: ejes cuya ausencia es un valor (migración 093)", () => {
  it("sin pedir sexo, la serie NO debe llevarlo: ambos sexos es la ausencia", () => {
    expect(separarDimensiones({ normalizacion: "total" })).toEqual({
      contiene: { normalizacion: "total" },
      ausentes: ["sexo", "frecuencia", "fuente_energia", "referencia"],
    });
    expect(separarDimensiones(null)).toEqual({ contiene: {}, ausentes: ["sexo", "frecuencia", "fuente_energia", "referencia"] });
  });

  it("sexo=total es lo mismo que no pedirlo (la BD no admite ese valor)", () => {
    expect(separarDimensiones({ sexo: "total" })).toEqual({ contiene: {}, ausentes: ["sexo", "frecuencia", "fuente_energia", "referencia"] });
  });

  it("pedir un sexo concreto filtra por contención y sigue exigiendo la frecuencia principal", () => {
    expect(separarDimensiones({ normalizacion: "total", sexo: "mujeres" })).toEqual({
      contiene: { normalizacion: "total", sexo: "mujeres" },
      ausentes: ["frecuencia", "fuente_energia", "referencia"],
    });
  });

  it("frecuencia (094): pedir la trimestral la filtra; principal equivale a no pedirla", () => {
    expect(separarDimensiones({ frecuencia: "trimestral" })).toEqual({
      contiene: { frecuencia: "trimestral" },
      ausentes: ["sexo", "fuente_energia", "referencia"],
    });
    expect(separarDimensiones({ frecuencia: "principal" })).toEqual({
      contiene: {},
      ausentes: ["sexo", "frecuencia", "fuente_energia", "referencia"],
    });
  });

  it("fuente_energia (125): sin pedirla, solo la generación TOTAL; total equivale a no pedirla", () => {
    expect(separarDimensiones({ fuente_energia: "solar" })).toEqual({
      contiene: { fuente_energia: "solar" },
      ausentes: ["sexo", "frecuencia", "referencia"],
    });
    expect(separarDimensiones({ fuente_energia: "total", frecuencia: "mensual" })).toEqual({
      contiene: { frecuencia: "mensual" },
      ausentes: ["sexo", "fuente_energia", "referencia"],
    });
  });
});

describe("referencia (143): sin la clave, el dato es de las fronteras actuales", () => {
  it("pedir a secas (o `actual`) exige que la serie NO lleve el eje", () => {
    expect(separarDimensiones({ normalizacion: "total", referencia: "actual" })).toEqual({
      contiene: { normalizacion: "total" },
      ausentes: ["sexo", "frecuencia", "fuente_energia", "referencia"],
    });
  });

  it("`epoca` filtra por contención: solo las series repartidas", () => {
    expect(separarDimensiones({ metodo: "estimacion_historica", referencia: "epoca" })).toEqual({
      contiene: { metodo: "estimacion_historica", referencia: "epoca" },
      ausentes: ["sexo", "frecuencia", "fuente_energia"],
    });
  });

  it("la clave efectiva distingue la serie repartida de la de fronteras actuales", () => {
    expect(claveEfectiva("poblacion", { normalizacion: "total", referencia: "epoca" })).toBe(
      "poblacion#normalizacion=total,referencia=epoca",
    );
    expect(claveEfectiva("poblacion", { normalizacion: "total" })).toBe("poblacion");
  });
});

describe("cumpleDefecto: la expresión que se sirve «a secas» (migración 097)", () => {
  const POBLACION = { normalizacion: "total", grupo_edad: null, zona: null };

  it("una clave con valor tiene que coincidir", () => {
    expect(cumpleDefecto({ normalizacion: "total" }, POBLACION)).toBe(true);
    expect(cumpleDefecto({ normalizacion: "por_km2" }, POBLACION)).toBe(false);
  });

  it("una clave a null tiene que estar AUSENTE: población a secas no es la de 0-14 años", () => {
    expect(cumpleDefecto({ normalizacion: "total", grupo_edad: "0_14" }, POBLACION)).toBe(false);
    expect(cumpleDefecto({ normalizacion: "pct_de_poblacion", zona: "urbana" }, POBLACION)).toBe(false);
  });

  it("los ejes que el defecto no nombra no cuentan (sexo lo resuelve su ausencia)", () => {
    expect(cumpleDefecto({ normalizacion: "total", sexo: "mujeres" }, POBLACION)).toBe(true);
  });

  it("sin defecto, todo lo cumple", () => {
    expect(cumpleDefecto({ normalizacion: "per_capita" }, {})).toBe(true);
    expect(cumpleDefecto(null, null)).toBe(true);
  });
});

describe("población histórica (migración 138): una expresión de `poblacion`, no un indicador", () => {
  const { codigo, dimensiones } = resolverAlias("poblacion_historica");

  it("el código viejo de un enlace o un escenario cae en `poblacion` con su expresión", () => {
    expect(codigo).toBe("poblacion");
    expect(dimensiones).toEqual({ normalizacion: "total", metodo: "estimacion_historica" });
  });

  it("no es la población a secas: tiene su propia clave, su caché y su eje de tiempo", () => {
    expect(cumpleDefecto(dimensiones, expresionDefectoDe("poblacion"))).toBe(false);
    expect(claveEfectiva(codigo, dimensiones)).toBe("poblacion#metodo=estimacion_historica,normalizacion=total");
    expect(claveEfectiva("poblacion", { normalizacion: "total" })).toBe("poblacion");
  });
});

describe("expresión por defecto y alias desde la BD (registro de metadatos)", () => {
  const FIXTURE = metaDatoDe(fixture) as MetaDato;
  afterEach(() => registrarMetaDato(FIXTURE));

  /** El fixture con un cambio que solo existe en la BD. */
  const conCambio = (cambio: (m: { indicadores: Record<string, unknown>; alias: Record<string, unknown> }) => void) => {
    const copia = JSON.parse(JSON.stringify(fixture));
    cambio(copia);
    return metaDatoDe(copia) as MetaDato;
  };

  it("con el fixture, cada indicador da la expresión por defecto de la BD", () => {
    for (const [codigo, m] of Object.entries(FIXTURE.indicadores)) {
      expect(expresionDefectoDe(codigo)).toEqual(m.expresionDefecto);
    }
    expect(expresionDefectoDe("pib")).toEqual({
      normalizacion: "total", conversion: "mercado", precios: "corrientes", moneda: "USD",
    });
    expect(expresionDefectoDe("inexistente")).toBeUndefined();
    expect(expresionDefectoDe("constructor")).toBeUndefined();
  });

  it("un defecto que cambia en la BD cambia la clave sin tocar el código", () => {
    registrarMetaDato(conCambio((m) => {
      (m.indicadores.co2 as Record<string, unknown>).expresionDefecto = { normalizacion: "total" };
    }));
    expect(claveEfectiva("co2", { normalizacion: "total" })).toBe("co2");
    expect(claveEfectiva("co2", { normalizacion: "per_capita" })).toBe("co2#normalizacion=per_capita");
  });

  it("un defecto que la BD quita deja de serlo", () => {
    registrarMetaDato(conCambio((m) => {
      delete (m.indicadores.co2 as Record<string, unknown>).expresionDefecto;
    }));
    expect(expresionDefectoDe("co2")).toBeUndefined();
    expect(esExpresionDefecto("co2", { normalizacion: "per_capita" })).toBe(false);
  });

  it("con el registro vacío (BD que no contesta) no hay copia en código: ni defecto ni alias", () => {
    const pibDefecto = { normalizacion: "total", conversion: "mercado", precios: "corrientes", moneda: "USD" };
    vaciarMetaDato();
    expect(expresionDefectoDe("pib")).toBeUndefined();
    // La clave lleva la expresión entera: sigue siendo válida, solo que no es la corta.
    expect(claveEfectiva("pib", pibDefecto)).toBe(
      "pib#conversion=mercado,moneda=USD,normalizacion=total,precios=corrientes",
    );
    expect(esAlias("pib_ppp")).toBe(false);
    expect(resolverAlias("pib_ppp")).toEqual({ codigo: "pib_ppp", dimensiones: null });
    // Al llegar el bloque, todo vuelve a ser lo de la BD.
    registrarMetaDato(FIXTURE);
    expect(claveEfectiva("pib", pibDefecto)).toBe("pib");
    expect(resolverAlias("pib_ppp").codigo).toBe("pib");
  });

  it("los alias son los de la BD: uno nuevo se traduce, uno quitado deja de serlo", () => {
    registrarMetaDato(conCambio((m) => {
      m.alias.densidad_vieja = { codigo: "poblacion", dimensiones: { normalizacion: "por_km2" } };
      delete m.alias.densidad;
    }));
    expect(esAlias("densidad_vieja")).toBe(true);
    expect(resolverAlias("densidad_vieja")).toEqual({ codigo: "poblacion", dimensiones: { normalizacion: "por_km2" } });
    expect(esAlias("densidad")).toBe(false);
    expect(resolverAlias("densidad")).toEqual({ codigo: "densidad", dimensiones: null });
  });
});
