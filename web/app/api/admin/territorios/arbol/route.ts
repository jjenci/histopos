import { NextRequest, NextResponse } from "next/server";
import { arbol } from "@/lib/territorios/consulta";
import { fechaDe, parseId } from "@/lib/territorios/ruta";
import { conBdNoDisponible } from "@/lib/errorBd";

export const dynamic = "force-dynamic";

/** Hijos de `padre` en una fuente y fecha; sin `padre`, las raíces de la fuente. */
async function leer(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const fuente = sp.get("fuente");
  if (!fuente) return NextResponse.json({ error: "bad_request", message: "falta fuente" }, { status: 400 });
  const rawPadre = sp.get("padre");
  const padre = rawPadre ? parseId(rawPadre) : null;
  if (rawPadre && padre === null) return NextResponse.json({ error: "bad_request", message: "padre inválido" }, { status: 400 });
  return NextResponse.json(await arbol(padre, fuente, fechaDe(req)), { headers: { "Cache-Control": "no-store" } });
}

/** La BD que no contesta a tiempo o sin conexión: 503 con `Retry-After` (`lib/errorBd.ts`). */
export const GET = conBdNoDisponible("bd_no_disponible", leer);
