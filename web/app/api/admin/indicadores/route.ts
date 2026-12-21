import { NextRequest, NextResponse } from "next/server";
import { respuestaSinPermiso } from "@/lib/adminErrores";
import { invalidarMetaDato } from "@/lib/catalogo/metaDatoServidor";
import { listIndicadorCatalogo, createIndicador, esPesoSumable } from "@/lib/queries";
import { CuerpoAlta, respuestaDePeso, respuestaDeRegla } from "./esquema";
import { pesoDelNucleo } from "./pesoDelNucleo";
import { conBdNoDisponible } from "@/lib/errorBd";

export const dynamic = "force-dynamic";

async function leer() {
  const catalogo = await listIndicadorCatalogo();
  return NextResponse.json(catalogo, { headers: { "Cache-Control": "no-store" } });
}

/** La BD que no contesta a tiempo o sin conexión: 503 con `Retry-After` (`lib/errorBd.ts`). */
export const GET = conBdNoDisponible("bd_no_disponible", leer);

export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "bad_request", message: "JSON inválido" }, { status: 400 });
  }
  const parsed = CuerpoAlta.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "bad_request", issues: parsed.error.issues }, { status: 400 });
  }
  try {
    const pesoMal = await respuestaDePeso(parsed.data.peso_indicador, pesoDelNucleo(esPesoSumable));
    if (pesoMal) return pesoMal;
    const ind = await createIndicador(parsed.data);
    // La regla nueva se sirve ya, sin esperar a que venzan los metadatos del servidor.
    void invalidarMetaDato();
    return NextResponse.json(ind, { status: 201 });
  } catch (e) {
    const sinPermiso = respuestaSinPermiso(e);
    if (sinPermiso) return sinPermiso;
    const regla = respuestaDeRegla(e);
    if (regla) return regla;
    return NextResponse.json(
      { error: "conflict", message: e instanceof Error ? e.message : "no se pudo crear" },
      { status: 409 },
    );
  }
}
