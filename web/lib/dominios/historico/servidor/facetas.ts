// ─────────────────────────────────────────────────────────────────────────────
// Las facetas que el dominio histórico aporta a la ficha de una entidad (fase 6, H8): UNA ficha,
// la de `/api/agentes/<urn>`, y el histórico la amplía registrando proveedores de faceta
// (`ProveedorFaceta`, `lib/agentes/facetas.ts`; los registra `registrarFacetasDeDominios`,
// `lib/dominios/servidor.ts`):
//
//   ficha       la cabecera de la entidad en `hist.*`: vigencia, clase, nombres por idioma, fuentes,
//               sus identificadores (Wikidata, ISO-3) y la linde editorial que el mapa pinta de ella.
//   cronologia  sucesiones, mandatos y eventos.
//   relaciones  las del núcleo (jerarquía y grafo) más las políticas de `hist.relation`.
//
// Las tres aceptan una FECHA (`asOf=` en la ruta; `OpcionesFaceta.fecha`): la entidad en ese día,
// como la lee el Inspector. Una `geo.entidad` puede agrupar varias polities en el tiempo; en una
// fecha se lee la de esa fecha (`polityDeEntidad`). Sin fecha, la cronología y las relaciones son
// las de siempre (todas sus polities, con los filtros del explorador). Con fecha y sin día (`asOf=`
// vacío), la polity más reciente y ninguna relación: una lista de todas las alianzas de todos los
// siglos no describe ningún momento.
//
// Solo servidor: arrastra SQL.
// ─────────────────────────────────────────────────────────────────────────────

import { sql } from "@/lib/db";
import { OBJETOS_GOBIERNO, conObjetoOpcional } from "@/lib/esquemaOpcional";
import {
  COLUMNAS,
  FORMA_CURSOR_RELACIONES,
  contarDesde,
  fromRelaciones,
  limpiar,
  paginaRelaciones,
  paginar,
  partesRelacionesNucleo,
  soloEntidad,
  type OpcionesFaceta,
  type Pagina,
  type ProveedorFaceta,
} from "@/lib/agentes/facetas";
import { NADA, solapa, type Fragmento } from "@/lib/agentes/predicados";
import { TIPO_ENTIDAD, type AgenteResuelto } from "@/lib/agentes/registro";
import type { FiltrosAgentes } from "@/lib/agentes/filtros";
import type { ClaveCursor } from "@/lib/agentes/cursor";
import { codigoHistCanonico } from "@/lib/dominios/historico/codigoHist";
import { getLindeEditorialHist } from "@/lib/dominios/historico/servidor/lindeEditorial";
import { ordenIdioma, type LangNombres, type PartidoMandato } from "@/lib/queries";
import { entidadDePolity, polityDeEntidad } from "./polity";
import { CAMPOS_CABECERA } from "../fichaEntidad";

/**
 * ¿Pide la faceta en una fecha (el Inspector)? `asOf=` presente, aunque vacío. Esas páginas son
 * públicas (hechos de `hist.*`, sin cursor ni licencia): se cachean como la ficha que sustituyen.
 */
const enFecha = (o: OpcionesFaceta): boolean => o.fecha !== undefined;

/** Una fecha de `hist.*` a texto, con ` BC` detrás antes de Cristo (`to_char` a secas pierde la era). */
const textoFecha = (col: Fragmento) =>
  sql`(to_char(${col}, 'YYYY-MM-DD') || CASE WHEN ${col} < '0001-01-01'::date THEN ' BC' ELSE '' END)`;

// ── Relaciones ───────────────────────────────────────────────────────────────

/**
 * Las relaciones políticas de `hist.relation` (`h:`), ya proyectadas a `geo.entidad` y orientadas
 * desde esta punta por `geo.v_entidad_relacion`. Solo la interpretación por defecto (la vista no
 * trae otra). La vigencia es el rango POSIBLE, para que el filtro de años no esconda una relación que
 * pudo estar vigente; el cierto va al lado, y la certeza dice cuánto se fía la fuente.
 */
function parteRelacionesHist(id: number): Fragmento {
  return sql`
      SELECT h.id, h.tipo, h.etiqueta, h.direccion, h.fuente, h.vigencia, h.vigencia_cierta,
             COALESCE(c.label, h.confidence),
             h.otra_entidad_id, h.otro_nombre, h.otro_urn, h.otro_clase
        FROM geo.v_entidad_relacion h
        LEFT JOIN hist.vocab c ON c.kind = 'confidence' AND c.key = h.confidence
       WHERE h.entidad_id = ${id}
  `;
}

const desdeRelaciones = (id: number, f: FiltrosAgentes): Fragmento =>
  fromRelaciones(sql`${partesRelacionesNucleo(id)} UNION ALL ${parteRelacionesHist(id)}`, f);

/** Las relaciones que hacen a una entidad depender de otra (`hist.vocab`, kind `relation_type`).
 *  `tributary_to` cuenta como dependencia aunque `hist.principal_en` no la siga: pagar tributo no
 *  cambia de quién es el color. */
const RELACIONES_DEPENDENCIA = [
  "colony_of", "dependency_of", "protectorate_of", "vassal_of", "tributary_to", "client_of",
];
const RELACIONES_ALIANZA = ["allied_with", "personal_union_with", "member_of"];

/**
 * Las relaciones políticas de una polity EN UNA FECHA, en una consulta: `directo` y `soberano` salen
 * de `hist.principal_en` (la misma función que colorea el mapa, para que ficha y color no
 * discrepen); `dependencia` y `alianza`, de `hist.v_relation`, que ya emite las simétricas desde las
 * dos puntas. El código de la otra entidad, con la regla del mapa (y el QID como último recurso). La
 * fecha va por texto: con `::date` a secas el driver la pasa por Date de JS y un año antes de Cristo
 * tumbaba la consulta. Filas: `grupo`, `tipo`, `etiqueta` (la lectura en el sentido de la ficha),
 * `inversa` (la etiqueta es `label_inversa`), `otro_codigo` y `otro_nombre`.
 */
async function relacionesEnFecha(id: string, fecha: string, lang?: LangNombres): Promise<Record<string, unknown>[]> {
  return sql<Record<string, unknown>[]>`
    WITH pr AS (SELECT * FROM hist.principal_en(${id}, ${fecha}::text::date)),
    r AS (
      SELECT 'directo' AS grupo, pr.relation_type AS tipo, x.label AS etiqueta, false AS inversa, pr.directo_id AS otra_id
        FROM pr JOIN hist.vocab x ON x.kind = 'relation_type' AND x.key = pr.relation_type
      UNION ALL
      SELECT 'soberano', pr.relation_type, '', false, pr.principal_id FROM pr WHERE pr.profundidad > 1
      UNION ALL
      SELECT 'dependencia', v.relation_type, x.label_inversa, true, v.subject_id
        FROM hist.v_relation v JOIN hist.vocab x ON x.kind = 'relation_type' AND x.key = v.relation_type
       WHERE v.object_id = ${id} AND v.direccion = 'directa'
         AND v.relation_type IN ${sql(RELACIONES_DEPENDENCIA)}
         AND v.possible @> ${fecha}::text::date
      UNION ALL
      SELECT 'alianza', v.relation_type,
             CASE WHEN v.subject_id = ${id} THEN x.label ELSE x.label_inversa END,
             v.subject_id <> ${id},
             CASE WHEN v.subject_id = ${id} THEN v.object_id ELSE v.subject_id END
        FROM hist.v_relation v JOIN hist.vocab x ON x.kind = 'relation_type' AND x.key = v.relation_type
       WHERE v.relation_type IN ${sql(RELACIONES_ALIANZA)}
         AND (v.subject_id = ${id} OR (v.object_id = ${id} AND v.direccion = 'directa' AND NOT x.simetrica))
         AND v.possible @> ${fecha}::text::date
    )
    SELECT r.grupo, r.tipo, r.etiqueta, r.inversa,
           COALESCE(
             (SELECT 'id:' || k.entidad_id FROM geo.entidad_codigo k
               WHERE k.esquema = 'hist_polity' AND k.codigo = r.otra_id::text
               ORDER BY k.entidad_id LIMIT 1),
             (SELECT c.code FROM hist.v_entity_code c
               WHERE c.entity_id = r.otra_id AND c.scheme = 'wikidata'
               ORDER BY c.is_primary DESC, c.code LIMIT 1)
           ) AS otro_codigo,
           (SELECT n.name FROM hist.v_name n
             WHERE n.entity_id = r.otra_id
             ORDER BY ${ordenIdioma(lang)}, n.is_primary DESC, n.name
             LIMIT 1) AS otro_nombre
      -- Dos fuentes que afirman la misma relación son una sola línea en la ficha.
      FROM (SELECT DISTINCT grupo, tipo, etiqueta, inversa, otra_id FROM r) r
     ORDER BY r.grupo, otro_nombre
     LIMIT 400
  `;
}

const proveedorRelaciones: ProveedorFaceta = {
  contar: (a, fac, f) => contarDesde(desdeRelaciones(soloEntidad(a, fac), f)),
  async pagina(a, fac, f, o, n, c) {
    const id = soloEntidad(a, fac);
    if (!enFecha(o)) return paginaRelaciones(desdeRelaciones(id, f), n, c);
    // En una fecha: las políticas de ese día, enteras (como mucho 400) y sin cursor.
    const polity = o.fecha ? await polityDeEntidad(id, o.fecha) : null;
    const filas = polity && o.fecha ? await relacionesEnFecha(polity, o.fecha, o.lang) : [];
    return { columnas: COLUMNAS.relaciones, filas: filas.map(limpiar), cursor: null };
  },
  formaCursor: (_fac, o) => (enFecha(o) ? null : FORMA_CURSOR_RELACIONES),
  desde: desdeRelaciones,
  publica: enFecha,
};

// ── Cronología ───────────────────────────────────────────────────────────────

function fromCronologia(id: number, f: FiltrosAgentes): Fragmento {
  return sql`
    FROM (
      WITH p AS (SELECT k.codigo::uuid AS polity_id FROM geo.entidad_codigo k
                  WHERE k.entidad_id = ${id} AND k.esquema = 'hist_polity')
      SELECT 'sucesion' AS clase, s.id::text AS id, s.possible AS vigencia, s.succession_kind AS detalle,
             CASE WHEN s.successor_id = p.polity_id THEN 'sucede a' ELSE 'precede a' END AS relacion,
             CASE WHEN s.successor_id = p.polity_id THEN s.predecessor_id ELSE s.successor_id END AS otro_id
        FROM p JOIN hist.v_succession s ON s.predecessor_id = p.polity_id OR s.successor_id = p.polity_id
      UNION ALL
      SELECT 'mandato', t.id::text, t.possible, COALESCE(t.title, t.role), t.role, t.person_id
        FROM p JOIN hist.v_tenure t ON t.polity_id = p.polity_id
      UNION ALL
      SELECT 'evento', e.entity_id::text, e.possible, e.event_kind, ep.role, NULL::uuid
        FROM p JOIN hist.event_participant ep ON ep.participant_id = p.polity_id
        JOIN hist.event e ON e.entity_id = ep.event_id
       -- Sin vista propia: lo de otras fuentes no es cronología de esta entidad, y
       -- \`hist.v_event_interp\` no existe en una BD anterior a la 160.
       WHERE EXISTS (SELECT 1 FROM hist.interpretation_assertion ia
                       JOIN hist.interpretation i ON i.id = ia.interpretation_id AND i.is_default
                      WHERE ia.assertion_id = e.assertion_id)
    ) x
   WHERE true
     ${solapa("x.vigencia", f)}
  `;
}

async function cronologia(id: number, f: FiltrosAgentes, n: number, c: ClaveCursor | null): Promise<Pagina> {
  const rows = await sql<Record<string, unknown>[]>`
    SELECT x.clase, x.id, x.vigencia::text AS vigencia, x.detalle, x.relacion, x.otro_id,
           (SELECT nn.name FROM hist.v_name nn WHERE nn.entity_id = x.otro_id
             ORDER BY nn.is_primary DESC, (nn.name ~ '^[A-Za-z]') DESC, nn.name LIMIT 1) AS otro_nombre,
           (SELECT 'entidad:id:' || k.entidad_id FROM geo.entidad_codigo k
             WHERE k.esquema = 'hist_polity' AND k.codigo = x.otro_id::text LIMIT 1) AS otro_urn,
           COALESCE(lower(x.vigencia), '-infinity'::date)::text AS k_desde
      ${fromCronologia(id, f)}
      -- Fecha del cursor como texto, por lo mismo que en \`geometrias\`.
       ${c ? sql`AND (COALESCE(lower(x.vigencia), '-infinity'::date), x.id) > (${c.k}::text::date, ${c.id})` : NADA}
     ORDER BY COALESCE(lower(x.vigencia), '-infinity'::date), x.id
     LIMIT ${n + 1}
  `;
  return paginar(rows, n, COLUMNAS.cronologia, (u) => ({ k: String(u.k_desde), id: String(u.id) }));
}

/**
 * El partido de cada mandato de una polity, por `tenure_id`.
 *
 * La fecha de referencia de cada mandato es la pedida si cae dentro de él y, si no, su inicio
 * (`start_latest`, si no `start_earliest`): Aznar en una ficha de 1996 sale con el partido de 1996,
 * y Felipe González en esa misma ficha, con el de 1982. Sigla, color y posición con las mismas
 * reglas que `hist.gobierno_en` (153). Sin las migraciones 151-153, vacío.
 */
async function partidosDeMandatos(polity: string, fecha: string | null, lang?: LangNombres): Promise<Map<string, PartidoMandato>> {
  const filas = await conObjetoOpcional(
    OBJETOS_GOBIERNO,
    () => sql<{
      tenure_id: string; sigla: string | null; nombre: string | null; posicion: string | null;
      posicion_label: string | null; editorial: boolean | null; fuente: string | null;
    }[]>`
      SELECT t.id::text AS tenure_id,
             COALESCE(ep.sigla,
                      (SELECT n.name FROM hist.v_name n
                        WHERE n.entity_id = pd.party_id AND n.name_kind = 'short'
                        ORDER BY n.is_primary DESC, n.name LIMIT 1)) AS sigla,
             (SELECT n.name FROM hist.v_name n
               WHERE n.entity_id = pd.party_id AND n.name_kind = 'common'
               ORDER BY ${lang === "en"
                 ? sql`(n.lang = 'en') DESC NULLS LAST, n.is_primary DESC`
                 : sql`n.is_primary DESC, (n.lang = 'es') DESC NULLS LAST`}, n.name LIMIT 1) AS nombre,
             pos.posicion, pos.posicion_label, pd.editorial, pd.fuente
        FROM hist.v_tenure t
       CROSS JOIN LATERAL (
         SELECT CASE WHEN t.possible @> ${fecha}::text::date THEN ${fecha}::text::date
                     ELSE COALESCE(t.start_latest, t.start_earliest) END AS f
       ) ref
       CROSS JOIN LATERAL hist.partido_de(t.person_id, ref.f, t.id) pd
        LEFT JOIN hist.party hp ON hp.entity_id = pd.party_id
        LEFT JOIN elections.partido ep ON ep.entity_id = hp.partido_entity_id
        LEFT JOIN LATERAL (
          SELECT vp.posicion, vp.posicion_label
            FROM hist.v_party_position vp
           WHERE vp.party_id = pd.party_id AND vp.possible @> ref.f
           ORDER BY vp.editorial DESC, (vp.eje IS NOT NULL) DESC, (vp.certain @> ref.f) DESC,
                    vp.start_earliest DESC NULLS LAST, vp.posicion
           LIMIT 1) pos ON true
       WHERE t.polity_id = ${polity} AND ref.f IS NOT NULL AND pd.party_id IS NOT NULL
    `,
    [],
  );
  return new Map(
    filas.map((f) => [
      f.tenure_id,
      {
        sigla: f.sigla,
        nombre: f.nombre,
        posicion: f.posicion,
        posicionLabel: f.posicion_label,
        editorial: f.editorial ?? false,
        fuente: f.fuente,
      },
    ]),
  );
}

/**
 * La cronología de una polity EN UNA FECHA, como la lee el Inspector: sus vecinas en el tiempo (de
 * quién viene y a quién da paso, como mucho 60, por sentido y nombre) y sus mandatos (como mucho
 * 400, por inicio; medido el 2026-10-26, el país con más mandatos cargados, Rumanía, tiene 93), en
 * ese orden y sin cursor. Las columnas de la faceta más lo que pinta el Inspector: el código del mapa
 * de la otra entidad (`otro_codigo`), la continuidad de una sucesión, las fechas de un mandato como
 * texto (`desde`, `hasta`, con ` BC`), su precisión y su partido (en la fecha si cae dentro del
 * mandato; si no, al empezarlo). Los nombres, en el idioma pedido.
 */
async function cronologiaEnFecha(polity: string, fecha: string | null, lang?: LangNombres): Promise<Record<string, unknown>[]> {
  const [vecinas, mandatos] = await Promise.all([
    sql<Record<string, unknown>[]>`
      SELECT 'sucesion' AS clase, su.id::text AS id, su.possible::text AS vigencia, su.succession_kind AS detalle,
             CASE WHEN su.successor_id = ${polity} THEN 'sucede a' ELSE 'precede a' END AS relacion,
             otra.entity_id AS otro_id,
             (SELECT n.name FROM hist.v_name n
               WHERE n.entity_id = otra.entity_id
               ORDER BY ${ordenIdioma(lang)}, n.is_primary DESC, n.name
               LIMIT 1) AS otro_nombre,
             (SELECT 'entidad:id:' || k.entidad_id FROM geo.entidad_codigo k
               WHERE k.esquema = 'hist_polity' AND k.codigo = otra.entity_id::text
               ORDER BY k.entidad_id LIMIT 1) AS otro_urn,
             -- El código con la misma regla que el mapa (la clave de su entidad, \`id:N\`).
             COALESCE(
               (SELECT 'id:' || k.entidad_id FROM geo.entidad_codigo k
                 WHERE k.esquema = 'hist_polity' AND k.codigo = otra.entity_id::text
                 ORDER BY k.entidad_id LIMIT 1),
               'hist_polity:' || otra.entity_id
             ) AS otro_codigo,
             su.continuity AS continuidad
        FROM hist.v_succession su
        JOIN hist.v_polity otra
          ON otra.entity_id = CASE WHEN su.successor_id = ${polity} THEN su.predecessor_id
                                   ELSE su.successor_id END
       WHERE su.successor_id = ${polity} OR su.predecessor_id = ${polity}
       ORDER BY CASE WHEN su.successor_id = ${polity} THEN 'predecesor' ELSE 'sucesor' END, otro_nombre
       LIMIT 60
    `,
    sql<Record<string, unknown>[]>`
      SELECT 'mandato' AS clase, t.id::text AS id, t.possible::text AS vigencia, COALESCE(t.title, t.role) AS detalle,
             t.role AS relacion, t.person_id AS otro_id,
             (SELECT n.name FROM hist.v_name n
               WHERE n.entity_id = t.person_id
               ORDER BY ${ordenIdioma(lang)}, n.is_primary DESC, n.name LIMIT 1) AS otro_nombre,
             NULL::text AS otro_urn,
             ${textoFecha(sql`t.start_earliest`)} AS desde,
             ${textoFecha(sql`t.end_latest`)} AS hasta,
             t."precision" AS precision
        FROM hist.v_tenure t
       WHERE t.polity_id = ${polity}
       ORDER BY t.start_earliest NULLS LAST
       LIMIT 400
    `,
  ]);
  const partidos = mandatos.length > 0 ? await partidosDeMandatos(polity, fecha, lang) : new Map<string, PartidoMandato>();
  return [
    ...vecinas,
    ...mandatos.map((m) => ({ ...m, partido: partidos.get(String(m.id)) ?? null })),
  ].map(limpiar);
}

const proveedorCronologia: ProveedorFaceta = {
  contar: (a, fac, f) => contarDesde(fromCronologia(soloEntidad(a, fac), f)),
  async pagina(a, fac, f, o, n, c) {
    const id = soloEntidad(a, fac);
    if (!enFecha(o)) return cronologia(id, f, n, c);
    const polity = await polityDeEntidad(id, o.fecha ?? null);
    const filas = polity ? await cronologiaEnFecha(polity, o.fecha ?? null, o.lang) : [];
    return { columnas: COLUMNAS.cronologia, filas, cursor: null };
  },
  formaCursor: (_fac, o) => (enFecha(o) ? null : { k: ["fecha"], id: "texto" }),
  publica: enFecha,
};

// ── Ficha ────────────────────────────────────────────────────────────────────

/**
 * La cabecera de una polity como filas `campo`/`valor` de la faceta `ficha` (los campos, en
 * `CAMPOS_CABECERA`): su código del mapa, nombre, identificadores, clase, vigencia, nombres por
 * idioma, fuentes que afirman algo de ella (en la fecha, también las de sus relaciones) y la linde
 * editorial (154) que el mapa pinta de ella en esa fecha.
 */
async function cabecera(polity: string, fecha: string | null, lang?: LangNombres): Promise<Record<string, unknown>[]> {
  const [[cab], nombres, fuentes, linde, entidadId] = await Promise.all([
    sql<{
      start_earliest: string | null; end_latest: string | null; precision: string;
      qid: string | null; alpha3: string | null; nombre: string | null;
      tipo: string | null; tipo_etiqueta: string | null;
    }[]>`
      SELECT
             -- A TEXTO en el SQL, no en JS: el driver convierte una fecha en un objeto Date de
             -- JavaScript y JSON.stringify lo escribe como instante UTC completo, que se leería como
             -- una hora que la fuente no afirma.
             ${textoFecha(sql`p.start_earliest`)} AS start_earliest,
             ${textoFecha(sql`p.end_latest`)} AS end_latest,
             p."precision",
             (SELECT c.code FROM hist.v_entity_code c
               WHERE c.entity_id = p.entity_id AND c.scheme = 'wikidata'
               ORDER BY c.is_primary DESC, c.code LIMIT 1) AS qid,
             (SELECT c.code FROM hist.v_entity_code c
               WHERE c.entity_id = p.entity_id AND c.scheme = 'iso_3166_1_alpha3'
               ORDER BY c.is_primary DESC, c.code LIMIT 1) AS alpha3,
             (SELECT n.name FROM hist.v_name n
               WHERE n.entity_id = p.entity_id
               ORDER BY ${ordenIdioma(lang)}, n.is_primary DESC, n.name
               LIMIT 1) AS nombre,
             p.polity_kind AS tipo,
             (SELECT v.label FROM hist.vocab v
               WHERE v.kind = 'polity_kind' AND v.key = p.polity_kind) AS tipo_etiqueta
        FROM hist.v_polity p
       WHERE p.entity_id = ${polity}
    `,
    // Los nombres, con el español y el inglés delante (al revés con `lang=en`): la ficha se lee en
    // esos idiomas y el `name` de OHM puede venir en cualquier otro (Bután llega en dzongkha).
    sql<{ name: string; lang: string | null; name_kind: string; is_primary: boolean }[]>`
      SELECT n.name, n.lang, n.name_kind, n.is_primary
        FROM hist.v_name n
       WHERE n.entity_id = ${polity}
       ORDER BY ${ordenIdioma(lang)}, n.is_primary DESC, n.lang NULLS FIRST
       LIMIT 40
    `,
    sql<{ titulo: string }[]>`
      SELECT DISTINCT s.title AS titulo
        FROM hist.assertion a
        JOIN hist.source s ON s.entity_id = a.source_id
       WHERE a.id IN (
         SELECT p.assertion_id FROM hist.v_polity p WHERE p.entity_id = ${polity}
         UNION SELECT n.assertion_id FROM hist.v_name n WHERE n.entity_id = ${polity}
         UNION SELECT t.assertion_id FROM hist.v_tenure t WHERE t.polity_id = ${polity}
         UNION SELECT r.assertion_id FROM hist.v_relation r
                WHERE ${fecha !== null} AND (r.subject_id = ${polity} OR r.object_id = ${polity})
                  AND r.possible @> ${fecha}::text::date
       )
    `,
    getLindeEditorialHist(polity, fecha),
    entidadDePolity(polity),
  ]);
  const codigo = codigoHistCanonico(entidadId, polity);
  const valores: Record<(typeof CAMPOS_CABECERA)[number], unknown> = {
    codigo,
    nombre: cab?.nombre ?? codigo,
    qid: cab?.qid ?? null,
    alpha3: cab?.alpha3 ?? null,
    clase: { clave: cab?.tipo ?? null, etiqueta: cab?.tipo_etiqueta ?? null },
    vigencia: { desde: cab?.start_earliest ?? null, hasta: cab?.end_latest ?? null, precision: cab?.precision ?? "unknown" },
    nombres: nombres.map((n) => ({ nombre: n.name, lang: n.lang, tipo: n.name_kind, esPrimario: n.is_primary })),
    fuentes: fuentes.map((f) => f.titulo).filter(Boolean),
    linde_editorial: linde,
    fecha,
  };
  return CAMPOS_CABECERA.map((campo) => ({ campo, valor: valores[campo] }));
}

const proveedorFicha: ProveedorFaceta = {
  contar: async () => 1,
  async pagina(a: AgenteResuelto, _fac, _f, o) {
    if (a.tipo.clave !== TIPO_ENTIDAD) return { columnas: COLUMNAS.ficha, filas: [], cursor: null };
    const fecha = o.fecha ?? null;
    const polity = await polityDeEntidad(a.pk as number, fecha);
    return { columnas: COLUMNAS.ficha, filas: polity ? await cabecera(polity, fecha, o.lang) : [], cursor: null };
  },
  formaCursor: () => null,
  publica: enFecha,
};

/** Los proveedores de faceta del histórico, por tipo de faceta. */
export const facetasHistoricas: Readonly<Record<string, ProveedorFaceta>> = {
  ficha: proveedorFicha,
  cronologia: proveedorCronologia,
  relaciones: proveedorRelaciones,
};
