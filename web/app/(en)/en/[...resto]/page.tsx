import { notFound } from "next/navigation";

// Sin layout raíz común, un URL que no casa con nada no pasaría por ningún layout y su 404 saldría
// sin idioma ni estilos. Este comodín lo trae a su árbol; las rutas concretas tienen prioridad.
export default function RutaInexistente() {
  notFound();
}
