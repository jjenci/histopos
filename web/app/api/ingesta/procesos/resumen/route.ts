import { getResumenProcesos } from "@/lib/ingesta/queries/procesos";
import { responder } from "@/lib/ingesta/respuesta";

export const dynamic = "force-dynamic";

/**
 * Todo el estado de la pantalla de Procesos en una sola llamada.
 *
 * Un endpoint y no seis: además de ahorrar viajes, garantiza que el embudo, la
 * matriz, el timeline y la cola muestren **el mismo instante**. Con seis
 * refrescos independientes, el "vistazo" mezclaría lecturas de distintos
 * momentos y dejaría de ser fiable justo cuando algo se está moviendo.
 */
export async function GET() {
  return responder(getResumenProcesos);
}
