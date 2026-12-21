import { NextRequest } from "next/server";
import { z } from "zod";
import {
  agruparSinMapear,
  listarSinMapear,
  marcarGrupoRevisado,
  marcarRevisadas,
} from "@/lib/ingesta/queries/revision";
import { error, errorDelLlamante, ok, responder } from "@/lib/ingesta/respuesta";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const source = req.nextUrl.searchParams.get("source") ?? undefined;
  const reason = req.nextUrl.searchParams.get("reason") ?? undefined;
  return responder(async () => {
    const [grupos, registros] = await Promise.all([
      agruparSinMapear(),
      listarSinMapear({ source_id: source, reason }),
    ]);
    return { grupos, registros };
  });
}

const Patch = z.union([
  z.object({ ids: z.array(z.string().uuid()).min(1).max(500) }),
  z.object({ source_id: z.string().min(1), reason: z.string().min(1) }),
]);

/** Marca como revisado. Nunca borra: la fila es la memoria de por qué en su día
 *  no supimos colocar una serie, y eso es lo que hace útil el bucle S8. */
export async function PATCH(req: NextRequest) {
  let cuerpo: unknown;
  try {
    cuerpo = await req.json();
  } catch {
    return error("bad_request", "JSON inválido", 400);
  }

  const parsed = Patch.safeParse(cuerpo);
  if (!parsed.success) {
    return error("bad_request", "Petición no válida", 400, { issues: parsed.error.issues });
  }

  try {
    const n =
      "ids" in parsed.data
        ? await marcarRevisadas(parsed.data.ids)
        : await marcarGrupoRevisado(parsed.data.source_id, parsed.data.reason);
    return ok({ revisadas: n });
  } catch (e) {
    const conocido = errorDelLlamante(e);
    if (conocido) return conocido;
    console.error("[api/ingesta/revision]", e);
    return error("server_error", e instanceof Error ? e.message : "error", 500);
  }
}
