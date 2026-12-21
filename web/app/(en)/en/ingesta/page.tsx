import { redirect } from "next/navigation";
import { rutaLocal } from "@/lib/i18n";

export default function IngestaIndexIngles() {
  redirect(rutaLocal("/ingesta/procesos", "en"));
}
