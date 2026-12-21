import { NextRequest, NextResponse } from "next/server";
import { conIntegridad } from "@/lib/adminErrores";
import { z } from "zod";
import { updateBloque, deleteBloque, bloqueTieneEspectro } from "@/lib/dominios/electoral/servidor/admin";

export const dynamic = "force-dynamic";

const HEX = /^#[0-9a-fA-F]{6}$/;

const UpdateBody = z.object({
  label: z.string().min(1).max(80),
  color_hex: z.string().regex(HEX),
  orden: z.number().int(),
});

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  return conIntegridad(() => patchInterno(req, ctx));
}

async function patchInterno(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "bad_request", message: "JSON inválido" }, { status: 400 });
  }
  const parsed = UpdateBody.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "bad_request", issues: parsed.error.issues }, { status: 400 });
  }
  const bloque = await updateBloque(id, parsed.data);
  if (!bloque) return NextResponse.json({ error: "not_found" }, { status: 404 });
  return NextResponse.json(bloque);
}

export async function DELETE(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  return conIntegridad(() => deleteInterno(_req, ctx));
}

async function deleteInterno(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (await bloqueTieneEspectro(id)) {
    return NextResponse.json(
      { error: "conflict", message: "Tiene familias asignadas; reasígnalas antes de borrar." },
      { status: 409 },
    );
  }
  const ok = await deleteBloque(id);
  if (!ok) return NextResponse.json({ error: "not_found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
