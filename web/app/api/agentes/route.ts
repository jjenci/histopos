import { NextRequest } from "next/server";
import { leerFiltros } from "@/lib/agentes/filtros";
import { listarAgentes } from "@/lib/agentes/lista";
import { getTipo } from "@/lib/agentes/registro";
import { responderAgentes } from "@/lib/agentes/respuesta";
import { error } from "@/lib/ingesta/respuesta";

export const dynamic = "force-dynamic";

/**
 * Lista keyset de agentes de un tipo.
 *
 *   GET /api/agentes?tipo=entidad&q=&padre=&fuente=&clase=&indicador=&desde=&hasta=&cursor=&limite=
 *
 * Los ejes del filtro son los mismos que en las facetas (ver `lib/agentes/filtros.ts`).
 */
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const tipo = sp.get("tipo")?.trim();
  if (!tipo) return error("bad_request", "Falta ?tipo=", 400);
  return responderAgentes(async () =>
    listarAgentes(await getTipo(tipo), leerFiltros(sp), {
      cursor: sp.get("cursor"),
      limite: sp.get("limite") ? Number(sp.get("limite")) : undefined,
      lang: sp.get("lang") === "en" ? "en" : undefined,
    }),
  );
}
