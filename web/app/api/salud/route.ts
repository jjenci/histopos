// ─────────────────────────────────────────────────────────────────────────────
// /api/salud: ¿está viva la web? Para el `HEALTHCHECK` de la imagen (`web/Dockerfile`)
// y para quien despliega (docs/arquitectura.md, «Salud y operación»).
//
// - Sin parámetros: 200 `{ ok: true }` SIN tocar la BD. Es lo que pregunta el healthcheck
//   cada 30 s: que la BD vaya lenta o se reinicie no debe marcar la web como enferma (ni
//   hacer que Docker la dé por caída), y no gasta una conexión del pool.
// - `?bd=1`: además `SELECT 1` con tope de 2 s → `{ ok, bd }`, 503 si falla. Nunca lleva
//   el mensaje de Postgres (diría el host, el rol o la base): solo `bd: false`.
//
// Siempre `siteUrl`: si hay una `SITE_URL` válida (`urlSitio`, docs/seo.md). Sin ella el sitio
// no se indexa: así se ve desde fuera sin leer el entorno. Un booleano, nunca el valor.
//
// Pública (GET fuera de `/api/admin` y `/api/ingesta`: `proxy.ts` no la cierra).
// ─────────────────────────────────────────────────────────────────────────────

import { NextRequest, NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { urlSitio } from "@/lib/seo/sitio";

export const dynamic = "force-dynamic";

/** Tope de la comprobación de la BD, en milisegundos. */
const TOPE_BD_MS = 2_000;

const NO_STORE = { "Cache-Control": "no-store" } as const;

/** `true` si `SELECT 1` contesta antes del tope; `false` ante cualquier error o al agotarlo. */
async function bdResponde(): Promise<boolean> {
  let temporizador: ReturnType<typeof setTimeout> | undefined;
  const tope = new Promise<false>((resolve) => {
    temporizador = setTimeout(() => resolve(false), TOPE_BD_MS);
  });
  const consulta = Promise.resolve()
    .then(() => sql`SELECT 1 AS uno`)
    .then(
      (filas) => filas[0]?.uno === 1,
      () => false,
    );
  try {
    return await Promise.race([consulta, tope]);
  } finally {
    clearTimeout(temporizador);
  }
}

export async function GET(req: NextRequest) {
  const siteUrl = urlSitio() !== null;
  if (req.nextUrl.searchParams.get("bd") !== "1") {
    return NextResponse.json({ ok: true, siteUrl }, { headers: NO_STORE });
  }
  const bd = await bdResponde();
  return NextResponse.json({ ok: bd, bd, siteUrl }, { status: bd ? 200 : 503, headers: NO_STORE });
}
