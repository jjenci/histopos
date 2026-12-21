// La imagen OpenGraph de una ficha: `/explorador/entidad:iso_3166_1_alpha3:ESP/og.png`.
//
// Solo para las fichas de la política de indexado (el resto, 404). El memo, el semáforo y la
// licencia del contorno están en `lib/agentes/seoOg.ts`; la tarjeta, en `lib/seo/ogTarjeta.tsx`.

import { servirOg } from "@/lib/agentes/seoOg";
import { renderizarTarjetaOg } from "@/lib/seo/ogTarjeta";
import { decodificarUrn } from "@/lib/seo/sitio";

// Consulta la BD y renderiza: nunca en el build.
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(_req: Request, { params }: { params: Promise<{ urn: string }> }) {
  const { urn } = await params;
  return servirOg(decodificarUrn(urn), { renderizar: renderizarTarjetaOg });
}
