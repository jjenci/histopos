import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { conIntegridad } from "@/lib/adminErrores";
import { fichaGestion } from "@/lib/territorios/consulta";
import { editar, eliminar } from "@/lib/territorios/gestion";
import { Rango, Simular, fechaDe, idDe, idInvalido, leerCuerpo, simularDe } from "@/lib/territorios/ruta";
import { conBdNoDisponible } from "@/lib/errorBd";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** Ficha de gestión: códigos, padres por fuente, hijos, contornos, contrapartes y cambios. */
async function leer(req: NextRequest, ctx: Ctx) {
  const id = await idDe(ctx);
  if (id === null) return idInvalido();
  const ficha = await fichaGestion(id, fechaDe(req));
  if (!ficha) return NextResponse.json({ error: "not_found" }, { status: 404 });
  return NextResponse.json(ficha, { headers: { "Cache-Control": "no-store" } });
}

/** La BD que no contesta a tiempo o sin conexión: 503 con `Retry-After` (`lib/errorBd.ts`). */
export const GET = conBdNoDisponible("bd_no_disponible", leer);

const PatchBody = z
  .object({
    nombre: z.string().trim().min(1).max(200).optional(),
    tipo: z.enum(["territorio", "agrupacion", "asentamiento"]).optional(),
    vigencia: Rango.optional(),
    simular: Simular,
  })
  .refine((b) => b.nombre != null || b.tipo != null || b.vigencia != null, { message: "nada que cambiar" });

export async function PATCH(req: NextRequest, ctx: Ctx) {
  return conIntegridad(async () => {
    const id = await idDe(ctx);
    if (id === null) return idInvalido();
    const b = await leerCuerpo(req, PatchBody);
    if (!b.ok) return b.res;
    return NextResponse.json(await editar(id, b.data, b.data.simular));
  });
}

/** Borrado físico: solo de lo creado a mano y sin datos (si no, 409 con el motivo: ciérrala). */
export async function DELETE(req: NextRequest, ctx: Ctx) {
  return conIntegridad(async () => {
    const id = await idDe(ctx);
    if (id === null) return idInvalido();
    return NextResponse.json(await eliminar(id, simularDe(req)));
  });
}
