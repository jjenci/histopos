import { NextRequest } from "next/server";
import { borrarRelacion, cerrarRelacion } from "@/lib/ingesta/queries/relaciones";
import { error, errorDelLlamante, ok } from "@/lib/ingesta/respuesta";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/**
 * Cierra la relación (`valid_to = CURRENT_DATE`). Es la acción por defecto.
 *
 * PATCH y no DELETE porque no se destruye nada: la relación existió y sigue
 * siendo cierto que existió. Sin esto no se podría responder a "¿a qué provincia
 * pertenecía este municipio en 2015?", que es exactamente para lo que la tabla
 * tiene columnas temporales.
 */
export async function PATCH(_req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  try {
    const cerrada = await cerrarRelacion(id);
    if (!cerrada) return error("conflict", "La relación ya estaba cerrada", 409);
    return ok({ cerrada: true });
  } catch (e) {
    return traducir(e);
  }
}

/** Borrado real: destruye la historia. La UI lo pide con confirmación explícita. */
export async function DELETE(_req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  try {
    await borrarRelacion(id);
    return ok({ ok: true });
  } catch (e) {
    return traducir(e);
  }
}

/** Un id que no es un uuid es un 400 y una relación que no existe un 404; sin
 *  esto ambos salían como un 500 sin cuerpo. */
function traducir(e: unknown) {
  const conocido = errorDelLlamante(e);
  if (conocido) return conocido;
  console.error("[api/ingesta/relaciones/:id]", e);
  return error("server_error", e instanceof Error ? e.message : "error", 500);
}
