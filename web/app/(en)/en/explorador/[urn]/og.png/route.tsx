import { servirOg } from "@/lib/agentes/seoOg";
import { asegurarCatalogo } from "@/lib/i18n/catalogoServidor";
import { decodificarUrn } from "@/lib/seo/sitio";
import { renderizarTarjetaOg } from "@/lib/seo/ogTarjeta";
import "@/lib/i18n/en/registro";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(_req: Request, { params }: { params: Promise<{ urn: string }> }) {
  const { urn } = await params;
  await asegurarCatalogo("en");
  return servirOg(decodificarUrn(urn), { renderizar: renderizarTarjetaOg, locale: "en" });
}
