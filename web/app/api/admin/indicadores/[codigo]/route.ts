import { NextRequest, NextResponse } from "next/server";
import { conIntegridad } from "@/lib/adminErrores";
import { invalidarMetaDato } from "@/lib/catalogo/metaDatoServidor";
import { usosComoPeso } from "@/lib/catalogo/usosComoPeso";
import { updateIndicador, deleteIndicador, indicadorTieneSeries, esPesoSumable } from "@/lib/queries";
import { cuerpoEdicion, respuestaDePeso, respuestaDePesoEnUso, respuestaDeRegla } from "../esquema";
import { pesoDelNucleo } from "../pesoDelNucleo";

export const dynamic = "force-dynamic";

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ codigo: string }> }) {
  return conIntegridad(async () => {
    try {
      return await patchInterno(req, ctx);
    } catch (e) {
      const regla = respuestaDeRegla(e);
      if (regla) return regla;
      throw e;
    }
  });
}

async function patchInterno(req: NextRequest, ctx: { params: Promise<{ codigo: string }> }) {
  const { codigo } = await ctx.params;
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "bad_request", message: "JSON inválido" }, { status: 400 });
  }
  const parsed = cuerpoEdicion(codigo).safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "bad_request", issues: parsed.error.issues }, { status: 400 });
  }
  const pesoMal = await respuestaDePeso(parsed.data.peso_indicador, pesoDelNucleo(esPesoSumable));
  if (pesoMal) return pesoMal;
  const pesoEnUso = await respuestaDePesoEnUso(codigo, parsed.data.agregacion, usosComoPeso);
  if (pesoEnUso) return pesoEnUso;
  const ok = await updateIndicador(codigo, parsed.data);
  if (!ok) return NextResponse.json({ error: "not_found" }, { status: 404 });
  // La regla nueva se sirve ya, sin esperar a que venzan los metadatos del servidor.
  void invalidarMetaDato();
  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: NextRequest, ctx: { params: Promise<{ codigo: string }> }) {
  return conIntegridad(() => deleteInterno(_req, ctx));
}

async function deleteInterno(_req: NextRequest, ctx: { params: Promise<{ codigo: string }> }) {
  const { codigo } = await ctx.params;
  if (await indicadorTieneSeries(codigo)) {
    return NextResponse.json(
      { error: "conflict", message: "Tiene series de datos; no se puede borrar." },
      { status: 409 },
    );
  }
  const ok = await deleteIndicador(codigo);
  if (!ok) return NextResponse.json({ error: "not_found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
