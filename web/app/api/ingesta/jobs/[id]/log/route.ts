import { NextRequest } from "next/server";
import { colaLog } from "@/lib/ingesta/queries/jobs";
import { responder } from "@/lib/ingesta/respuesta";

export const dynamic = "force-dynamic";

/**
 * Cola del log desde un cursor: `?desde=<último id visto>`.
 *
 * El cliente acumula y solo pide lo nuevo, así que un log de 40.000 líneas no se
 * vuelve a transferir en cada refresco. El `cursor` que se devuelve es el id de
 * la última línea, no un offset: los offsets se desincronizan en cuanto llegan
 * líneas entre dos peticiones.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const pedido = Number(req.nextUrl.searchParams.get("desde") ?? 0);
  const desde = Number.isFinite(pedido) ? pedido : 0;

  return responder(async () => {
    const lineas = await colaLog(Number(id), desde);
    return {
      lineas,
      cursor: lineas.length ? lineas[lineas.length - 1].id : desde,
      // Con el tope alcanzado hay más esperando: el cliente vuelve a pedir sin
      // esperar al siguiente tick, para que el log alcance el presente rápido.
      hay_mas: lineas.length === 500,
    };
  });
}
