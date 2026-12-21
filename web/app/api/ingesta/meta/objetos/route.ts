import { NextRequest } from "next/server";
import { z } from "zod";
import { crearObjetoNativo, listarObjetos } from "@/lib/ingesta/queries/meta";
import { error, errorDelLlamante, ok, responder } from "@/lib/ingesta/respuesta";

export const dynamic = "force-dynamic";

export async function GET() {
  return responder(listarObjetos);
}

const Nuevo = z.object({
  clave: z.string().min(1).max(60).regex(/^[a-z][a-z0-9_]*$/),
  label_sing: z.string().min(1).max(80),
  label_plur: z.string().min(1).max(80),
  descripcion: z.string().max(400).optional(),
  icono: z.string().max(40).optional(),
});

/**
 * Alta de un objeto. Desde la UI **solo nativos**.
 *
 * Un objeto mapeado describe una tabla que ya existe: darlo de alta desde el
 * navegador significaría apuntar el constructor de consultas a una tabla
 * arbitraria, y quien decide qué tablas hay es el repo de migraciones.
 */
export async function POST(req: NextRequest) {
  let cuerpo: unknown;
  try {
    cuerpo = await req.json();
  } catch {
    return error("bad_request", "JSON inválido", 400);
  }
  const parsed = Nuevo.safeParse(cuerpo);
  if (!parsed.success) {
    return error("bad_request", "Objeto no válido", 400, { issues: parsed.error.issues });
  }
  try {
    return ok(await crearObjetoNativo(parsed.data), 201);
  } catch (e) {
    if (typeof e === "object" && e !== null && "code" in e && e.code === "23505") {
      return error("conflict", `Ya existe un objeto con la clave "${parsed.data.clave}"`, 409);
    }
    const conocido = errorDelLlamante(e);
    if (conocido) return conocido;
    console.error("[api/ingesta/meta/objetos]", e);
    return error("server_error", e instanceof Error ? e.message : "error", 500);
  }
}
