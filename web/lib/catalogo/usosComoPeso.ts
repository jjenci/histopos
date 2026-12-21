/**
 * Quién pondera con una medida: las reglas de agregación (migración 161) cuyo `peso_indicador`
 * es ese código, en los tres niveles (indicador, valor de eje, expresión). Solo servidor.
 *
 * Lo pregunta `/admin` antes de cambiar la regla de un indicador: un peso tiene que SUMARSE
 * (Σ valor·peso / Σ peso exige pesos que se puedan juntar), y la BD no lo impide al cambiar
 * la regla del peso (el pytest de la ingesta solo lo mira en las migraciones).
 */
import { sql } from "@/lib/db";

/**
 * Las reglas que usan `codigo` como peso, legibles (`indicador renta`, `eje normalizacion=per_capita`…).
 * Solo las del núcleo: las de un dominio (fase 5: las electorales de la migración 180, con `dominio`
 * en su medida o en su eje) las lleva su módulo y `/admin` no las enseña. `to_jsonb(…) ->> 'dominio'`
 * es `NULL` sin la columna: vale antes y después de la 180.
 */
export async function usosComoPeso(codigo: string): Promise<string[]> {
  const filas = await sql<{ uso: string }[]>`
    SELECT 'indicador ' || i.codigo AS uso
      FROM indicadores.indicador i
     WHERE i.peso_indicador = ${codigo} AND i.codigo <> ${codigo}
       AND to_jsonb(i) ->> 'dominio' IS NULL
    UNION ALL
    SELECT 'eje ' || v.dimension || '=' || v.valor
      FROM indicadores.dimension_valor v
      JOIN indicadores.dimension d ON d.clave = v.dimension
     WHERE v.peso_indicador = ${codigo}
       AND to_jsonb(d) ->> 'dominio' IS NULL
    UNION ALL
    SELECT 'expresion ' || r.indicador || ' ' || r.cuando::text
      FROM indicadores.regla_agregacion_expresion r
      JOIN indicadores.indicador i ON i.codigo = r.indicador
     WHERE r.peso_indicador = ${codigo}
       AND to_jsonb(i) ->> 'dominio' IS NULL
     ORDER BY 1
  `;
  return filas.map((f) => f.uso);
}
