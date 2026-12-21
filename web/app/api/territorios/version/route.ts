import { NextResponse } from "next/server";
import { versionGeo } from "@/lib/territorios/consulta";
import { conBdNoDisponible } from "@/lib/errorBd";

export const dynamic = "force-dynamic";

/**
 * Versión de los territorios (último cambio de la gestión manual). El mapa la añade
 * como `gv=` a las URLs de geometría: las respuestas de /api/geom se cachean una
 * hora en el navegador, y sin una URL nueva un país movido seguiría donde estaba.
 * Solo la de los territorios: la versión de forma de la API (`lib/core/versionForma.ts`) la suma el
 * cliente (`conVersionGeo`), que la tiene desde la primera petición.
 */
async function leer() {
  return NextResponse.json({ version: await versionGeo() }, { headers: { "Cache-Control": "no-store" } });
}

/** La BD que no contesta a tiempo o sin conexión: 503 con `Retry-After` (`lib/errorBd.ts`). */
export const GET = conBdNoDisponible("bd_no_disponible", leer);
