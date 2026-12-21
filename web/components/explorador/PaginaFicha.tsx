// La página de una ficha, común a `/explorador/[urn]` y `/en/explorador/[urn]`: cada ruta es un
// envoltorio que declara su configuración de segmento y pasa su idioma.

import type { Metadata } from "next";
import { permanentRedirect } from "next/navigation";
import { cache } from "react";
import { cargarFichaSeo } from "@/lib/agentes/seo";
import { esLocale } from "@/lib/i18n";
import { asegurarCatalogo } from "@/lib/i18n/catalogoServidor";
import { metadatosDeResultado } from "@/lib/seo/ficha";
import { urnRedireccion } from "@/lib/seo/redireccion";
import { LOCALE_DEFECTO, decodificarUrn } from "@/lib/seo/sitio";
import { FichaSeoPagina } from "./FichaSeoPagina";

// `generateMetadata` y el cuerpo piden lo mismo: una sola carga por petición. El catálogo se
// espera aquí porque la carga deja la ficha ya traducida, con lo que metadatos y HTML coinciden.
const cargar = cache(async (urn: string, locale: string = LOCALE_DEFECTO) => {
  if (esLocale(locale)) await asegurarCatalogo(locale);
  return cargarFichaSeo(urn, locale);
});

export type PropsFicha = { params: Promise<{ urn: string }> };

export async function metadatosPaginaFicha({ params }: PropsFicha, locale: string): Promise<Metadata> {
  const { urn } = await params;
  return metadatosDeResultado(await cargar(decodificarUrn(urn), locale), locale);
}

export async function cuerpoFicha({ params }: PropsFicha, locale: string) {
  const { urn } = await params;
  // Una forma no canónica (`…:iso_3166_1_alpha2:ES`) se redirige con 308 al urn por código,
  // antes de abrir ningún Suspense: una URL por ficha. `entidad:id:N` queda exento (ver
  // `lib/seo/redireccion.ts`).
  const destino = urnRedireccion(urn, await cargar(decodificarUrn(urn), locale), locale);
  if (destino) permanentRedirect(destino);
  return <FichaSeoPagina urn={decodificarUrn(urn)} locale={locale} cargar={cargar} />;
}
