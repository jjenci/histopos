// El pegamento entre la carga de una ficha y sus metadatos. `generarMetadatosFicha` es el
// cuerpo de `generateMetadata` de `/explorador/[urn]`; un futuro `/en/explorador/[urn]`
// es un envoltorio de tres líneas con otro `locale`.

import type { Metadata } from "next";
import { cargarFichaSeo, type FichaSeo, type ResultadoFichaSeo } from "@/lib/agentes/seo";
import { metadatosFicha, type EntradaMetadatos } from "./metadatos";
import { LOCALE_DEFECTO } from "./sitio";
import { t } from "./textos";

const SIN_INDEXAR: Metadata["robots"] = { index: false, follow: true };

export function entradaMetadatos(f: FichaSeo, locale: string = LOCALE_DEFECTO): EntradaMetadatos {
  return {
    nombre: f.ficha.nombre,
    nivel: f.nivel,
    padre: f.padre?.nombre ?? null,
    datos: f.datos.slice(0, 2),
    fuente: f.datos[0]?.fuente ?? null,
    indexable: f.indexable,
    urnCanonico: f.urnCanonico,
    locale,
  };
}

export function metadatosDeResultado(r: ResultadoFichaSeo, locale: string = LOCALE_DEFECTO): Metadata {
  const sitio = t("seo.sitio", {}, locale);
  switch (r.tipo) {
    case "entidad":
      return metadatosFicha(entradaMetadatos(r.ficha, locale));
    case "otro":
      return { title: `${r.urn} | ${sitio}`, robots: SIN_INDEXAR };
    default:
      return { title: sitio, robots: SIN_INDEXAR };
  }
}

export async function generarMetadatosFicha(
  urn: string,
  locale: string = LOCALE_DEFECTO,
  cargar: typeof cargarFichaSeo = cargarFichaSeo,
): Promise<Metadata> {
  return metadatosDeResultado(await cargar(urn, locale), locale);
}
