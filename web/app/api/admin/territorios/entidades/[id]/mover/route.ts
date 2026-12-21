import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { conIntegridad } from "@/lib/adminErrores";
import { mover } from "@/lib/territorios/gestion";
import { FechaOpcional, Fuente, Simular, idDe, idInvalido, leerCuerpo } from "@/lib/territorios/ruta";

export const dynamic = "force-dynamic";

// Cambia el padre de la entidad en una o varias fuentes desde una fecha. Con
// `transferir`, su contorno pasa del padre viejo al nuevo (y a sus ancestros hasta
// el común). Un ciclo es 409 (DM001).
const Body = z.object({
  padre: z.number().int().positive(),
  fuentes: z.array(Fuente).min(1).max(10),
  fecha: FechaOpcional,
  transferir: z.boolean().default(false),
  simular: Simular,
});

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  return conIntegridad(async () => {
    const id = await idDe(ctx);
    if (id === null) return idInvalido();
    const b = await leerCuerpo(req, Body);
    if (!b.ok) return b.res;
    const d = b.data;
    return NextResponse.json(
      await mover(id, { padre: d.padre, fuentes: d.fuentes, fecha: d.fecha ?? null, transferir: d.transferir }, d.simular),
    );
  });
}
