// ─────────────────────────────────────────────────────────────────────────────
// Relaciones entre entidades: `public.relationships`, con `meta.tipo_relacion`
// como catálogo de tipos.
//
// Dos decisiones que gobiernan el módulo:
//
// 1. **Cerrar, no borrar.** Una relación tiene `valid_from`/`valid_to`, así que
//    "ya no pertenece" se expresa poniendo fecha de fin. Borrarla destruiría el
//    hecho de que existió, que es justo el valor de una tabla temporal — sin eso
//    no se puede responder "¿a qué provincia pertenecía este municipio en 2015?".
// 2. **La cardinalidad se comprueba aquí.** Postgres no puede expresar "solo una
//    relación abierta de este tipo desde este origen" con un CHECK, así que si
//    no se valida en este punto no se valida en ninguno.
// ─────────────────────────────────────────────────────────────────────────────

import { sql } from "@/lib/db";
import { patronContiene } from "@/lib/core/like";
import { arbolDeLaRaiz } from "./territoriosRelaciones";
import { ObjetoDesconocidoError } from "../errores";

export interface TipoRelacion {
  id: number;
  clave: string;
  label: string;
  label_inversa: string;
  objeto_origen_id: number | null;
  objeto_destino_id: number | null;
  cardinalidad: "1-1" | "1-n" | "n-1" | "n-n";
  temporal: boolean;
  simetrica: boolean;
  descripcion: string;
  activo: boolean;
  n_aristas?: number;
}

export interface Relacion {
  id: string;
  rel_type: string;
  label: string;
  /** true si la entidad consultada es el origen. */
  saliente: boolean;
  otro_id: string;
  otro_tipo: string;
  otro_nombre: string | null;
  valid_from: string;
  valid_to: string | null;
  metadata: Record<string, unknown>;
}

export class RelacionError extends Error {}

/**
 * Qué extremos admiten UNA sola relación abierta del tipo, según la cardinalidad
 * `origen-destino`: el `1` de la izquierda dice que a cada destino le llega un
 * único origen, y el de la derecha que de cada origen sale un único destino.
 *
 * Antes solo se miraba el origen, así que `1-n` no comprobaba nada y `1-1` dejaba
 * colgar varios orígenes del mismo destino.
 */
export function extremosUnicos(cardinalidad: string): { origen: boolean; destino: boolean } {
  return {
    origen: cardinalidad === "n-1" || cardinalidad === "1-1",
    destino: cardinalidad === "1-n" || cardinalidad === "1-1",
  };
}

/** `date` de Postgres → `AAAA-MM-DD`.
 *
 * postgres.js devuelve las fechas como `Date`, y un `String(fecha)` produce
 * "Wed Aug 05 2026 02:00:00 GMT+0200 (…)", que además de ilegible arrastra una
 * hora que la columna no tiene. Se recorta la parte local, no la UTC: con
 * `toISOString()` una fecha de Madrid a las 02:00 se mostraría como el día
 * anterior. */
function aFecha(v: unknown): string {
  if (v == null) return "";
  if (!(v instanceof Date)) return String(v).slice(0, 10);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${v.getFullYear()}-${p(v.getMonth() + 1)}-${p(v.getDate())}`;
}

export async function listarTipos(): Promise<TipoRelacion[]> {
  const rows = await sql<Record<string, unknown>[]>`
    SELECT t.id, t.clave, t.label, t.label_inversa, t.objeto_origen_id,
           t.objeto_destino_id, t.cardinalidad, t.temporal, t.simetrica,
           t.descripcion, t.activo,
           (SELECT count(*) FROM relationships r WHERE r.rel_type = t.clave) AS n_aristas
      FROM meta.tipo_relacion t
     ORDER BY t.activo DESC, t.clave
  `;
  return rows.map((r) => ({
    id: Number(r.id),
    clave: String(r.clave),
    label: String(r.label),
    label_inversa: String(r.label_inversa),
    objeto_origen_id: r.objeto_origen_id == null ? null : Number(r.objeto_origen_id),
    objeto_destino_id: r.objeto_destino_id == null ? null : Number(r.objeto_destino_id),
    cardinalidad: r.cardinalidad as TipoRelacion["cardinalidad"],
    temporal: Boolean(r.temporal),
    simetrica: Boolean(r.simetrica),
    descripcion: String(r.descripcion ?? ""),
    activo: Boolean(r.activo),
    n_aristas: Number(r.n_aristas ?? 0),
  }));
}

/**
 * Relaciones de una entidad, en ambos sentidos.
 *
 * El nombre del otro extremo: si es un territorio, el de `geo.entidad` (cualquiera: un municipio,
 * un país, un Land, una entidad histórica; fase 3, S8); si no, el de su tabla (partido, elección,
 * registro del metamodelo), porque no hay una tabla única de entidades con nombre.
 */
export async function listarDeEntidad(entityId: string): Promise<Relacion[]> {
  const rows = await sql<Record<string, unknown>[]>`
    WITH aristas AS (
      SELECT r.id, r.rel_type, true AS saliente, r.to_entity_id AS otro,
             r.valid_from, r.valid_to, r.metadata
        FROM relationships r WHERE r.from_entity_id = ${entityId}
      UNION ALL
      SELECT r.id, r.rel_type, false, r.from_entity_id,
             r.valid_from, r.valid_to, r.metadata
        FROM relationships r WHERE r.to_entity_id = ${entityId}
    )
    SELECT a.id, a.rel_type, a.saliente, a.otro AS otro_id,
           e.entity_type AS otro_tipo, a.valid_from, a.valid_to, a.metadata,
           coalesce(
             (SELECT g.nombre FROM geo.entidad g WHERE g.entity_id = a.otro),
             (SELECT nombre FROM elections.partido WHERE entity_id = a.otro),
             (SELECT denominacion FROM elections.eleccion WHERE entity_id = a.otro),
             (SELECT clave_natural FROM meta.registro WHERE entity_id = a.otro)
           ) AS otro_nombre,
           coalesce(t.label, a.rel_type)         AS label_directo,
           coalesce(t.label_inversa, a.rel_type) AS label_inverso
      FROM aristas a
      JOIN entities e ON e.id = a.otro
      LEFT JOIN meta.tipo_relacion t ON t.clave = a.rel_type
     ORDER BY a.valid_to IS NOT NULL, a.valid_from DESC
  `;
  return rows.map((r) => ({
    id: String(r.id),
    rel_type: String(r.rel_type),
    label: String(r.saliente ? r.label_directo : r.label_inverso),
    saliente: Boolean(r.saliente),
    otro_id: String(r.otro_id),
    otro_tipo: String(r.otro_tipo),
    otro_nombre: (r.otro_nombre as string) ?? null,
    valid_from: aFecha(r.valid_from),
    valid_to: r.valid_to == null ? null : aFecha(r.valid_to),
    metadata: (r.metadata as Record<string, unknown>) ?? {},
  }));
}

export async function crearRelacion(rel: {
  from_entity_id: string;
  to_entity_id: string;
  rel_type: string;
  valid_from?: string;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  if (rel.from_entity_id === rel.to_entity_id) {
    throw new RelacionError("Una entidad no puede relacionarse consigo misma");
  }

  // Comprobación e inserción en UNA transacción, y con candado: sin él, dos
  // POST simultáneos leían ambos «no hay ninguna abierta» y los dos insertaban.
  // `READ COMMITTED` no lo evita por sí solo — ninguno ve la fila sin confirmar
  // del otro —, así que cada extremo único se serializa con un candado de
  // transacción. Siempre origen antes que destino, para que dos altas cruzadas
  // no se bloqueen entre sí.
  await sql.begin(async (tx) => {
    const [tipo] = await tx<{ cardinalidad: string; activo: boolean }[]>`
      SELECT cardinalidad, activo FROM meta.tipo_relacion WHERE clave = ${rel.rel_type}
    `;
    if (!tipo) throw new RelacionError(`El tipo de relación "${rel.rel_type}" no existe`);
    if (!tipo.activo) throw new RelacionError(`El tipo "${rel.rel_type}" está desactivado`);

    // Un municipio pertenece a una provincia, no a dos a la vez; lo correcto al
    // cambiarlo es cerrar la anterior, no acumular.
    const unicos = extremosUnicos(tipo.cardinalidad);
    if (unicos.origen) {
      const candado = `rel:${rel.rel_type}:origen:${rel.from_entity_id}`;
      await tx`SELECT pg_advisory_xact_lock(hashtextextended(${candado}, 0))`;
      const [abierta] = await tx<{ id: string }[]>`
        SELECT id FROM relationships
         WHERE from_entity_id = ${rel.from_entity_id}
           AND rel_type = ${rel.rel_type}
           AND valid_to IS NULL
         LIMIT 1
      `;
      if (abierta) {
        throw new RelacionError(
          `Ya hay una relación "${rel.rel_type}" abierta desde esta entidad. ` +
            `Ciérrala antes de crear otra: la cardinalidad es ${tipo.cardinalidad}.`,
        );
      }
    }
    if (unicos.destino) {
      const candado = `rel:${rel.rel_type}:destino:${rel.to_entity_id}`;
      await tx`SELECT pg_advisory_xact_lock(hashtextextended(${candado}, 0))`;
      const [abierta] = await tx<{ id: string }[]>`
        SELECT id FROM relationships
         WHERE to_entity_id = ${rel.to_entity_id}
           AND rel_type = ${rel.rel_type}
           AND valid_to IS NULL
         LIMIT 1
      `;
      if (abierta) {
        throw new RelacionError(
          `Ya hay una relación "${rel.rel_type}" abierta hacia esta entidad. ` +
            `Ciérrala antes de crear otra: la cardinalidad es ${tipo.cardinalidad}.`,
        );
      }
    }

    await tx`
      INSERT INTO relationships (from_entity_id, to_entity_id, rel_type, valid_from, metadata)
      VALUES (${rel.from_entity_id}, ${rel.to_entity_id}, ${rel.rel_type},
              ${rel.valid_from ?? tx`CURRENT_DATE`},
              ${tx.json((rel.metadata ?? {}) as Record<string, never>)})
    `;
  });
}

/**
 * Cierra la relación. Es la acción por defecto de la UI.
 *
 * El intervalo es **semiabierto**: `[valid_from, valid_to)`, y el CHECK de la
 * migración 008 exige `valid_to > valid_from`. Así que cerrar "hoy" una relación
 * creada hoy no es `CURRENT_DATE` — eso violaría el CHECK — sino el día
 * siguiente a su inicio, que bajo esta semántica significa exactamente "estuvo
 * vigente durante el día en que se creó".
 *
 * Sin el `GREATEST`, cerrar algo recién creado devolvía un 500 con el texto del
 * constraint, que no le dice nada a nadie.
 */
export async function cerrarRelacion(id: string): Promise<boolean> {
  const r = await sql`
    UPDATE relationships
       SET valid_to = GREATEST(CURRENT_DATE, valid_from + 1)
     WHERE id = ${id} AND valid_to IS NULL
  `;
  if (r.count > 0) return true;
  // «Ya estaba cerrada» y «no existe» no son lo mismo: lo segundo es un 404.
  const [existe] = await sql`SELECT 1 FROM relationships WHERE id = ${id}`;
  if (!existe) throw new ObjetoDesconocidoError("La relación no existe");
  return false;
}

/** Borrado real. Destruye la historia, así que la UI lo pide dos veces. */
export async function borrarRelacion(id: string): Promise<void> {
  const r = await sql`DELETE FROM relationships WHERE id = ${id}`;
  if (r.count === 0) throw new ObjetoDesconocidoError("La relación no existe");
}

export async function actualizarTipo(
  id: number,
  cambios: Record<string, unknown>,
): Promise<void> {
  const entradas = Object.entries(cambios).filter(([, v]) => v !== undefined);
  if (entradas.length === 0) return;
  const r = await sql`
    UPDATE meta.tipo_relacion
       SET ${sql(Object.fromEntries(entradas) as Record<string, never>)}
     WHERE id = ${id}
  `;
  if (r.count === 0) throw new ObjetoDesconocidoError("El tipo de relación no existe");
}

export async function crearTipo(t: {
  clave: string;
  label: string;
  label_inversa: string;
  cardinalidad?: string;
  temporal?: boolean;
  descripcion?: string;
}): Promise<void> {
  await sql`
    INSERT INTO meta.tipo_relacion
        (clave, label, label_inversa, cardinalidad, temporal, descripcion)
    VALUES (${t.clave}, ${t.label}, ${t.label_inversa},
            ${t.cardinalidad ?? "n-1"}, ${t.temporal ?? true}, ${t.descripcion ?? ""})
  `;
}

/** El plegado del autocompletado: solo minúsculas (`ILIKE`), sin quitar acentos. */
const MINUSCULAS = { de: "", a: "" };

/** Candidatas que se piden a cada lado, como el tope de la respuesta. */
const TOPE_AUTOCOMPLETADO = 20;

/**
 * Autocompletado del otro extremo de una relación: territorios, partidos, elecciones y registros
 * del metamodelo cuyo nombre contiene `termino` (`ILIKE`), por nombre, 20 como mucho.
 *
 * Los territorios son los de siempre (comunidades, provincias y municipios de España), pero
 * definidos por dato (fase 3, S8): los niveles bajo la raíz de la jerarquía vieja, del índice de
 * la búsqueda de `/api/ubicaciones` (`arbolDeLaRaiz`, el que usaba el buscador viejo, aquí plegado
 * solo a minúsculas como `ILIKE`), con el `tipo` de su nivel viejo. Buscar en él no toca la BD: la
 * BD pasa lo escrito a minúsculas y ordena la mezcla con su intercalación, en dos consultas cortas.
 */
export async function buscarEntidades(
  termino: string,
  tipo?: string,
): Promise<{ entity_id: string; nombre: string; tipo: string }[]> {
  const [arbol, [{ q }]] = await Promise.all([
    arbolDeLaRaiz(MINUSCULAS),
    sql<{ q: string }[]>`SELECT lower(${termino}::text) AS q`,
  ]);
  // Los territorios que casan: los primeros por nombre bastan para los primeros de la mezcla.
  const nivelDe = new Map((arbol?.peldanos ?? []).map((p) => [p.profundidad, p.nivel]));
  const territorios = (arbol?.indice.unidades ?? [])
    .filter((u) => u.plegado.includes(q) && (tipo === undefined || nivelDe.get(u.profundidad) === tipo))
    .sort((a, b) => a.ordenNombre - b.ordenNombre)
    .slice(0, TOPE_AUTOCOMPLETADO);
  const rows = await sql<Record<string, unknown>[]>`
    SELECT entity_id, nombre, tipo FROM (
      SELECT x.entity_id, x.nombre, x.tipo, x.orden
        FROM unnest(${territorios.map((u) => u.uuid)}::uuid[], ${territorios.map((u) => u.nombre)}::text[],
                    ${territorios.map((u) => nivelDe.get(u.profundidad) ?? null)}::text[])
             WITH ORDINALITY AS x(entity_id, nombre, tipo, orden)
      UNION ALL SELECT entity_id, nombre, 'partido', NULL FROM elections.partido WHERE deleted_at IS NULL
      UNION ALL SELECT entity_id, denominacion, 'eleccion', NULL FROM elections.eleccion WHERE deleted_at IS NULL
      UNION ALL SELECT r.entity_id, coalesce(r.clave_natural, o.label_sing), o.clave, NULL
                  FROM meta.registro r JOIN meta.objeto o ON o.id = r.objeto_id
                 WHERE r.deleted_at IS NULL
    ) t
     WHERE nombre ILIKE ${patronContiene(termino)} ESCAPE '\\'
       AND (${tipo ?? null}::text IS NULL OR tipo = ${tipo ?? null})
     ORDER BY nombre, orden
     LIMIT ${TOPE_AUTOCOMPLETADO}
  `;
  return rows.map((r) => ({
    entity_id: String(r.entity_id),
    nombre: String(r.nombre),
    tipo: String(r.tipo),
  }));
}
