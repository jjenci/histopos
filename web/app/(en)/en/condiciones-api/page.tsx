// La misma página bajo `/en`: el texto legal sigue en español, con su aviso. El diccionario `en`
// se registra aquí para que `t(…, "en")` lo encuentre en servidor (como en `inicio`).
import type { Metadata } from "next";
import "@/lib/i18n/en/registro";
import { PaginaLegal, metadatosLegal } from "@/components/legal/PaginaLegal";

export const dynamic = "force-dynamic";

export function generateMetadata(): Metadata {
  return metadatosLegal("condicionesApi", "en");
}

export default function CondicionesApiPageIngles() {
  return <PaginaLegal clave="condicionesApi" locale="en" />;
}
