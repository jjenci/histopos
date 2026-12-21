import { NextRequest } from "next/server";
import { getJob, pedirCancelacion } from "@/lib/ingesta/queries/jobs";
import { error, errorDelLlamante, ok, responder } from "@/lib/ingesta/respuesta";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  return responder(async () => {
    const job = await getJob(Number(id));
    if (!job) throw Object.assign(new Error("no existe"), { code: "404" });
    return job;
  });
}

/**
 * Pide la cancelación de un job en vuelo.
 *
 * PATCH y no DELETE: no se borra nada. Se iza una bandera que el worker recoge
 * en su siguiente heartbeat y traduce a SIGTERM sobre el grupo de procesos. El
 * job termina en `cancelled`, que es un estado distinto de `failed` — cancelar
 * algo a propósito no es que se haya roto.
 */
export async function PATCH(_req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  try {
    const pedida = await pedirCancelacion(Number(id));
    if (!pedida) {
      return error("conflict", "El job ya había terminado", 409);
    }
    return ok({ cancel_solicitado: true });
  } catch (e) {
    const conocido = errorDelLlamante(e);
    if (conocido) return conocido;
    console.error("[api/ingesta/jobs/:id]", e);
    return error("server_error", e instanceof Error ? e.message : "error", 500);
  }
}
