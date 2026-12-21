import type { MetadataRoute } from "next";
import { sitemapCompleto } from "@/lib/seo/sitemap";

// Consulta la BD y el build de la imagen no tiene ninguna: nunca se prerenderiza. La
// consulta va memoizada una hora en el proceso (ver `lib/seo/sitemap.ts`).
export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  return sitemapCompleto();
}
