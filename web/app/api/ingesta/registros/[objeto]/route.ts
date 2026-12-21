import { NextRequest } from "next/server";
import { z } from "zod";
import {
  ObjetoDesconocidoError,
  crearRegistro,
  listarRegistros,
} from "@/lib/ingesta/queries/meta";
import {
  FiltroRequeridoError,
  MetamodeloError,
  NoEditableError,
} from "@/lib/ingesta/sqlBuilder";
import { RegistroInvalidoError } from "@/lib/ingesta/errores";
import { error, errorDelLlamante, errorTransitorioLectura, esEsquemaPendiente, ok } from "@/lib/ingesta/respuesta";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ objeto: string }> };

/** Parámetros reservados de la propia paginación; el resto se interpreta como
 *  filtro por campo, y `construirSelect` los valida contra el metamodelo. */
const RESERVADOS = new Set(["cursor", "limite", "q"]);

export async function GET(req: NextRequest, { params }: Ctx) {
  const { objeto } = await params;
  const sp = req.nextUrl.searchParams;

  const filtros: Record<string, string> = {};
  for (const [k, v] of sp.entries()) {
    if (!RESERVADOS.has(k) && v !== "") filtros[k] = v;
  }

  try {
    return ok(
      await listarRegistros(objeto, {
        filtros,
        cursor: sp.get("cursor"),
        limite: sp.get("limite") ? Number(sp.get("limite")) : undefined,
        busqueda: sp.get("q") ?? undefined,
      }),
    );
  } catch (e) {
    return errorTransitorioLectura(e) ?? traducir(e);
  }
}

const Nuevo = z.object({
  datos: z.record(z.string(), z.unknown()),
  clave_natural: z.string().max(200).optional(),
});

export async function POST(req: NextRequest, { params }: Ctx) {
  const { objeto } = await params;
  let cuerpo: unknown;
  try {
    cuerpo = await req.json();
  } catch {
    return error("bad_request", "JSON inválido", 400);
  }
  const parsed = Nuevo.safeParse(cuerpo);
  if (!parsed.success) {
    return error("bad_request", "Registro no válido", 400, { issues: parsed.error.issues });
  }
  try {
    return ok(await crearRegistro(objeto, parsed.data.datos, parsed.data.clave_natural), 201);
  } catch (e) {
    return traducir(e);
  }
}

/** Cada guarda del constructor tiene su código, para que la UI pueda distinguir
 *  "te falta un filtro" de "esto no se puede escribir". */
export function traducir(e: unknown) {
  // 428 no existe; 422 es lo correcto para "la petición es válida pero le falta
  // una condición semántica" — aquí, el filtro que evita barrer la tabla.
  if (e instanceof FiltroRequeridoError) return error("filtro_requerido", e.message, 422);
  if (e instanceof NoEditableError) return error("no_editable", e.message, 403);
  if (e instanceof RegistroInvalidoError)
    return error("bad_request", e.message, 400, { issues: e.issues });
  if (e instanceof ObjetoDesconocidoError) return error("not_found", e.message, 404);
  if (e instanceof MetamodeloError) return error("bad_request", e.message, 400);
  if (esEsquemaPendiente(e))
    return error("esquema_pendiente", "Faltan migraciones de la BD (040+)", 503);
  const conocido = errorDelLlamante(e);
  if (conocido) return conocido;
  console.error("[api/ingesta/registros]", e);
  return error("server_error", e instanceof Error ? e.message : "error", 500);
}
