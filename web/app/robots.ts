import type { MetadataRoute } from "next";
import { reglasRobots } from "@/lib/seo/robots";
import { urlSitio } from "@/lib/seo/sitio";

// Se lee `SITE_URL` en cada petición: el build de la imagen no tiene entorno.
export const dynamic = "force-dynamic";

export default function robots(): MetadataRoute.Robots {
  return reglasRobots(urlSitio());
}
