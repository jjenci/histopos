import { NextRequest } from "next/server";
import { z } from "zod";
import {
  ComandoInvalidoError,
  YaEnCursoError,
  encolarJob,
} from "@/lib/ingesta/queries/jobs";
import { error, errorDelLlamante, esEsquemaPendiente, ok } from "@/lib/ingesta/respuesta";

export const dynamic = "force-dynamic";

const Body = z.object({
  comando: z.string().min(1).max(60).regex(/^[a-z][a-z0-9-]*$/),
  // Los valores se validan de verdad en el worker, que es quien construye el
  // argv. Aquí solo se acotan las formas que tienen sentido transportar.
  args: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).default({}),
  solicitado_por: z.string().max(80).default("web"),
});

/** Encola una ejecución. No la ejecuta: eso es del worker de datamaps-ingest. */
export async function POST(req: NextRequest) {
  let cuerpo: unknown;
  try {
    cuerpo = await req.json();
  } catch {
    return error("bad_request", "JSON inválido", 400);
  }

  const parsed = Body.safeParse(cuerpo);
  if (!parsed.success) {
    return error("bad_request", "Argumentos no válidos", 400, {
      issues: parsed.error.issues,
    });
  }

  try {
    const job = await encolarJob(
      parsed.data.comando,
      parsed.data.args,
      parsed.data.solicitado_por,
    );
    return ok(job, 201);
  } catch (e) {
    if (e instanceof ComandoInvalidoError) return error("bad_request", e.message, 400);
    // 409 y no 400: el problema no es la petición, es el momento.
    if (e instanceof YaEnCursoError) return error("conflict", e.message, 409);
    if (esEsquemaPendiente(e))
      return error("esquema_pendiente", "Faltan migraciones de la BD (037+)", 503);
    const conocido = errorDelLlamante(e);
    if (conocido) return conocido;
    console.error("[api/ingesta/jobs]", e);
    return error("server_error", e instanceof Error ? e.message : "error", 500);
  }
}
