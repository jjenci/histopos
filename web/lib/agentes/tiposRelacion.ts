// Los tipos de relación que entiende el filtro `relacion` del explorador: los mismos
// que mezcla la faceta `relaciones` (ver `fromRelaciones` en `facetas.ts`), cada uno
// con la lectura de su propio vocabulario. Ningún tipo vive aquí escrito: añadir uno a
// `hist.vocab` o a `meta.tipo_relacion` lo trae al desplegable sin desplegar nada.

import { sql } from "@/lib/db";
import type { TipoRelacionAgente } from "./tipos";

export async function listarTiposRelacion(): Promise<TipoRelacionAgente[]> {
  return sql<TipoRelacionAgente[]>`
    SELECT clave, label, grupo FROM (
      -- La jerarquía no tiene vocabulario: sus tipos son los que tenga escritos.
      SELECT DISTINCT j.tipo AS clave, j.tipo AS label, 'Jerarquía territorial' AS grupo,
             0 AS bloque, 0 AS orden
        FROM geo.entidad_jerarquia j
      UNION ALL
      SELECT v.key, v.label, 'Relaciones políticas', 1, v.orden
        FROM hist.vocab v
       WHERE v.kind = 'relation_type' AND v.activo
      UNION ALL
      SELECT t.clave, t.label, 'Otras relaciones', 2, t.id::int
        FROM meta.tipo_relacion t
       WHERE t.activo
    ) x
    ORDER BY bloque, orden, label
  `;
}
