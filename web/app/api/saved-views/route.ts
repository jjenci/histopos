import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { listSavedViews, createSavedView } from "@/lib/queries";
import { conBdNoDisponible } from "@/lib/errorBd";

export const dynamic = "force-dynamic";

const ListQuery = z.object({
  kind: z.enum(["query", "group", "metric", "frontera"]).optional(),
});

const CreateBody = z.object({
  kind: z.enum(["query", "group", "metric", "frontera"]),
  label: z.string().min(1).max(200),
  payload: z.unknown(),
});

async function leer(req: NextRequest) {
  const parsed = ListQuery.safeParse(
    Object.fromEntries(req.nextUrl.searchParams.entries()),
  );
  if (!parsed.success) {
    return NextResponse.json({ error: "bad_request", issues: parsed.error.issues }, { status: 400 });
  }
  const views = await listSavedViews(parsed.data.kind);
  return NextResponse.json(views, { headers: { "Cache-Control": "no-store" } });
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
  const { kind, label, payload } = parsed.data;
  const view = await createSavedView(kind, label, payload);
  return NextResponse.json(view, { status: 201 });
}
