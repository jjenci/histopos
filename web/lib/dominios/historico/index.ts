/**
 * El dominio histórico (docs/nucleo.md § 8): su manifiesto más lo que aporta al núcleo. Hoy, su
 * lente Gobierno (`descriptoresLente.ts`), sus cartografías (las que dibujan el mundo de un año) y
 * los ids de sus secciones del Inspector (`inspector.ts`). Lo que aporta a la interfaz, con React,
 * va en `ui/index.tsx`.
 */
import { tieneFecha } from "@/lib/core/cartografia";
import type { Dominio } from "@/lib/dominios/tipos";
import { LENTES_HISTORICAS } from "./descriptoresLente";
import { SECCIONES_HISTORICAS } from "./inspector";
import { manifiestoHistorico } from "./manifiesto";

export const dominioHistorico: Dominio = {
  ...manifiestoHistorico,
  lentes: LENTES_HISTORICAS,
  // El dominio de una cartografía lo declara el catálogo (`Cartografia.dominio`, `geo.v_cartografia`)
  // y de ahí sale su etiqueta «beta». Esto solo decide el de una que llega sin declararlo (un servidor
  // con la BD antes de la 187, o el bloque de los tests): las que tienen fecha son de este dominio.
  cartografiaPropia: tieneFecha,
  // Gobierno y Pertenencias; sus componentes, en la interfaz del dominio (`ui/index.tsx`).
  seccionesInspector: SECCIONES_HISTORICAS,
};
