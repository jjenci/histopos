// ─────────────────────────────────────────────────────────────────────────────
// La lista de agentes de un tipo, con paginación keyset (nunca OFFSET).
//
// Las entidades tienen consulta propia porque los ejes del filtro (padre por
// fuente y tiempo, clase, indicador que tienen) viven en las tres relaciones del
// modelo único. El resto de tipos se sirve con el constructor genérico del
// metamodelo, que ya valida campos y pagina.
// ─────────────────────────────────────────────────────────────────────────────

import { sql } from "@/lib/db";
import { listarRegistros } from "@/lib/ingesta/queries/meta";
import type { MetaCampo } from "@/lib/ingesta/tipos";
import { codificarCursor, leerCursor } from "./cursor";
import type { FiltrosAgentes } from "./filtros";
import { NADA, anyosSolapan, limite, rangoATexto, solapa, type Fragmento } from "./predicados";
import { TIPO_ENTIDAD, publico, resolverUrn, type TipoInterno } from "./registro";
import { etiquetaNivelesAgente } from "./etiquetas";
import { sqlEtiquetaCurada } from "./nivelCurado";
import type { AgenteResumen, NivelAgenteResumen, PaginaAgentes } from "./tipos";

export interface OpcionesLista {
  cursor?: string | null;
  limite?: number;
  /** Con `en`, `q` encuentra también los países por su nombre inglés. */
  lang?: "en";
}

export async function listarAgentes(
  tipo: TipoInterno,
  f: FiltrosAgentes,
  o: OpcionesLista = {},
): Promise<PaginaAgentes> {
  return tipo.clave === TIPO_ENTIDAD ? listarEntidades(tipo, f, o) : listarGenerico(tipo, f, o);
}

/**
 * Los niveles de una entidad `e` según cada cartografía, con su etiqueta curada (o `null`) y su
 * profundidad (`NivelAgenteResumen[]`), para redactar su detalle en el idioma de la página.
 */
const nivelesAgente = () => sql`
  (SELECT json_agg(json_build_object('fuente_id', n.fuente_id, 'profundidad', n.profundidad,
                                     'label', ${sqlEtiquetaCurada()}) ORDER BY n.fuente_id)
     FROM geo.etiqueta_nivel(e.id, NULL) n)
`;

/** Texto de detalle de una entidad `e` (en español): su nivel según cada cartografía. */
export const DETALLE_NIVEL = sql`
  (SELECT string_agg(
            COALESCE(${sqlEtiquetaCurada()}, 'División de nivel ' || n.profundidad) || ' · ' || n.fuente_id,
            ' | ' ORDER BY n.fuente_id)
     FROM geo.etiqueta_nivel(e.id, NULL) n)
`;

async function listarEntidades(
  tipo: TipoInterno,
  f: FiltrosAgentes,
  o: OpcionesLista,
): Promise<PaginaAgentes> {
  const n = limite(o.limite);
  // `rango·nombre` + id: un cursor de otra forma es un 400 (`CursorInvalidoError`), no un
  // `NaN` en la comparación de la consulta.
  const c = leerCursor(o.cursor, { k: ["entero", "texto"], id: "entero" });

  let padre: Fragmento = NADA;
  if (f.padre) {
    const p = await resolverUrn(f.padre);
    if (p.tipo.clave !== TIPO_ENTIDAD) {
      return { tipo: publico(tipo), filas: [], cursor: null };
    }
    padre = sql`
      AND EXISTS (SELECT 1 FROM geo.entidad_jerarquia j
                   WHERE j.padre_id = ${p.pk as number} AND j.hijo_id = e.id AND j.tipo = 'contiene'
                     ${f.fuente ? sql`AND j.fuente_id = ${f.fuente}` : NADA}
                     ${solapa("j.vigencia", f)})
    `;
  }

  // Un `IN` y no un `EXISTS`: se resuelve una vez, en vez de una búsqueda por cada fila de `geo.entidad`.
  const paisPorNombreIngles = (patron: Fragmento) => sql`
    e.id IN (SELECT k.entidad_id FROM world.country w
               JOIN geo.entidad_codigo k ON k.esquema = 'iso_3166_1_alpha3' AND k.codigo = trim(w.iso_a3)
              WHERE geo.plegar(w.name_en) LIKE ${patron})`;
  const q = f.q ?? "";
  const enIngles = f.q && o.lang === "en";
  const busqueda = f.q
    ? sql`AND (geo.plegar(e.nombre) LIKE '%' || geo.plegar(${f.q}) || '%'
              ${enIngles ? sql`OR ${paisPorNombreIngles(sql`'%' || geo.plegar(${q}) || '%'`)}` : NADA}
              OR EXISTS (SELECT 1 FROM geo.entidad_codigo k
                          WHERE k.entidad_id = e.id AND lower(k.codigo) = lower(${f.q})))`
    : NADA;

  const indicador = f.indicador
    ? sql`AND EXISTS (SELECT 1 FROM indicadores.catalogo_entidad_serie s
                       JOIN indicadores.fuente_serie fs ON fs.id = s.serie_id
                      WHERE s.entidad_id = e.id AND fs.indicador = ${f.indicador}
                        ${anyosSolapan("s.anyo_desde", "s.anyo_hasta", f)})`
    : NADA;

  // Con búsqueda, primero el nombre exacto, luego los que empiezan por lo escrito,
  // luego el resto; siempre alfabético dentro de cada grupo. El rango va en el
  // cursor para que la paginación keyset siga siendo estable.
  const rango = f.q
    ? sql`CASE WHEN geo.plegar(e.nombre) = geo.plegar(${f.q}) THEN 0
               WHEN geo.plegar(e.nombre) LIKE geo.plegar(${f.q}) || '%' THEN 1
               ${enIngles ? sql`WHEN ${paisPorNombreIngles(sql`geo.plegar(${q}) || '%'`)} THEN 1` : NADA}
               ELSE 2 END`
    : sql`0::int`;
  const [kr, kn] = c ? partirClave(c.k) : ["0", ""];
  const rows = await sql<Record<string, unknown>[]>`
    SELECT e.id, e.nombre, e.tipo AS clase, e.vigencia::text AS vigencia,
           ${nivelesAgente()} AS niveles, ${rango} AS rango,
           (SELECT k.codigo FROM geo.entidad_codigo k
             WHERE k.entidad_id = e.id AND k.esquema = 'iso_3166_1_alpha3'
             ORDER BY k.codigo LIMIT 1) AS iso3
      FROM geo.entidad e
     WHERE true
       ${f.clase ? sql`AND e.tipo = ${f.clase}` : NADA}
       ${solapa("e.vigencia", f)}
       ${busqueda}
       ${padre}
       ${indicador}
       ${c ? sql`AND (${rango}, e.nombre, e.id) > (${Number(kr)}, ${kn}, ${Number(c.id)})` : NADA}
     ORDER BY ${rango}, e.nombre, e.id
     LIMIT ${n + 1}
  `;

  const hayMas = rows.length > n;
  const filas = rows.slice(0, n).map((r): AgenteResumen => {
    const niveles = nivelesDeFila(r.niveles);
    return {
      urn: `${tipo.clave}:id:${r.id}`,
      tipo: tipo.clave,
      nombre: String(r.nombre),
      // En español, para quien lea la API; la lista lo redacta en su idioma con `niveles`.
      detalle: etiquetaNivelesAgente(niveles, "es"),
      niveles,
      clase: (r.clase as string) ?? null,
      vigencia: rangoATexto(r.vigencia),
      iso3: (r.iso3 as string) ?? null,
    };
  });
  const ultima = rows[n - 1];
  return {
    tipo: publico(tipo),
    filas,
    cursor: hayMas && ultima ? codificarCursor({ k: `${ultima.rango}${SEP}${ultima.nombre}`, id: String(ultima.id) }) : null,
  };
}

/** Los niveles de una fila (`nivelesAgente`, JSON), con la forma de la lista. */
function nivelesDeFila(x: unknown): NivelAgenteResumen[] {
  const lista = typeof x === "string" ? (JSON.parse(x) as unknown) : x;
  if (!Array.isArray(lista)) return [];
  return lista.map((n: Record<string, unknown>) => ({
    fuente_id: String(n.fuente_id ?? ""),
    profundidad: Number(n.profundidad),
    label: typeof n.label === "string" ? n.label : null,
  }));
}

/** Separador del cursor compuesto (unit separator): no aparece en ningún nombre. */
const SEP = "\u001f";

function partirClave(k: string): [string, string] {
  const i = k.indexOf(SEP);
  return i < 0 ? ["0", k] : [k.slice(0, i), k.slice(i + 1)];
}

/**
 * El campo que da el `detalle` de la lista pública de un tipo genérico: el primero de texto,
 * activo, en el listado y PÚBLICO (`meta.campo.publico`, migración 185; fase 7) que no sea la
 * etiqueta ni la clave. Sin `publico`, un campo que el operador ha retirado de la ficha seguía
 * saliendo en la lista. `undefined` si ninguno lo cumple (la fila va con `detalle: null`).
 */
export function campoDetalle<C extends Pick<MetaCampo, "clave" | "activo" | "en_listado" | "tipo" | "publico">>(
  campos: readonly C[],
  etiqueta: string,
  pk: string,
): C | undefined {
  return campos.find(
    (c) => c.activo && c.publico && c.en_listado && c.tipo === "texto" && c.clave !== etiqueta && c.clave !== pk,
  );
}

/** Cualquier otro tipo: el constructor del metamodelo pagina por su campo de
 *  orden. El detalle sale de `campoDetalle`. */
async function listarGenerico(
  tipo: TipoInterno,
  f: FiltrosAgentes,
  o: OpcionesLista,
): Promise<PaginaAgentes> {
  const pagina = await listarRegistros(tipo.clave, {
    busqueda: f.q ?? undefined,
    cursor: o.cursor ?? null,
    limite: limite(o.limite),
  });
  const etiqueta = tipo.campo_etiqueta ?? tipo.pk;
  const detalle = campoDetalle(pagina.campos, etiqueta, tipo.pk);
  const filas = pagina.filas.map(
    (r): AgenteResumen => ({
      urn: `${tipo.clave}:${tipo.pk}:${String(r[tipo.pk])}`,
      tipo: tipo.clave,
      nombre: String(r[etiqueta] ?? r[tipo.pk]),
      detalle: detalle && r[detalle.clave] != null ? String(r[detalle.clave]) : null,
      clase: null,
      vigencia: null,
    }),
  );
  return { tipo: publico(tipo), filas, cursor: pagina.cursor };
}
