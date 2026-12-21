import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { respuestaSinPermiso } from "@/lib/adminErrores";
import { listBloques, createBloque } from "@/lib/dominios/electoral/servidor/admin";
import { conBdNoDisponible } from "@/lib/errorBd";

export const dynamic = "force-dynamic";

const HEX = /^#[0-9a-fA-F]{6}$/;

const CreateBody = z.object({
  id: z.string().min(1).max(40).regex(/^[a-z0-9_-]+$/),
  label: z.string().min(1).max(80),
  color_hex: z.string().regex(HEX),
  orden: z.number().int(),
});

async function leer() {
  const bloques = await listBloques();
  return NextResponse.json(bloques, { headers: { "Cache-Control": "no-store" } });
}

/** La BD que no contesta a tiempo o sin conexión: 503 con `Retry-After` (`lib/errorBd.ts`). */
export const GET = conBdNoDisponible("bd_no_disponible", leer);

export async function POST(req: NextRequest) {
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
  try {
    const bloque = await createBloque(parsed.data);
    return NextResponse.json(bloque, { status: 201 });
  } catch (e) {
    const sinPermiso = respuestaSinPermiso(e);
    if (sinPermiso) return sinPermiso;
    return NextResponse.json(
      { error: "conflict", message: e instanceof Error ? e.message : "no se pudo crear" },
      { status: 409 },
    );
  }
}
