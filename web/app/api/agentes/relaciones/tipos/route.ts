import { responderAgentes } from "@/lib/agentes/respuesta";
import { listarTiposRelacion } from "@/lib/agentes/tiposRelacion";

export const dynamic = "force-dynamic";

/** Los tipos de relación del filtro `relacion`, con su lectura y su grupo. */
export async function GET() {
  return responderAgentes(listarTiposRelacion);
}
