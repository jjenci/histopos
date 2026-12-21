import { NextRequest, NextResponse } from "next/server";
import { mapaEntidad } from "@/lib/territorios/consulta";
import { fechaDe, idDe, idInvalido } from "@/lib/territorios/ruta";
import { conBdNoDisponible } from "@/lib/errorBd";

export const dynamic = "force-dynamic";

/** La entidad, su padre, hermanos e hijos en una fuente y fecha, como GeoJSON. */
async function leer(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const id = await idDe(ctx);
  if (id === null) return idInvalido();
  const fuente = req.nextUrl.searchParams.get("fuente");
  if (!fuente) return NextResponse.json({ error: "bad_request", message: "falta fuente" }, { status: 400 });
  const fc = await mapaEntidad(id, fuente, fechaDe(req));
  return new NextResponse(fc, { headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
}

/** La BD que no contesta a tiempo o sin conexión: 503 con `Retry-After` (`lib/errorBd.ts`). */
export const GET = conBdNoDisponible("bd_no_disponible", leer);
