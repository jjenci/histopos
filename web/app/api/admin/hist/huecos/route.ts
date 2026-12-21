import { NextRequest, NextResponse } from "next/server";
import { esTipoHueco, LIMITE_HUECOS_DEFECTO, LIMITE_HUECOS_MAX } from "@/lib/dominios/historico/huecosOhm";
import { getHuecosOhm, HuecosTimeout } from "@/lib/dominios/historico/servidor/huecos";
import { conBdNoDisponible } from "@/lib/errorBd";

export const dynamic = "force-dynamic";

/**
 * Backlog de huecos de las fronteras históricas de OHM (`hist.huecos_ohm()`, 154),
 * ordenado por puntos. Solo lectura. Es pesado: se calcula al pedirlo y se cachea 10
 * minutos en memoria (`?refrescar=1` lo salta). Queda dentro de `/api/admin`, que ya
 * exige credencial.
 *
 * `?tipo=rechazo|cronologia|sin_linde|nombre_repetido` y `?limite=` (1-500, 200 por defecto).
 */
async function leer(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const tipo = sp.get("tipo");
  if (tipo && !esTipoHueco(tipo)) {
    return NextResponse.json({ error: "bad_request", message: `tipo desconocido: ${tipo}` }, { status: 400 });
  }
  const limiteTxt = sp.get("limite");
  let limite = LIMITE_HUECOS_DEFECTO;
  if (limiteTxt !== null) {
    limite = Number(limiteTxt);
    if (!Number.isInteger(limite) || limite < 1 || limite > LIMITE_HUECOS_MAX) {
      return NextResponse.json(
        { error: "bad_request", message: `limite entre 1 y ${LIMITE_HUECOS_MAX}` },
        { status: 400 },
      );
    }
  }
  const refrescar = sp.get("refrescar") === "1";
  try {
    const r = await getHuecosOhm({ tipo: tipo && esTipoHueco(tipo) ? tipo : null, limite, refrescar });
    return NextResponse.json(r, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof HuecosTimeout) {
      return NextResponse.json({ error: "timeout", message: e.message }, { status: 504 });
    }
    throw e;
  }
}

/** La BD que no contesta a tiempo o sin conexión: 503 con `Retry-After` (`lib/errorBd.ts`). */
export const GET = conBdNoDisponible("bd_no_disponible", leer);
