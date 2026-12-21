import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { addEscenarioVersion, listEscenarioVersiones } from "@/lib/queries";
import { conBdNoDisponible } from "@/lib/errorBd";

export const dynamic = "force-dynamic";

const idSchema = z.string().uuid();

const CreateBody = z.object({ payload: z.unknown() });

async function leer(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!idSchema.safeParse(id).success) {
    return NextResponse.json({ error: "bad_request", message: "id inválido" }, { status: 400 });
  }
  const versiones = await listEscenarioVersiones(id);
  return NextResponse.json(versiones, { headers: { "Cache-Control": "no-store" } });
}

/** La BD que no contesta a tiempo o sin conexión: 503 con `Retry-After` (`lib/errorBd.ts`). */
export const GET = conBdNoDisponible("bd_no_disponible", leer);

/** POST { payload } → guarda el snapshot como siguiente versión; devuelve { numero }. */
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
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
  const parsed = CreateBody.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "bad_request", issues: parsed.error.issues }, { status: 400 });
  }
  const numero = await addEscenarioVersion(id, parsed.data.payload);
  if (numero === null) return NextResponse.json({ error: "not_found" }, { status: 404 });
  return NextResponse.json({ numero }, { status: 201 });
}
