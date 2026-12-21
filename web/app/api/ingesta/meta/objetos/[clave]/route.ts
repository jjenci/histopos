import { NextRequest } from "next/server";
import { z } from "zod";
import { actualizarObjeto, getObjeto, listarCampos } from "@/lib/ingesta/queries/meta";
import { error, errorDelLlamante, ok, responder } from "@/lib/ingesta/respuesta";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ clave: string }> };

export async function GET(_req: NextRequest, { params }: Ctx) {
  const { clave } = await params;
  return responder(async () => {
    const objeto = await getObjeto(clave);
    if (!objeto) throw new Error(`El objeto "${clave}" no existe`);
    return { objeto, campos: await listarCampos(objeto.id) };
  });
}

/**
 * Presentación y gobierno de un objeto.
 *
 * Faltan a propósito `clase`, `esquema_fisico`, `tabla_fisica` y `pk_fisica`:
 * cambiarlos desde el navegador dejaría el constructor de consultas apuntando a
 * otra tabla en silencio. Se cambian con una migración o no se cambian.
 *
 * `editable` sí se acepta — es la palanca que el usuario pidió poder accionar —,
 * pero solo mueve un flag: `raw` y `staging` siguen siendo inescribibles porque
 * esa comprobación vive en `esEditable`, no en este campo.
 */
const Patch = z.object({
  label_sing: z.string().min(1).max(80).optional(),
  label_plur: z.string().min(1).max(80).optional(),
  descripcion: z.string().max(400).optional(),
  icono: z.string().max(40).nullable().optional(),
  orden: z.number().int().min(0).max(9999).optional(),
  campo_etiqueta: z.string().max(60).nullable().optional(),
  campo_orden: z.string().max(60).nullable().optional(),
  orden_desc: z.boolean().optional(),
  editable: z.boolean().optional(),
  borrable: z.boolean().optional(),
  activo: z.boolean().optional(),
  gestionado_por: z.enum(["ingesta", "web", "mixto"]).optional(),
});

export async function PATCH(req: NextRequest, { params }: Ctx) {
  const { clave } = await params;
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
    // `null` es que la clave no existe: antes salía como un 200 con `null`.
    const objeto = await actualizarObjeto(clave, parsed.data);
    if (!objeto) return error("not_found", `El objeto "${clave}" no existe`, 404);
    return ok(objeto);
  } catch (e) {
    const conocido = errorDelLlamante(e);
    if (conocido) return conocido;
    console.error("[api/ingesta/meta/objetos/:clave]", e);
    return error("server_error", e instanceof Error ? e.message : "error", 500);
  }
}
