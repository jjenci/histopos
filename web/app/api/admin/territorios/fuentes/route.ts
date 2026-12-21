import { NextRequest, NextResponse } from "next/server";
import { catalogoCartografias, fuentesFrontera, fuentesJerarquia, gestionDisponible } from "@/lib/territorios/consulta";
import { fechaDe } from "@/lib/territorios/ruta";
import { conBdNoDisponible } from "@/lib/errorBd";

export const dynamic = "force-dynamic";

/**
 * Cartografías con jerarquía (y aristas vigentes), fuentes de contornos, el catálogo de
 * cartografías que las nombra y ordena (en español: el inglés lo pone el cliente desde
 * `meta.traduccion`) y si la gestión está migrada.
 */
async function leer(req: NextRequest) {
  const [jerarquia, frontera, cartografias, disponible] = await Promise.all([
    fuentesJerarquia(fechaDe(req)),
    fuentesFrontera(),
    catalogoCartografias(),
    gestionDisponible(),
  ]);
  return NextResponse.json(
    { jerarquia, frontera: frontera.map((f) => f.fuente_id), cartografias, disponible },
    { headers: { "Cache-Control": "no-store" } },
  );
}

/** La BD que no contesta a tiempo o sin conexión: 503 con `Retry-After` (`lib/errorBd.ts`). */
export const GET = conBdNoDisponible("bd_no_disponible", leer);
