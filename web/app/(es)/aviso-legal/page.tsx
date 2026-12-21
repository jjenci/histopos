// Página legal (`components/legal/PaginaLegal.tsx`). Dinámica: lee el entorno al servirse, no al
// construir. Su gemela en inglés es `app/(en)/en/aviso-legal/page.tsx`.
import type { Metadata } from "next";
import { PaginaLegal, metadatosLegal } from "@/components/legal/PaginaLegal";

export const dynamic = "force-dynamic";

export function generateMetadata(): Metadata {
  return metadatosLegal("avisoLegal", "es");
}

export default function AvisoLegalPage() {
  return <PaginaLegal clave="avisoLegal" locale="es" />;
}
