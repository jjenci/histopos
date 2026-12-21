import { NextRequest, NextResponse } from "next/server";
import { buscarEntidades } from "@/lib/territorios/consulta";
import { conBdNoDisponible } from "@/lib/errorBd";

export const dynamic = "force-dynamic";

/** Entidades por nombre (sin acentos) o código exacto. Sin asentamientos salvo `asentamientos=1`. */
async function leer(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const q = (sp.get("q") ?? "").slice(0, 120);
  const limite = Math.min(50, Math.max(1, Number(sp.get("limite")) || 20));
  const filas = await buscarEntidades(q, limite, sp.get("asentamientos") === "1");
  return NextResponse.json(filas, { headers: { "Cache-Control": "no-store" } });
}

/** La BD que no contesta a tiempo o sin conexión: 503 con `Retry-After` (`lib/errorBd.ts`). */
export const GET = conBdNoDisponible("bd_no_disponible", leer);
