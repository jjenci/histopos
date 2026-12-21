// ─────────────────────────────────────────────────────────────────────────────
// El puente entre un código del mapa histórico y `hist.*` (fase 6, H8; venía de `lib/queries.ts`,
// junto a la ficha propia del histórico, que ya no existe): de qué polity (uuid) habla un código, y
// de qué `geo.entidad`. Es el único resolvedor: la ficha de agentes (sus facetas del histórico) y
// `/api/agentes/resolver` leen de aquí, para que el Inspector y el explorador no discrepen sobre
// quién es quién. El puente entidad ↔ polity es `geo.entidad_codigo` (esquema `hist_polity`).
//
// Solo servidor: arrastra SQL.
// ─────────────────────────────────────────────────────────────────────────────

import { sql } from "@/lib/db";
import { clasificarCodigoHist } from "@/lib/dominios/historico/codigoHist";
import { claveDeEntidad } from "@/lib/core/clave";

/**
 * La polity (uuid) que nombra un código del mapa histórico, o `null`.
 *
 * Cada esquema por su camino: `entidad:id:N` por `geo.entidad_codigo`; ISO-3, QID y
 * relación de OHM por `hist.entity_code` CRUZADO con `hist.polity` (los QID también
 * están en miles de personas); `hist_polity:<uuid>` directo. La nota de OHM ya no es
 * clave de nada: la ingesta la reescribe y esto tiene que seguir funcionando antes y
 * después.
 *
 * El ISO-3 no es único en el tiempo —`YUG` son dos entidades, 1946–1992 y 1992–2003—,
 * ni lo es una `geo.entidad` que agrupe varias polities, así que se desempata por la
 * fecha que se está mirando: primero la vigente en `fecha`, luego la que sigue vigente,
 * luego la que acabó más tarde. Sin fecha, la más reciente.
 *
 * Una polity fusionada con otra por la ingesta lleva un código `superseded_by` con el
 * uuid de la superviviente (o su `esquema:código`): se sigue, para que un enlace a la
 * vieja abra la ficha de la que la absorbió.
 */
export async function polityDeCodigoHist(codigo: string, fecha: string | null): Promise<string | null> {
  const c = clasificarCodigoHist(codigo);
  if (!c) return null;
  let polity: string | null = null;
  // La fecha va por texto: con el cast directo a date el driver la serializaría con
  // Date de JS, que no sabe leer un año antes de Cristo (ver `getGeomPaisesHist`).
  if (c.esquema === "id") {
    const [r] = await sql<{ polity: string }[]>`
      SELECT p.entity_id::text AS polity
        FROM geo.entidad_codigo k
        JOIN hist.v_polity p ON p.entity_id::text = k.codigo
       WHERE k.entidad_id = ${Number(c.codigo)} AND k.esquema = 'hist_polity'
       ORDER BY (p.possible @> ${fecha}::text::date) DESC NULLS LAST,
                EXISTS (SELECT 1 FROM hist.v_entity_code x
                         WHERE x.entity_id = p.entity_id AND x.scheme = 'superseded_by') ASC,
                upper_inf(p.possible) DESC,
                upper(p.possible) DESC NULLS FIRST,
                k.codigo
       LIMIT 1
    `;
    polity = r?.polity ?? null;
  } else if (c.esquema === "hist_polity") {
    const [r] = await sql<{ polity: string }[]>`
      SELECT p.entity_id::text AS polity FROM hist.v_polity p WHERE p.entity_id::text = ${c.codigo}
    `;
    polity = r?.polity ?? null;
  } else {
    const [r] = await sql<{ polity: string }[]>`
      SELECT p.entity_id::text AS polity
        FROM hist.v_entity_code ec
        JOIN hist.v_polity p ON p.entity_id = ec.entity_id
       WHERE ec.scheme = ${c.esquema}
         AND upper(ec.code) = upper(${c.codigo})
       ORDER BY (p.possible @> ${fecha}::text::date) DESC NULLS LAST,
                upper_inf(p.possible) DESC,
                upper(p.possible) DESC NULLS FIRST,
                ec.is_primary DESC,
                p.entity_id
       LIMIT 1
    `;
    polity = r?.polity ?? null;
  }
  return polity ? sucesoraDePolity(polity) : null;
}

/** La polity de una `geo.entidad` en una fecha (la de `polityDeCodigoHist` con su clave), o `null`. */
export function polityDeEntidad(id: number, fecha: string | null): Promise<string | null> {
  return polityDeCodigoHist(claveDeEntidad(id), fecha);
}

/** Sigue los `superseded_by` de una polity fusionada hasta la superviviente (con tope). */
async function sucesoraDePolity(polity: string): Promise<string> {
  let actual = polity;
  for (let salto = 0; salto < 5; salto++) {
    const [r] = await sql<{ polity: string | null }[]>`
      SELECT COALESCE(
               (SELECT p.entity_id::text FROM hist.v_polity p WHERE p.entity_id::text = x.code),
               (SELECT p.entity_id::text
                  FROM hist.v_entity_code ec JOIN hist.v_polity p ON p.entity_id = ec.entity_id
                 WHERE x.code LIKE '%:%'
                   AND ec.scheme = split_part(x.code, ':', 1)
                   AND upper(ec.code) = upper(substr(x.code, strpos(x.code, ':') + 1))
                   AND ec.scheme <> 'superseded_by'
                 ORDER BY ec.is_primary DESC, p.entity_id
                 LIMIT 1)
             ) AS polity
        FROM hist.v_entity_code x
       WHERE x.entity_id::text = ${actual} AND x.scheme = 'superseded_by'
       ORDER BY x.is_primary DESC, x.code
       LIMIT 1
    `;
    if (!r?.polity || r.polity === actual) return actual;
    actual = r.polity;
  }
  return actual;
}

/** La `geo.entidad` de una polity (la del puente, o la que la lleva por `entity_id`), o `null`. */
export async function entidadDePolity(polity: string): Promise<number | null> {
  const [r] = await sql<{ id: string | null }[]>`
    SELECT COALESCE(
             (SELECT k.entidad_id FROM geo.entidad_codigo k
               WHERE k.esquema = 'hist_polity' AND k.codigo = ${polity}
               ORDER BY k.entidad_id LIMIT 1),
             (SELECT e.id FROM geo.entidad e WHERE e.entity_id::text = ${polity} LIMIT 1)
           ) AS id
  `;
  return r?.id ? Number(r.id) : null;
}

/**
 * La `geo.entidad` que nombra un código del mapa histórico (cualquier grafía que
 * acepte `clasificarCodigoHist`), o `null`. La misma resolución que las facetas del
 * histórico, para que «Ver en el explorador» y el Inspector no discrepen sobre quién es quién.
 */
export async function entidadDeCodigoHist(codigo: string, fecha: string | null): Promise<number | null> {
  const c = clasificarCodigoHist(codigo);
  if (!c) return null;
  const polity = await polityDeCodigoHist(codigo, fecha);
  if (polity) {
    const id = await entidadDePolity(polity);
    if (id !== null) return id;
  }
  if (c.esquema === "id") {
    const [r] = await sql<{ id: string | null }[]>`SELECT id FROM geo.entidad WHERE id = ${Number(c.codigo)}`;
    return r?.id ? Number(r.id) : null;
  }
  // Un QID o una relación que no es de ninguna polity (una persona, una ciudad):
  // el diccionario general de códigos.
  const [r] = await sql<{ id: string | null }[]>`
    SELECT geo.entidad_por_codigo(${c.esquema}, ${c.codigo}) AS id
  `;
  return r?.id ? Number(r.id) : null;
}
