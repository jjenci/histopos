import { listarComandos, listarFuentesLanzables } from "@/lib/ingesta/queries/jobs";
import { responder } from "@/lib/ingesta/respuesta";

export const dynamic = "force-dynamic";

/** Catálogo de comandos lanzables + fuentes con adaptador, para pintar el
 *  formulario de lanzamiento sin hardcodear nada en el cliente. */
export async function GET() {
  return responder(async () => {
    const [comandos, fuentes] = await Promise.all([
      listarComandos(),
      listarFuentesLanzables(),
    ]);
    return { comandos, fuentes };
  });
}
