import { redirect } from "next/navigation";
import { ENTRADA_ADMIN } from "@/components/admin/secciones";
import { rutaLocal } from "@/lib/i18n";

export default function AdminIndexIngles() {
  redirect(rutaLocal(ENTRADA_ADMIN, "en"));
}
