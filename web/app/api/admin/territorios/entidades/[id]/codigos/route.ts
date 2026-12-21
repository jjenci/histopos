import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { conIntegridad } from "@/lib/adminErrores";
import { codigoCerrar, codigoPoner } from "@/lib/territorios/gestion";
import { FechaOpcional, Simular, idDe, idInvalido, leerCuerpo } from "@/lib/territorios/ruta";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

const Codigo = {
  esquema: z.string().trim().min(1).max(60),
  codigo: z.string().trim().min(1).max(80),
};

const PostBody = z.object({ ...Codigo, primario: z.boolean().default(false), desde: FechaOpcional, simular: Simular });

/** Añade (o reabre) un código de la entidad. */
export async function POST(req: NextRequest, ctx: Ctx) {
  return conIntegridad(async () => {
    const id = await idDe(ctx);
    if (id === null) return idInvalido();
    const b = await leerCuerpo(req, PostBody);
    if (!b.ok) return b.res;
    const d = b.data;
    return NextResponse.json(
      await codigoPoner(id, { esquema: d.esquema, codigo: d.codigo, primario: d.primario, desde: d.desde ?? null }, d.simular),
    );
  });
}

const DeleteBody = z.object({ ...Codigo, fecha: FechaOpcional, simular: Simular });

/** Cierra el código en `fecha` (lo libera); sin fecha, lo borra. */
export async function DELETE(req: NextRequest, ctx: Ctx) {
  return conIntegridad(async () => {
    const id = await idDe(ctx);
    if (id === null) return idInvalido();
    const b = await leerCuerpo(req, DeleteBody);
    if (!b.ok) return b.res;
    const d = b.data;
    return NextResponse.json(await codigoCerrar(id, { esquema: d.esquema, codigo: d.codigo, fecha: d.fecha ?? null }, d.simular));
  });
}
