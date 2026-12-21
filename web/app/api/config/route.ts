// ─────────────────────────────────────────────────────────────────────────────
// /api/config: lo que el servidor cuenta al cliente de su configuración
// (`lib/core/configPublica.ts`): beta, contacto y versión. Sin BD y sin datos de terceros.
//
// Existe porque las páginas se prerenderizan y no pueden llevar el entorno de ejecución en
// el HTML. Pública (GET fuera de `/api/admin` y `/api/ingesta`: `proxy.ts` no la cierra).
// ─────────────────────────────────────────────────────────────────────────────

import { NextResponse } from "next/server";
import { configPublicaDeEnv } from "@/lib/core/configPublica";

export const dynamic = "force-dynamic";

export function GET() {
  return NextResponse.json(configPublicaDeEnv(process.env), { headers: { "Cache-Control": "no-store" } });
}
