// ─────────────────────────────────────────────────────────────────────────────
// AYUDANTE DE LOS TESTS (fase 6, H7): un gobierno con la forma de siempre (`GobiernoEn`, la de las
// respuestas grabadas de producción) como la celda de la medida `gobierno` que sirve `/api/datos`
// (`servidor/proveedor.ts`, `celdaDe`). Con él, los casos escritos sobre la forma de antes se leen por
// el camino general. Era la reserva de la lente, que se fue con `/api/gobierno`.
// ─────────────────────────────────────────────────────────────────────────────

import type { Categoria } from "@/lib/core/categoria";
import { COLOR_SIN_CATEGORIA, categoriaDeCelda } from "@/lib/core/categoria";
import { claveDeEntidad } from "@/lib/core/clave";
import { OBSERVADO, heredado } from "@/lib/core/procedencia";
import type { CeldaDeUnidad } from "@/lib/core/unidadesDeLente";
import { t, type Locale } from "@/lib/i18n";
import type { GobiernoEn } from "@/lib/queries";
import { VALOR_SIN_PARTIDO } from "../medidaGobierno";
import type { DetalleGobierno } from "../textoGobierno";

/** La categoría de un gobierno: la misma que da el proveedor (`servidor/proveedor.ts`, `categoriaDe`). */
function categoriaDeGobierno(g: GobiernoEn, locale: Locale): Categoria {
  const p = g.partido;
  if (!p) {
    return {
      valor: VALOR_SIN_PARTIDO, etiqueta: t("nucleo.lenteGobierno.sinPartidoConocido", undefined, locale),
      sigla: null, color: COLOR_SIN_CATEGORIA, grupo: null,
    };
  }
  return { valor: p.id, etiqueta: p.nombre ?? p.sigla ?? p.id, sigla: p.sigla, color: p.color ?? COLOR_SIN_CATEGORIA, grupo: p.bloque };
}

/** Un gobierno con la forma de siempre, como celda de la medida. */
export function celdaDeGobierno(g: GobiernoEn, locale: Locale): CeldaDeUnidad {
  const { clave: _c, entidadId: _e, heredado: h, ...detalle } = g;
  void _c;
  void _e;
  const origen = h ? heredado(claveDeEntidad(g.origen.id)) : OBSERVADO;
  const categoria = categoriaDeGobierno(g, locale);
  const c = categoriaDeCelda({ v: categoria.valor, origen, categoria })!;
  return { ...c, origen, detalle: detalle satisfies DetalleGobierno };
}
