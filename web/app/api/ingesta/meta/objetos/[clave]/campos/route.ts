import { NextRequest } from "next/server";
import { z } from "zod";
import {
  CampoProtegidoError,
  ObjetoDesconocidoError,
  crearCampo,
  getObjeto,
  listarCampos,
} from "@/lib/ingesta/queries/meta";
import { error, errorDelLlamante, ok, responder } from "@/lib/ingesta/respuesta";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ clave: string }> };

export async function GET(_req: NextRequest, { params }: Ctx) {
  const { clave } = await params;
  return responder(async () => {
    const objeto = await getObjeto(clave);
    if (!objeto) throw new Error(`El objeto "${clave}" no existe`);
    return listarCampos(objeto.id);
  });
}

const Nuevo = z.object({
  clave: z.string().min(1).max(60).regex(/^[a-z_][a-z0-9_]*$/),
  label: z.string().min(1).max(80),
  tipo: z.enum([
    "texto", "texto_largo", "entero", "numero", "booleano", "fecha",
    "fecha_hora", "enum", "referencia", "json", "uuid",
    // `geometria` no se puede crear desde aquí: solo la produce meta-sync al
    // introspectar una columna que ya existe.
  ]),
  requerido: z.boolean().optional(),
  ayuda: z.string().max(300).optional(),
  opciones: z.record(z.string(), z.unknown()).optional(),
  orden: z.number().int().min(0).max(9999).optional(),
});

/** Alta de campo. Solo en objetos nativos: en un mapeado los campos salen de la
 *  tabla real, y la forma de añadir uno es una migración + `meta-sync`. */
export async function POST(req: NextRequest, { params }: Ctx) {
  const { clave } = await params;
  let cuerpo: unknown;
  try {
    cuerpo = await req.json();
  } catch {
    return error("bad_request", "JSON inválido", 400);
  }
  const parsed = Nuevo.safeParse(cuerpo);
  if (!parsed.success) {
    return error("bad_request", "Campo no válido", 400, { issues: parsed.error.issues });
  }
  try {
    await crearCampo(clave, parsed.data);
    const objeto = await getObjeto(clave);
    return ok(await listarCampos(objeto!.id), 201);
  } catch (e) {
    if (e instanceof CampoProtegidoError) return error("conflict", e.message, 409);
    if (e instanceof ObjetoDesconocidoError) return error("not_found", e.message, 404);
    if (typeof e === "object" && e !== null && "code" in e && e.code === "23505") {
      return error("conflict", "Ya existe un campo con esa clave en este objeto", 409);
    }
    const conocido = errorDelLlamante(e);
    if (conocido) return conocido;
    console.error("[api/ingesta/meta/campos]", e);
    return error("server_error", e instanceof Error ? e.message : "error", 500);
  }
}
