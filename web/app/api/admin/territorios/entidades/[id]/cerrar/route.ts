import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { conIntegridad } from "@/lib/adminErrores";
import { cerrar } from "@/lib/territorios/gestion";
import { FechaOpcional, Simular, idDe, idInvalido, leerCuerpo } from "@/lib/territorios/ruta";

export const dynamic = "force-dynamic";

// «Eliminar» por defecto: la entidad deja de existir en `fecha` (su vigencia, sus
// aristas, contornos y códigos se cierran). Con hijos vigentes es 409 salvo `cascada`.
const Body = z.object({ fecha: FechaOpcional, cascada: z.boolean().default(false), simular: Simular });

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  return conIntegridad(async () => {
    const id = await idDe(ctx);
    if (id === null) return idInvalido();
    const b = await leerCuerpo(req, Body);
    if (!b.ok) return b.res;
    return NextResponse.json(await cerrar(id, { fecha: b.data.fecha ?? null, cascada: b.data.cascada }, b.data.simular));
  });
}
