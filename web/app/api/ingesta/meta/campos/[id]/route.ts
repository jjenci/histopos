import { NextRequest } from "next/server";
import { z } from "zod";
import {
  CampoProtegidoError,
  ObjetoDesconocidoError,
  actualizarCampo,
  borrarCampo,
} from "@/lib/ingesta/queries/meta";
import { error, errorDelLlamante, ok } from "@/lib/ingesta/respuesta";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/**
 * Edición de un campo.
 *
 * `clave`, `columna_fisica` y `tipo` se aceptan en el esquema pero la capa de
 * datos los **rechaza en objetos mapeados**: el SQL generado se apoya en ellos y
 * cambiarlos rompería las consultas sin que nadie se entere. La UI los muestra
 * deshabilitados; esto es la barrera de verdad.
 */
const Patch = z.object({
  label: z.string().min(1).max(80).optional(),
  ayuda: z.string().max(300).optional(),
  orden: z.number().int().min(0).max(9999).optional(),
  en_listado: z.boolean().optional(),
  publico: z.boolean().optional(),
  ancho_listado: z.number().int().min(0).max(2000).nullable().optional(),
  requerido: z.boolean().optional(),
  solo_lectura: z.boolean().optional(),
  indexado: z.boolean().optional(),
  activo: z.boolean().optional(),
  opciones: z.record(z.string(), z.unknown()).optional(),
  clave: z.string().min(1).max(60).optional(),
  columna_fisica: z.string().min(1).max(60).optional(),
  tipo: z.string().min(1).max(20).optional(),
});

export async function PATCH(req: NextRequest, { params }: Ctx) {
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
  try {
    await actualizarCampo(Number(id), parsed.data);
    return ok({ ok: true });
  } catch (e) {
    if (e instanceof CampoProtegidoError) return error("conflict", e.message, 409);
    if (e instanceof ObjetoDesconocidoError) return error("not_found", e.message, 404);
    const conocido = errorDelLlamante(e);
    if (conocido) return conocido;
    console.error("[api/ingesta/meta/campos/:id]", e);
    return error("server_error", e instanceof Error ? e.message : "error", 500);
  }
}

/** Solo en objetos nativos: en los mapeados un campo desaparece desactivándose
 *  con `meta-sync` cuando su columna deja de existir, no a mano. */
export async function DELETE(_req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  try {
    await borrarCampo(Number(id));
    return ok({ ok: true });
  } catch (e) {
    const conocido = errorDelLlamante(e);
    if (conocido) return conocido;
    console.error("[api/ingesta/meta/campos/:id]", e);
    return error("server_error", e instanceof Error ? e.message : "error", 500);
  }
}
