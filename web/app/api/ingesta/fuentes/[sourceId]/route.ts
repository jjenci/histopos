import { NextRequest } from "next/server";
import { z } from "zod";
import {
  FuenteDescartadaError,
  LicenciaVaciaError,
  SinLicenciaError,
  actualizarFuente,
  getFicha,
} from "@/lib/ingesta/queries/fuentes";
import { error, errorDelLlamante, esEsquemaPendiente, ok, responder } from "@/lib/ingesta/respuesta";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ sourceId: string }> };

const Patch = z.object({
  ingestion_status: z.enum(["candidate", "active", "paused", "retired"]).optional(),
  licencia: z.string().min(1).max(400).optional(),
});

export async function GET(_req: NextRequest, { params }: Ctx) {
  const { sourceId } = await params;
  return responder(async () => {
    const ficha = await getFicha(sourceId);
    if (!ficha) throw new Error(`La fuente "${sourceId}" no existe`);
    return ficha;
  });
}

/** Estado operativo y licencia. Son las dos únicas escrituras de la app sobre
 *  `raw.raw_sources`, y las dos son decisión humana, no evidencia capturada. */
export async function PATCH(req: NextRequest, { params }: Ctx) {
  const { sourceId } = await params;
  let cuerpo: unknown;
  try {
    cuerpo = await req.json();
  } catch {
    return error("bad_request", "JSON inválido", 400);
  }

  const parsed = Patch.safeParse(cuerpo);
  if (!parsed.success) {
    return error("bad_request", "Cambios no válidos", 400, { issues: parsed.error.issues });
  }

  try {
    await actualizarFuente(sourceId, parsed.data);
    return ok(await getFicha(sourceId));
  } catch (e) {
    // El gate de licencia es un CHECK de la BD desde la 007: aquí solo se
    // traduce a algo que explique qué falta.
    if (e instanceof SinLicenciaError) return error("conflict", e.message, 409);
    if (e instanceof FuenteDescartadaError) return error("conflict", e.message, 409);
    if (e instanceof LicenciaVaciaError) return error("bad_request", e.message, 400);
    const conocido = errorDelLlamante(e);
    if (conocido) return conocido;
    if (esEsquemaPendiente(e))
      return error("esquema_pendiente", "Faltan migraciones de la BD (037+)", 503);
    console.error("[api/ingesta/fuentes]", e);
    return error("server_error", e instanceof Error ? e.message : "error", 500);
  }
}
