import { redirect } from "next/navigation";
import { ENTRADA_ADMIN } from "@/components/admin/secciones";

/** Administración entra por Partidos (§3.2): cada sección tiene su ruta. */
export default function AdminIndex() {
  redirect(ENTRADA_ADMIN);
}
