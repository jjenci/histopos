import { NextRequest, NextResponse } from "next/server";
import { conIntegridad, respuestaSinPermiso } from "@/lib/adminErrores";
import { z } from "zod";
import { updatePartido, deletePartido, partidoEsCanonicoDeOtros } from "@/lib/dominios/electoral/servidor/admin";

export const dynamic = "force-dynamic";

const HEX = /^#[0-9a-fA-F]{6}$/;

const UpdateBody = z.object({
  sigla: z.string().min(1).max(40),
  nombre: z.string().min(1).max(200),
  color_hex: z.string().regex(HEX),
  canonico_id: z.number().int().positive(),
});

function parseId(raw: string): number | null {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : null;
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  return conIntegridad(() => patchInterno(req, ctx));
}

async function patchInterno(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id: raw } = await ctx.params;
  const id = parseId(raw);
  if (id === null) {
    return NextResponse.json({ error: "bad_request", message: "id inválido" }, { status: 400 });
  }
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
  try {
    const partido = await updatePartido(id, parsed.data);
    if (!partido) return NextResponse.json({ error: "not_found" }, { status: 404 });
    return NextResponse.json(partido);
  } catch (e) {
    const sinPermiso = respuestaSinPermiso(e);
    if (sinPermiso) return sinPermiso;
    return NextResponse.json(
      { error: "conflict", message: e instanceof Error ? e.message : "no se pudo actualizar" },
      { status: 409 },
    );
  }
}

export async function DELETE(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  return conIntegridad(() => deleteInterno(_req, ctx));
}

async function deleteInterno(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id: raw } = await ctx.params;
  const id = parseId(raw);
  if (id === null) {
    return NextResponse.json({ error: "bad_request", message: "id inválido" }, { status: 400 });
  }
  // No permitir borrar un partido que es canónico de otras familias vivas.
  if (await partidoEsCanonicoDeOtros(id)) {
    return NextResponse.json(
      { error: "conflict", message: "Es el partido canónico de otras siglas; reasígnalas antes de borrar." },
      { status: 409 },
    );
  }
  const ok = await deletePartido(id);
  if (!ok) return NextResponse.json({ error: "not_found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
