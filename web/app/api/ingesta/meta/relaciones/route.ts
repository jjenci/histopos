import { NextRequest } from "next/server";
import { z } from "zod";
import { crearTipo, listarTipos } from "@/lib/ingesta/queries/relaciones";
import { error, errorDelLlamante, ok, responder } from "@/lib/ingesta/respuesta";

export const dynamic = "force-dynamic";

export async function GET() {
  return responder(listarTipos);
}

const Nuevo = z.object({
  clave: z.string().min(1).max(60).regex(/^[a-z][a-z0-9_]*$/),
  label: z.string().min(1).max(80),
  label_inversa: z.string().min(1).max(80),
  cardinalidad: z.enum(["1-1", "1-n", "n-1", "n-n"]).optional(),
  temporal: z.boolean().optional(),
  descripcion: z.string().max(400).optional(),
});

export async function POST(req: NextRequest) {
  let cuerpo: unknown;
  try {
    cuerpo = await req.json();
  } catch {
    return error("bad_request", "JSON inválido", 400);
  }
  const parsed = Nuevo.safeParse(cuerpo);
  if (!parsed.success) {
    return error("bad_request", "Tipo no válido", 400, { issues: parsed.error.issues });
  }
  try {
    await crearTipo(parsed.data);
    return ok(await listarTipos(), 201);
  } catch (e) {
    if (typeof e === "object" && e !== null && "code" in e && e.code === "23505") {
      return error("conflict", `Ya existe el tipo "${parsed.data.clave}"`, 409);
    }
    const conocido = errorDelLlamante(e);
    if (conocido) return conocido;
    console.error("[api/ingesta/meta/relaciones]", e);
    return error("server_error", e instanceof Error ? e.message : "error", 500);
  }
}
