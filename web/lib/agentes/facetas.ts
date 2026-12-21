// ─────────────────────────────────────────────────────────────────────────────
// Las facetas: qué sabe contestar un agente. Una función de conteo y una de
// página por tipo de faceta (y por rol en `datos`), todas con los mismos
// predicados de `predicados.ts` y paginación keyset con cursor opaco.
//
// Aquí no hay un solo nombre de nivel. Las entidades se consultan por las tres
// relaciones del modelo único (códigos, jerarquía, fronteras); los demás tipos
// por cómo se enganchan a la observación, que es lo único que un `emisor` o una
// `definicion` tienen que declarar (ver ENGANCHE_EMISOR).
// ─────────────────────────────────────────────────────────────────────────────

import { sql } from "@/lib/db";
import { asegurarMetaDato } from "@/lib/catalogo/metaDatoServidor";
import { MAX_MEDIDAS, celdasDe, claveDePedida, claveDeUbicacion, type EstadoMedida, type MedidaPedida, type RespuestaDatos } from "@/lib/core/datos";
import { metaIndicador } from "@/lib/core/metaDato";
import { PROFUNDIDAD_PAIS } from "@/lib/core/clave";
import { leerContexto, leerGeoCatalogo, nivelBase, profundidadDeNivel, type GeoCatalogo, type UbicacionPedida } from "@/lib/datos/contexto";
import { LicenciaDenegada, bloqueoDe } from "@/lib/datos/licencia";
import { ErrorDatos, servirDatos } from "@/lib/datos/servir";
import { servirSerie, type SerieAbierta } from "@/lib/datos/serie";
import { t } from "@/lib/i18n";
import { flagsDeSerie } from "@/lib/seo/credito";
import { SEP_CURSOR, codificarCursor, leerCursor, type ClaveCursor, type FormaCursor } from "./cursor";
import { FILTROS_VACIOS, type FiltrosAgentes } from "./filtros";
import {
  NADA,
  anyosSolapan,
  igual,
  limite as acotar,
  solapa,
  type Fragmento,
} from "./predicados";
import { ESQUEMA_PAIS } from "./etiquetas";
import { sqlEtiquetaCurada } from "./nivelCurado";
import { FacetaDesconocidaError, TIPO_ENTIDAD, type AgenteResuelto } from "./registro";
import type { ColumnaFaceta, Faceta, PaginaFaceta } from "./tipos";

export interface OpcionesFaceta {
  cursor?: string | null;
  limite?: number;
  /** `datos`: id de serie para bajar a sus valores (decide la forma de la página: columnas y cursor). */
  serie?: string | null;
  /**
   * `datos`: esa serie, abierta por `abrirSerie` (`lib/datos/serie.ts`), que es quien decide su
   * licencia. Sin ella la página de valores sale vacía: aquí no se decide ni se lee nada sin abrir.
   */
  serieAbierta?: SerieAbierta | null;
  /** `geometrias`: id de frontera para traer su GeoJSON. */
  id?: string | null;
  /** `geometrias`: geometría completa en vez de la simplificada. */
  completa?: boolean;
  /**
   * Una fecha (texto para Postgres, `YYYY-MM-DD` o `… BC`, la de `fechaDeAsOf`): la faceta EN ESE
   * DÍA, si su proveedor lo sabe contestar (el histórico: la ficha, la cronología y las relaciones
   * de la entidad en la fecha del mapa). Las facetas del núcleo no la leen.
   */
  fecha?: string | null;
  /** `en`: los nombres que elige un proveedor, en inglés por delante. */
  lang?: "en";
}

// ── Proveedores de faceta ────────────────────────────────────────────────────
// Una faceta la sirve quien se registra para su tipo (`meta.faceta.tipo`): cuántas filas tiene, una
// página y la forma de su cursor. Los dominios registran las suyas desde su servidor
// (`registrarFacetasDeDominios`, `lib/dominios/servidor.ts`, que se carga la primera vez que se pide
// una faceta sin proveedor); el núcleo sirve sin registro las del modelo único (la ficha, los datos,
// las geometrías, las hijas y las relaciones de la jerarquía y del grafo). Un proveedor registrado
// para un tipo del núcleo lo sustituye (el histórico amplía así la ficha y las relaciones).

/** Una página de faceta antes de llevar su faceta: columnas, filas y cursor de la siguiente. */
export interface Pagina {
  columnas: ColumnaFaceta[];
  filas: Record<string, unknown>[];
  cursor: string | null;
}

/** Quien sirve un tipo de faceta. Recibe el agente ya resuelto y los filtros ya leídos. */
export interface ProveedorFaceta {
  /** Cuántas filas tiene la faceta del agente con esos filtros (el desplegable de la ficha). */
  contar(a: AgenteResuelto, fac: Faceta, f: FiltrosAgentes, o: OpcionesFaceta): Promise<number>;
  /** Una página: `n` filas como mucho, desde el cursor `c` (ya validado con `formaCursor`). */
  pagina(a: AgenteResuelto, fac: Faceta, f: FiltrosAgentes, o: OpcionesFaceta, n: number, c: ClaveCursor | null): Promise<Pagina>;
  /** La forma del cursor que emite su página; `null` si no pagina (con esas opciones). */
  formaCursor(fac: Faceta, o: OpcionesFaceta): FormaCursor | null;
  /**
   * Opcional: el `FROM … WHERE` de sus filas, para quien las lee por su cuenta (las relaciones de
   * una ficha pública, `relacionesNoJerarquicas`). Las filas, con las columnas de la página.
   */
  desde?(id: number, f: FiltrosAgentes): Fragmento;
  /**
   * Opcional: ¿la página con estas opciones es pública y no depende de quién la pide? Entonces la
   * ruta la deja cachear (`CACHE_PUBLICA`, `respuesta.ts`). Sin declararlo, `no-store`.
   */
  publica?(o: OpcionesFaceta): boolean;
}

const PROVEEDORES = new Map<string, ProveedorFaceta>();

/** Registra quién sirve un tipo de faceta; devuelve cómo quitarlo (los tests). */
export function registrarProveedorFaceta(tipo: string, p: ProveedorFaceta): () => void {
  PROVEEDORES.set(tipo, p);
  return () => {
    if (PROVEEDORES.get(tipo) === p) PROVEEDORES.delete(tipo);
  };
}

let dominiosCargados: Promise<void> | null = null;

/**
 * El proveedor registrado para un tipo de faceta, o `undefined` (lo sirve el núcleo, o nadie). La
 * primera vez carga los de los dominios encendidos; importación dinámica porque el servidor de los
 * dominios importa este fichero.
 */
export async function proveedorDeFaceta(tipo: string): Promise<ProveedorFaceta | undefined> {
  if (!PROVEEDORES.has(tipo)) {
    dominiosCargados ??= import("@/lib/dominios/servidor").then((m) => m.registrarFacetasDeDominios());
    await dominiosCargados;
  }
  return PROVEEDORES.get(tipo);
}

/** Separador del cursor compuesto (unit separator): no aparece en ningún nombre. */
const SEP = SEP_CURSOR;

function partir(k: string, n: number): string[] {
  const p = k.split(SEP);
  while (p.length < n) p.push("");
  return p.slice(0, n);
}

/** Traduce el rol `emisor` de cada tipo a «qué series son suyas». Es el ÚNICO
 *  sitio que sabe cómo se engancha un tipo de agente a `fuente_serie`; un
 *  emisor nuevo (una institución, un dataset de otro esquema) es una entrada. */
const ENGANCHE_EMISOR: Record<string, (pk: string) => Fragmento> = {
  raw_source: (pk) => sql`fs.source_id = ${pk}`,
  dataset: (pk) =>
    sql`fs.source_id IN (SELECT dv.source_id FROM indicadores.dataset_version dv WHERE dv.dataset = ${pk})`,
};

const LICENCIA = sql`
  COALESCE(fs.redistribuible, rs.redistribuible) AS redistribuible,
  COALESCE(fs.derivable, rs.derivable)           AS derivable,
  COALESCE(fs.comercial, rs.comercial)           AS comercial,
  COALESCE(fs.copyleft, rs.copyleft)             AS copyleft,
  fs.licencia
`;

// Las cabeceras viajan en la respuesta en español, y la tabla las pinta en el idioma de la página
// por `explorar.columnas.<grupo>.<clave>` (`etiquetaColumna`, `lib/agentes/etiquetas.ts`).
export const COLUMNAS: Record<string, ColumnaFaceta[]> = {
  ficha: [
    { clave: "campo", label: t("explorar.columnas.ficha.campo") },
    { clave: "valor", label: t("explorar.columnas.ficha.valor") },
  ],
  datos_sujeto: [
    { clave: "indicador_nombre", label: t("explorar.columnas.datos_sujeto.indicador_nombre") },
    { clave: "serie_nombre", label: t("explorar.columnas.datos_sujeto.serie_nombre") },
    { clave: "fuente_nombre", label: t("explorar.columnas.datos_sujeto.fuente_nombre") },
    { clave: "unidad", label: t("explorar.columnas.datos_sujeto.unidad") },
    { clave: "anyo_desde", label: t("explorar.columnas.datos_sujeto.anyo_desde"), numerica: true },
    { clave: "anyo_hasta", label: t("explorar.columnas.datos_sujeto.anyo_hasta"), numerica: true },
    { clave: "n_obs", label: t("explorar.columnas.datos_sujeto.n_obs"), numerica: true },
    { clave: "licencia", label: t("explorar.columnas.datos_sujeto.licencia") },
  ],
  datos_valores: [
    { clave: "periodo", label: t("explorar.columnas.datos_valores.periodo") },
    { clave: "valor", label: t("explorar.columnas.datos_valores.valor"), numerica: true },
    { clave: "tipo_dato", label: t("explorar.columnas.datos_valores.tipo_dato") },
  ],
  datos_emisor: [
    { clave: "indicador_nombre", label: t("explorar.columnas.datos_emisor.indicador_nombre") },
    { clave: "serie_nombre", label: t("explorar.columnas.datos_emisor.serie_nombre") },
    { clave: "nivel", label: t("explorar.columnas.datos_emisor.nivel") },
    { clave: "unidad", label: t("explorar.columnas.datos_emisor.unidad") },
    { clave: "n_entidades", label: t("explorar.columnas.datos_emisor.n_entidades"), numerica: true },
    { clave: "anyo_desde", label: t("explorar.columnas.datos_emisor.anyo_desde"), numerica: true },
    { clave: "anyo_hasta", label: t("explorar.columnas.datos_emisor.anyo_hasta"), numerica: true },
    { clave: "n_obs", label: t("explorar.columnas.datos_emisor.n_obs"), numerica: true },
    { clave: "licencia", label: t("explorar.columnas.datos_emisor.licencia") },
  ],
  datos_definicion: [
    { clave: "nombre", label: t("explorar.columnas.datos_definicion.nombre") },
    { clave: "fuentes", label: t("explorar.columnas.datos_definicion.fuentes") },
    { clave: "n_series", label: t("explorar.columnas.datos_definicion.n_series"), numerica: true },
    { clave: "anyo_desde", label: t("explorar.columnas.datos_definicion.anyo_desde"), numerica: true },
    { clave: "anyo_hasta", label: t("explorar.columnas.datos_definicion.anyo_hasta"), numerica: true },
    { clave: "n_obs", label: t("explorar.columnas.datos_definicion.n_obs"), numerica: true },
  ],
  geometrias: [
    { clave: "fuente_id", label: t("explorar.columnas.geometrias.fuente_id") },
    { clave: "vigencia", label: t("explorar.columnas.geometrias.vigencia"), rango: true },
    { clave: "vigencia_cierta", label: t("explorar.columnas.geometrias.vigencia_cierta"), rango: true },
    { clave: "certeza", label: t("explorar.columnas.geometrias.certeza") },
    { clave: "tipo_geom", label: t("explorar.columnas.geometrias.tipo_geom") },
    { clave: "area_km2", label: t("explorar.columnas.geometrias.area_km2"), numerica: true },
    { clave: "n_puntos", label: t("explorar.columnas.geometrias.n_puntos"), numerica: true },
  ],
  // `etiqueta` es la lectura ya orientada («tiene por colonia a»); `tipo`, la clave
  // que compara el filtro `relacion`, viaja en la fila sin columna propia.
  relaciones: [
    { clave: "etiqueta", label: t("explorar.columnas.relaciones.etiqueta") },
    { clave: "direccion", label: t("explorar.columnas.relaciones.direccion") },
    { clave: "otro_nombre", label: t("explorar.columnas.relaciones.otro_nombre") },
    { clave: "fuente_id", label: t("explorar.columnas.relaciones.fuente_id") },
    { clave: "vigencia", label: t("explorar.columnas.relaciones.vigencia"), rango: true },
    { clave: "vigencia_cierta", label: t("explorar.columnas.relaciones.vigencia_cierta"), rango: true },
    { clave: "certeza", label: t("explorar.columnas.relaciones.certeza") },
  ],
  hijos: [
    { clave: "nombre", label: t("explorar.columnas.hijos.nombre") },
    { clave: "nivel", label: t("explorar.columnas.hijos.nivel") },
    { clave: "fuente_id", label: t("explorar.columnas.hijos.fuente_id") },
    { clave: "vigencia", label: t("explorar.columnas.hijos.vigencia"), rango: true },
    { clave: "n_hijos", label: t("explorar.columnas.hijos.n_hijos"), numerica: true },
  ],
  cronologia: [
    { clave: "vigencia", label: t("explorar.columnas.cronologia.vigencia"), rango: true },
    { clave: "clase", label: t("explorar.columnas.cronologia.clase") },
    { clave: "relacion", label: t("explorar.columnas.cronologia.relacion") },
    { clave: "otro_nombre", label: t("explorar.columnas.cronologia.otro_nombre") },
    { clave: "detalle", label: t("explorar.columnas.cronologia.detalle") },
  ],
};

function faceta(a: AgenteResuelto, clave: string): Faceta {
  const f = a.tipo.facetas.find((x) => x.clave === clave);
  if (!f) throw new FacetaDesconocidaError(`${a.tipo.label_sing} no tiene la faceta "${clave}"`);
  return f;
}

export function soloEntidad(a: AgenteResuelto, f: Faceta): number {
  if (a.tipo.clave !== TIPO_ENTIDAD) {
    throw new FacetaDesconocidaError(`La faceta "${f.clave}" es de entidades`);
  }
  return a.pk as number;
}

// ── Predicados por faceta (compartidos por conteo y página) ──────────────────

function whereDatosSujeto(id: number, f: FiltrosAgentes): Fragmento {
  return sql`
    FROM indicadores.catalogo_entidad_serie s
    JOIN indicadores.fuente_serie fs ON fs.id = s.serie_id
    LEFT JOIN indicadores.indicador i ON i.codigo = fs.indicador
    LEFT JOIN raw.raw_sources rs ON rs.source_id = fs.source_id
   WHERE s.entidad_id = ${id}
     ${igual("fs.indicador", f.indicador)}
     ${igual("fs.source_id", f.fuente)}
     ${anyosSolapan("s.anyo_desde", "s.anyo_hasta", f)}
  `;
}

function whereDatosEmisor(a: AgenteResuelto, f: FiltrosAgentes): Fragmento {
  const enganche = ENGANCHE_EMISOR[a.tipo.clave];
  if (!enganche) throw new FacetaDesconocidaError(`${a.tipo.label_sing} no declara cómo emite series`);
  return sql`
    FROM indicadores.fuente_serie fs
    LEFT JOIN indicadores.indicador i ON i.codigo = fs.indicador
    LEFT JOIN raw.raw_sources rs ON rs.source_id = fs.source_id
    LEFT JOIN LATERAL (
      SELECT count(*)::int AS n_entidades, sum(s.n_obs)::bigint AS n_obs,
             min(s.anyo_desde) AS anyo_desde, max(s.anyo_hasta) AS anyo_hasta
        FROM indicadores.catalogo_entidad_serie s WHERE s.serie_id = fs.id) agg ON true
   WHERE ${enganche(String(a.pk))}
     ${igual("fs.indicador", f.indicador)}
     ${igual("fs.source_id", f.fuente)}
     ${anyosSolapan("agg.anyo_desde", "agg.anyo_hasta", f)}
  `;
}

function fromDatosDefinicion(a: AgenteResuelto, f: FiltrosAgentes): Fragmento {
  return sql`
    FROM (SELECT s.entidad_id, count(*)::int AS n_series, sum(s.n_obs)::bigint AS n_obs,
                 min(s.anyo_desde) AS anyo_desde, max(s.anyo_hasta) AS anyo_hasta,
                 string_agg(DISTINCT fs.source_id, ', ') AS fuentes
            FROM indicadores.catalogo_entidad_serie s
            JOIN indicadores.fuente_serie fs ON fs.id = s.serie_id
           WHERE fs.indicador = ${String(a.pk)}
             ${igual("fs.source_id", f.fuente)}
             ${anyosSolapan("s.anyo_desde", "s.anyo_hasta", f)}
           GROUP BY s.entidad_id) x
    JOIN geo.entidad e ON e.id = x.entidad_id
  `;
}

function whereGeometrias(id: number, f: FiltrosAgentes): Fragmento {
  return sql`
    FROM geo.entidad_frontera fr
   WHERE fr.entidad_id = ${id}
     ${igual("fr.fuente_id", f.fuente)}
     ${solapa("fr.vigencia", f)}
  `;
}

/**
 * Las relaciones de una entidad que guarda el modelo único, en dos partes: la jerarquía territorial
 * (`j:`) y el grafo de `public.relationships` (`r:`). Un dominio añade las suyas registrando un
 * proveedor de `relaciones` que las une a estas (`fromRelaciones` con sus partes): el histórico, las
 * políticas de `hist.relation` (`h:` — colonia, protectorado, vasallaje, alianza…). `tipo` es siempre
 * la clave, que es lo que compara el filtro `relacion`; `etiqueta` es su lectura en el sentido de la
 * fila, del vocabulario de cada parte. La jerarquía no tiene vocabulario: se lee con sus dos verbos.
 * Las columnas de cada parte: id, tipo, etiqueta, direccion, fuente_id, vigencia, vigencia_cierta,
 * certeza, otro_id, otro_nombre, otro_urn, otro_clase.
 */
export function partesRelacionesNucleo(id: number): Fragmento {
  return sql`
      SELECT 'j:' || j.id AS id, j.tipo, j.tipo AS etiqueta, 'saliente' AS direccion, j.fuente_id,
             j.vigencia, NULL::daterange AS vigencia_cierta, NULL::text AS certeza,
             o.id AS otro_id, o.nombre AS otro_nombre, 'entidad:id:' || o.id AS otro_urn, o.tipo AS otro_clase
        FROM geo.entidad_jerarquia j JOIN geo.entidad o ON o.id = j.hijo_id
       WHERE j.padre_id = ${id}
      UNION ALL
      SELECT 'j:' || j.id, j.tipo, CASE WHEN j.tipo = 'contiene' THEN 'dentro de' ELSE j.tipo END,
             'entrante', j.fuente_id, j.vigencia, NULL, NULL,
             o.id, o.nombre, 'entidad:id:' || o.id, o.tipo
        FROM geo.entidad_jerarquia j JOIN geo.entidad o ON o.id = j.padre_id
       WHERE j.hijo_id = ${id}
      UNION ALL
      SELECT 'r:' || r.id, r.rel_type,
             COALESCE(CASE WHEN r.from_entity_id = me.entity_id THEN tr.label ELSE tr.label_inversa END, r.rel_type),
             CASE WHEN r.from_entity_id = me.entity_id THEN 'saliente' ELSE 'entrante' END,
             NULL, daterange(r.valid_from, r.valid_to), NULL, NULL,
             o.id, COALESCE(o.nombre, oe.entity_type || ' ' || left(oe.id::text, 8)),
             CASE WHEN o.id IS NULL THEN NULL ELSE 'entidad:id:' || o.id END, o.tipo
        FROM geo.entidad me
        JOIN public.relationships r ON r.from_entity_id = me.entity_id OR r.to_entity_id = me.entity_id
        JOIN public.entities oe
          ON oe.id = CASE WHEN r.from_entity_id = me.entity_id THEN r.to_entity_id ELSE r.from_entity_id END
        LEFT JOIN geo.entidad o ON o.entity_id = oe.id
        LEFT JOIN meta.tipo_relacion tr ON tr.clave = r.rel_type
       WHERE me.id = ${id}
  `;
}

/** El `FROM … WHERE` de la faceta `relaciones` con unas partes (las del núcleo y las de un dominio). */
export function fromRelaciones(partes: Fragmento, f: FiltrosAgentes): Fragmento {
  return sql`
    FROM (${partes}) x
   WHERE true
     ${igual("x.tipo", f.relacion)}
     ${igual("x.fuente_id", f.fuente)}
     ${solapa("x.vigencia", f)}
  `;
}

/** Las relaciones del núcleo sin ningún dominio: la jerarquía y el grafo. */
const RELACIONES_NUCLEO = {
  desde: (id: number, f: FiltrosAgentes) => fromRelaciones(partesRelacionesNucleo(id), f),
};

function whereHijos(id: number, f: FiltrosAgentes): Fragmento {
  return sql`
    FROM geo.entidad_jerarquia j
    JOIN geo.entidad h ON h.id = j.hijo_id
   WHERE j.padre_id = ${id} AND j.tipo = 'contiene'
     ${igual("j.fuente_id", f.fuente)}
     ${igual("h.tipo", f.clase)}
     ${solapa("j.vigencia", f)}
  `;
}

// ── Conteo ───────────────────────────────────────────────────────────────────

export async function contarFaceta(a: AgenteResuelto, fac: Faceta, f: FiltrosAgentes): Promise<number> {
  const proveedor = await proveedorDeFaceta(fac.tipo);
  if (proveedor) return proveedor.contar(a, fac, f, {});
  let cuerpo: Fragmento;
  switch (fac.tipo) {
    case "ficha":
      return 1;
    case "datos":
      cuerpo =
        fac.rol === "sujeto"
          ? whereDatosSujeto(soloEntidad(a, fac), f)
          : fac.rol === "emisor"
            ? whereDatosEmisor(a, f)
            : fromDatosDefinicion(a, f);
      break;
    case "geometrias":
      cuerpo = whereGeometrias(soloEntidad(a, fac), f);
      break;
    case "relaciones":
      cuerpo = RELACIONES_NUCLEO.desde(soloEntidad(a, fac), f);
      break;
    case "hijos":
      cuerpo = whereHijos(soloEntidad(a, fac), f);
      break;
    default:
      // Una faceta de un dominio apagado (o sin proveedor): no tiene filas.
      return 0;
  }
  return contarDesde(cuerpo);
}

/** ¿Declara el proveedor de la faceta pública su página con estas opciones? (`ProveedorFaceta.publica`). */
export async function facetaPublica(a: AgenteResuelto, claveFaceta: string, o: OpcionesFaceta): Promise<boolean> {
  const proveedor = await proveedorDeFaceta(faceta(a, claveFaceta).tipo);
  return proveedor?.publica?.(o) ?? false;
}

/** Cuántas filas da un `FROM … WHERE` de faceta. */
export async function contarDesde(cuerpo: Fragmento): Promise<number> {
  const [r] = await sql<{ n: number }[]>`SELECT count(*)::int AS n ${cuerpo}`;
  return r?.n ?? 0;
}

// ── Página ───────────────────────────────────────────────────────────────────

export function paginar(
  rows: Record<string, unknown>[],
  n: number,
  columnas: ColumnaFaceta[],
  clave: (ultima: Record<string, unknown>) => ClaveCursor,
): Pagina {
  const hayMas = rows.length > n;
  const filas = rows.slice(0, n).map(limpiar);
  const ultima = rows[n - 1];
  return { columnas, filas, cursor: hayMas && ultima ? codificarCursor(clave(ultima)) : null };
}

/** Fechas a texto plano; postgres.js devuelve `Date` para `date`. */
export function limpiar(r: Record<string, unknown>): Record<string, unknown> {
  const o: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(r)) o[k] = v instanceof Date ? v.toISOString().slice(0, 10) : v;
  return o;
}

export async function paginaFaceta(
  a: AgenteResuelto,
  claveFaceta: string,
  f: FiltrosAgentes,
  o: OpcionesFaceta = {},
): Promise<PaginaFaceta> {
  const fac = faceta(a, claveFaceta);
  const n = acotar(o.limite);
  const proveedor = await proveedorDeFaceta(fac.tipo);
  const forma = proveedor ? proveedor.formaCursor(fac, o) : formaCursor(fac, o);
  const c = forma ? leerCursor(o.cursor, forma) : null;
  if (proveedor) return { faceta: fac, ...(await proveedor.pagina(a, fac, f, o, n, c)) };
  let p: Pagina;

  switch (fac.tipo) {
    case "ficha": {
      p = { columnas: COLUMNAS.ficha, filas: [], cursor: null };
      break;
    }
    case "datos": {
      if (fac.rol === "sujeto") p = o.serie ? await valores(a, f, o.serieAbierta ?? null, n, c) : await datosSujeto(a, f, n, c);
      else if (fac.rol === "emisor") p = await datosEmisor(a, f, n, c);
      else p = await datosDefinicion(a, f, n, c);
      break;
    }
    case "geometrias":
      p = await geometrias(a, f, n, c, o);
      break;
    case "relaciones":
      p = await paginaRelaciones(RELACIONES_NUCLEO.desde(soloEntidad(a, fac), f), n, c);
      break;
    case "hijos":
      p = await hijos(a, f, n, c);
      break;
    default:
      // Una faceta de un dominio apagado (o sin proveedor): vacía.
      p = { columnas: COLUMNAS[fac.tipo] ?? [], filas: [], cursor: null };
  }
  return { faceta: fac, ...p };
}

/**
 * La forma del cursor que emite cada página del núcleo (la `clave` de su `paginar`), para rechazar
 * con 400 uno que no lo sea antes de que sus trozos lleguen a la consulta. `null` = la página no
 * pagina (la ficha, una geometría por id). La de una faceta con proveedor la dice el proveedor.
 */
function formaCursor(fac: Faceta, o: OpcionesFaceta): FormaCursor | null {
  switch (fac.tipo) {
    case "datos":
      // Valores de una serie: `anyo·periodo` + id de observación. Las listas de series
      // (sujeto, emisor) y de entidades (definición): un texto + id numérico.
      return fac.rol === "sujeto" && o.serie
        ? { k: ["smallint", "texto"], id: "entero" }
        : { k: ["texto"], id: "entero" };
    case "geometrias":
      return o.id ? null : { k: ["texto", "fecha"], id: "entero" };
    case "relaciones":
      return FORMA_CURSOR_RELACIONES;
    case "hijos":
      return { k: ["texto", "texto"], id: "entero" };
    default:
      return null;
  }
}

/** El cursor de `paginaRelaciones`: tipo, dirección y nombre, y `x.id`, que es texto (`j:<id>`, `r:<id>`…). */
export const FORMA_CURSOR_RELACIONES: FormaCursor = { k: ["texto", "texto", "texto"], id: "texto" };

async function datosSujeto(a: AgenteResuelto, f: FiltrosAgentes, n: number, c: ClaveCursor | null): Promise<Pagina> {
  const id = a.pk as number;
  const rows = await sql<Record<string, unknown>[]>`
    SELECT s.serie_id, fs.indicador, COALESCE(i.nombre, fs.indicador) AS indicador_nombre,
           fs.nombre AS serie_nombre, fs.source_id, COALESCE(rs.name, fs.source_id) AS fuente_nombre,
           fs.unidad, fs.periodicidad, fs.calculo, s.n_obs, s.anyo_desde, s.anyo_hasta, ${LICENCIA},
           -- Para componer el crédito de la fuente (ficha en servidor): viajan en la fila,
           -- no son columnas de la tabla.
           fs.atribucion, fs.atribucion_requerida, rs.licencia_clasificacion
      ${whereDatosSujeto(id, f)}
      ${c ? sql`AND (fs.indicador, s.serie_id) > (${c.k}, ${Number(c.id)})` : NADA}
     ORDER BY fs.indicador, s.serie_id
     LIMIT ${n + 1}
  `;
  return paginar(rows, n, COLUMNAS.datos_sujeto, (u) => ({ k: String(u.indicador), id: String(u.serie_id) }));
}

/** Una serie por indicador de una entidad, la más reciente, con lo necesario para citarla. */
export interface DestacadoSujeto {
  serie_id: number;
  indicador: string;
  indicador_nombre: string;
  serie_nombre: string;
  source_id: string;
  fuente_nombre: string;
  unidad: string;
  n_obs: number;
  anyo_desde: number;
  /** Último año de la serie NO POSTERIOR al tope pedido: una proyección a 2100 no es «el último dato». */
  anyo_hasta: number;
  redistribuible: boolean | null;
  derivable: boolean | null;
  comercial: boolean | null;
  copyleft: boolean | null;
  licencia: string;
  atribucion: string | null;
  atribucion_requerida: boolean;
  licencia_clasificacion: string | null;
  /** `raw.raw_sources.official_url` y `provider`: para citar la fuente en los datos estructurados. */
  official_url: string | null;
  provider: string | null;
}

/**
 * Los datos que merece la pena enseñar en una ficha pública: UNA serie por indicador, la de
 * mayor año hasta `anyoTope` (el último año cerrado: los WPP llegan a 2100 y el WEO a 2031, y
 * eso son proyecciones) y, a igualdad, la que menos se pasa del tope y la de más
 * observaciones. Solo las que el sitio puede servir, y eso lo decide `bloqueoDe` de
 * `lib/datos/licencia.ts`, no esta consulta: el SQL trae la mejor serie de cada indicador POR
 * COMBINACIÓN de los flags que deciden servir (`redistribuible`, `comercial`), y aquí se queda,
 * por indicador, la mejor de las servibles. Así una serie cerrada no tapa a otra abierta del mismo
 * indicador (lo que hacía el prefiltro SQL de antes) sin que la regla se escriba dos veces.
 *
 * Solo la expresión por defecto del indicador (`expresion_defecto`, migración 097): sin
 * ella «población» sería a veces el 0-14 % y a veces personas. Sin tope de filas: es una por
 * indicador (cientos como mucho) y quien elige cuáles enseñar es el llamante.
 */
export async function destacadosSujeto(id: number, anyoTope: number): Promise<DestacadoSujeto[]> {
  const rows = await sql<(DestacadoSujeto & { anyo_hasta_serie: number })[]>`
    SELECT x.* FROM (
      SELECT DISTINCT ON (fs.indicador, COALESCE(fs.redistribuible, rs.redistribuible), COALESCE(fs.comercial, rs.comercial))
             s.serie_id, fs.indicador, COALESCE(i.nombre, fs.indicador) AS indicador_nombre,
             fs.nombre AS serie_nombre, fs.source_id, COALESCE(rs.name, fs.source_id) AS fuente_nombre,
             fs.unidad, s.n_obs, s.anyo_desde, LEAST(s.anyo_hasta, ${anyoTope}::int) AS anyo_hasta,
             ${LICENCIA}, fs.atribucion, fs.atribucion_requerida, rs.licencia_clasificacion,
             rs.official_url, rs.provider, s.anyo_hasta AS anyo_hasta_serie
        ${whereDatosSujeto(id, FILTROS_VACIOS)}
        AND s.anyo_desde <= ${anyoTope}::int
        AND NOT EXISTS (
          SELECT 1 FROM jsonb_each_text(i.expresion_defecto) d
           WHERE (fs.dimensiones ->> d.key) IS DISTINCT FROM d.value)
       ORDER BY fs.indicador, COALESCE(fs.redistribuible, rs.redistribuible), COALESCE(fs.comercial, rs.comercial),
                LEAST(s.anyo_hasta, ${anyoTope}::int) DESC, s.anyo_hasta ASC, s.n_obs DESC, s.serie_id
    ) x
    ORDER BY x.indicador, x.anyo_hasta DESC, x.anyo_hasta_serie ASC, x.n_obs DESC, x.serie_id
  `;
  return mejorServiblePorIndicador(rows);
}

/** De filas ordenadas por (indicador, preferencia), la primera servible de cada indicador. */
export function mejorServiblePorIndicador(rows: readonly (DestacadoSujeto & { anyo_hasta_serie?: number })[]): DestacadoSujeto[] {
  const out: DestacadoSujeto[] = [];
  const vistos = new Set<string>();
  for (const r of rows) {
    if (vistos.has(r.indicador) || bloqueoDe(flagsDeSerie(r)) !== null) continue;
    vistos.add(r.indicador);
    // La columna de orden no es del destacado.
    const d = { ...r };
    delete d.anyo_hasta_serie;
    out.push(d);
  }
  return out;
}

/** Un padre directo de una entidad en la jerarquía territorial. */
export interface PadreDirecto {
  padre_id: number;
  nombre: string;
  fuente_id: string;
}

/**
 * El padre directo de una entidad (`contiene`), uno solo: el que cuelga con la misma
 * cartografía que el hijo (cada fuente divide el territorio a su manera y mezclarlas daría
 * cadenas imposibles), luego el que tiene un código de la política de indexado y, por
 * último, el de vigencia abierta. Sirve para subir las migas de una ficha pública.
 */
export async function padreDe(
  id: number,
  fuentePreferida: string | null,
  esquemasPolitica: readonly string[],
): Promise<PadreDirecto | null> {
  const [r] = await sql<PadreDirecto[]>`
    SELECT j.padre_id, e.nombre, j.fuente_id
      FROM geo.entidad_jerarquia j
      JOIN geo.entidad e ON e.id = j.padre_id
     WHERE j.hijo_id = ${id} AND j.tipo = 'contiene' AND j.padre_id <> ${id}
     ORDER BY (j.fuente_id IS NOT DISTINCT FROM ${fuentePreferida}::text) DESC,
              EXISTS (SELECT 1 FROM geo.entidad_codigo k
                       WHERE k.entidad_id = j.padre_id AND k.esquema = ANY(${esquemasPolitica as string[]}::text[])) DESC,
              upper_inf(j.vigencia) DESC, j.id
     LIMIT 1
  `;
  return r ? { padre_id: Number(r.padre_id), nombre: String(r.nombre), fuente_id: String(r.fuente_id) } : null;
}

/** Una observación con número: el último valor de una serie. */
export interface UltimaObservacion {
  anyo: number;
  periodo: string;
  valor: number;
}

/**
 * El último valor con número de UNA serie de una entidad, no posterior a `anyoTope`. Una sola
 * fila: paginar `valores()` en orden ascendente se quedaba a mitad de año en las series
 * diarias. El orden temporal es el de `getPeriodos` de `lib/queries` (fecha de referencia y
 * luego la etiqueta), porque ordenar `2025-M9` y `2025-M12` como texto da el mes equivocado.
 * El llamante ya decidió que la serie se puede servir.
 */
export async function ultimaObservacion(
  entidadId: number,
  serieId: number,
  anyoTope: number,
): Promise<UltimaObservacion | null> {
  const [r] = await sql<{ anyo: number; periodo: string; valor: number }[]>`
    SELECT o.anyo, o.periodo, o.valor
      FROM indicadores.observacion o
     WHERE o.entidad_id = ${entidadId} AND o.serie_id = ${serieId}
       AND o.anyo <= ${anyoTope}::int AND o.valor IS NOT NULL
     ORDER BY o.anyo DESC, o.fecha DESC NULLS LAST, o.periodo DESC, o.id DESC
     LIMIT 1
  `;
  return r ? { anyo: Number(r.anyo), periodo: String(r.periodo), valor: Number(r.valor) } : null;
}

/**
 * Las relaciones de una entidad que NO son jerarquía territorial (colonia, alianza,
 * vasallaje…), con la misma lectura que la faceta `relaciones`. La jerarquía ya se enseña
 * como padre e hijos; mezclada aquí taparía con cientos de «contiene» las pocas relaciones
 * políticas, que ordenan después.
 */
export async function relacionesNoJerarquicas(id: number, n: number): Promise<Record<string, unknown>[]> {
  // Las de quien sirva la faceta (el núcleo más lo que añada un dominio).
  const desde = (await proveedorDeFaceta("relaciones"))?.desde ?? RELACIONES_NUCLEO.desde;
  const rows = await sql<Record<string, unknown>[]>`
    SELECT x.id, x.tipo, x.etiqueta, x.direccion, x.fuente_id, x.vigencia::text AS vigencia,
           x.otro_id, x.otro_nombre, x.otro_urn, x.otro_clase,
           (SELECT k.codigo FROM geo.entidad_codigo k WHERE k.entidad_id = x.otro_id AND k.esquema = 'iso_3166_1_alpha3' ORDER BY k.codigo LIMIT 1) AS otro_iso3
      ${desde(id, FILTROS_VACIOS)}
      AND x.id NOT LIKE 'j:%'
     ORDER BY x.tipo, x.direccion, x.otro_nombre, x.id
     LIMIT ${acotar(n)}
  `;
  return rows.map(limpiar);
}

/** Los valores de UNA serie de la entidad: los lee `servirSerie`, y solo si la serie está abierta. */
async function valores(
  a: AgenteResuelto,
  f: FiltrosAgentes,
  serie: SerieAbierta | null,
  n: number,
  c: ClaveCursor | null,
): Promise<Pagina> {
  const [ka, kp] = c ? partir(c.k, 2) : ["", ""];
  const rows = await servirSerie(serie, {
    entidad: a.pk as number,
    desde: f.desde,
    hasta: f.hasta,
    filas: n + 1,
    despues: c ? { anyo: Number(ka), periodo: kp, id: Number(c.id) } : null,
  });
  return paginar(rows, n, COLUMNAS.datos_valores, (u) => ({
    k: `${u.anyo}${SEP}${u.periodo}`,
    id: String(u.id),
  }));
}

async function datosEmisor(a: AgenteResuelto, f: FiltrosAgentes, n: number, c: ClaveCursor | null): Promise<Pagina> {
  const rows = await sql<Record<string, unknown>[]>`
    SELECT fs.id AS serie_id, fs.indicador, COALESCE(i.nombre, fs.indicador) AS indicador_nombre,
           fs.nombre AS serie_nombre, fs.source_id, fs.nivel, fs.unidad, fs.periodicidad, fs.calculo,
           agg.n_entidades, agg.n_obs, agg.anyo_desde, agg.anyo_hasta, ${LICENCIA}
      ${whereDatosEmisor(a, f)}
      ${c ? sql`AND (fs.indicador, fs.id) > (${c.k}, ${Number(c.id)})` : NADA}
     ORDER BY fs.indicador, fs.id
     LIMIT ${n + 1}
  `;
  return paginar(rows, n, COLUMNAS.datos_emisor, (u) => ({ k: String(u.indicador), id: String(u.serie_id) }));
}

async function datosDefinicion(a: AgenteResuelto, f: FiltrosAgentes, n: number, c: ClaveCursor | null): Promise<Pagina> {
  const rows = await sql<Record<string, unknown>[]>`
    SELECT e.id AS entidad_id, e.nombre, 'entidad:id:' || e.id AS urn, e.tipo AS clase,
           (SELECT k.codigo FROM geo.entidad_codigo k WHERE k.entidad_id = e.id AND k.esquema = 'iso_3166_1_alpha3' ORDER BY k.codigo LIMIT 1) AS iso3,
           x.n_series, x.n_obs, x.anyo_desde, x.anyo_hasta, x.fuentes
      ${fromDatosDefinicion(a, f)}
     WHERE true
       ${c ? sql`AND (e.nombre, e.id) > (${c.k}, ${Number(c.id)})` : NADA}
     ORDER BY e.nombre, e.id
     LIMIT ${n + 1}
  `;
  return paginar(rows, n, COLUMNAS.datos_definicion, (u) => ({ k: String(u.nombre), id: String(u.entidad_id) }));
}

async function geometrias(
  a: AgenteResuelto,
  f: FiltrosAgentes,
  n: number,
  c: ClaveCursor | null,
  o: OpcionesFaceta,
): Promise<Pagina> {
  const id = a.pk as number;
  if (o.id) {
    // Una frontera concreta, como GeoJSON. La simplificada por defecto: la
    // completa de un país puede ser decenas de MB.
    const fid = /^\d{1,15}$/.test(o.id) ? Number(o.id) : -1;
    const rows = await sql<Record<string, unknown>[]>`
      SELECT fr.id, fr.fuente_id, fr.vigencia::text AS vigencia, fr.certeza,
             ST_AsGeoJSON(${o.completa ? sql`fr.geom` : sql`COALESCE(fr.geom_simple, ST_SimplifyPreserveTopology(fr.geom, 0.01))`}, 6)::json AS geometry
        FROM geo.entidad_frontera fr WHERE fr.id = ${fid} AND fr.entidad_id = ${id}
    `;
    return {
      columnas: COLUMNAS.geometrias,
      filas: rows.map((r) => ({
        type: "Feature",
        id: r.id,
        properties: { fuente_id: r.fuente_id, vigencia: r.vigencia, certeza: r.certeza },
        geometry: r.geometry,
      })),
      cursor: null,
    };
  }
  const [kf, kd] = c ? partir(c.k, 2) : ["", ""];
  const rows = await sql<Record<string, unknown>[]>`
    SELECT fr.id, fr.fuente_id, fr.vigencia::text AS vigencia, fr.vigencia_cierta::text AS vigencia_cierta,
           -- Puntos y área vienen guardados (migración 113 de datamaps-ingest, por trigger):
           -- calcularlos aquí destostaba la geometría ENTERA de cada fila —alguna pasa del
           -- medio millón de vértices— solo para enseñar dos números. GeometryType lee
           -- únicamente la cabecera.
           fr.certeza, GeometryType(fr.geom) AS tipo_geom, fr.n_puntos,
           round(fr.area_km2::numeric, 1)::float AS area_km2,
           fr.origen_modelo,
           COALESCE(lower(fr.vigencia), '-infinity'::date)::text AS k_desde
      ${whereGeometrias(id, f)}
      -- La fecha del cursor viaja como TEXTO: tipada date, postgres.js la pasa por
      -- \`new Date()\`, que no sabe leer '-infinity' ni '0044-03-15 BC' («Invalid time value»).
      ${c ? sql`AND (fr.fuente_id, COALESCE(lower(fr.vigencia), '-infinity'::date), fr.id) > (${kf}, ${kd}::text::date, ${Number(c.id)})` : NADA}
     ORDER BY fr.fuente_id, COALESCE(lower(fr.vigencia), '-infinity'::date), fr.id
     LIMIT ${n + 1}
  `;
  return paginar(rows, n, COLUMNAS.geometrias, (u) => ({
    k: `${u.fuente_id}${SEP}${u.k_desde}`,
    id: String(u.id),
  }));
}

/** Una página de relaciones desde su `FROM … WHERE` (`fromRelaciones`), en el orden y con el cursor de la faceta. */
export async function paginaRelaciones(desde: Fragmento, n: number, c: ClaveCursor | null): Promise<Pagina> {
  const [kt, kd, kn] = c ? partir(c.k, 3) : ["", "", ""];
  const rows = await sql<Record<string, unknown>[]>`
    SELECT x.id, x.tipo, x.etiqueta, x.direccion, x.fuente_id, x.vigencia::text AS vigencia,
           x.vigencia_cierta::text AS vigencia_cierta, x.certeza, x.otro_id, x.otro_nombre, x.otro_urn, x.otro_clase,
           (SELECT k.codigo FROM geo.entidad_codigo k WHERE k.entidad_id = x.otro_id AND k.esquema = 'iso_3166_1_alpha3' ORDER BY k.codigo LIMIT 1) AS otro_iso3
      ${desde}
      ${c ? sql`AND (x.tipo, x.direccion, x.otro_nombre, x.id) > (${kt}, ${kd}, ${kn}, ${c.id})` : NADA}
     ORDER BY x.tipo, x.direccion, x.otro_nombre, x.id
     LIMIT ${n + 1}
  `;
  return paginar(rows, n, COLUMNAS.relaciones, (u) => ({
    k: `${u.tipo}${SEP}${u.direccion}${SEP}${u.otro_nombre}`,
    id: String(u.id),
  }));
}

/**
 * Una hija con su nivel en dos columnas: `nivel`, la etiqueta curada de `geo.nivel_local` (o `null`), y
 * `nivel_profundidad`, con la que se dice si no la hay (`etiquetaNivel`, fase 3, C12a, NIV-73).
 */
function conNivel(r: Record<string, unknown>): Record<string, unknown> {
  const { nivel_de: bruto, ...resto } = r;
  const de = (typeof bruto === "string" ? JSON.parse(bruto) : bruto) as { etiqueta?: unknown; profundidad?: unknown } | null;
  return {
    ...resto,
    nivel: typeof de?.etiqueta === "string" ? de.etiqueta : null,
    nivel_profundidad: typeof de?.profundidad === "number" ? de.profundidad : null,
  };
}

async function hijos(a: AgenteResuelto, f: FiltrosAgentes, n: number, c: ClaveCursor | null): Promise<Pagina> {
  const id = a.pk as number;
  const [kf, kn] = c ? partir(c.k, 2) : ["", ""];
  const rows = await sql<Record<string, unknown>[]>`
    SELECT h.id, h.nombre, h.tipo AS clase, h.vigencia::text AS vigencia, 'entidad:id:' || h.id AS urn,
           (SELECT k.codigo FROM geo.entidad_codigo k WHERE k.entidad_id = h.id AND k.esquema = 'iso_3166_1_alpha3' ORDER BY k.codigo LIMIT 1) AS iso3,
           j.fuente_id, j.vigencia::text AS vigencia_relacion,
           (SELECT count(*)::int FROM geo.entidad_jerarquia jj
             WHERE jj.padre_id = h.id AND jj.tipo = 'contiene' AND jj.fuente_id = j.fuente_id) AS n_hijos,
           -- Su nivel: la etiqueta curada (o NULL) y su profundidad, que la dice si no hay etiqueta.
           (SELECT json_build_object('etiqueta', ${sqlEtiquetaCurada()}, 'profundidad', n.profundidad)
              FROM geo.etiqueta_nivel(h.id, j.fuente_id) n LIMIT 1) AS nivel_de
      ${whereHijos(id, f)}
      ${c ? sql`AND (j.fuente_id, h.nombre, h.id) > (${kf}, ${kn}, ${Number(c.id)})` : NADA}
     ORDER BY j.fuente_id, h.nombre, h.id
     LIMIT ${n + 1}
  `;
  return paginar(rows.map(conNivel), n, COLUMNAS.hijos, (u) => ({ k: `${u.fuente_id}${SEP}${u.nombre}`, id: String(u.id) }));
}

// ── La vista «Dato»: la cifra del mapa de una entidad ────────────────────────

/** Una fila de la vista «Dato»: un indicador de la entidad tal como lo enseña el mapa. */
export interface FilaDato {
  indicador: string;
  indicador_nombre: string;
  /** El nivel del dato en que se sirve la entidad (el del mapa). */
  nivel: string;
  /** `ok` (con cifra) o `bloqueada` (la licencia no la deja servir: sin cifra). */
  estado: Extract<EstadoMedida, "ok" | "bloqueada">;
  anyo: number | null;
  periodo: string | null;
  valor: number | null;
  unidad: string | null;
  /** La edición que la sirve (`source_id`), su dataset y su nombre. */
  fuente: string | null;
  dataset: string | null;
  fuente_nombre: string | null;
  /** La `fuente_serie` que la sirve (para citarla); `null` si es una reconstrucción o está bloqueada. */
  serie_id: number | null;
  /** Observada, reconstruida de abajo arriba, repartida o aproximada (la del mapa). */
  origen: string | null;
  /** La sustitución que el mapa declara: la preferida no cubre el año y se sirve otra. */
  sustitucion: { de: string; motivo: string } | null;
  /** El flag que la bloquea (`estado: bloqueada`). */
  bloqueo: string | null;
}

/**
 * Una vista del mapa en la que la entidad es una unidad: el nivel del dato en que se sirve, su
 * etiqueta curada (`geo.nivel_local`, la de las fichas; `null` si no la hay) y el ámbito del mapa en el
 * que ese nivel es el de la entidad (el Mundo para un país; el propio país para sus series nacionales).
 */
export interface VistaDeNivel {
  nivel: string;
  etiqueta: string | null;
  ambito: { id: number; nombre: string; iso3: string | null } | null;
}

/**
 * La vista «Dato» de una entidad: las vistas del mapa en que es una unidad (la primera, la de su
 * posición) y una fila por (indicador, vista) con dato o bloqueado. `nivel`: el de la primera vista.
 */
export interface VistaDato {
  nivel: string | null;
  vistas: VistaDeNivel[];
  filas: FilaDato[];
}

const SIN_VISTA: VistaDato = { nivel: null, vistas: [], filas: [] };

/**
 * Los indicadores que pueden tener dato en una entidad: los de sus series y los de cualquier serie
 * dentro de ella (`catalogo_serie_ambito`: lo que el mapa reconstruye de abajo arriba). Una consulta.
 */
async function indicadoresDeEntidad(id: number): Promise<string[]> {
  const rows = await sql<{ indicador: string }[]>`
    SELECT fs.indicador
      FROM indicadores.catalogo_entidad_serie s
      JOIN indicadores.fuente_serie fs ON fs.id = s.serie_id
     WHERE s.entidad_id = ${id}
    UNION
    SELECT c.indicador FROM indicadores.catalogo_serie_ambito c WHERE c.ambito_id = ${id}
    ORDER BY 1`;
  return rows.map((r) => String(r.indicador));
}

/** Un nivel del dato en que se sirve la entidad: con qué token se pide y si se reconstruye. */
interface NivelPedido {
  nivel: string;
  token: string;
  completar: boolean;
  vista: VistaDeNivel;
}

/**
 * Los niveles del dato en que la entidad es una unidad, uno por nivel servido: el de su posición
 * (`id:N`) y los de cada código suyo que diga un nivel de `indicadores.nivel_esquema`, alias
 * incluidos (`<nivel>:<código>`). Cada token se resuelve como lo resuelve `servirDatos` con un `u=`
 * (`leerContexto`): uno que nombra otro nivel que el de su posición se sirve en el de su posición
 * (y se descarta por repetido); el alias de ese nivel (las series nacionales de un país) se sirve en
 * el alias. Ningún nombre de nivel aquí: todo sale del diccionario y de la jerarquía.
 */
async function nivelesDeEntidad(id: number, raiz: number, cartografia: string): Promise<NivelPedido[]> {
  const pares = await sql<{ nivel: string; codigo: string }[]>`
    SELECT ne.nivel, k.codigo
      FROM geo.entidad_codigo k
      JOIN indicadores.nivel_esquema ne ON ne.esquema = k.esquema
     WHERE k.entidad_id = ${id} AND k.vigencia @> current_date
     ORDER BY ne.prioridad, k.codigo`;
  const tokens = [`id:${id}`, ...pares.map((p) => `${p.nivel}:${p.codigo}`)];
  const leidos = await Promise.all(tokens.map((t) => leerContexto({ ambito: `id:${raiz}`, cartografia, ubicaciones: [t] })));
  const vistos = new Map<string, { token: string; u: UbicacionPedida; geo: GeoCatalogo }>();
  leidos.forEach((r, i) => {
    const u = r.ok ? r.contexto.ubicaciones[0] : undefined;
    if (r.ok && u && u.entidad === id && !vistos.has(u.nivel)) vistos.set(u.nivel, { token: tokens[i]!, u, geo: r.contexto.geo });
  });
  if (vistos.size === 0) return [];

  // La vista de cada nivel: el de su posición, en el ámbito más hondo de su camino que lo declara
  // (`geo.nivel_local`); un alias (otro nombre de un nivel para las series de la propia entidad), en
  // el mapa de la propia entidad.
  const ambitos = new Map<string, number>();
  for (const [nivel, { u, geo }] of vistos) {
    const base = nivelBase(geo, nivel);
    if (base !== nivel) {
      ambitos.set(nivel, id);
      continue;
    }
    const candidatos = geo.locales
      .filter((l) => l.nivel === base && u.cadena.includes(l.ambito))
      .sort((a, b) => u.cadena.indexOf(b.ambito) - u.cadena.indexOf(a.ambito)
        || Number(b.cartografia === u.cartografia) - Number(a.cartografia === u.cartografia));
    if (candidatos[0]) ambitos.set(nivel, candidatos[0].ambito);
  }
  const bases = [...vistos.entries()].map(([n, v]) => nivelBase(v.geo, n));
  const ids = [...new Set(ambitos.values())];
  const [etiquetas, entidades] = await Promise.all([
    sql<{ nivel_dato: string; ambito_id: number; label_sing: string }[]>`
      SELECT l.nivel_dato, l.ambito_id::float8 AS ambito_id, l.label_sing
        FROM geo.nivel_local l
       WHERE l.fuente_id = '' AND l.label_sing IS NOT NULL AND l.nivel_dato = ANY(${bases}::text[])
       ORDER BY l.nivel_dato, l.ambito_id`,
    ids.length === 0
      ? Promise.resolve([] as { id: number; nombre: string; iso3: string | null }[])
      : sql<{ id: number; nombre: string; iso3: string | null }[]>`
          SELECT e.id::float8 AS id, e.nombre,
                 (SELECT k.codigo FROM geo.entidad_codigo k
                   WHERE k.entidad_id = e.id AND k.esquema = ${ESQUEMA_PAIS} ORDER BY k.primario DESC, k.codigo LIMIT 1) AS iso3
            FROM geo.entidad e WHERE e.id = ANY(${ids}::bigint[])`,
  ]);
  const porId = new Map(entidades.map((e) => [Number(e.id), e]));
  return [...vistos.entries()].map(([nivel, { token, u, geo }]) => {
    const base = nivelBase(geo, nivel);
    const ambito = ambitos.get(nivel);
    const etiqueta = etiquetas.find((x) => x.nivel_dato === base && Number(x.ambito_id) === ambito)?.label_sing
      ?? etiquetas.find((x) => x.nivel_dato === base)?.label_sing
      ?? null;
    const amb = ambito !== undefined ? porId.get(ambito) : undefined;
    // `completar` como el mapa por defecto, salvo por encima del país (regiones y subregiones): ahí
    // el mapa de hoy no reconstruye (y el adaptador de `/api/indicadores`, D3, tampoco: llega con D6a).
    const profundidad = u.cartografia ? profundidadDeNivel(geo, u.cartografia, base, u.cadena) : null;
    return {
      nivel,
      token,
      completar: profundidad === null || profundidad >= PROFUNDIDAD_PAIS,
      vista: {
        nivel,
        etiqueta,
        ambito: amb ? { id: Number(amb.id), nombre: String(amb.nombre), iso3: amb.iso3 ?? null } : null,
      },
    };
  });
}

/**
 * LA CIFRA DEL MAPA de una entidad (generalización, fase 4, D5): lo que enseñaría el mapa para cada
 * indicador en esa entidad, en un año (`anio`) o, sin él, en «lo último» de cada indicador, que es lo
 * que abre el mapa. Sale de `servirDatos` (`lib/datos/`), el mismo sitio que el mapa: la entidad
 * como ubicación suelta (`u=`) en TODOS los niveles del dato en que es una unidad (`nivelesDeEntidad`:
 * el de su posición y, por ejemplo, el de las series nacionales de un país), en el ámbito raíz, cada
 * indicador con su expresión por defecto (o las `medidas` dadas), con `completar` como el mapa por
 * defecto (`autocompletar`; no por encima del país). Una petición HTTP que aquí son tandas de
 * `MAX_MEDIDAS`. La resolución (edición, año, sustitución) es la de cada nivel, como en el mapa.
 *
 * Las filas: una por (medida, nivel) con cifra o bloqueada por licencia (sin cifra: la decisión es de
 * `licencia.ts`); si un indicador tiene dato en dos vistas, salen las dos (cuál manda no se decide
 * aquí). Las que no tienen dato ese año no salen. Sin nivel del dato, una vista vacía.
 */
export async function datoDeEntidad(
  id: number,
  o: { anio: number | null; medidas?: readonly MedidaPedida[] },
): Promise<VistaDato> {
  const [geo, meta, codigos] = await Promise.all([
    leerGeoCatalogo(),
    asegurarMetaDato(),
    o.medidas ? Promise.resolve(null) : indicadoresDeEntidad(id),
  ]);
  if (geo.raiz === null || !meta) return SIN_VISTA;
  const medidas = (o.medidas ?? (codigos ?? []).map((indicador) => ({ indicador })))
    .filter((m) => metaIndicador(m.indicador) !== undefined);
  if (medidas.length === 0) return SIN_VISTA;
  const [{ cartografia }] = await sql<{ cartografia: string }[]>`
    SELECT geo.cartografia_de(${geo.raiz}::bigint, NULL::text) AS cartografia`;
  const niveles = await nivelesDeEntidad(id, geo.raiz, cartografia!);
  if (niveles.length === 0) return SIN_VISTA;

  const nombres = new Map(
    (await sql<{ codigo: string; nombre: string | null }[]>`
      SELECT i.codigo, i.nombre FROM indicadores.indicador i WHERE i.codigo = ANY(${medidas.map((m) => m.indicador)}::text[])`)
      .map((x) => [String(x.codigo), x.nombre ?? String(x.codigo)]),
  );
  const fila = (indicador: string, nivel: string, resto: Partial<FilaDato> & Pick<FilaDato, "estado">): FilaDato => ({
    indicador,
    indicador_nombre: nombres.get(indicador) ?? indicador,
    nivel,
    anyo: null,
    periodo: null,
    valor: null,
    unidad: null,
    fuente: null,
    dataset: null,
    fuente_nombre: null,
    serie_id: null,
    origen: null,
    sustitucion: null,
    bloqueo: null,
    ...resto,
  });

  // Los niveles con la misma regla de `completar` van juntos (una petición con varios `u=`). Las
  // medidas, en tandas de `MAX_MEDIDAS` (el tope del contrato de `/api/datos` por petición), unas
  // pocas a la vez. Cada tanda se resuelve igual que sola (la resolución es por medida y nivel).
  const grupos = [true, false]
    .map((c) => niveles.filter((n) => n.completar === c))
    .filter((g) => g.length > 0);
  const trabajos: Array<{ grupo: NivelPedido[]; medidas: MedidaPedida[] }> = [];
  for (const grupo of grupos) {
    for (let k = 0; k < medidas.length; k += MAX_MEDIDAS) trabajos.push({ grupo, medidas: medidas.slice(k, k + MAX_MEDIDAS) });
  }
  const resultados: FilaDato[][] = new Array(trabajos.length);
  let siguiente = 0;
  await Promise.all(Array.from({ length: Math.min(TANDAS_A_LA_VEZ, trabajos.length) }, async () => {
    while (siguiente < trabajos.length) {
      const k = siguiente++;
      const t = trabajos[k]!;
      resultados[k] = await tandaDato(geo.raiz!, cartografia!, t.grupo, t.medidas, o.anio, fila);
    }
  }));
  const orden = new Map(niveles.map((n, i) => [n.nivel, i]));
  const filas = resultados.flat();
  filas.sort((a, b) => (a.indicador < b.indicador ? -1 : a.indicador > b.indicador ? 1 : 0)
    || (orden.get(a.nivel) ?? 0) - (orden.get(b.nivel) ?? 0));
  return { nivel: niveles[0]!.nivel, vistas: niveles.map((n) => n.vista), filas };
}

/** Tandas de `datoDeEntidad` en curso a la vez (cada una ocupa una conexión mientras resuelve). */
const TANDAS_A_LA_VEZ = 3;

/**
 * Una tanda de medidas de `datoDeEntidad` en unos niveles de la entidad: una llamada a `servirDatos`
 * con un `u=` por nivel y sus filas, una por (medida, nivel) con cifra o bloqueada.
 */
async function tandaDato(
  raiz: number,
  cartografia: string,
  niveles: readonly NivelPedido[],
  medidas: readonly MedidaPedida[],
  anio: number | null,
  fila: (indicador: string, nivel: string, resto: Partial<FilaDato> & Pick<FilaDato, "estado">) => FilaDato,
): Promise<FilaDato[]> {
  let resp: RespuestaDatos;
  try {
    resp = await servirDatos(
      {
        medidas,
        ambito: `id:${raiz}`,
        cartografia,
        ubicaciones: niveles.map((n) => n.token),
        eje: { tipo: "corte", tiempo: { anio, instante: null } },
        completar: niveles[0]!.completar,
      },
      { detalleSeries: true },
    );
  } catch (e) {
    // Todo lo que tiene dato está bloqueado: cada (medida, nivel) bloqueado sale marcado, sin cifra.
    if (e instanceof LicenciaDenegada) {
      const porClave = new Map(medidas.map((m) => [claveDePedida(m), m.indicador]));
      const vistos = new Set<string>();
      const filas: FilaDato[] = [];
      for (const b of e.bloqueos) {
        const indicador = porClave.get(b.medida);
        if (!indicador || vistos.has(`${b.medida} ${b.nivel}`)) continue;
        vistos.add(`${b.medida} ${b.nivel}`);
        filas.push(fila(indicador, b.nivel, { estado: "bloqueada", anyo: b.anio, fuente: b.sourceId, bloqueo: b.bloqueo }));
      }
      return filas;
    }
    // La entidad no tiene nivel del dato (el mapa no la sirve): nada que enseñar.
    if (e instanceof ErrorDatos && e.estado === 400) return [];
    throw e;
  }

  const celdas = celdasDe(resp);
  const filas: FilaDato[] = [];
  for (const { nivel } of niveles) {
    const ubicacion = resp.ubicaciones.find((u) => u.nivel === nivel);
    const token = ubicacion ? claveDeUbicacion(ubicacion) : null;
    resp.medidas.forEach((m) => {
      const enNivel = m.porNivel[nivel];
      if (!enNivel) return;
      if (enNivel.estado === "bloqueada") {
        const [anioB, flag] = Object.entries(enNivel.bloqueados ?? {})[0] ?? [];
        const usada = anioB !== undefined ? enNivel.resolucion[Number(anioB)]?.usada : undefined;
        filas.push(fila(m.indicador, nivel, {
          estado: "bloqueada",
          anyo: anioB !== undefined ? Number(anioB) : enNivel.anioServido,
          fuente: usada?.sourceId ?? null,
          dataset: usada?.dataset ?? null,
          fuente_nombre: usada?.nombre ?? null,
          bloqueo: flag ?? null,
        }));
        return;
      }
      if (token === null) return;
      // Un corte: como mucho un periodo por (medida, ubicación).
      const primera = celdas.get(m.clave)?.get(token)?.entries().next();
      if (!primera || primera.done) return;
      const [periodo, celda] = primera.value;
      const serie = resp.series[celda.serie];
      const anyo = resp.periodos.find((x) => x.periodo === periodo)?.anio ?? enNivel.anioServido;
      const resolucion = anyo !== null ? enNivel.resolucion[anyo] : undefined;
      filas.push(fila(m.indicador, nivel, {
        estado: "ok",
        anyo,
        periodo,
        valor: typeof celda.v === "number" ? celda.v : null,
        unidad: serie?.unidad ?? null,
        fuente: celda.fuente ?? serie?.sourceId ?? null,
        dataset: serie?.dataset ?? null,
        fuente_nombre: resolucion?.usada?.nombre ?? serie?.nombre ?? null,
        serie_id: serie?.serie ?? null,
        origen: celda.origen.tipo,
        sustitucion: resolucion?.sustitucion
          ? { de: resolucion.sustitucion.de.nombre ?? resolucion.sustitucion.de.sourceId, motivo: resolucion.sustitucion.motivo }
          : null,
      }));
    });
  }
  return filas;
}

/** El año de la vista «Dato» con unos filtros: un año suelto (`anyo`, o `desde` = `hasta`); si no, lo último. */
export function anioDeVistaDato(f: Pick<FiltrosAgentes, "desde" | "hasta">): number | null {
  return f.desde !== null && f.desde === f.hasta ? f.desde : null;
}

/**
 * La vista «Dato» de la faceta `datos` de una entidad (`?vista=dato`): sin paginar (una fila por
 * indicador), con el nivel del dato en que la sirve el mapa. Solo el rol sujeto.
 */
export async function paginaDato(
  a: AgenteResuelto,
  claveFaceta: string,
  f: FiltrosAgentes,
): Promise<PaginaFaceta & { nivel: string | null; vistas: VistaDeNivel[]; anio: number | null }> {
  const fac = faceta(a, claveFaceta);
  if (fac.tipo !== "datos" || fac.rol !== "sujeto") {
    throw new FacetaDesconocidaError(`La faceta "${fac.clave}" no tiene vista «Dato»`);
  }
  const anio = anioDeVistaDato(f);
  const v = await datoDeEntidad(soloEntidad(a, fac), { anio });
  return { faceta: fac, columnas: [], filas: v.filas as unknown as Record<string, unknown>[], cursor: null, nivel: v.nivel, vistas: v.vistas, anio };
}

/**
 * Lo necesario para citar las series que sirven unas cifras (`DestacadoSujeto` sin años): por su id
 * de `fuente_serie`. La licencia es la efectiva de la serie. Una consulta.
 */
export async function citablesDeSeries(ids: readonly number[]): Promise<Map<number, DestacadoSujeto>> {
  if (ids.length === 0) return new Map();
  const rows = await sql<DestacadoSujeto[]>`
    SELECT fs.id AS serie_id, fs.indicador, COALESCE(i.nombre, fs.indicador) AS indicador_nombre,
           fs.nombre AS serie_nombre, fs.source_id, COALESCE(rs.name, fs.source_id) AS fuente_nombre,
           fs.unidad, 0 AS n_obs, 0 AS anyo_desde, 0 AS anyo_hasta,
           ${LICENCIA}, fs.atribucion, fs.atribucion_requerida, rs.licencia_clasificacion,
           rs.official_url, rs.provider
      FROM indicadores.fuente_serie fs
      LEFT JOIN indicadores.indicador i ON i.codigo = fs.indicador
      LEFT JOIN raw.raw_sources rs ON rs.source_id = fs.source_id
     WHERE fs.id = ANY(${[...ids]}::bigint[])`;
  return new Map(rows.map((r) => [Number(r.serie_id), r]));
}
