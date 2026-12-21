import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { listEscenarios, createEscenario } from "@/lib/queries";
import type { TipoEscenario } from "@/lib/types";
import { conBdNoDisponible } from "@/lib/errorBd";

export const dynamic = "force-dynamic";

const Tipo = z.enum(["escenario", "vista"] as const satisfies readonly TipoEscenario[]);

const CreateBody = z.object({
  nombre: z.string().min(1).max(200),
  descripcion: z.string().max(2000).nullish(),
  tipo: Tipo.default("escenario"),
  payload: z.unknown(),
});

const Query = z.object({ tipo: Tipo.default("escenario") });

/**
 * `?tipo=escenario|vista` (columna `analysis.escenario.tipo`, migración 165): los escenarios
 * (por defecto) o las vistas guardadas (tarea 15), que viven en la misma tabla.
 */
async function leer(req: NextRequest) {
  const parsed = Query.safeParse({ tipo: req.nextUrl.searchParams.get("tipo") ?? undefined });
  if (!parsed.success) {
    return NextResponse.json({ error: "bad_request", issues: parsed.error.issues }, { status: 400 });
  }
  const escenarios = await listEscenarios(parsed.data.tipo);
  return NextResponse.json(escenarios, { headers: { "Cache-Control": "no-store" } });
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
  const { nombre, descripcion, payload, tipo } = parsed.data;
  const escenario = await createEscenario(nombre, descripcion ?? null, payload, tipo);
  return NextResponse.json(escenario, { status: 201 });
}
