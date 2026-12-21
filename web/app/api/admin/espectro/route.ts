import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { conIntegridad, respuestaSinPermiso } from "@/lib/adminErrores";
import { listEspectroVigente, setEspectro, clearEspectro } from "@/lib/dominios/electoral/servidor/admin";
import { conBdNoDisponible } from "@/lib/errorBd";

export const dynamic = "force-dynamic";

const SetBody = z.object({
  familia: z.string().min(1).max(40),
  bloque_id: z.string().min(1).max(40),
});

async function leer() {
  const espectro = await listEspectroVigente();
  return NextResponse.json(espectro, { headers: { "Cache-Control": "no-store" } });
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
  const parsed = SetBody.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "bad_request", issues: parsed.error.issues }, { status: 400 });
  }
  try {
    await setEspectro(parsed.data.familia.toUpperCase(), parsed.data.bloque_id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    const sinPermiso = respuestaSinPermiso(e);
    if (sinPermiso) return sinPermiso;
    return NextResponse.json(
      { error: "conflict", message: e instanceof Error ? e.message : "no se pudo asignar" },
      { status: 409 },
    );
  }
}

export async function DELETE(req: NextRequest) {
  return conIntegridad(() => deleteInterno(req));
}

async function deleteInterno(req: NextRequest) {
  const familia = req.nextUrl.searchParams.get("familia");
  if (!familia) {
    return NextResponse.json({ error: "bad_request", message: "familia requerida" }, { status: 400 });
  }
  const ok = await clearEspectro(familia.toUpperCase());
  if (!ok) return NextResponse.json({ error: "not_found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
