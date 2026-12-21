import { listarTipos, publico } from "@/lib/agentes/registro";
import { responderAgentes } from "@/lib/agentes/respuesta";

export const dynamic = "force-dynamic";

/** El registro de tipos de agente con sus facetas (`meta.objeto` ⋈ `meta.faceta`). */
export async function GET() {
  return responderAgentes(async () => (await listarTipos()).map(publico));
}
