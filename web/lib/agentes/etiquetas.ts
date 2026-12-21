// ─────────────────────────────────────────────────────────────────────────────
// Lo que el explorador PINTA de lo que devuelven `/api/agentes` y `cargarFichaSeo`, en el idioma
// de la página. La respuesta de la API sigue en español y es la identidad (filtros, cursores,
// URL): aquí solo se decide su etiqueta, y en español todo sale tal cual llegó.
//
// Puro, sin React ni `lib/db`: lo usan la ficha en servidor y los componentes de cliente.
//
// Algunos textos llegan sin su clave, ya escritos en español por la consulta (`hist.vocab`, literales
// de SQL). Para esos hay una tabla del literal a su clave: si Admin renombra uno, simplemente deja de
// encontrarse y sale tal cual, en español. Las etiquetas de los niveles no: son las CURADAS que sirve
// la BD (`geo.nivel_local`), y su clave de traducción es su propio texto (fase 3, C12a, NIV-73).
// ─────────────────────────────────────────────────────────────────────────────

import { t, type ClaveI18n, type Locale } from "@/lib/i18n";
import { etiquetaCatalogo, etiquetaMetadato, etiquetaUnidad, nombrePais } from "@/lib/i18n/catalogo";
import { TIPO_ENTIDAD } from "./registroCliente";
import type { AgenteResumen, ColumnaFaceta, Faceta, FichaAgente, NivelAgenteResumen, TipoRelacionAgente } from "./tipos";
import { parsearUrn } from "./urn";

/** El esquema con el que un país se nombra en otro idioma (`nombrePais`, por su ISO-3). */
export const ESQUEMA_PAIS = "iso_3166_1_alpha3";

/** Un texto de `meta.objeto`, por la clave del tipo. */
export function etiquetaTipoAgente(
  clave: string,
  campo: "label_sing" | "label_plur" | "descripcion",
  espanol: string,
  locale: Locale,
): string {
  return etiquetaCatalogo("meta_objeto", clave, campo, espanol, locale);
}

/** Un texto de `meta.faceta`, por el tipo y la faceta. */
export function etiquetaFaceta(
  tipo: string,
  faceta: string,
  campo: "label" | "descripcion",
  espanol: string,
  locale: Locale,
): string {
  return etiquetaCatalogo("meta_faceta", `${tipo}/${faceta}`, campo, espanol, locale);
}

// ── Niveles ──────────────────────────────────────────────────────────────────

/**
 * El nombre de un nivel en el explorador: la etiqueta CURADA que sirve la BD (`geo.nivel_local`, las
 * filas sin fuente: «Provincia», «Región», «Estado»; las consultas dejan en `null` las que la ingesta
 * copió de una fuente, «Province», «MUNICIPIOS», la lista larga de gbOpen), en el idioma de la página
 * por su texto (ámbito `nivel_local` de `meta.traduccion`, el mismo catálogo con que `/api/ubicaciones`
 * y la jerarquía traducen las suyas); sin traducción, tal cual. Un nivel sin etiqueta curada se dice
 * por su profundidad («División de nivel 3»); sin ella tampoco, `null`.
 *
 * Antes (NIV-73) se traducía por una tabla de las etiquetas ESPAÑOLAS a la clave de `geo.nivel` y se
 * reconocía «División de nivel N» por su texto: renombrar una etiqueta rompía la traducción en
 * silencio, y las crudas de la fuente salían tal cual.
 */
export function etiquetaNivel(
  etiqueta: string | null | undefined,
  profundidad: number | null | undefined,
  locale: Locale,
): string | null {
  const curada = etiqueta?.trim();
  if (curada) return etiquetaCatalogo("nivel_local", curada, "etiqueta", curada, locale);
  return typeof profundidad === "number" && Number.isFinite(profundidad)
    ? t("explorador.ficha.divisionNivel", { profundidad }, locale)
    : null;
}

/**
 * El detalle de una entidad en la lista: su nivel según cada cartografía, `nivel · fuente | nivel ·
 * fuente` (`niveles`, de `geo.etiqueta_nivel` con las etiquetas curadas), en el idioma de la página.
 * `null` si no cuelga de nada.
 */
export function etiquetaNivelesAgente(niveles: readonly NivelAgenteResumen[] | null | undefined, locale: Locale): string | null {
  const partes = (niveles ?? []).flatMap((n) => {
    const nivel = etiquetaNivel(n.label, n.profundidad, locale);
    return nivel ? [`${nivel} · ${n.fuente_id}`] : [];
  });
  return partes.length > 0 ? partes.join(" | ") : null;
}

/**
 * Un nivel por su código (`fuente_serie.nivel`, el `n=` del mapa): `pais`, `municipio`, `adm1`… En
 * español, el código; en otro idioma, el del diccionario si lo tiene (`explorar.nivel.<código>`) o el
 * del catálogo de `geo.nivel` por su clave.
 */
export function etiquetaNivelCodigo(codigo: string, locale: Locale): string {
  if (locale === "es") return codigo;
  const clave = `explorar.nivel.${codigo}`;
  const delDiccionario = t(clave as ClaveI18n, undefined, locale);
  return delDiccionario !== clave ? delDiccionario : etiquetaCatalogo("nivel", codigo, "label_sing", codigo, locale);
}

// ── Clases, roles y relaciones ───────────────────────────────────────────────

const CLAVE_CLASE: Record<string, ClaveI18n> = {
  territorio: "explorar.clase.territorio",
  asentamiento: "explorar.clase.asentamiento",
  agrupacion: "explorar.clase.agrupacion",
};

/** `geo.entidad.tipo`; cualquier otro valor (el `tipo` de otros objetos) sale tal cual. */
export function etiquetaClaseAgente(clase: string, locale: Locale): string {
  const clave = CLAVE_CLASE[clase];
  return clave ? t(clave, undefined, locale) : clase;
}

const CLAVE_ROL: Record<string, ClaveI18n> = {
  sujeto: "explorar.rol.sujeto",
  emisor: "explorar.rol.emisor",
  definicion: "explorar.rol.definicion",
};

export function etiquetaRolFaceta(rol: string, locale: Locale): string {
  const clave = CLAVE_ROL[rol];
  return clave ? t(clave, undefined, locale) : rol;
}

/** Los tres `grupo` de `listarTiposRelacion`, literales en su SQL. */
const CLAVE_GRUPO_RELACION: Record<string, ClaveI18n> = {
  "Jerarquía territorial": "explorar.relacion.grupos.jerarquia",
  "Relaciones políticas": "explorar.relacion.grupos.politicas",
  "Otras relaciones": "explorar.relacion.grupos.otras",
};

export function etiquetaGrupoRelacion(grupo: string, locale: Locale): string {
  const clave = CLAVE_GRUPO_RELACION[grupo];
  return clave ? t(clave, undefined, locale) : grupo;
}

/** La lectura de un tipo de relación en el desplegable: cada grupo tiene su vocabulario. */
export function etiquetaTipoRelacion(tr: TipoRelacionAgente, locale: Locale): string {
  const deJerarquia = CLAVE_GRUPO_RELACION[tr.grupo] === "explorar.relacion.grupos.jerarquia";
  if (deJerarquia && Object.hasOwn(CLAVE_ARISTA, tr.clave)) return t(CLAVE_ARISTA[tr.clave][0], undefined, locale);
  if (locale === "es") return tr.label;
  switch (CLAVE_GRUPO_RELACION[tr.grupo]) {
    case "explorar.relacion.grupos.jerarquia":
      return tr.clave === "contiene" ? t("explorar.relacion.contiene", undefined, locale) : tr.label;
    case "explorar.relacion.grupos.politicas":
      return etiquetaCatalogo("hist_vocab", `relation_type/${tr.clave}`, "label", tr.label, locale);
    default:
      return etiquetaCatalogo("meta_tipo_relacion", tr.clave, "label", tr.label, locale);
  }
}

/**
 * Las aristas de la jerarquía (`geo.entidad_jerarquia.tipo`) con rótulo propio en los dos sentidos
 * [saliente, entrante], también en español: la soberanía de hoy (el soberano es el padre) y el país de
 * hoy de una entidad histórica (el país es el padre), que carga la 189 (fase 6, H11). `contiene` se lee
 * aparte: su español sale de la consulta.
 */
const CLAVE_ARISTA: Readonly<Record<string, readonly [ClaveI18n, ClaveI18n]>> = {
  soberania: ["explorar.relacion.soberanoDe", "explorar.relacion.bajoSoberaniaDe"],
  pais_actual: ["explorar.relacion.paisDeHoyDe", "explorar.relacion.correspondeHoyA"],
};

/**
 * La lectura de una fila de `fromRelaciones` en su sentido. El prefijo del `id` dice qué parte del
 * modelo la guarda (`j:` jerarquía, `r:` grafo, `h:` política) y cuál es su vocabulario.
 */
export function etiquetaRelacionFila(fila: Record<string, unknown>, locale: Locale): string {
  const espanol = String(fila.etiqueta ?? fila.tipo ?? "");
  const id = String(fila.id ?? "");
  const tipo = String(fila.tipo ?? "");
  const inversa = fila.direccion === "entrante";
  const arista = id.startsWith("j:") && Object.hasOwn(CLAVE_ARISTA, tipo) ? CLAVE_ARISTA[tipo] : null;
  if (arista) return t(arista[inversa ? 1 : 0], undefined, locale);
  if (locale === "es") return espanol;
  if (id.startsWith("j:")) {
    if (tipo !== "contiene") return espanol;
    return t(inversa ? "explorar.relacion.dentroDe" : "explorar.relacion.contiene", undefined, locale);
  }
  const campo = inversa ? "label_inversa" : "label";
  return id.startsWith("r:")
    ? etiquetaCatalogo("meta_tipo_relacion", tipo, campo, espanol, locale)
    : etiquetaCatalogo("hist_vocab", `relation_type/${tipo}`, campo, espanol, locale);
}

// ── Nombres ──────────────────────────────────────────────────────────────────

/** Continentes y subregiones, por su nombre; el resto de entidades son topónimos y se quedan. */
function nombreDeZona(nombre: string, locale: Locale): string {
  return etiquetaCatalogo("region", nombre, "nombre", nombre, locale);
}

/** El nombre de una entidad enlazada: un país se ve en el urn por código; una zona del mundo, por su nombre. */
export function nombreDeEnlace(nombre: string, urn: string, locale: Locale): string {
  const u = parsearUrn(urn);
  return u?.tipo === TIPO_ENTIDAD && u.esquema === ESQUEMA_PAIS
    ? nombrePais(u.codigo, nombre, locale)
    : nombreDeZona(nombre, locale);
}

/** El nombre de una ubicación de `/api/ubicaciones`, que llega con su código y su esquema: la misma
 *  regla que un enlace (un país por su ISO-3, una zona del mundo por su nombre, topónimos tal cual). */
export function nombreDeUbicacion(
  nombre: string,
  esquema: string | null,
  codigo: string | null,
  locale: Locale,
): string {
  return esquema === ESQUEMA_PAIS && codigo ? nombrePais(codigo, nombre, locale) : nombreDeZona(nombre, locale);
}

/** El nombre de una ficha: un país por su ISO-3; el resto de entidades son topónimos y se quedan. */
export function nombreDeFicha(ficha: Pick<FichaAgente, "urn" | "nombre" | "tipo" | "codigos">, locale: Locale): string {
  if (ficha.tipo.clave !== TIPO_ENTIDAD) return nombreDeAgente(ficha.tipo.clave, ficha.urn, ficha.nombre, locale);
  const iso3 = ficha.codigos.find((c) => c.esquema === ESQUEMA_PAIS)?.codigo;
  return iso3 ? nombrePais(iso3, ficha.nombre, locale) : nombreDeZona(ficha.nombre, locale);
}

/** Los tipos con el nombre en el catálogo, por su clave primaria. Las fuentes son nombres propios. */
function nombreDeAgente(tipo: string, urn: string, nombre: string, locale: Locale): string {
  const codigo = parsearUrn(urn)?.codigo;
  if (tipo === "indicador") return etiquetaCatalogo("indicador", codigo, "nombre", nombre, locale);
  if (tipo === "dataset") return etiquetaCatalogo("dataset", codigo, "nombre", nombre, locale);
  return nombre;
}

/** El nombre de una fila de la lista: un país por su ISO-3; el resto de entidades son topónimos. */
export function nombreDeResumen(fila: AgenteResumen, locale: Locale): string {
  if (fila.iso3) return nombrePais(fila.iso3, fila.nombre, locale);
  if (fila.tipo === TIPO_ENTIDAD) return nombreDeZona(fila.nombre, locale);
  return nombreDeAgente(fila.tipo, fila.urn, fila.nombre, locale);
}

// ── La tabla de una faceta ───────────────────────────────────────────────────

export type GrupoColumnas =
  | Exclude<Faceta["tipo"], "datos">
  | "datos_sujeto"
  | "datos_valores"
  | "datos_emisor"
  | "datos_definicion";

/** Qué entrada de `COLUMNAS` contesta una faceta. */
export function grupoColumnas(faceta: Pick<Faceta, "tipo" | "rol">, serie?: string | null): GrupoColumnas {
  if (faceta.tipo !== "datos") return faceta.tipo;
  if (faceta.rol === "sujeto") return serie ? "datos_valores" : "datos_sujeto";
  return faceta.rol === "emisor" ? "datos_emisor" : "datos_definicion";
}

/** La cabecera de una columna. Una columna nueva sin traducir sale con el `label` de la API. */
export function etiquetaColumna(grupo: GrupoColumnas, col: ColumnaFaceta, locale: Locale): string {
  if (locale === "es") return col.label;
  const clave = `explorar.columnas.${grupo}.${col.clave}`;
  const texto = t(clave as ClaveI18n, undefined, locale);
  return texto === clave ? col.label : texto;
}

const CERTEZA_POR_ETIQUETA: Record<string, string> = {
  Cierto: "certain",
  Probable: "probable",
  Posible: "possible",
  Dudoso: "doubtful",
};

/** `certeza`: en relaciones, la etiqueta de `confidence`; en fronteras, un código de precisión. */
function etiquetaCerteza(grupo: GrupoColumnas, valor: string, locale: Locale): string {
  if (grupo === "relaciones") {
    const clave = CERTEZA_POR_ETIQUETA[valor];
    return clave ? etiquetaCatalogo("hist_vocab", `confidence/${clave}`, "label", valor, locale) : valor;
  }
  if (valor === "periodo") return t("explorar.certeza.periodo", undefined, locale);
  const certeza = etiquetaCatalogo("hist_vocab", `certainty/${valor}`, "label", valor, locale);
  return certeza !== valor ? certeza : etiquetaCatalogo("hist_vocab", `precision/${valor}`, "label", valor, locale);
}

const CLAVE_TIPO_DATO: Record<string, ClaveI18n> = {
  Definitivo: "explorar.tipoDato.definitivo",
  Provisional: "explorar.tipoDato.provisional",
  Estimación: "explorar.tipoDato.estimacion",
  "Proyección (variante media)": "explorar.tipoDato.proyeccionMedia",
};

/** `tipo_dato` es texto libre de cada fuente (`p`, `<5`…): lo que no se reconoce sale tal cual. */
function etiquetaTipoDato(valor: string, locale: Locale): string {
  const clave = CLAVE_TIPO_DATO[valor];
  return clave ? t(clave, undefined, locale) : etiquetaMetadato(valor, locale);
}

const CLAVE_CLASE_CRONOLOGIA: Record<string, ClaveI18n> = {
  sucesion: "explorar.cronologia.clase.sucesion",
  mandato: "explorar.cronologia.clase.mandato",
  evento: "explorar.cronologia.clase.evento",
};

/** Las columnas de `cronologia`, que mezclan literales de su SQL y claves de `hist.vocab`. */
function etiquetaCronologia(columna: string, fila: Record<string, unknown>, valor: string, locale: Locale): string {
  const vocab = (kind: string) => etiquetaCatalogo("hist_vocab", `${kind}/${valor}`, "label", valor, locale);
  if (columna === "clase") {
    const clave = CLAVE_CLASE_CRONOLOGIA[valor];
    return clave ? t(clave, undefined, locale) : valor;
  }
  if (columna === "relacion") {
    if (valor === "sucede a") return t("explorar.cronologia.sucede", undefined, locale);
    if (valor === "precede a") return t("explorar.cronologia.precede", undefined, locale);
    return vocab(fila.clase === "evento" ? "participant_role" : "tenure_role");
  }
  // El `detalle`: en un mandato puede ser el título que trae la fuente, que no está en el vocabulario.
  if (fila.clase === "sucesion") return vocab("succession_kind");
  return vocab(fila.clase === "evento" ? "event_kind" : "tenure_role");
}

function nombreDeFila(nombre: string, iso3: unknown, locale: Locale): string {
  return typeof iso3 === "string" ? nombrePais(iso3, nombre, locale) : nombreDeZona(nombre, locale);
}

/**
 * El valor de una celda para pintar: el mismo que llegó, salvo los textos del catálogo y los
 * literales de las consultas. En español y en lo que no es texto no toca nada.
 */
export function valorDeCelda(grupo: GrupoColumnas, columna: string, fila: Record<string, unknown>, locale: Locale): unknown {
  const valor = fila[columna];
  // El nivel de una hija: su etiqueta curada (o `null`) y su profundidad (`nivel_profundidad`), en
  // los dos idiomas: sin etiqueta curada se dice por su profundidad.
  if (grupo === "hijos" && columna === "nivel") {
    const profundidad = typeof fila.nivel_profundidad === "number" ? fila.nivel_profundidad : null;
    return etiquetaNivel(typeof valor === "string" ? valor : null, profundidad, locale);
  }
  // La lectura de una relación: también en español para las aristas con rótulo propio (`CLAVE_ARISTA`).
  if (grupo === "relaciones" && columna === "etiqueta" && typeof valor === "string") return etiquetaRelacionFila(fila, locale);
  if (locale === "es" || typeof valor !== "string") return valor;
  switch (columna) {
    // El país por su ISO-3, si la consulta lo trae; el resto de entidades son topónimos.
    case "nombre":
      return nombreDeFila(valor, fila.iso3, locale);
    case "otro_nombre":
      return nombreDeFila(valor, fila.otro_iso3, locale);
    case "indicador_nombre":
      return etiquetaCatalogo("indicador", fila.indicador as string | null | undefined, "nombre", valor, locale);
    case "unidad":
      return etiquetaUnidad(valor, locale);
    case "tipo_dato":
      return etiquetaTipoDato(valor, locale);
    case "nivel":
      return etiquetaNivelCodigo(valor, locale);
    case "etiqueta":
      return etiquetaRelacionFila(fila, locale);
    case "direccion":
      if (valor === "saliente") return t("explorar.relacion.saliente", undefined, locale);
      return valor === "entrante" ? t("explorar.relacion.entrante", undefined, locale) : valor;
    case "certeza":
      return etiquetaCerteza(grupo, valor, locale);
    case "clase":
    case "relacion":
    case "detalle":
      return grupo === "cronologia" ? etiquetaCronologia(columna, fila, valor, locale) : valor;
    default:
      return valor;
  }
}

/** El texto de la licencia de una fila de `datos`. Es el de `raw_sources`, de ahí su clave. */
export function licenciaDeFila(fila: Record<string, unknown>, locale: Locale): string {
  return etiquetaCatalogo("licencia", fila.source_id as string | null | undefined, "license", String(fila.licencia ?? ""), locale);
}

// ── Errores ──────────────────────────────────────────────────────────────────

const CLAVE_ERROR: Record<string, ClaveI18n> = {
  tipo_desconocido: "explorar.errores.tipo_desconocido",
  not_found: "explorar.errores.not_found",
  faceta_desconocida: "explorar.errores.faceta_desconocida",
  filtro_requerido: "explorar.errores.filtro_requerido",
  bad_request: "explorar.errores.bad_request",
  esquema_pendiente: "explorar.errores.esquema_pendiente",
  timeout: "explorar.errores.timeout",
  server_error: "explorar.errores.server_error",
  licencia: "explorar.errores.licencia",
};

/**
 * El mensaje de un error de `lib/agentes/cliente`. La API lo manda en español con detalles (el urn,
 * la clave): se pinta tal cual en español y, en otro idioma, por su `error`. Uno sin código (la red)
 * sale como está.
 */
export function mensajeErrorAgentes(error: unknown, locale: Locale): string {
  const e = error as Error & { codigo?: string };
  if (locale === "es") return e.message;
  const clave = e.codigo ? CLAVE_ERROR[e.codigo] : undefined;
  return clave ? t(clave, undefined, locale) : e.message;
}
