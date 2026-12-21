import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getEscenario, updateEscenario, deleteEscenario } from "@/lib/queries";
import { conBdNoDisponible } from "@/lib/errorBd";

export const dynamic = "force-dynamic";

const idSchema = z.string().uuid();

const PatchBody = z
  .object({
    nombre: z.string().min(1).max(200).optional(),
    descripcion: z.string().max(2000).nullable().optional(),
  })
  .refine((b) => b.nombre !== undefined || b.descripcion !== undefined, {
    message: "nada que actualizar",
  });

/** GET /api/escenarios/:id[?v=N] → cabecera + payload de la versión pedida (o actual). */
async function leer(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!idSchema.safeParse(id).success) {
    return NextResponse.json({ error: "bad_request", message: "id inválido" }, { status: 400 });
  }
  const vRaw = req.nextUrl.searchParams.get("v");
  let numero: number | undefined;
  if (vRaw !== null) {
    const v = Number(vRaw);
    if (!Number.isInteger(v) || v < 1) {
      return NextResponse.json({ error: "bad_request", message: "v inválida" }, { status: 400 });
    }
    numero = v;
  }
  const escenario = await getEscenario(id, numero);
  if (!escenario) return NextResponse.json({ error: "not_found" }, { status: 404 });
  return NextResponse.json(escenario, {
    headers: {
      // Con `v` se pide una VERSIÓN NUMERADA, cuyo contenido es inmutable por diseño
      // (`analysis.escenario_version`, PK `(escenario_id, numero)`: se insertan,
      // no se actualizan). Es justo lo que resuelve un enlace compartido, así que
      // cachearla ahorra repetir la consulta mientras se navega.
      //
      // Lo que NO es inmutable es que exista: el escenario se puede borrar. Con
      // `public, max-age=1 año, immutable` un escenario borrado seguía sirviéndose
      // un año desde navegadores y proxies, sin forma de retirarlo. De ahí `private`
      // (ninguna caché compartida que no podamos purgar) y una vida corta con
      // revalidación obligatoria: el borrado se nota en un minuto como mucho.
      // Sin `v` se sirve «la actual», que cambia al guardar: ahí `no-store` es lo
      // correcto.
      "Cache-Control":
        numero !== undefined
          ? "private, max-age=60, must-revalidate"
          : "no-store",
    },
  });
}

/** La BD que no contesta a tiempo o sin conexión: 503 con `Retry-After` (`lib/errorBd.ts`). */
export const GET = conBdNoDisponible("bd_no_disponible", leer);

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!idSchema.safeParse(id).success) {
    return NextResponse.json({ error: "bad_request", message: "id inválido" }, { status: 400 });
  }
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "bad_request", message: "JSON inválido" }, { status: 400 });
  }
  const parsed = PatchBody.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "bad_request", issues: parsed.error.issues }, { status: 400 });
  }
  const escenario = await updateEscenario(id, parsed.data);
  if (!escenario) return NextResponse.json({ error: "not_found" }, { status: 404 });
  return NextResponse.json(escenario);
}

export async function DELETE(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!idSchema.safeParse(id).success) {
    return NextResponse.json({ error: "bad_request", message: "id inválido" }, { status: 400 });
  }
  const ok = await deleteEscenario(id);
  if (!ok) return NextResponse.json({ error: "not_found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
