// ─────────────────────────────────────────────────────────────────────────────
// Lectura y escritura del metamodelo, y de los registros que describe.
//
// Todo lo genérico pasa por `sqlBuilder`, que es donde viven las cuatro reglas
// de seguridad. Aquí solo se cargan las filas de `meta.*` que ese constructor
// necesita y se traduce el resultado.
// ─────────────────────────────────────────────────────────────────────────────

import { sql } from "@/lib/db";
import { patronContiene } from "@/lib/core/like";
import {
  aliasDeOrden,
  camposEscribibles,
  clavesDeOrden,
  codificarCursor,
  construirBorrado,
  construirSelect,
  construirUpdate,
  origenEscritura,
  limiteDePagina,
  soloEscribibles,
  type Filtros,
} from "../sqlBuilder";
import type { MetaCampo, MetaObjeto, PaginaRegistros } from "../tipos";
import { ObjetoDesconocidoError } from "../errores";
import { filaDeNativo, validarAlta } from "../metamodelo";

const CAMPOS_OBJETO = sql`
  id, clave, label_sing, label_plur, clase, esquema_fisico, tabla_fisica,
  vista_lectura, pk_fisica, particionada_por, filtro_obligatorio, entity_type,
  nivel_key, campo_etiqueta, campo_orden, orden_desc, icono, descripcion, grupo,
  gestionado_por, editable, borrable, soft_delete, filas_estimadas, orden, activo
`;

function aObjeto(r: Record<string, unknown>): MetaObjeto {
  return {
    id: Number(r.id),
    clave: String(r.clave),
    label_sing: String(r.label_sing),
    label_plur: String(r.label_plur),
    clase: r.clase as MetaObjeto["clase"],
    esquema_fisico: (r.esquema_fisico as string) ?? null,
    tabla_fisica: (r.tabla_fisica as string) ?? null,
    vista_lectura: (r.vista_lectura as string) ?? null,
    pk_fisica: (r.pk_fisica as string[]) ?? [],
    particionada_por: (r.particionada_por as string) ?? null,
    filtro_obligatorio: (r.filtro_obligatorio as string[]) ?? [],
    entity_type: (r.entity_type as string) ?? null,
    nivel_key: (r.nivel_key as string) ?? null,
    campo_etiqueta: (r.campo_etiqueta as string) ?? null,
    campo_orden: (r.campo_orden as string) ?? null,
    orden_desc: Boolean(r.orden_desc),
    icono: (r.icono as string) ?? null,
    descripcion: String(r.descripcion ?? ""),
    grupo: r.grupo as MetaObjeto["grupo"],
    gestionado_por: r.gestionado_por as MetaObjeto["gestionado_por"],
    editable: Boolean(r.editable),
    borrable: Boolean(r.borrable),
    soft_delete: Boolean(r.soft_delete),
    // NULL cuando la tabla nunca ha pasado por ANALYZE. Se conserva como null
    // para que la UI diga "sin estimar" en vez de un 0 que sería mentira.
    filas_estimadas: r.filas_estimadas == null ? null : Number(r.filas_estimadas),
    orden: Number(r.orden),
    activo: Boolean(r.activo),
    n_campos: r.n_campos == null ? undefined : Number(r.n_campos),
  };
}

function aCampo(r: Record<string, unknown>): MetaCampo {
  return {
    id: Number(r.id),
    objeto_id: Number(r.objeto_id),
    clave: String(r.clave),
    label: String(r.label),
    tipo: r.tipo as MetaCampo["tipo"],
    columna_fisica: (r.columna_fisica as string) ?? null,
    requerido: Boolean(r.requerido),
    unico: Boolean(r.unico),
    indexado: Boolean(r.indexado),
    solo_lectura: Boolean(r.solo_lectura),
    por_defecto: r.por_defecto ?? null,
    opciones: (r.opciones as MetaCampo["opciones"]) ?? {},
    ayuda: String(r.ayuda ?? ""),
    orden: Number(r.orden),
    en_listado: Boolean(r.en_listado),
    ancho_listado: r.ancho_listado == null ? null : Number(r.ancho_listado),
    activo: Boolean(r.activo),
    publico: Boolean(r.publico),
  };
}

export async function listarObjetos(): Promise<MetaObjeto[]> {
  const rows = await sql<Record<string, unknown>[]>`
    SELECT ${CAMPOS_OBJETO},
           (SELECT count(*) FROM meta.campo c WHERE c.objeto_id = o.id AND c.activo) AS n_campos
      FROM meta.objeto o
     ORDER BY grupo, orden, clave
  `;
  return rows.map(aObjeto);
}

export async function getObjeto(clave: string): Promise<MetaObjeto | null> {
  const [row] = await sql<Record<string, unknown>[]>`
    SELECT ${CAMPOS_OBJETO},
           (SELECT count(*) FROM meta.campo c WHERE c.objeto_id = o.id AND c.activo) AS n_campos
      FROM meta.objeto o WHERE clave = ${clave}
  `;
  return row ? aObjeto(row) : null;
}

export async function listarCampos(objetoId: number): Promise<MetaCampo[]> {
  const rows = await sql<Record<string, unknown>[]>`
    SELECT id, objeto_id, clave, label, tipo, columna_fisica, requerido, unico,
           indexado, solo_lectura, por_defecto, opciones, ayuda, orden,
           en_listado, ancho_listado, activo, publico
      FROM meta.campo WHERE objeto_id = ${objetoId} ORDER BY orden, clave
  `;
  return rows.map(aCampo);
}

export { ObjetoDesconocidoError };

async function cargar(clave: string): Promise<{ objeto: MetaObjeto; campos: MetaCampo[] }> {
  const objeto = await getObjeto(clave);
  if (!objeto) throw new ObjetoDesconocidoError(`El objeto "${clave}" no existe`);
  return { objeto, campos: await listarCampos(objeto.id) };
}

/** Página de registros de un objeto, con paginación keyset. */
export async function listarRegistros(
  clave: string,
  opciones: { filtros?: Filtros; cursor?: string | null; limite?: number; busqueda?: string } = {},
): Promise<PaginaRegistros> {
  const { objeto, campos } = await cargar(clave);

  if (objeto.clase === "nativo") {
    return listarNativos(objeto, campos, opciones);
  }

  // El MISMO límite que aplica el SELECT: con el pedido a secas, `limite=500` traía
  // 201 filas, 201 no es más que 500 y la respuesta decía «no hay más».
  const limite = limiteDePagina(opciones.limite);
  const filas = (await construirSelect(objeto, campos, opciones)) as unknown as Record<
    string,
    unknown
  >[];

  // Se pidió una fila de más para saber si hay siguiente página sin contar nada.
  const hayMas = filas.length > limite;
  const nClaves = clavesDeOrden(objeto, campos).length;
  const alias = Array.from({ length: nClaves }, (_, i) => aliasDeOrden(i));
  const ultima = hayMas ? filas[limite - 1] : null;
  const cursor = ultima
    ? codificarCursor(alias.map((a) => (ultima[a] == null ? null : String(ultima[a]))))
    : null;
  // La clave de orden en texto es del cursor, no del registro: no sale en las filas.
  const visibles = (hayMas ? filas.slice(0, limite) : filas).map((f) => {
    const limpia = { ...f };
    for (const a of alias) delete limpia[a];
    return limpia;
  });

  return {
    objeto,
    campos,
    filas: visibles,
    cursor,
    total_estimado: objeto.filas_estimadas,
  };
}

/** Los nativos viven en un jsonb, así que el select genérico no aplica: se
 *  proyectan las claves del documento como si fueran columnas. */
async function listarNativos(
  objeto: MetaObjeto,
  campos: MetaCampo[],
  opciones: { cursor?: string | null; limite?: number; busqueda?: string },
): Promise<PaginaRegistros> {
  const limite = limiteDePagina(opciones.limite);
  const rows = await sql<Record<string, unknown>[]>`
    SELECT id, entity_id, clave_natural, valores, creado_en, actualizado_en
      FROM meta.registro
     WHERE objeto_id = ${objeto.id} AND deleted_at IS NULL
       AND (${opciones.cursor ?? null}::uuid IS NULL OR id > ${opciones.cursor ?? null}::uuid)
       AND (${opciones.busqueda ?? null}::text IS NULL
            OR clave_natural ILIKE ${patronContiene(opciones.busqueda ?? "")} ESCAPE '\\')
     ORDER BY id
     LIMIT ${limite + 1}
  `;
  const hayMas = rows.length > limite;
  const visibles = hayMas ? rows.slice(0, limite) : rows;

  return {
    objeto,
    campos,
    filas: visibles.map(filaDeNativo),
    cursor: hayMas ? String(visibles[visibles.length - 1]?.id ?? "") : null,
    total_estimado: null,
  };
}

export async function actualizarRegistro(
  clave: string,
  pk: Record<string, string | number>,
  cambios: Record<string, unknown>,
): Promise<void> {
  const { objeto, campos } = await cargar(clave);
  const r = await construirUpdate(objeto, campos, pk, cambios);
  if ((r as unknown as { count: number }).count === 0) {
    throw new ObjetoDesconocidoError("No se encontró el registro a actualizar");
  }
}

export async function borrarRegistro(
  clave: string,
  pk: Record<string, string | number>,
): Promise<void> {
  const { objeto, campos } = await cargar(clave);
  await construirBorrado(objeto, campos, pk);
}

/** Alta. Los nativos van al jsonb (y el trigger les da su fila en `entities`);
 *  los mapeados, a su tabla. */
export async function crearRegistro(
  clave: string,
  datos: Record<string, unknown>,
  claveNatural?: string,
): Promise<Record<string, unknown>> {
  const { objeto, campos } = await cargar(clave);
  // Primero la guarda de escritura: un objeto no editable es un 403, no un 400
  // por «claves desconocidas» contra un esquema que habría salido vacío.
  camposEscribibles(objeto, campos);
  const limpios = soloEscribibles(objeto, campos, validarAlta(objeto, campos, datos));

  if (objeto.clase === "nativo") {
    const [row] = await sql<Record<string, unknown>[]>`
      INSERT INTO meta.registro (objeto_id, clave_natural, valores)
      VALUES (${objeto.id}, ${claveNatural ?? null},
              ${sql.json(limpios as Record<string, never>)})
      RETURNING id, entity_id, clave_natural, valores
    `;
    return row;
  }

  const columnas = Object.keys(limpios).map(
    (k) => campos.find((c) => c.clave === k)?.columna_fisica ?? k,
  );
  const [row] = await sql<Record<string, unknown>[]>`
    INSERT INTO ${sql.unsafe(origenEscritura(objeto))} ${sql(
      Object.fromEntries(columnas.map((c, i) => [c, Object.values(limpios)[i]])) as Record<
        string,
        never
      >,
    )}
    RETURNING *
  `;
  return row;
}

// ── CRUD del propio metamodelo ───────────────────────────────────────────────

/** Cambios de presentación y gobierno de un objeto.
 *
 * Deliberadamente NO se aceptan `esquema_fisico`, `tabla_fisica`, `pk_fisica` ni
 * `clase`: cambiarlos desde la UI dejaría el constructor de consultas apuntando
 * a otra tabla en silencio. Se cambian con una migración o no se cambian. */
export async function actualizarObjeto(
  clave: string,
  cambios: Partial<
    Pick<
      MetaObjeto,
      | "label_sing" | "label_plur" | "descripcion" | "icono" | "orden"
      | "campo_etiqueta" | "campo_orden" | "orden_desc" | "editable"
      | "borrable" | "activo" | "gestionado_por"
    >
  >,
): Promise<MetaObjeto | null> {
  const entradas = Object.entries(cambios).filter(([, v]) => v !== undefined);
  if (entradas.length === 0) return getObjeto(clave);

  await sql`
    UPDATE meta.objeto
       SET ${sql(Object.fromEntries(entradas) as Record<string, never>)},
           actualizado_en = now()
     WHERE clave = ${clave}
  `;
  return getObjeto(clave);
}

export async function crearObjetoNativo(o: {
  clave: string;
  label_sing: string;
  label_plur: string;
  descripcion?: string;
  icono?: string;
}): Promise<MetaObjeto | null> {
  await sql`
    INSERT INTO meta.objeto
        (clave, label_sing, label_plur, clase, grupo, gestionado_por,
         editable, borrable, soft_delete, descripcion, icono, campo_etiqueta)
    VALUES (${o.clave}, ${o.label_sing}, ${o.label_plur}, 'nativo', 'nativo', 'web',
            true, true, true, ${o.descripcion ?? ""}, ${o.icono ?? null}, 'nombre')
  `;
  return getObjeto(o.clave);
}

export class CampoProtegidoError extends Error {}

/** En un objeto mapeado, `clave`, `columna_fisica` y `tipo` no se tocan: el SQL
 *  generado se apoya en ellos y cambiarlos rompería las consultas en silencio.
 *  La UI los muestra deshabilitados, y aquí además se rechazan. */
export async function actualizarCampo(
  id: number,
  cambios: Record<string, unknown>,
): Promise<void> {
  const [fila] = await sql<{ clase: string }[]>`
    SELECT o.clase FROM meta.campo c JOIN meta.objeto o ON o.id = c.objeto_id
     WHERE c.id = ${id}
  `;
  if (!fila) throw new ObjetoDesconocidoError("El campo no existe");

  const PROTEGIDOS = ["clave", "columna_fisica", "tipo"];
  if (fila.clase === "mapeado") {
    const tocados = PROTEGIDOS.filter((p) => p in cambios);
    if (tocados.length > 0) {
      throw new CampoProtegidoError(
        `En un objeto mapeado no se puede cambiar ${tocados.join(", ")}: ` +
          `el SQL generado depende de ello. Hazlo con una migración.`,
      );
    }
  }

  const entradas = Object.entries(cambios).filter(([, v]) => v !== undefined);
  if (entradas.length === 0) return;
  await sql`
    UPDATE meta.campo SET ${sql(Object.fromEntries(entradas) as Record<string, never>)}
     WHERE id = ${id}
  `;
}

export async function crearCampo(
  objetoClave: string,
  c: { clave: string; label: string; tipo: string; requerido?: boolean; ayuda?: string;
       opciones?: unknown; orden?: number },
): Promise<void> {
  const objeto = await getObjeto(objetoClave);
  if (!objeto) throw new ObjetoDesconocidoError(`El objeto "${objetoClave}" no existe`);
  if (objeto.clase === "mapeado") {
    throw new CampoProtegidoError(
      "En un objeto mapeado los campos salen de la tabla real: ejecuta meta-sync " +
        "después de añadir la columna con una migración.",
    );
  }
  await sql`
    INSERT INTO meta.campo (objeto_id, clave, label, tipo, requerido, ayuda, opciones, orden)
    VALUES (${objeto.id}, ${c.clave}, ${c.label}, ${c.tipo}, ${c.requerido ?? false},
            ${c.ayuda ?? ""}, ${sql.json((c.opciones ?? {}) as Record<string, never>)},
            ${c.orden ?? 100})
  `;
}

export async function borrarCampo(id: number): Promise<void> {
  await sql`DELETE FROM meta.campo WHERE id = ${id}
             AND objeto_id IN (SELECT id FROM meta.objeto WHERE clase = 'nativo')`;
}
