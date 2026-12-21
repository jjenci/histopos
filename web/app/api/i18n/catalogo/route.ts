import { NextResponse, type NextRequest } from "next/server";
import { leerCatalogo } from "@/lib/i18n/catalogoServidor";
import { respuestaJson } from "@/lib/respuestaJson";
import { conBdNoDisponible } from "@/lib/errorBd";

export const dynamic = "force-dynamic";

// Los textos del catálogo en otro idioma: una sola petición al entrar en `/en`. Cambian con una
// carga de traducciones, no con el uso. El español no se pide: es lo que traen las consultas.
async function leer(req: NextRequest) {
  if (req.nextUrl.searchParams.get("lang") !== "en") {
    return NextResponse.json({ error: "lang_invalido", message: "lang tiene que ser en" }, { status: 400 });
  }
  return respuestaJson(req, JSON.stringify(await leerCatalogo("en")), {
    "Cache-Control": "public, max-age=3600, s-maxage=86400",
  });
}

/** La BD que no contesta a tiempo o sin conexión: 503 con `Retry-After` (`lib/errorBd.ts`). */
export const GET = conBdNoDisponible("bd_no_disponible", leer);
