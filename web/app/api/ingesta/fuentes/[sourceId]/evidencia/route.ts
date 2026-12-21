import { NextRequest } from "next/server";
import { z } from "zod";
import { getFicha, registrarEvidencia } from "@/lib/ingesta/queries/fuentes";
import { error, errorDelLlamante, ok } from "@/lib/ingesta/respuesta";

export const dynamic = "force-dynamic";

const Body = z.object({
  evidence_url: z.string().url().max(600),
  license_name: z.string().max(200).optional(),
  license_text: z.string().max(20_000).optional(),
  attribution_text: z.string().max(400).optional(),
  captured_by: z.string().max(80).optional(),
});

/**
 * Registra la prueba de la licencia de una fuente.
 *
 * `raw.raw_license_evidence` existe desde la migración 007 y hasta ahora no la
 * escribía nadie: el principio de "licencia antes que dato" estaba en el CHECK
 * pero la evidencia que lo respalda no se guardaba en ninguna parte. Este es su
 * primer escritor.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ sourceId: string }> }) {
  const { sourceId } = await params;
  let cuerpo: unknown;
  try {
    cuerpo = await req.json();
  } catch {
    return error("bad_request", "JSON inválido", 400);
  }

  const parsed = Body.safeParse(cuerpo);
  if (!parsed.success) {
    return error("bad_request", "Evidencia no válida", 400, { issues: parsed.error.issues });
  }

  try {
    await registrarEvidencia(sourceId, parsed.data);
    return ok(await getFicha(sourceId), 201);
  } catch (e) {
    const conocido = errorDelLlamante(e);
    if (conocido) return conocido;
    console.error("[api/ingesta/fuentes/evidencia]", e);
    return error("server_error", e instanceof Error ? e.message : "error", 500);
  }
}
