import { NextRequest } from "next/server";
import { z } from "zod";
import { actualizarTipo, listarTipos } from "@/lib/ingesta/queries/relaciones";
import { error, errorDelLlamante, ok } from "@/lib/ingesta/respuesta";

export const dynamic = "force-dynamic";

/** `clave` no está: es el `rel_type` que llevan las aristas ya escritas en
 *  `public.relationships`. Cambiarla las dejaría huérfanas del catálogo. */
const Patch = z.object({
  label: z.string().min(1).max(80).optional(),
  label_inversa: z.string().min(1).max(80).optional(),
  cardinalidad: z.enum(["1-1", "1-n", "n-1", "n-n"]).optional(),
  temporal: z.boolean().optional(),
  simetrica: z.boolean().optional(),
  descripcion: z.string().max(400).optional(),
  activo: z.boolean().optional(),
});

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  let cuerpo: unknown;
  try {
    cuerpo = await req.json();
  } catch {
    return error("bad_request", "JSON inválido", 400);
  }
  const parsed = Patch.strict().safeParse(cuerpo);
  if (!parsed.success) {
    return error("bad_request", "Cambios no válidos", 400, { issues: parsed.error.issues });
  }
  // Un id no numérico es un 400, no una consulta con `NaN` contra la BD.
  if (!/^\d+$/.test(id)) return error("bad_request", "El id no es válido", 400);
  try {
    await actualizarTipo(Number(id), parsed.data);
    return ok(await listarTipos());
  } catch (e) {
    const conocido = errorDelLlamante(e);
    if (conocido) return conocido;
    console.error("[api/ingesta/meta/relaciones/:id]", e);
    return error("server_error", e instanceof Error ? e.message : "error", 500);
  }
}
