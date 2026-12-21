// ─────────────────────────────────────────────────────────────────────────────
// DTOs del explorador de Agentes. Espejo de lo que devuelven las rutas de
// `app/api/agentes/**`. Sin React ni `lib/db`: los componentes de cliente lo
// importan sin arrastrar `postgres` al bundle.
//
// Un Agente es un par (tipo, identidad), nunca una tabla ni un nivel. Los tipos
// salen de `meta.objeto` y sus facetas de `meta.faceta` (migración 083): añadir
// un tipo de agente o una faceta es una fila, no un despliegue.
// ─────────────────────────────────────────────────────────────────────────────

export type TipoFaceta = "ficha" | "datos" | "geometrias" | "relaciones" | "hijos" | "cronologia";

/** Cómo se relaciona el agente con la observación. La misma faceta `datos` sirve
 *  para «PIB de España» (sujeto), «las series del FMI» (emisor) y «quién tiene
 *  PIB» (definición). */
export type RolDatos = "sujeto" | "emisor" | "definicion";

export interface Faceta {
  clave: string;
  tipo: TipoFaceta;
  rol: RolDatos | null;
  label: string;
  descripcion: string;
  orden: number;
}

export interface TipoAgente {
  clave: string;
  label_sing: string;
  label_plur: string;
  icono: string | null;
  descripcion: string;
  /** De pg_class.reltuples; null si nunca ha pasado por ANALYZE. */
  filas_estimadas: number | null;
  /** Esquema por defecto con el que se construye el urn de sus instancias:
   *  la clave primaria física (`id`, `codigo`, `source_id`). Las entidades tienen
   *  además sus esquemas de código (`iso_3166_1_alpha3`, `ine_municipio`…). */
  esquema_urn: string;
  facetas: Faceta[];
}

/** El nivel de una entidad en una cartografía, para su línea de la lista: la etiqueta CURADA de
 *  `geo.nivel_local` (`null` = sin etiqueta curada: se dice por su profundidad). */
export interface NivelAgenteResumen {
  fuente_id: string;
  profundidad: number;
  label: string | null;
}

/** Una fila de la lista. `detalle` es una línea secundaria ya redactada (el
 *  nivel según la cartografía, el proveedor, la unidad…); en una entidad, en español, y sus
 *  `niveles` para redactarla en el idioma de la página (`etiquetaNivelesAgente`). */
export interface AgenteResumen {
  urn: string;
  tipo: string;
  nombre: string;
  detalle: string | null;
  /** Solo entidades: su nivel según cada cartografía, con la etiqueta curada. */
  niveles?: NivelAgenteResumen[];
  /** Solo entidades: territorio | asentamiento | agrupacion. */
  clase: string | null;
  vigencia: string | null;
  /** Solo un país: su ISO-3, con el que se pinta su nombre en otro idioma. */
  iso3?: string | null;
}

export interface PaginaAgentes {
  tipo: TipoAgente;
  filas: AgenteResumen[];
  /** Cursor keyset de la página siguiente; null si no hay más. */
  cursor: string | null;
}

export interface CodigoAgente {
  esquema: string;
  codigo: string;
  primario: boolean;
  vigencia: string;
}

/** El nombre del nivel de una entidad según cada cartografía: la etiqueta CURADA de `geo.nivel_local`
 *  (la que copió la ingesta de una fuente no cuenta). `label` null significa que ningún ámbito lo ha
 *  bautizado: la UI pinta «División de nivel N». */
export interface NivelAgente {
  fuente_id: string;
  profundidad: number;
  label: string | null;
  label_plur: string | null;
}

export interface FichaAgente {
  urn: string;
  tipo: TipoAgente;
  nombre: string;
  /** La fila del objeto tal cual, por clave de campo. */
  campos: Record<string, unknown>;
  codigos: CodigoAgente[];
  niveles: NivelAgente[];
  /** Cuántas filas tiene cada faceta, para pintar el desplegable sin traerlo. */
  conteos: Record<string, number>;
  /**
   * Con qué par (nivel, código) la abre el mapa; null si el mapa no la conoce. Las
   * divisiones del mundo llevan además su `ambito`: el camino de ancestros (país y
   * divisiones por encima, de arriba abajo) sin el que el mapa no sabe de qué país
   * pedir el nivel. Una entidad que solo existe en el mapa histórico trae además la
   * fuente de fronteras y el año (`asOf`) en que el mapa la dibuja.
   */
  mapa: {
    nivel: string;
    codigo: string;
    ambito?: Array<{ nivel: string; codigo: string }>;
    fuente?: string;
    asOf?: string;
  } | null;
  /** Cómo la abre el mapa HISTÓRICO (países por año): su nivel, su código (la clave de su
   *  entidad, `id:N`) y la cartografía con fecha que la dibuja; null si el mapa histórico no la
   *  dibuja nunca. Lo usa «Ver en el mapa» cuando el explorador mira un año: el enlace no
   *  escribe ni el nivel ni la fuente (NIV-42). */
  mapaHist: { nivel: string; codigo: string; fuente: string } | null;
  /** El id de `geo.entidad` si el agente es una entidad: con él se pregunta qué dice cada
   *  fuente histórica. Opcional: los demás tipos de agente no lo tienen. */
  entidadId?: number | null;
}

export interface ColumnaFaceta {
  clave: string;
  label: string;
  numerica?: boolean;
  /** Un `daterange` de Postgres: la tabla lo enseña en años («1898 – 1902»). */
  rango?: boolean;
}

/** Un tipo de relación por el que se puede filtrar (`relacion=`), con su lectura y la
 *  parte del modelo que lo guarda, para agruparlos en el desplegable. */
export interface TipoRelacionAgente {
  clave: string;
  label: string;
  grupo: string;
}

export interface PaginaFaceta {
  faceta: Faceta;
  columnas: ColumnaFaceta[];
  filas: Record<string, unknown>[];
  cursor: string | null;
}

/** Respuesta de error de las rutas. */
export interface ErrorAgentes {
  error: string;
  message: string;
}
