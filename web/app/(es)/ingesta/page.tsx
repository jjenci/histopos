import { redirect } from "next/navigation";

/** La sección entra por Procesos: es la pregunta que más veces se trae aquí. */
export default function IngestaIndex() {
  redirect("/ingesta/procesos");
}
