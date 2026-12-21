import { NextResponse } from "next/server";
import { getVocabularioDimensiones } from "@/lib/queries";
import { conBdNoDisponible } from "@/lib/errorBd";

export const dynamic = "force-dynamic";

/**
 * El vocabulario de dimensiones (ejes y valores), para los selectores de `/admin`: la expresión
 * del peso de una media ponderada y los ejes que hereda. Es el mismo que viaja con el catálogo
 * de `/api/indicadores`, sin esperar a armar el catálogo entero.
 */
async function leer() {
  const vocabulario = await getVocabularioDimensiones();
  return NextResponse.json(vocabulario, { headers: { "Cache-Control": "no-store" } });
}

/** La BD que no contesta a tiempo o sin conexión: 503 con `Retry-After` (`lib/errorBd.ts`). */
export const GET = conBdNoDisponible("bd_no_disponible", leer);
