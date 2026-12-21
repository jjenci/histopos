// La portada en inglés. El diccionario `en` se registra aquí para que `t(…, "en")` lo
// encuentre en servidor (como en `explorador/[urn]`).
import "@/lib/i18n/en/registro";
import { Portada, metadatosPortada } from "@/components/portada/Portada";

export const metadata = metadatosPortada("en");

export default function InicioPageIngles() {
  return <Portada locale="en" />;
}
