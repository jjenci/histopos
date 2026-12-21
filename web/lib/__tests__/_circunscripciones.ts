// Las circunscripciones de una elección de fuera en la jerarquía de prueba (fase 3, C13): el nivel que
// aporta la cartografía del módulo electoral (`CARTOGRAFIA_ELECTORAL`), colgado de los países de
// `codigos` como lo cuelga `useHierarchy` (`conNivelAportado`). Antes era `conCircunscripciones`, en
// el núcleo. Puro (sin store ni React).

import { conNivelAportado } from "@/lib/core/hierarchy";
import { CARTOGRAFIA_ELECTORAL } from "@/lib/dominios/electoral/cartografia";
import { t, type Locale } from "@/lib/i18n";
import type { HierarchyData } from "@/lib/types";

export function conCircunscripciones(
  data: HierarchyData | undefined,
  codigos: readonly string[] | null | undefined,
  locale: Locale = "es",
): HierarchyData | undefined {
  const c = CARTOGRAFIA_ELECTORAL;
  return conNivelAportado(data, {
    clave: c.nivel,
    labelSing: t(c.claveEtiqueta, undefined, locale),
    labelPlur: t(c.claveEtiquetaPlural, undefined, locale),
    ambitos: codigos ?? [],
    cartografia: { nivel: c.nivelUnidades, contenedoras: c.nivelContenedoras },
  });
}
