import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { conIntegridad } from "@/lib/adminErrores";
import { updateUbicacion, esNivelUbicacion } from "@/lib/queries";

export const dynamic = "force-dynamic";

// Solo el PATCH: lo usa la ficha de /admin/territorios (`FichaEntidad.tsx`, «Espejo») para el
// atributo que solo vive en la tabla de nivel (escaños o población). El GET, que listaba las
// tablas de nivel españolas, no tenía consumidor y se borró en la fase 3 (S9).

// `nivel` se valida con el guard `esNivelUbicacion` (mismo dominio que el switch de
// `updateUbicacion`), en vez de duplicar el enum literal. Estos son los niveles geo
// que la tabla sabe editar (ligado a código, no a la elección).
const PatchBody = z.object({
  nivel: z.string().min(1),
  id: z.number().int().positive(),
  nombre: z.string().min(1).max(200),
  extra: z.number().int().min(0).nullable().optional(),
});

export async function PATCH(req: NextRequest) {
  return conIntegridad(() => patchInterno(req));
}

async function patchInterno(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "bad_request", message: "JSON inválido" }, { status: 400 });
  }
  const parsed = PatchBody.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "bad_request", issues: parsed.error.issues }, { status: 400 });
  }
  const { nivel, id, nombre, extra } = parsed.data;
  if (!esNivelUbicacion(nivel)) {
    return NextResponse.json({ error: "bad_request", message: "nivel inválido" }, { status: 400 });
  }
  const ok = await updateUbicacion(nivel, id, { nombre, extra });
  if (!ok) return NextResponse.json({ error: "not_found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
