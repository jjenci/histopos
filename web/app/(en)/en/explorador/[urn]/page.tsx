import type { Metadata } from "next";
import { cuerpoFicha, metadatosPaginaFicha, type PropsFicha } from "@/components/explorador/PaginaFicha";
import "@/lib/i18n/en/registro";

export const revalidate = 3600;
export function generateStaticParams() {
  return [];
}

export async function generateMetadata(props: PropsFicha): Promise<Metadata> {
  return metadatosPaginaFicha(props, "en");
}

export default async function AgentePageIngles(props: PropsFicha) {
  return cuerpoFicha(props, "en");
}
