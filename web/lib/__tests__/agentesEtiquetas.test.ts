import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  etiquetaColumna,
  etiquetaFaceta,
  etiquetaGrupoRelacion,
  etiquetaNivel,
  etiquetaNivelCodigo,
  etiquetaNivelesAgente,
  etiquetaRelacionFila,
  etiquetaTipoRelacion,
  grupoColumnas,
  licenciaDeFila,
  mensajeErrorAgentes,
  nombreDeEnlace,
  nombreDeFicha,
  nombreDeResumen,
  nombreDeUbicacion,
  valorDeCelda,
} from "@/lib/agentes/etiquetas";
import type { FichaAgente } from "@/lib/agentes/tipos";
import { registrarCatalogo, vaciarCatalogos } from "@/lib/i18n/catalogo";
import "@/lib/i18n/en/registro";

// Lo que el explorador pinta de una respuesta en español: en inglés, por catálogo o diccionario;
// en español, tal cual llega, que es lo que garantiza que esa interfaz no cambia.

beforeAll(() => {
  registrarCatalogo("en", {
    nivel: { label_sing: { provincia: "Province", nacion: "Country", municipio: "Municipality" } },
    // Las etiquetas del catálogo de niveles por ámbito (169), por su texto: traduccion-load.
    nivel_local: {
      etiqueta: { Región: "Region", Regiones: "Regions", Estado: "State", Provincia: "Province (local)", País: "Country (local)" },
    },
    region: { nombre: { "Europa Meridional": "Southern Europe" } },
    iso_3166_1_alpha3: { nombre: { DEU: "Germany" } },
    indicador: { nombre: { pib: "GDP" } },
    unidad: { etiqueta: { personas: "people" } },
    licencia: { license: { ine: "Reuse with attribution" } },
    meta_faceta: { label: { "entidad/hijos": "Divisions" } },
    meta_tipo_relacion: { label: { aliado: "ally of" }, label_inversa: { aliado: "has as ally" } },
    hist_vocab: {
      label: {
        "relation_type/colony_of": "colony of",
        "confidence/certain": "Certain",
        "certainty/approximate": "Approximate",
        "precision/century": "Century",
        "succession_kind/merger": "Merger",
        "tenure_role/ruler": "Ruler",
        "participant_role/victor": "Victor",
      },
      label_inversa: { "relation_type/colony_of": "has as a colony" },
    },
  });
});
afterAll(vaciarCatalogos);

const FICHA = {
  urn: "entidad:iso_3166_1_alpha3:DEU",
  nombre: "Alemania",
  tipo: { clave: "entidad" },
  codigos: [{ esquema: "iso_3166_1_alpha3", codigo: "DEU", primario: true, vigencia: "(,)" }],
} as unknown as FichaAgente;

describe("en español todo sale como llega", () => {
  it("niveles, relaciones, nombres y celdas", () => {
    expect(etiquetaNivel(null, 3, "es")).toBe("División de nivel 3");
    expect(etiquetaNivel("Provincia", 2, "es")).toBe("Provincia");
    expect(
      etiquetaNivelesAgente(
        [
          { fuente_id: "ine", profundidad: 2, label: "Provincia" },
          { fuente_id: "gb", profundidad: 2, label: null },
        ],
        "es",
      ),
    ).toBe("Provincia · ine | División de nivel 2 · gb");
    expect(etiquetaNivelCodigo("pais", "es")).toBe("pais");
    expect(etiquetaRelacionFila({ id: "j:1", tipo: "contiene", etiqueta: "dentro de", direccion: "entrante" }, "es")).toBe("dentro de");
    expect(nombreDeFicha(FICHA, "es")).toBe("Alemania");
    expect(valorDeCelda("relaciones", "direccion", { direccion: "saliente" }, "es")).toBe("saliente");
    expect(etiquetaColumna("hijos", { clave: "nombre", label: "Nombre" }, "es")).toBe("Nombre");
    expect(mensajeErrorAgentes(Object.assign(new Error("No hay ninguna entidad X"), { codigo: "not_found" }), "es")).toBe(
      "No hay ninguna entidad X",
    );
  });
});

describe("relaciones de la jerarquía de la 189: soberanía y país de hoy (fase 6, H11)", () => {
  const fila = (tipo: string, direccion: string) => ({ id: "j:7", tipo, etiqueta: tipo, direccion });
  it("con rótulo en los dos sentidos y en los dos idiomas, no la clave en crudo", () => {
    expect(etiquetaRelacionFila(fila("soberania", "entrante"), "es")).toBe("bajo soberanía de");
    expect(etiquetaRelacionFila(fila("soberania", "saliente"), "es")).toBe("soberano de");
    expect(etiquetaRelacionFila(fila("pais_actual", "entrante"), "es")).toBe("su país de hoy es");
    expect(etiquetaRelacionFila(fila("pais_actual", "saliente"), "es")).toBe("país de hoy de");
    expect(etiquetaRelacionFila(fila("soberania", "entrante"), "en")).toBe("under the sovereignty of");
    expect(etiquetaRelacionFila(fila("soberania", "saliente"), "en")).toBe("sovereign of");
    expect(etiquetaRelacionFila(fila("pais_actual", "entrante"), "en")).toBe("present-day country is");
    expect(etiquetaRelacionFila(fila("pais_actual", "saliente"), "en")).toBe("present-day country of");
    expect(valorDeCelda("relaciones", "etiqueta", fila("soberania", "entrante"), "es")).toBe("bajo soberanía de");
  });

  it("también en el desplegable del filtro, que no distingue el sentido", () => {
    const tipo = (clave: string, grupo = "Jerarquía territorial") => ({ clave, label: clave, grupo });
    expect(etiquetaTipoRelacion(tipo("soberania"), "es")).toBe("soberano de");
    expect(etiquetaTipoRelacion(tipo("pais_actual"), "es")).toBe("país de hoy de");
    expect(etiquetaTipoRelacion(tipo("soberania"), "en")).toBe("sovereign of");
    expect(etiquetaTipoRelacion(tipo("pais_actual"), "en")).toBe("present-day country of");
    expect(etiquetaTipoRelacion(tipo("contiene"), "es")).toBe("contiene");
    expect(etiquetaTipoRelacion(tipo("soberania", "Otras relaciones"), "es")).toBe("soberania");
  });

  it("los demás tipos, como antes: `contiene` por la consulta, otro tipo de la jerarquía tal cual, y el grafo por su catálogo", () => {
    expect(etiquetaRelacionFila({ id: "j:1", tipo: "contiene", etiqueta: "dentro de", direccion: "entrante" }, "es")).toBe("dentro de");
    expect(etiquetaRelacionFila({ id: "j:1", tipo: "contiene", etiqueta: "contiene", direccion: "saliente" }, "en")).toBe("contains");
    expect(etiquetaRelacionFila({ id: "j:1", tipo: "otra", etiqueta: "otra", direccion: "entrante" }, "en")).toBe("otra");
    // Solo la jerarquía: una relación del grafo o política con esa clave no toma estos rótulos.
    expect(etiquetaRelacionFila({ id: "h:1", tipo: "soberania", etiqueta: "x", direccion: "entrante" }, "es")).toBe("x");
  });
});

describe("niveles en inglés (fase 3, C12a, NIV-73)", () => {
  it("la etiqueta curada, por su texto en el catálogo de nivel_local; sin traducción, tal cual", () => {
    // Ya no por una tabla de etiquetas españolas a las claves de geo.nivel: «Provincia» es la del
    // catálogo de nivel_local, como «Región» o «Estado».
    expect(etiquetaNivel("Provincia", 2, "en")).toBe("Province (local)");
    expect(etiquetaNivel("País", 0, "en")).toBe("Country (local)");
    expect(etiquetaNivel("Región", 1, "en")).toBe("Region");
    expect(etiquetaNivel("Regiones", 1, "en")).toBe("Regions");
    expect(etiquetaNivel("Estado", 1, "en")).toBe("State");
    expect(etiquetaNivel("Región", 1, "es")).toBe("Región");
    expect(etiquetaNivel("Länder", 1, "en")).toBe("Länder");
  });
  it("sin etiqueta curada, por su profundidad (ya no se reconoce «División de nivel N» por su texto)", () => {
    expect(etiquetaNivel(null, 3, "en")).toBe("Level 3 division");
    expect(etiquetaNivel("", 2, "en")).toBe("Level 2 division");
    // El literal de antes es una etiqueta más: si no está en el catálogo, sale tal cual.
    expect(etiquetaNivel("División de nivel 3", 3, "en")).toBe("División de nivel 3");
    expect(etiquetaNivel(null, null, "en")).toBeNull();
  });
  it("el detalle de una entidad: su nivel en cada cartografía, con la fuente", () => {
    expect(
      etiquetaNivelesAgente(
        [
          { fuente_id: "ine", profundidad: 2, label: "Provincia" },
          { fuente_id: "gb", profundidad: 2, label: null },
        ],
        "en",
      ),
    ).toBe("Province (local) · ine | Level 2 division · gb");
    expect(etiquetaNivelesAgente([], "en")).toBeNull();
    expect(etiquetaNivelesAgente(null, "en")).toBeNull();
  });
  it("la columna nivel de las hijas: la etiqueta curada o su profundidad, también en español", () => {
    expect(valorDeCelda("hijos", "nivel", { nivel: "Región", nivel_profundidad: 1 }, "en")).toBe("Region");
    expect(valorDeCelda("hijos", "nivel", { nivel: null, nivel_profundidad: 3 }, "en")).toBe("Level 3 division");
    expect(valorDeCelda("hijos", "nivel", { nivel: null, nivel_profundidad: 3 }, "es")).toBe("División de nivel 3");
  });
  it("por código: el diccionario si lo tiene y, si no, el catálogo de geo.nivel por su clave", () => {
    expect(etiquetaNivelCodigo("pais", "en")).toBe("Country");
    expect(etiquetaNivelCodigo("nacional", "en")).toBe("national");
    expect(etiquetaNivelCodigo("mundo", "en")).toBe("world");
    expect(etiquetaNivelCodigo("municipio", "en")).toBe("Municipality");
    expect(etiquetaNivelCodigo("adm1", "en")).toBe("adm1");
  });
});

describe("relaciones en inglés", () => {
  it("cada parte del modelo con su vocabulario y su sentido", () => {
    expect(etiquetaRelacionFila({ id: "j:1", tipo: "contiene", direccion: "saliente" }, "en")).toBe("contains");
    expect(etiquetaRelacionFila({ id: "j:1", tipo: "contiene", direccion: "entrante" }, "en")).toBe("within");
    expect(etiquetaRelacionFila({ id: "r:2", tipo: "aliado", etiqueta: "aliado de", direccion: "entrante" }, "en")).toBe("has as ally");
    expect(etiquetaRelacionFila({ id: "h:3", tipo: "colony_of", etiqueta: "colonia de", direccion: "saliente" }, "en")).toBe("colony of");
    expect(etiquetaRelacionFila({ id: "h:3", tipo: "colony_of", etiqueta: "colonia de", direccion: "entrante" }, "en")).toBe("has as a colony");
  });
  it("sin traducción, la etiqueta en español", () => {
    expect(etiquetaRelacionFila({ id: "h:4", tipo: "nuevo", etiqueta: "nuevo de", direccion: "saliente" }, "en")).toBe("nuevo de");
  });
  it("el desplegable, por grupo", () => {
    expect(etiquetaGrupoRelacion("Relaciones políticas", "en")).toBe("Political relationships");
    expect(etiquetaTipoRelacion({ clave: "contiene", label: "contiene", grupo: "Jerarquía territorial" }, "en")).toBe("contains");
    expect(etiquetaTipoRelacion({ clave: "colony_of", label: "colonia de", grupo: "Relaciones políticas" }, "en")).toBe("colony of");
    expect(etiquetaTipoRelacion({ clave: "aliado", label: "aliado de", grupo: "Otras relaciones" }, "en")).toBe("ally of");
  });
});

describe("nombres en inglés", () => {
  it("una ubicación de /api/ubicaciones: país por su ISO-3, zona por su nombre, topónimo tal cual", () => {
    expect(nombreDeUbicacion("Alemania", "iso_3166_1_alpha3", "DEU", "en")).toBe("Germany");
    expect(nombreDeUbicacion("Europa Meridional", "un_m49", "039", "en")).toBe("Southern Europe");
    expect(nombreDeUbicacion("Cataluña/Catalunya", "ine_ccaa", "09", "en")).toBe("Cataluña/Catalunya");
    // Un código ISO-3 en otro esquema no es un país.
    expect(nombreDeUbicacion("Alemania", "otro", "DEU", "en")).toBe("Alemania");
    expect(nombreDeUbicacion("Alemania", "iso_3166_1_alpha3", "DEU", "es")).toBe("Alemania");
  });
  it("un país por su ISO-3, en la ficha y en un enlace; un topónimo se queda", () => {
    expect(nombreDeFicha(FICHA, "en")).toBe("Germany");
    expect(nombreDeEnlace("Alemania", "entidad:iso_3166_1_alpha3:DEU", "en")).toBe("Germany");
    expect(nombreDeEnlace("Getafe", "entidad:ine_municipio:28065", "en")).toBe("Getafe");
  });
  it("otros tipos, por su clave primaria", () => {
    expect(nombreDeResumen({ urn: "indicador:codigo:pib", tipo: "indicador", nombre: "PIB", detalle: null, clase: null, vigencia: null }, "en")).toBe("GDP");
    expect(nombreDeResumen({ urn: "raw_source:source_id:ine", tipo: "raw_source", nombre: "INE", detalle: null, clase: null, vigencia: null }, "en")).toBe("INE");
  });
});

describe("la tabla en inglés", () => {
  it("qué columnas contesta cada faceta", () => {
    expect(grupoColumnas({ tipo: "hijos", rol: null })).toBe("hijos");
    expect(grupoColumnas({ tipo: "datos", rol: "sujeto" })).toBe("datos_sujeto");
    expect(grupoColumnas({ tipo: "datos", rol: "sujeto" }, "12")).toBe("datos_valores");
    expect(grupoColumnas({ tipo: "datos", rol: "emisor" })).toBe("datos_emisor");
    expect(grupoColumnas({ tipo: "datos", rol: "definicion" })).toBe("datos_definicion");
  });
  it("la misma clave de columna se lee distinta según la faceta; una desconocida, con el label de la API", () => {
    expect(etiquetaColumna("hijos", { clave: "nombre", label: "Nombre" }, "en")).toBe("Name");
    expect(etiquetaColumna("datos_definicion", { clave: "nombre", label: "Entidad" }, "en")).toBe("Entity");
    expect(etiquetaColumna("hijos", { clave: "nueva", label: "Nueva" }, "en")).toBe("Nueva");
  });
  it("celdas de catálogo y literales de SQL", () => {
    expect(valorDeCelda("datos_sujeto", "indicador_nombre", { indicador: "pib", indicador_nombre: "PIB" }, "en")).toBe("GDP");
    expect(valorDeCelda("datos_sujeto", "unidad", { unidad: "personas" }, "en")).toBe("people");
    expect(valorDeCelda("datos_valores", "tipo_dato", { tipo_dato: "Definitivo" }, "en")).toBe("Final");
    expect(valorDeCelda("datos_valores", "tipo_dato", { tipo_dato: "p" }, "en")).toBe("p");
    expect(valorDeCelda("hijos", "nivel", { nivel: null, nivel_profundidad: 2 }, "en")).toBe("Level 2 division");
    expect(valorDeCelda("datos_emisor", "nivel", { nivel: "provincia" }, "en")).toBe("Province");
    expect(valorDeCelda("relaciones", "direccion", { direccion: "entrante" }, "en")).toBe("incoming");
    expect(valorDeCelda("relaciones", "certeza", { certeza: "Cierto" }, "en")).toBe("Certain");
    expect(valorDeCelda("geometrias", "certeza", { certeza: "approximate" }, "en")).toBe("Approximate");
    expect(valorDeCelda("geometrias", "certeza", { certeza: "century" }, "en")).toBe("Century");
    expect(valorDeCelda("geometrias", "certeza", { certeza: "periodo" }, "en")).toBe("period");
  });
  it("la cronología, con el vocabulario que toca a cada clase", () => {
    const sucesion = { clase: "sucesion", relacion: "sucede a", detalle: "merger" };
    expect(valorDeCelda("cronologia", "clase", sucesion, "en")).toBe("succession");
    expect(valorDeCelda("cronologia", "relacion", sucesion, "en")).toBe("succeeds");
    expect(valorDeCelda("cronologia", "detalle", sucesion, "en")).toBe("Merger");
    expect(valorDeCelda("cronologia", "relacion", { clase: "mandato", relacion: "ruler" }, "en")).toBe("Ruler");
    expect(valorDeCelda("cronologia", "detalle", { clase: "mandato", detalle: "Rey de Prusia" }, "en")).toBe("Rey de Prusia");
    expect(valorDeCelda("cronologia", "relacion", { clase: "evento", relacion: "victor" }, "en")).toBe("Victor");
  });
  it("lo que no es texto no se toca", () => {
    expect(valorDeCelda("hijos", "n_hijos", { n_hijos: 3 }, "en")).toBe(3);
    expect(valorDeCelda("relaciones", "certeza", { certeza: null }, "en")).toBeNull();
  });
  it("la licencia, por la fuente de la fila", () => {
    expect(licenciaDeFila({ source_id: "ine", licencia: "Reutilización con atribución" }, "en")).toBe("Reuse with attribution");
    expect(licenciaDeFila({ source_id: "otra", licencia: "CC BY 4.0" }, "en")).toBe("CC BY 4.0");
  });
  it("una faceta por su tipo y su clave", () => {
    expect(etiquetaFaceta("entidad", "hijos", "label", "Divisiones", "en")).toBe("Divisions");
  });
});

describe("errores en inglés", () => {
  it("por su código; sin código, como llegan", () => {
    expect(mensajeErrorAgentes(Object.assign(new Error("No hay ninguna entidad X"), { codigo: "not_found" }), "en")).toBe(
      "That agent does not exist",
    );
    expect(mensajeErrorAgentes(new Error("Failed to fetch"), "en")).toBe("Failed to fetch");
  });
});
