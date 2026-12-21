import { NextRequest } from "next/server";
import { fichaAgente } from "@/lib/agentes/ficha";
import { leerFiltros } from "@/lib/agentes/filtros";
import { resolverUrn } from "@/lib/agentes/registro";
import { responderAgentes } from "@/lib/agentes/respuesta";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ urn: string }> };

/**
 * La ficha de un agente: fila, códigos, niveles y el conteo de cada faceta con
 * los filtros aplicados. `urn` = `tipo:esquema:codigo`
 * (`entidad:iso_3166_1_alpha3:ESP`, `raw_source:source_id:imf_weo_2026_04`…).
 */
export async function GET(req: NextRequest, { params }: Ctx) {
  const { urn } = await params;
  return responderAgentes(async () => fichaAgente(await resolverUrn(urn), leerFiltros(req.nextUrl.searchParams)));
}
