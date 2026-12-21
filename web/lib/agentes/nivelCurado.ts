// ─────────────────────────────────────────────────────────────────────────────
// La etiqueta CURADA de un nivel en las consultas del explorador (fase 3, C12a, NIV-73): la de una
// fila de `geo.etiqueta_nivel` si su par de textos es el de una fila de `geo.nivel_local` sin fuente
// (`fuente_id = ''`, las del catálogo de niveles: «Provincia», «Región», «Estado»), o NULL. Es la
// misma regla que `/api/ubicaciones` (`lib/territorios/ubicaciones.ts`). Las que la ingesta copió de
// una fuente («Province», «MUNICIPIOS», la lista larga de gbOpen) no lo son: el nivel se dice entonces
// por su profundidad (`etiquetaNivel`, `./etiquetas`).
//
// Son SQL para el explorador, que no tiene jerarquía: en el cliente, la etiqueta curada de un nivel la
// dan `etiquetaCuradaSingular` / `etiquetaCuradaPlural` de `lib/core/unidadDeNivel.ts` (fase 3, C12b),
// que la leen de la jerarquía (ya servida con esta misma regla).
//
// Los fragmentos necesitan el alias `n` para la fila de `geo.etiqueta_nivel`. Son funciones y no
// constantes: se arman al consultar, no al importar el módulo.
// ─────────────────────────────────────────────────────────────────────────────

import { sql } from "@/lib/db";

const curada = () => sql`
  EXISTS (SELECT 1 FROM geo.nivel_local l
           WHERE l.fuente_id = '' AND l.label_sing = n.label_sing AND l.label_plur = n.label_plur)
`;

/** La etiqueta singular de la fila `n` si es curada; si no, NULL. */
export const sqlEtiquetaCurada = () => sql`CASE WHEN ${curada()} THEN n.label_sing END`;

/** La plural, con la misma regla. */
export const sqlEtiquetaCuradaPlural = () => sql`CASE WHEN ${curada()} THEN n.label_plur END`;
