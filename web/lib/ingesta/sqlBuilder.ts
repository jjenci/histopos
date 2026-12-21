// ─────────────────────────────────────────────────────────────────────────────
// Consultas construidas desde el metamodelo.
//
// Es la parte con superficie de riesgo del CRUD genérico, así que las reglas van
// aquí arriba y cada una tiene test:
//
// 1. **Ningún identificador viene del cliente.** Los nombres de esquema, tabla y
//    columna salen de filas de `meta.*` y además pasan por `ident()`, que exige
//    /^[a-z_][a-z0-9_]*$/. El cliente solo elige la CLAVE de un objeto o campo,
//    que se busca en el metamodelo; si no está, no hay consulta.
// 2. **Los valores van siempre parametrizados**, nunca interpolados.
// 3. **Escribir exige cuatro condiciones a la vez** (ver `esEditable`): objeto
//    editable, esquema en la lista blanca — `raw` y `staging` jamás —, campo no
//    de solo lectura y tipo distinto de geometría.
// 4. **Nunca se barre una tabla de hechos**: paginación keyset (jamás OFFSET),
//    LIMIT con tope duro, y filtro obligatorio antes de consultar cuando el
//    objeto lo declara.
// ─────────────────────────────────────────────────────────────────────────────

import { sql } from "@/lib/db";
import { patronContiene } from "@/lib/core/like";
import { esEditable } from "./metamodelo";
import type { MetaCampo, MetaObjeto } from "./tipos";

/** Un trozo de SQL parametrizado, para componer. */
type Fragmento = ReturnType<typeof sql<Record<string, unknown>[]>>;

export const LIMITE_MAXIMO = 200;
export const LIMITE_DEFECTO = 50;

const IDENT = /^[a-z_][a-z0-9_]*$/;

export class MetamodeloError extends Error {}
export class NoEditableError extends Error {}
export class FiltroRequeridoError extends Error {}

/** Un identificador SQL que viene del metamodelo, verificado antes de usarse.
 *  La aserción es cinturón sobre tirantes: los CHECK de `meta.*` ya imponen esta
 *  misma forma. Si alguna vez se salta uno, aquí no pasa. */
function ident(nombre: string, que: string): string {
  if (!IDENT.test(nombre)) {
    throw new MetamodeloError(`${que} inválido en el metamodelo: ${nombre!}`);
  }
  return nombre;
}

/** `esquema.tabla` desde donde se LEE. Puede ser una vista cuando leer la tabla
 *  cruda sería peor (`indicadores.v_observacion` ya resuelve serie y licencia). */
export function origenLectura(o: MetaObjeto): string {
  if (o.clase === "nativo") return "meta.registro";
  if (o.vista_lectura) {
    const [esq, tab] = o.vista_lectura.split(".");
    return `${ident(esq, "esquema")}.${ident(tab, "vista")}`;
  }
  return `${ident(o.esquema_fisico ?? "", "esquema")}.${ident(o.tabla_fisica ?? "", "tabla")}`;
}

export function origenEscritura(o: MetaObjeto): string {
  if (o.clase === "nativo") return "meta.registro";
  return `${ident(o.esquema_fisico ?? "", "esquema")}.${ident(o.tabla_fisica ?? "", "tabla")}`;
}

function columna(campos: MetaCampo[], clave: string): string {
  const c = campos.find((x) => x.clave === clave && x.activo);
  if (!c) throw new MetamodeloError(`El campo "${clave}" no existe en este objeto`);
  return ident(c.columna_fisica ?? c.clave, "columna");
}

/** El campo activo que se llama así, por clave o por su columna física. */
function campoDe(campos: MetaCampo[], nombre: string): MetaCampo | undefined {
  return (
    campos.find((c) => c.activo && c.clave === nombre) ??
    campos.find((c) => c.activo && c.columna_fisica === nombre)
  );
}

const VERDADERO = new Set(["true", "t", "1", "si", "sí"]);
const FALSO = new Set(["false", "f", "0", "no"]);

/**
 * El valor de un filtro, llevado al tipo de su campo.
 *
 * Los filtros llegan de la query string, o sea como texto, y el driver serializa
 * cada parámetro según el tipo de la columna: para un booleano manda `true` solo si
 * el valor ES `true`, así que el texto "true" filtraba por falso. Y un texto que no
 * es del tipo de la columna («hola» en una fecha, «abc» en un entero) reventaba
 * dentro de Postgres en vez de ser un 400.
 */
export function valorDeFiltro(campo: MetaCampo, valor: string | number | boolean): string | number | boolean {
  const texto = String(valor).trim();
  const invalido = (que: string, adjetivo = "válido") =>
    new MetamodeloError(`"${texto}" no es ${que} ${adjetivo} para el campo "${campo.clave}"`);
  switch (campo.tipo) {
    case "booleano": {
      if (typeof valor === "boolean") return valor;
      const t = texto.toLowerCase();
      if (VERDADERO.has(t)) return true;
      if (FALSO.has(t)) return false;
      throw invalido("un booleano");
    }
    case "entero":
      if (!/^-?\d{1,18}$/.test(texto)) throw invalido("un entero");
      return texto;
    case "numero":
      if (texto === "" || !Number.isFinite(Number(texto))) throw invalido("un número");
      return texto;
    case "fecha":
    case "fecha_hora":
      if (Number.isNaN(Date.parse(texto))) throw invalido("una fecha", "válida");
      return texto;
    case "uuid":
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(texto)) {
        throw invalido("un identificador");
      }
      return texto;
    default:
      return valor;
  }
}

/** Límite de página ya acotado. Lo comparten el SELECT y quien decide si hay más. */
export function limiteDePagina(limite?: number): number {
  if (limite !== undefined && !Number.isFinite(limite)) {
    throw new MetamodeloError("limite no es un número");
  }
  return Math.min(Math.max(Math.trunc(limite ?? LIMITE_DEFECTO), 1), LIMITE_MAXIMO);
}

// ── Cursor keyset ────────────────────────────────────────────────────────────
//
// El cursor es la CLAVE DE ORDEN COMPLETA de la última fila vista: el campo de
// orden y, detrás, la clave primaria. Con solo el campo de orden, dos filas que
// lo comparten (dos municipios con el mismo nombre) partidas por el borde de una
// página perdían la segunda. Los valores viajan como TEXTO de Postgres: pasados
// por un `Date` de JS, un `timestamptz` pierde los microsegundos y la página
// siguiente se saltaba las filas del mismo milisegundo.

/** Columnas de la clave de orden: el campo de orden (si existe) y la clave primaria. */
export function clavesDeOrden(o: MetaObjeto, campos: MetaCampo[]): MetaCampo[] {
  const nombres = [...(o.campo_orden ? [o.campo_orden] : []), ...o.pk_fisica];
  const claves: MetaCampo[] = [];
  for (const n of nombres) {
    const c = campoDe(campos, n);
    // El campo de orden declarado TIENE que existir (mejor un 400 que SQL roto); la
    // clave primaria solo desempata, y si no está entre los campos se prescinde.
    if (!c && n === o.campo_orden) {
      throw new MetamodeloError(`El campo "${n}" no existe en este objeto`);
    }
    if (c && !claves.includes(c)) claves.push(c);
  }
  if (claves.length === 0) {
    throw new MetamodeloError(`"${o.clave}" no tiene por qué campo ordenarse`);
  }
  return claves;
}

/** Alias de la clave de orden en el SELECT, como texto. No son campos del objeto. */
export const aliasDeOrden = (i: number) => `__orden_${i}`;

export function codificarCursor(valores: Array<string | null>): string {
  return Buffer.from(JSON.stringify(valores), "utf8").toString("base64url");
}

function decodificarCursor(cursor: string, n: number): Array<string | null> {
  try {
    const v: unknown = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
    if (Array.isArray(v) && v.length === n && v.every((x) => x === null || typeof x === "string")) {
      return v as Array<string | null>;
    }
  } catch {
    /* cae al error de abajo */
  }
  throw new MetamodeloError("cursor inválido");
}

export interface Filtros {
  [clave: string]: string | number | boolean;
}

export interface OpcionesSelect {
  filtros?: Filtros;
  cursor?: string | null;
  limite?: number;
  busqueda?: string;
}

/**
 * Comprueba que están los filtros que el objeto exige antes de consultar.
 *
 * Es lo que impide para siempre escanear los ~2 M de filas por elección de
 * `resultado_mesa` o el medio millón de `observacion`. La UI lo respeta pintando
 * un `EmptyState`, pero la comprobación vive aquí porque la API tiene que
 * negarse igual aunque la llamen a mano.
 */
export function filtrosQueFaltan(o: MetaObjeto, filtros: Filtros = {}): string[] {
  const exigidos = [
    ...(o.particionada_por ? [o.particionada_por] : []),
    ...(o.filtro_obligatorio ?? []),
  ];
  return exigidos.filter((f) => filtros[f] === undefined || filtros[f] === "");
}

/**
 * Página de registros con paginación **keyset**.
 *
 * Nunca OFFSET: en una tabla de hechos, `OFFSET 100000` obliga a Postgres a
 * producir y descartar cien mil filas, y además se desincroniza si llegan filas
 * nuevas entre dos páginas. El cursor es el último valor de orden visto.
 */
export function construirSelect(
  o: MetaObjeto,
  campos: MetaCampo[],
  opciones: OpcionesSelect = {},
) {
  const faltan = filtrosQueFaltan(o, opciones.filtros);
  if (faltan.length > 0) {
    throw new FiltroRequeridoError(
      `Este objeto exige filtrar por ${faltan.join(", ")} antes de consultar`,
    );
  }

  const limite = limiteDePagina(opciones.limite);
  const claves = clavesDeOrden(o, campos);
  const cols = claves.map((c) => ident(c.columna_fisica ?? c.clave, "columna"));
  const origen = origenLectura(o);

  const donde = [sql`true`];

  if (o.soft_delete && campos.some((c) => c.clave === "deleted_at" && c.activo)) {
    donde.push(sql`deleted_at IS NULL`);
  }

  for (const [clave, valor] of Object.entries(opciones.filtros ?? {})) {
    const campo = campos.find((c) => c.clave === clave && c.activo);
    if (!campo) throw new MetamodeloError(`El campo "${clave}" no existe en este objeto`);
    donde.push(sql`${sql(columna(campos, clave))} = ${valorDeFiltro(campo, valor)}`);
  }

  if (opciones.cursor) {
    const vistos = decodificarCursor(opciones.cursor, claves.length);
    // Por texto cuando el tipo lo pide: ver el comentario del cursor.
    const param = (i: number) =>
      claves[i].tipo === "fecha_hora"
        ? (sql`${vistos[i]}::text::timestamptz` as Fragmento)
        : (sql`${vistos[i]}` as Fragmento);
    const lista = (desde: number, f: (i: number) => Fragmento) =>
      cols.slice(desde).map((_, k) => f(desde + k)).reduce((a, b) => sql`${a}, ${b}`);
    const op = o.orden_desc ? sql`<` : sql`>`;
    const primera = sql(cols[0]);
    if (vistos[0] !== null) {
      const tras = sql`(${lista(0, (i) => sql`${sql(cols[i])}` as Fragmento)}) ${op} (${lista(0, param)})`;
      // ASC deja los NULL al final: siguen estando «después» de cualquier valor.
      donde.push(o.orden_desc ? tras : sql`(${tras} OR ${primera} IS NULL)`);
    } else if (cols.length > 1) {
      // La última fila vista no tenía valor de orden: se sigue dentro de los NULL
      // por la clave primaria (y en DESC, que los pone primero, luego viene el resto).
      const tras = sql`(${lista(1, (i) => sql`${sql(cols[i])}` as Fragmento)}) ${op} (${lista(1, param)})`;
      donde.push(
        o.orden_desc
          ? sql`((${primera} IS NULL AND ${tras}) OR ${primera} IS NOT NULL)`
          : sql`(${primera} IS NULL AND ${tras})`,
      );
    } else {
      donde.push(sql`false`);
    }
  }

  if (opciones.busqueda && o.campo_etiqueta) {
    const colEtiqueta = columna(campos, o.campo_etiqueta);
    donde.push(sql`${sql(colEtiqueta)}::text ILIKE ${patronContiene(opciones.busqueda)} ESCAPE '\\'`);
  }

  const seleccion = campos
    .filter((c) => c.activo && c.tipo !== "geometria")
    .map((c) => ident(c.columna_fisica ?? c.clave, "columna"));
  const direccion = o.orden_desc ? sql`DESC` : sql`ASC`;
  const ordenTexto = cols
    .map((c, i) => sql`${sql(c)}::text AS ${sql(aliasDeOrden(i))}`)
    .reduce((a, b) => sql`${a}, ${b}`);
  const ordenPor = cols
    .map((c) => sql`${sql(c)} ${direccion}`)
    .reduce((a, b) => sql`${a}, ${b}`);
  // Se pide una fila de más para saber si hay página siguiente sin contar nada.
  return sql`
    SELECT ${sql(seleccion)}, ${ordenTexto}
      FROM ${sql.unsafe(origen)}
     WHERE ${donde.reduce((a, b) => sql`${a} AND ${b}`)}
     ORDER BY ${ordenPor}
     LIMIT ${limite + 1}
  `;
}

/** Comprueba que el objeto admite escritura y devuelve los campos escribibles. */
export function camposEscribibles(o: MetaObjeto, campos: MetaCampo[]): MetaCampo[] {
  if (!o.editable) {
    throw new NoEditableError(
      `"${o.label_plur}" no es editable desde la app. Actívalo en Modelo si de ` +
        `verdad quieres escribir en una tabla que gestiona la ingesta.`,
    );
  }
  const escribibles = campos.filter((c) => c.activo && esEditable(o, c));
  if (escribibles.length === 0) {
    throw new NoEditableError(`"${o.label_plur}" no tiene ningún campo escribible`);
  }
  return escribibles;
}

/** Descarta del body lo que no sea un campo escribible del objeto. No lanza:
 *  el zod estricto de la ruta ya rechazó las claves desconocidas; esto es la
 *  segunda barrera por si alguna llega por otro camino. */
export function soloEscribibles(
  o: MetaObjeto,
  campos: MetaCampo[],
  body: Record<string, unknown>,
): Record<string, unknown> {
  const permitidas = new Set(camposEscribibles(o, campos).map((c) => c.clave));
  return Object.fromEntries(Object.entries(body).filter(([k]) => permitidas.has(k)));
}

export function construirUpdate(
  o: MetaObjeto,
  campos: MetaCampo[],
  pk: Record<string, string | number>,
  cambios: Record<string, unknown>,
) {
  const datos = soloEscribibles(o, campos, cambios);
  if (Object.keys(datos).length === 0) {
    throw new NoEditableError("No hay ningún cambio aplicable");
  }

  if (o.clase === "nativo") {
    // Un solo merge sobre el documento: no hay que tocar columnas.
    return sql`
      UPDATE meta.registro
         SET valores = valores || ${sql.json(datos as Record<string, never>)},
             actualizado_en = now()
       WHERE id = ${String(pk.id)}::uuid AND deleted_at IS NULL
      RETURNING id
    `;
  }

  const asignaciones = Object.entries(datos).map(
    ([k, v]) => sql`${sql(columna(campos, k))} = ${v as never}`,
  );
  return sql`
    UPDATE ${sql.unsafe(origenEscritura(o))}
       SET ${asignaciones.reduce((a, b) => sql`${a}, ${b}`)}
     WHERE ${condicionPk(o, campos, pk)}
    RETURNING ${sql(o.pk_fisica.map((p) => ident(p, "pk")))}
  `;
}

/**
 * Borrado. Soft cuando el objeto lo declara, y es lo normal: el grafo de
 * `entities`/`relationships` apunta a estas filas y un DELETE dejaría aristas
 * colgando o las borraría en cascada, perdiendo historia.
 */
export function construirBorrado(
  o: MetaObjeto,
  campos: MetaCampo[],
  pk: Record<string, string | number>,
) {
  if (!o.borrable) {
    throw new NoEditableError(`"${o.label_sing}" no se puede borrar desde la app`);
  }
  const origen = origenEscritura(o);
  if (o.soft_delete) {
    return sql`
      UPDATE ${sql.unsafe(origen)} SET deleted_at = now()
       WHERE ${condicionPk(o, campos, pk)} AND deleted_at IS NULL
    `;
  }
  return sql`DELETE FROM ${sql.unsafe(origen)} WHERE ${condicionPk(o, campos, pk)}`;
}

function condicionPk(
  o: MetaObjeto,
  campos: MetaCampo[],
  pk: Record<string, string | number>,
) {
  if (o.pk_fisica.length === 0) {
    throw new MetamodeloError(`"${o.clave}" no declara clave primaria`);
  }
  const partes = o.pk_fisica.map((p) => {
    const valor = pk[p];
    if (valor === undefined) throw new MetamodeloError(`Falta la clave ${p}`);
    // La PK puede no estar en meta.campo (una columna oculta); se valida igual.
    const col = campos.some((c) => c.clave === p) ? columna(campos, p) : ident(p, "pk");
    return sql`${sql(col)} = ${valor}`;
  });
  return partes.reduce((a, b) => sql`${a} AND ${b}`);
}
