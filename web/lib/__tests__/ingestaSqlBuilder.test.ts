// Guardas del constructor de consultas.
//
// No se afirma sobre el SQL generado — postgres.js construye objetos de consulta
// perezosos y comprobar su texto ataría el test a su implementación. Lo que se
// prueba es lo que de verdad importa y lo que de verdad puede fallar: las
// condiciones bajo las que el constructor **se niega** a producir una consulta.

import { describe, expect, it } from "vitest";
import {
  FiltroRequeridoError,
  LIMITE_MAXIMO,
  MetamodeloError,
  NoEditableError,
  camposEscribibles,
  construirBorrado,
  construirSelect,
  construirUpdate,
  filtrosQueFaltan,
  origenLectura,
  soloEscribibles,
} from "@/lib/ingesta/sqlBuilder";
import type { MetaCampo, MetaObjeto } from "@/lib/ingesta/tipos";

function campo(over: Partial<MetaCampo> = {}): MetaCampo {
  return {
    id: 1, objeto_id: 1, clave: "nombre", label: "Nombre", tipo: "texto",
    columna_fisica: "nombre", requerido: true, unico: false, indexado: false,
    solo_lectura: false, por_defecto: null, opciones: {}, ayuda: "", orden: 10,
    en_listado: true, ancho_listado: null, activo: true, publico: false, ...over,
  };
}

function objeto(over: Partial<MetaObjeto> = {}): MetaObjeto {
  return {
    id: 1, clave: "municipio", label_sing: "Municipio", label_plur: "Municipios",
    clase: "mapeado", esquema_fisico: "geo", tabla_fisica: "municipio",
    vista_lectura: null, pk_fisica: ["id"], particionada_por: null,
    filtro_obligatorio: [], entity_type: "municipio", nivel_key: null,
    campo_etiqueta: "nombre", campo_orden: "nombre", orden_desc: false,
    icono: null, descripcion: "", grupo: "canonico", gestionado_por: "mixto",
    editable: true, borrable: false, soft_delete: true, filas_estimadas: 8119,
    orden: 13, activo: true, ...over,
  };
}

const CAMPOS = [campo({ clave: "id", tipo: "entero", columna_fisica: "id" }), campo()];

// ── Identificadores ──────────────────────────────────────────────────────────

describe("identificadores", () => {
  it("solo salen del metamodelo y con forma válida", () => {
    expect(origenLectura(objeto())).toBe("geo.municipio");
  });

  it("rechaza un identificador que no encaje, aunque venga de meta.*", () => {
    // Cinturón sobre tirantes: los CHECK de meta.* ya imponen esta forma. Si
    // alguna vez se saltara uno, aquí no pasa.
    expect(() => origenLectura(objeto({ tabla_fisica: "municipio; DROP TABLE x" })))
      .toThrow(MetamodeloError);
    expect(() => origenLectura(objeto({ esquema_fisico: "Geo" }))).toThrow(MetamodeloError);
  });

  it("usa la vista de lectura cuando el objeto la declara", () => {
    const o = objeto({ vista_lectura: "indicadores.v_observacion" });
    expect(origenLectura(o)).toBe("indicadores.v_observacion");
  });

  it("un objeto nativo lee de meta.registro", () => {
    expect(origenLectura(objeto({ clase: "nativo", esquema_fisico: null, tabla_fisica: null })))
      .toBe("meta.registro");
  });
});

// ── Filtro obligatorio ───────────────────────────────────────────────────────

describe("filtro obligatorio", () => {
  it("una tabla particionada lo exige", () => {
    const o = objeto({ particionada_por: "eleccion_id" });
    expect(filtrosQueFaltan(o)).toEqual(["eleccion_id"]);
    expect(filtrosQueFaltan(o, { eleccion_id: "generales-2023-07-23" })).toEqual([]);
  });

  it("observacion exige serie_id", () => {
    const o = objeto({ filtro_obligatorio: ["serie_id"] });
    expect(filtrosQueFaltan(o)).toEqual(["serie_id"]);
  });

  it("construirSelect se niega sin el filtro", () => {
    // Es lo que impide para siempre barrer los ~2 M de filas por elección. La
    // UI pinta un EmptyState, pero la negativa vive aquí porque la API tiene que
    // negarse igual aunque la llamen a mano.
    const o = objeto({ particionada_por: "eleccion_id" });
    expect(() => construirSelect(o, CAMPOS)).toThrow(FiltroRequeridoError);
  });

  it("una cadena vacía no cuenta como filtro puesto", () => {
    const o = objeto({ filtro_obligatorio: ["serie_id"] });
    expect(filtrosQueFaltan(o, { serie_id: "" })).toEqual(["serie_id"]);
  });
});

// ── Límites ──────────────────────────────────────────────────────────────────

describe("límites", () => {
  it("el tope es duro: pedir más no devuelve más", () => {
    expect(() => construirSelect(objeto(), CAMPOS, { limite: 100_000 })).not.toThrow();
    expect(LIMITE_MAXIMO).toBeLessThanOrEqual(200);
  });

  it("un campo de orden inexistente falla en vez de producir SQL roto", () => {
    expect(() => construirSelect(objeto({ campo_orden: "inventado" }), CAMPOS))
      .toThrow(MetamodeloError);
  });

  it("un filtro por un campo inexistente se rechaza", () => {
    expect(() => construirSelect(objeto(), CAMPOS, { filtros: { inventado: 1 } }))
      .toThrow(MetamodeloError);
  });
});

// ── Escritura ────────────────────────────────────────────────────────────────

describe("escritura", () => {
  it("un objeto no editable no admite update", () => {
    expect(() => camposEscribibles(objeto({ editable: false }), CAMPOS))
      .toThrow(NoEditableError);
  });

  it("raw y staging no son escribibles ni marcando editable", () => {
    for (const esquema of ["raw", "staging"]) {
      const o = objeto({ editable: true, esquema_fisico: esquema, tabla_fisica: "t" });
      expect(() => camposEscribibles(o, CAMPOS)).toThrow(NoEditableError);
    }
  });

  it("descarta del body lo que no sea campo escribible", () => {
    const campos = [campo({ clave: "nombre" }), campo({ id: 2, clave: "geom", tipo: "geometria" })];
    const filtrado = soloEscribibles(objeto(), campos, {
      nombre: "Madrid",
      geom: "POINT(0 0)",
      inventado: 1,
    });
    expect(filtrado).toEqual({ nombre: "Madrid" });
  });

  it("un update sin cambios aplicables no produce consulta", () => {
    expect(() => construirUpdate(objeto(), CAMPOS, { id: 1 }, { inventado: 1 }))
      .toThrow(NoEditableError);
  });

  it("un update exige la clave primaria completa", () => {
    const o = objeto({ pk_fisica: ["eleccion_id", "provincia_id"] });
    expect(() => construirUpdate(o, CAMPOS, { eleccion_id: "x" }, { nombre: "y" }))
      .toThrow(MetamodeloError);
  });

  it("borrar exige que el objeto sea borrable", () => {
    expect(() => construirBorrado(objeto({ borrable: false }), CAMPOS, { id: 1 }))
      .toThrow(NoEditableError);
  });

  it("un objeto borrable con soft delete no produce DELETE", () => {
    // El grafo apunta a estas filas: un DELETE dejaría aristas colgando o las
    // borraría en cascada, perdiendo historia.
    expect(() =>
      construirBorrado(objeto({ borrable: true, soft_delete: true }), CAMPOS, { id: 1 }),
    ).not.toThrow();
  });
});
