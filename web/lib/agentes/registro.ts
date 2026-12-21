// ─────────────────────────────────────────────────────────────────────────────
// El registro de tipos de agente: `meta.objeto` ⋈ `meta.faceta` (migración 083).
// Un tipo de agente es un objeto del metamodelo que tiene facetas. Nada aquí
// sabe qué es un país ni una provincia: la única clave que el código distingue
// es `entidad`, porque es la que tiene códigos por esquema, jerarquía y fronteras
// (las tres relaciones del modelo único); el resto se sirve por el metamodelo.
// ─────────────────────────────────────────────────────────────────────────────

import { sql } from "@/lib/db";
import { origenLectura } from "@/lib/ingesta/sqlBuilder";
import type { MetaObjeto } from "@/lib/ingesta/tipos";
import { formatearUrn, parsearUrn, type Urn } from "./urn";
import type { Faceta, TipoAgente } from "./tipos";

/** Clave del objeto que ES el modelo único de entidades. */
export { TIPO_ENTIDAD } from "./registroCliente";
import { TIPO_ENTIDAD } from "./registroCliente";

/** Lo que las consultas necesitan además del DTO público. */
export interface TipoInterno extends TipoAgente {
  id: number;
  esquema_fisico: string | null;
  tabla_fisica: string | null;
  vista_lectura: string | null;
  pk: string;
  campo_etiqueta: string | null;
  campo_orden: string | null;
  clase: MetaObjeto["clase"];
  /** Columnas físicas de los campos públicos y activos (`meta.campo.publico`, migración 185), en su orden. */
  campos_publicos: string[];
  /** Columnas reales del origen de lectura (`origenTipo`: tabla o vista) → su tipo (`format_type`). */
  columnas_origen: Record<string, string>;
}

export class TipoDesconocidoError extends Error {}
export class AgenteNoEncontradoError extends Error {}
export class FacetaDesconocidaError extends Error {}

const IDENT = /^[a-z_][a-z0-9_]*$/;

function aTipo(r: Record<string, unknown>): TipoInterno {
  const pk = ((r.pk_fisica as string[]) ?? [])[0] ?? "id";
  if (!IDENT.test(pk)) throw new Error(`pk inválida en el metamodelo: ${pk}`);
  const facetas = ((r.facetas as Faceta[]) ?? []).map((f) => ({
    clave: f.clave,
    tipo: f.tipo,
    rol: f.rol ?? null,
    label: f.label,
    descripcion: f.descripcion ?? "",
    orden: Number(f.orden),
  }));
  return {
    id: Number(r.id),
    clave: String(r.clave),
    label_sing: String(r.label_sing),
    label_plur: String(r.label_plur),
    icono: (r.icono as string) ?? null,
    descripcion: String(r.descripcion ?? ""),
    filas_estimadas: r.filas_estimadas == null ? null : Number(r.filas_estimadas),
    esquema_urn: pk,
    facetas,
    esquema_fisico: (r.esquema_fisico as string) ?? null,
    tabla_fisica: (r.tabla_fisica as string) ?? null,
    vista_lectura: (r.vista_lectura as string) ?? null,
    pk,
    campo_etiqueta: (r.campo_etiqueta as string) ?? null,
    campo_orden: (r.campo_orden as string) ?? null,
    clase: r.clase as MetaObjeto["clase"],
    campos_publicos: ((r.campos_publicos as string[] | null) ?? []).filter((c) => IDENT.test(c)),
    columnas_origen: (r.columnas_origen as Record<string, string> | null) ?? {},
  };
}

/** Geometrías: megabytes por fila, nunca viajan en la ficha aunque se marquen públicas. */
const GEOMETRIAS = new Set(["geom", "geom_simple", "geom_simplificada"]);
const esGeometria = (col: string, tipo: string | undefined) =>
  GEOMETRIAS.has(col) || /^(geometry|geography)\b/.test(tipo ?? "");

/**
 * Las columnas que lee la ficha de un agente (fase 7, A5): la clave, el campo de etiqueta y las
 * columnas públicas (`meta.campo.publico`), nunca una geometría, en el orden de las columnas del
 * origen (el que daba el `SELECT *` de antes). Todas salen del catálogo y además se cruzan con las
 * columnas reales del origen de lectura (`columnas_origen`): una columna pública que la vista de
 * lectura no tenga se queda fuera, no rompe la ficha.
 */
export function columnasFicha(t: Pick<TipoInterno, "pk" | "campo_etiqueta" | "campos_publicos" | "columnas_origen">): string[] {
  const pedidas = new Set([t.pk, t.campo_etiqueta, ...t.campos_publicos].filter((c): c is string => !!c));
  return Object.entries(t.columnas_origen)
    .filter(([c, tipo]) => pedidas.has(c) && IDENT.test(c) && !esGeometria(c, tipo))
    .map(([c]) => c);
}

/** El tipo SQL con el que se compara la clave (`bigint`, `text`…), si es un nombre de tipo sencillo. */
export function tipoClave(t: Pick<TipoInterno, "pk" | "columnas_origen">): string | null {
  const tipo = Object.hasOwn(t.columnas_origen, t.pk) ? t.columnas_origen[t.pk] : undefined;
  return tipo && /^[a-z][a-z0-9_ ]*(\(\d+(,\d+)?\))?$/.test(tipo) ? tipo : null;
}

const SELECT_TIPOS = sql`
  SELECT o.id, o.clave, o.label_sing, o.label_plur, o.icono, o.descripcion,
         o.filas_estimadas, o.pk_fisica, o.esquema_fisico, o.tabla_fisica,
         o.vista_lectura, o.campo_etiqueta, o.campo_orden, o.clase,
         (SELECT COALESCE(json_agg(COALESCE(c.columna_fisica, c.clave) ORDER BY c.orden, c.clave), '[]')
            FROM meta.campo c WHERE c.objeto_id = o.id AND c.activo AND c.publico) AS campos_publicos,
         -- Las columnas reales del origen de lectura (el mismo que origenLectura) con su tipo.
         (SELECT COALESCE(json_object_agg(a.attname, format_type(a.atttypid, a.atttypmod) ORDER BY a.attnum), '{}')
            FROM pg_attribute a
           WHERE a.attrelid = to_regclass(CASE WHEN o.clase = 'nativo' THEN 'meta.registro'
                                               ELSE COALESCE(o.vista_lectura, o.esquema_fisico || '.' || o.tabla_fisica) END)
             AND a.attnum > 0 AND NOT a.attisdropped) AS columnas_origen,
         COALESCE(
           json_agg(json_build_object('clave', f.clave, 'tipo', f.tipo, 'rol', f.rol,
                                      'label', f.label, 'descripcion', f.descripcion,
                                      'orden', f.orden) ORDER BY f.orden)
             FILTER (WHERE f.id IS NOT NULL), '[]') AS facetas
    FROM meta.objeto o
    JOIN meta.faceta f ON f.objeto_id = o.id AND f.activo
   WHERE o.activo
`;

export async function listarTipos(): Promise<TipoInterno[]> {
  const rows = await sql<Record<string, unknown>[]>`
    ${SELECT_TIPOS} GROUP BY o.id ORDER BY o.orden, o.clave
  `;
  return rows.map(aTipo);
}

export async function getTipo(clave: string): Promise<TipoInterno> {
  const [row] = await sql<Record<string, unknown>[]>`
    ${SELECT_TIPOS} AND o.clave = ${clave} GROUP BY o.id
  `;
  if (!row) throw new TipoDesconocidoError(`No hay ningún tipo de agente "${clave}"`);
  return aTipo(row);
}

/** El DTO público, sin lo físico. */
export function publico(t: TipoInterno): TipoAgente {
  return {
    clave: t.clave,
    label_sing: t.label_sing,
    label_plur: t.label_plur,
    icono: t.icono,
    descripcion: t.descripcion,
    filas_estimadas: t.filas_estimadas,
    esquema_urn: t.esquema_urn,
    facetas: t.facetas,
  };
}

/** `esquema.tabla` (o la vista de lectura) desde donde se lee un tipo. */
export function origenTipo(t: TipoInterno): string {
  return origenLectura({
    clase: t.clase,
    vista_lectura: t.vista_lectura,
    esquema_fisico: t.esquema_fisico,
    tabla_fisica: t.tabla_fisica,
  } as MetaObjeto);
}

export interface AgenteResuelto {
  tipo: TipoInterno;
  urn: Urn;
  /** Urn canónico (`entidad:id:N`, `fuente:source_id:X`): estable aunque el
   *  pedido viniera por un código secundario. */
  urnCanonico: string;
  /** Clave primaria de la fila: número para entidades, texto para el resto. */
  pk: number | string;
}

/**
 * De un urn a una fila. Una entidad se puede pedir por CUALQUIER esquema de código
 * (`iso_3166_1_alpha3:ESP`, `ine_municipio:28079`, `id:7`); el resto de tipos
 * solo por su clave primaria, que es su único identificador.
 */
export async function resolverUrn(texto: string): Promise<AgenteResuelto> {
  const urn = parsearUrn(texto);
  if (!urn) throw new AgenteNoEncontradoError(`urn inválido: ${texto}`);
  const tipo = await getTipo(urn.tipo);

  if (tipo.clave === TIPO_ENTIDAD) {
    let id: number | null = null;
    if (urn.esquema === "id") {
      id = /^\d{1,15}$/.test(urn.codigo) ? Number(urn.codigo) : null;
      if (id !== null) {
        const [r] = await sql<{ id: number }[]>`SELECT id FROM geo.entidad WHERE id = ${id}`;
        if (!r) id = null;
      }
    } else {
      const [r] = await sql<{ id: number | null }[]>`
        SELECT geo.entidad_por_codigo(${urn.esquema}, ${urn.codigo}) AS id
      `;
      id = r?.id ?? null;
    }
    if (id === null) throw new AgenteNoEncontradoError(`No hay ninguna entidad ${formatearUrn(urn)}`);
    return { tipo, urn, urnCanonico: `${tipo.clave}:id:${id}`, pk: id };
  }

  if (urn.esquema !== tipo.pk) {
    throw new AgenteNoEncontradoError(
      `Un ${tipo.label_sing.toLowerCase()} se identifica por "${tipo.pk}", no por "${urn.esquema}"`,
    );
  }
  const [r] = await sql<Record<string, unknown>[]>`
    SELECT ${sql(tipo.pk)} AS pk FROM ${sql.unsafe(origenTipo(tipo))}
     WHERE ${sql(tipo.pk)}::text = ${urn.codigo} LIMIT 1
  `;
  if (!r) throw new AgenteNoEncontradoError(`No hay ningún ${tipo.label_sing.toLowerCase()} ${formatearUrn(urn)}`);
  const pk = r.pk as number | string;
  return { tipo, urn, urnCanonico: `${tipo.clave}:${tipo.pk}:${pk}`, pk };
}
