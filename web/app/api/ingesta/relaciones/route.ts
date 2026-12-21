import { NextRequest } from "next/server";
import { z } from "zod";
import {
  RelacionError,
  buscarEntidades,
  crearRelacion,
  listarDeEntidad,
} from "@/lib/ingesta/queries/relaciones";
import { error, errorDelLlamante, ok, responder } from "@/lib/ingesta/respuesta";

export const dynamic = "force-dynamic";

/** `?entity=<uuid>` lista las relaciones de una entidad; `?q=` busca el otro
 *  extremo para el autocompletado. */
export async function GET(req: NextRequest) {
  const entity = req.nextUrl.searchParams.get("entity");
  const q = req.nextUrl.searchParams.get("q");
  const tipo = req.nextUrl.searchParams.get("tipo") ?? undefined;

  if (q !== null) return responder(() => buscarEntidades(q, tipo));
  if (!entity) return error("bad_request", "Falta `entity` o `q`", 400);
  return responder(() => listarDeEntidad(entity));
}

const Nueva = z.object({
  from_entity_id: z.string().uuid(),
  to_entity_id: z.string().uuid(),
  rel_type: z.string().min(1).max(60),
  valid_from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

export async function POST(req: NextRequest) {
  let cuerpo: unknown;
  try {
    cuerpo = await req.json();
  } catch {
    return error("bad_request", "JSON inválido", 400);
  }
  const parsed = Nueva.safeParse(cuerpo);
  if (!parsed.success) {
    return error("bad_request", "Relación no válida", 400, { issues: parsed.error.issues });
  }
  try {
    await crearRelacion(parsed.data);
    return ok({ ok: true }, 201);
  } catch (e) {
    // 409: la petición está bien formada, pero choca con la cardinalidad
    // declarada o con una relación ya abierta.
    if (e instanceof RelacionError) return error("conflict", e.message, 409);
    const conocido = errorDelLlamante(e);
    if (conocido) return conocido;
    console.error("[api/ingesta/relaciones]", e);
    return error("server_error", e instanceof Error ? e.message : "error", 500);
  }
}
