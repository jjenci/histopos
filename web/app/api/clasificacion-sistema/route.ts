import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { esFechaReal } from "@/lib/core/asOf";
import { getClasificacionSistema } from "@/lib/queries";
import { conBdNoDisponible } from "@/lib/errorBd";

export const dynamic = "force-dynamic";

const Query = z.object({
  fecha: z.string().refine(esFechaReal, "fecha inexistente o mal formada (YYYY-MM-DD)").optional(),
});

async function leer(req: NextRequest) {
  const parsed = Query.safeParse(Object.fromEntries(req.nextUrl.searchParams.entries()));
  if (!parsed.success) {
    return NextResponse.json({ error: "bad_request", issues: parsed.error.issues }, { status: 400 });
  }
  const clasif = await getClasificacionSistema(parsed.data.fecha);
  return NextResponse.json(clasif, { headers: { "Cache-Control": "no-store" } });
}

/** La BD que no contesta a tiempo o sin conexión: 503 con `Retry-After` (`lib/errorBd.ts`). */
export const GET = conBdNoDisponible("bd_no_disponible", leer);
