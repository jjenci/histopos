import { describe, expect, it } from "vitest";
import {
  campoAZod,
  columnasGrid,
  esEditable,
  esErrorParseo,
  filaDeNativo,
  formatearValor,
  objetoAZod,
  parsearValor,
  validarAlta,
} from "@/lib/ingesta/metamodelo";
import { RegistroInvalidoError } from "@/lib/ingesta/errores";
import type { MetaCampo, MetaObjeto, TipoCampo } from "@/lib/ingesta/tipos";

function campo(over: Partial<MetaCampo> = {}): MetaCampo {
  return {
    id: 1,
    objeto_id: 1,
    clave: "nombre",
    label: "Nombre",
    tipo: "texto",
    columna_fisica: "nombre",
    requerido: true,
    unico: false,
    indexado: false,
    solo_lectura: false,
    por_defecto: null,
    opciones: {},
    ayuda: "",
    orden: 10,
    en_listado: true,
    ancho_listado: null,
    activo: true,
    publico: false,
    ...over,
  };
}

function objeto(over: Partial<MetaObjeto> = {}): MetaObjeto {
  return {
    id: 1,
    clave: "municipio",
    label_sing: "Municipio",
    label_plur: "Municipios",
    clase: "mapeado",
    esquema_fisico: "geo",
    tabla_fisica: "municipio",
    vista_lectura: null,
    pk_fisica: ["id"],
    particionada_por: null,
    filtro_obligatorio: [],
    entity_type: "municipio",
    nivel_key: "municipio",
    campo_etiqueta: "nombre",
    campo_orden: "nombre",
    orden_desc: false,
    icono: null,
    descripcion: "",
    grupo: "canonico",
    gestionado_por: "mixto",
    editable: true,
    borrable: false,
    soft_delete: true,
    filas_estimadas: 8119,
    orden: 13,
    activo: true,
    ...over,
  };
}

// ── campoAZod ────────────────────────────────────────────────────────────────

describe("campoAZod", () => {
  it("texto respeta max y patrón", () => {
    const z = campoAZod(campo({ opciones: { max: 5, patron: "^[a-z]+$" } }));
    expect(z.safeParse("abc").success).toBe(true);
    expect(z.safeParse("abcdef").success).toBe(false);
    expect(z.safeParse("ABC").success).toBe(false);
  });

  it("entero rechaza decimales y respeta el rango", () => {
    const z = campoAZod(campo({ tipo: "entero", opciones: { min: 0, max: 10 } }));
    expect(z.safeParse(5).success).toBe(true);
    expect(z.safeParse(5.5).success).toBe(false);
    expect(z.safeParse(-1).success).toBe(false);
    expect(z.safeParse(11).success).toBe(false);
  });

  it("fecha exige AAAA-MM-DD", () => {
    const z = campoAZod(campo({ tipo: "fecha" }));
    expect(z.safeParse("2026-08-04").success).toBe(true);
    expect(z.safeParse("04/08/2026").success).toBe(false);
  });

  it("enum acepta solo sus valores", () => {
    const z = campoAZod(
      campo({ tipo: "enum", opciones: { valores: [{ valor: "a" }, { valor: "b" }] } }),
    );
    expect(z.safeParse("a").success).toBe(true);
    expect(z.safeParse("c").success).toBe(false);
  });

  it("un enum sin valores degrada a texto en vez de aceptarlo todo con cara de enum", () => {
    const z = campoAZod(campo({ tipo: "enum", opciones: {} }));
    expect(z.safeParse("lo que sea").success).toBe(true);
    expect(z.safeParse(42).success).toBe(false);
  });

  it("geometría no admite ningún valor: la escribe el pipeline, no la web", () => {
    const z = campoAZod(campo({ tipo: "geometria" }));
    expect(z.safeParse("POINT(0 0)").success).toBe(false);
    expect(z.safeParse(null).success).toBe(false);
  });

  it("un campo no requerido admite null explícito", () => {
    const z = campoAZod(campo({ requerido: false }));
    expect(z.safeParse(null).success).toBe(true);
    expect(z.safeParse(undefined).success).toBe(true);
  });

  it("un campo requerido no admite null", () => {
    expect(campoAZod(campo({ requerido: true })).safeParse(null).success).toBe(false);
  });
});

// ── objetoAZod ───────────────────────────────────────────────────────────────

describe("objetoAZod", () => {
  const campos = [
    campo({ clave: "nombre", requerido: true }),
    campo({ id: 2, clave: "poblacion", tipo: "entero", requerido: false }),
    campo({ id: 3, clave: "geom", tipo: "geometria", requerido: false }),
    campo({ id: 4, clave: "codigo_ine", solo_lectura: true }),
  ];

  it("solo incluye los campos escribibles", () => {
    const z = objetoAZod(objeto(), campos);
    const forma = Object.keys(z.shape);
    expect(forma).toContain("nombre");
    expect(forma).toContain("poblacion");
    expect(forma).not.toContain("geom");
    expect(forma).not.toContain("codigo_ine");
  });

  it("rechaza claves que no están en el metamodelo, no las ignora", () => {
    // Aceptarlas y descartarlas en silencio haría creer que se guardó algo que no.
    const r = objetoAZod(objeto(), campos).safeParse({ nombre: "Madrid", inventado: 1 });
    expect(r.success).toBe(false);
  });

  it("en modo parcial no exige los obligatorios", () => {
    const z = objetoAZod(objeto(), campos, { parcial: true });
    expect(z.safeParse({ poblacion: 100 }).success).toBe(true);
    expect(objetoAZod(objeto(), campos).safeParse({ poblacion: 100 }).success).toBe(false);
  });

  it("un objeto no editable no expone ningún campo", () => {
    const z = objetoAZod(objeto({ editable: false }), campos);
    expect(Object.keys(z.shape)).toHaveLength(0);
  });
});

// ── validarAlta ──────────────────────────────────────────────────────────────

describe("validarAlta", () => {
  const campos = [
    campo({ clave: "nombre", requerido: true }),
    campo({ id: 2, clave: "poblacion", tipo: "entero", requerido: false }),
    campo({
      id: 3,
      clave: "estado",
      tipo: "enum",
      requerido: false,
      opciones: { valores: [{ valor: "alta", label: "Alta" }] },
    }),
  ];
  const invalido = (datos: Record<string, unknown>) => {
    try {
      validarAlta(objeto(), campos, datos);
    } catch (e) {
      return e;
    }
    return null;
  };

  it("devuelve los datos cuando cumplen el metamodelo", () => {
    const datos = { nombre: "Madrid", poblacion: 3_300_000, estado: null };
    expect(validarAlta(objeto(), campos, datos)).toEqual(datos);
  });

  it("rechaza tipo equivocado, obligatorio ausente y valor fuera del enum", () => {
    // Lo que un POST directo guardaba sin más cuando solo validaba el formulario.
    for (const datos of [
      { nombre: "Madrid", poblacion: "muchos" },
      { poblacion: 10 },
      { nombre: "Madrid", estado: "inventado" },
      { nombre: "Madrid", inventado: 1 },
    ]) {
      const e = invalido(datos);
      expect(e).toBeInstanceOf(RegistroInvalidoError);
      expect((e as RegistroInvalidoError).issues.length).toBeGreaterThan(0);
    }
  });

  it("rechaza el cuerpo vacío aunque no haya ningún obligatorio", () => {
    // zod lo da por bueno, y en un objeto mapeado acababa en un INSERT sin columnas.
    const opcionales = [campo({ clave: "nombre", requerido: false })];
    expect(() => validarAlta(objeto(), opcionales, {})).toThrow(RegistroInvalidoError);
  });

  it("un obligatorio desactivado no se exige ni se acepta", () => {
    const conInactivo = [...campos, campo({ id: 9, clave: "viejo", requerido: true, activo: false })];
    expect(validarAlta(objeto(), conInactivo, { nombre: "Madrid" })).toEqual({ nombre: "Madrid" });
    expect(invalido({ nombre: "Madrid", viejo: "x" })).toBeInstanceOf(RegistroInvalidoError);
  });
});

// ── filaDeNativo ─────────────────────────────────────────────────────────────

describe("filaDeNativo", () => {
  it("aplana el documento junto a las columnas de la fila", () => {
    expect(
      filaDeNativo({ id: "u1", entity_id: "e1", clave_natural: "k", valores: { nombre: "A" } }),
    ).toEqual({ id: "u1", entity_id: "e1", clave_natural: "k", nombre: "A" });
  });

  it("un campo nativo llamado `id` no pisa el id real de la fila", () => {
    const fila = filaDeNativo({
      id: "u1",
      entity_id: "e1",
      clave_natural: "k",
      valores: { id: "falso", entity_id: "otro", clave_natural: "x", nombre: "A" },
    });
    expect(fila).toMatchObject({ id: "u1", entity_id: "e1", clave_natural: "k", nombre: "A" });
  });

  it("tolera un documento nulo", () => {
    expect(filaDeNativo({ id: "u1", entity_id: "e1", clave_natural: null, valores: null })).toEqual({
      id: "u1",
      entity_id: "e1",
      clave_natural: null,
    });
  });
});

// ── esEditable ───────────────────────────────────────────────────────────────

describe("esEditable", () => {
  it("raw y staging nunca son escribibles, aunque el objeto diga editable", () => {
    // Son evidencia y linaje: editarlos rompería la trazabilidad de la que
    // cuelga todo lo demás. Por eso la comprobación no depende de un flag.
    for (const esquema of ["raw", "staging"]) {
      const o = objeto({ editable: true, esquema_fisico: esquema, tabla_fisica: "x" });
      expect(esEditable(o, campo())).toBe(false);
    }
  });

  it("los esquemas de la lista blanca sí", () => {
    for (const esquema of ["geo", "elections", "indicadores", "analysis", "world", "meta"]) {
      const o = objeto({ editable: true, esquema_fisico: esquema, tabla_fisica: "x" });
      expect(esEditable(o, campo())).toBe(true);
    }
  });

  it("un objeto nativo es escribible sin tabla física", () => {
    const o = objeto({ clase: "nativo", esquema_fisico: null, tabla_fisica: null });
    expect(esEditable(o, campo())).toBe(true);
  });

  it("las cuatro condiciones son acumulativas", () => {
    expect(esEditable(objeto({ editable: false }), campo())).toBe(false);
    expect(esEditable(objeto(), campo({ solo_lectura: true }))).toBe(false);
    expect(esEditable(objeto(), campo({ tipo: "geometria" }))).toBe(false);
  });
});

// ── columnasGrid ─────────────────────────────────────────────────────────────

describe("columnasGrid", () => {
  it("ordena, filtra las ocultas y excluye geometrías", () => {
    const cols = columnasGrid([
      campo({ clave: "b", orden: 20 }),
      campo({ id: 2, clave: "a", orden: 10 }),
      campo({ id: 3, clave: "oculto", orden: 5, en_listado: false }),
      campo({ id: 4, clave: "geom", orden: 1, tipo: "geometria" }),
      campo({ id: 5, clave: "inactivo", orden: 2, activo: false }),
    ]);
    expect(cols.map((c) => c.clave)).toEqual(["a", "b"]);
  });

  it("marca las numéricas para poder alinearlas a la derecha", () => {
    const cols = columnasGrid([
      campo({ clave: "n", tipo: "entero" }),
      campo({ id: 2, clave: "t", tipo: "texto" }),
    ]);
    expect(cols.find((c) => c.clave === "n")?.numerica).toBe(true);
    expect(cols.find((c) => c.clave === "t")?.numerica).toBe(false);
  });
});

// ── formatear / parsear ──────────────────────────────────────────────────────

describe("formatearValor", () => {
  it("null se ve como hueco, no como vacío ambiguo", () => {
    expect(formatearValor(campo(), null)).toBe("—");
  });

  it("la geometría no vuelca el WKT: son megabytes por fila", () => {
    expect(formatearValor(campo({ tipo: "geometria" }), "MULTIPOLYGON(((...)))")).toBe(
      "◆ geometría",
    );
  });

  it("booleanos en español", () => {
    expect(formatearValor(campo({ tipo: "booleano" }), true)).toBe("sí");
    expect(formatearValor(campo({ tipo: "booleano" }), false)).toBe("no");
  });
});

describe("parsearValor", () => {
  it("la cadena vacía es null, no cadena vacía", () => {
    // Borrar una celda significa "sin valor". Guardar "" crearía una tercera
    // categoría que nadie quiere distinguir después.
    expect(parsearValor(campo({ requerido: false }), "   ")).toBeNull();
  });

  it("la cadena vacía en un campo obligatorio es un error", () => {
    const r = parsearValor(campo({ requerido: true }), "");
    expect(esErrorParseo(r)).toBe(true);
  });

  it("acepta coma decimal, que es lo que se teclea en español", () => {
    expect(parsearValor(campo({ tipo: "numero" }), "3,5")).toBe(3.5);
  });

  it("rechaza un entero con decimales", () => {
    expect(esErrorParseo(parsearValor(campo({ tipo: "entero" }), "3,5"))).toBe(true);
  });

  it("rechaza JSON inválido en vez de guardarlo como texto", () => {
    expect(esErrorParseo(parsearValor(campo({ tipo: "json" }), "{no"))).toBe(true);
    expect(parsearValor(campo({ tipo: "json" }), '{"a":1}')).toEqual({ a: 1 });
  });

  const tipos: TipoCampo[] = ["texto", "entero", "numero", "booleano", "fecha", "json"];
  it("ningún tipo revienta con una cadena vacía", () => {
    for (const tipo of tipos) {
      expect(() => parsearValor(campo({ tipo, requerido: false }), "")).not.toThrow();
    }
  });
});
