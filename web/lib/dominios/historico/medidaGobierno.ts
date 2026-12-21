// ─────────────────────────────────────────────────────────────────────────────
// «QUIÉN GOBIERNA» COMO MEDIDA (generalización, fase 6, H6): el código del indicador del catálogo
// (migración 188: `dominio='historico'`, `magnitud='categoria'`, `agregacion='heredar'`). Vive en el
// módulo histórico, que es su dueño: lo sirve su proveedor de `/api/datos`
// (`servidor/proveedor.ts`) y lo pedirá la lente (H7). Sin SQL: lo puede importar el cliente.
// ─────────────────────────────────────────────────────────────────────────────

/** El indicador de «quién gobierna» (`indicadores.indicador.codigo`). */
export const MEDIDA_GOBIERNO = "gobierno";

/**
 * El valor de la categoría de una celda con mandato y sin partido conocido (la fuente no lo dice o es
 * ambiguo). Los demás valores son el id del partido (`hist.gobierno_celdas.valor`, un uuid): no chocan.
 */
export const VALOR_SIN_PARTIDO = "sin_partido";
