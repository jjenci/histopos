import { NextResponse } from "next/server";
import { aniosDeLaCartografiaDelModelo } from "@/lib/catalogo/temaCartografias";
import { conBdNoDisponible } from "@/lib/errorBd";

export const dynamic = "force-dynamic";

/**
 * El eje de años del mapa histórico: qué años hay lindes y cuánto cubren.
 *
 * Es lo que la cinta del tiempo necesita para existir sin indicador activo. Se pide una
 * vez por sesión (`staleTime: Infinity` en el cliente) porque solo cambia cuando se
 * recarga OHM.
 *
 * Desde la fase 6 (H1) es un adaptador sobre el catálogo: el eje de `geo.eje_cartografia` de la
 * cartografía con dato de época, con la forma de siempre; sin él, `getAniosHist` (lo de antes).
 *
 * El eje es IRREGULAR y viene tal cual: décadas hasta 1500, años después. La cinta lo
 * recorre por índice, no por aritmética de años, así que los saltos no la descolocan.
 */
async function leer() {
  const anios = await aniosDeLaCartografiaDelModelo();
  return NextResponse.json(
    { anios },
    { headers: { "Cache-Control": "public, max-age=3600, s-maxage=86400" } },
  );
}

/** La BD que no contesta a tiempo o sin conexión: 503 con `Retry-After` (`lib/errorBd.ts`). */
export const GET = conBdNoDisponible("bd_no_disponible", leer);
