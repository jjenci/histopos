// Un agente en su propia página, enlazable: `/explorador/entidad:ine_municipio:28079`.
//
// Server Component con ISR bajo demanda: el HTML trae título, descripción, canonical, h1,
// datos y enlaces sin ejecutar JavaScript (ver `docs/seo.md`), y debajo la isla interactiva
// con los mismos ejes de filtro que la lista, en la URL. No lee `searchParams` a propósito:
// el HTML cacheado es el canónico y los filtros (`?anyo=`) los resuelve la isla. Las formas
// no canónicas del urn se redirigen con 308 (el query de esas se pierde; las de `entidad:id:N`,
// que sí lo llevan, no se redirigen).

import type { Metadata } from "next";
import { cuerpoFicha, metadatosPaginaFicha, type PropsFicha } from "@/components/explorador/PaginaFicha";

// Una hora: lo que tarda en reflejarse un dato nuevo. Sin `generateStaticParams` con
// entradas, nada se prerenderiza en el build (que no tiene BD): cada ficha se genera la
// primera vez que se pide y se cachea.
export const revalidate = 3600;
export function generateStaticParams() {
  return [];
}

export async function generateMetadata(props: PropsFicha): Promise<Metadata> {
  return metadatosPaginaFicha(props, "es");
}

export default async function AgentePage(props: PropsFicha) {
  return cuerpoFicha(props, "es");
}
