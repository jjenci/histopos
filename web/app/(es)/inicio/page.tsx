// La portada pública: qué es Histopos. Estática (sin BD, sin `dynamic`/`revalidate`): se
// prerenderiza al construir, como `/`. Su gemela en inglés es `app/(en)/en/inicio/page.tsx`.
import { Portada, metadatosPortada } from "@/components/portada/Portada";

export const metadata = metadatosPortada("es");

export default function InicioPage() {
  return <Portada locale="es" />;
}
