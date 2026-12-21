import { NextRequest } from "next/server";
import { consumidoresDeSnapshot } from "@/lib/ingesta/queries/linaje";
import { responder } from "@/lib/ingesta/respuesta";

export const dynamic = "force-dynamic";

/** El camino inverso: qué datos salieron de estos bytes. Tope de 100 — la
 *  pregunta es "¿qué tocó esto?", no "dame el volcado". */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return responder(() => consumidoresDeSnapshot(id));
}
