// Página legal (`components/legal/PaginaLegal.tsx`). Dinámica: lee el entorno al servirse, no al
// construir. Su gemela en inglés es `app/(en)/en/privacidad/page.tsx`.
import type { Metadata } from "next";
import { PaginaLegal, metadatosLegal } from "@/components/legal/PaginaLegal";

export const dynamic = "force-dynamic";

export function generateMetadata(): Metadata {
  return metadatosLegal("privacidad", "es");
}

export default function PrivacidadPage() {
  return <PaginaLegal clave="privacidad" locale="es" />;
}
