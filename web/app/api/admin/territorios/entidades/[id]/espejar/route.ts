import { NextRequest, NextResponse } from "next/server";
import { conIntegridad } from "@/lib/adminErrores";
import { reespejar } from "@/lib/territorios/gestion";
import { idDe, idInvalido, simularDe } from "@/lib/territorios/ruta";

export const dynamic = "force-dynamic";

/** Vuelve a proyectar el estado vigente hoy sobre world.* / geo.* (cambios fechados en el futuro, o pisados por una carga). */
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  return conIntegridad(async () => {
    const id = await idDe(ctx);
    if (id === null) return idInvalido();
    return NextResponse.json(await reespejar(id, simularDe(req)));
  });
}
