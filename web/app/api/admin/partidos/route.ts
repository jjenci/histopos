import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { respuestaSinPermiso } from "@/lib/adminErrores";
import { listPartidos, createPartido } from "@/lib/dominios/electoral/servidor/admin";
import { conBdNoDisponible } from "@/lib/errorBd";

export const dynamic = "force-dynamic";

const HEX = /^#[0-9a-fA-F]{6}$/;

const CreateBody = z.object({
  sigla: z.string().min(1).max(40),
  nombre: z.string().min(1).max(200),
  color_hex: z.string().regex(HEX),
  canonico_id: z.number().int().positive().nullable().optional(),
});

async function leer() {
  const partidos = await listPartidos();
  return NextResponse.json(partidos, { headers: { "Cache-Control": "no-store" } });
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
    const partido = await createPartido(parsed.data);
    return NextResponse.json(partido, { status: 201 });
  } catch (e) {
    const sinPermiso = respuestaSinPermiso(e);
    if (sinPermiso) return sinPermiso;
    // Violación de UNIQUE(sigla) u otra restricción.
    return NextResponse.json(
      { error: "conflict", message: e instanceof Error ? e.message : "no se pudo crear" },
      { status: 409 },
    );
  }
}
