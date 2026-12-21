import { NextRequest } from "next/server";
import { linajeDeObservacion } from "@/lib/ingesta/queries/linaje";
import { responder } from "@/lib/ingesta/respuesta";

export const dynamic = "force-dynamic";

/** Fuente → Documento → Snapshot → Run → Observación. */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return responder(() => linajeDeObservacion(id));
}
