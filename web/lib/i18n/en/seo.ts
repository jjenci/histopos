import type { seo as Es } from "../es/seo";
import type { DeepString } from "../tipos";

export const seo: DeepString<typeof Es> = {
  seo: {
    sitio: "Histopos",
    pagina: {
      descripcion: "Visualize, explore and analyze data on the map, with election simulation.",
    },
    titulo: { sufijo: "data and map" },
    descripcion: {
      base: "{nombre}, {nivel}{de_padre}.",
      de_padre: " of {padre}",
      dato: "{indicador}: {valor} ({anyo}).",
      fuente: "Source: {fuente}.",
      generica: "{nombre} on Histopos: codes, divisions, relationships and data series with their source and license.",
    },
    nivel: { pais: "country", defecto: "territory" },
    breadcrumb: { inicio: "Home" },
    jsonld: {
      dataset: {
        nombre: "Key data for {nombre}",
        descripcion: "Latest published data for {nombre} ({nivel}): {indicadores}. Each series with its source and license.",
      },
      dato: { periodo: "latest data: {anyo}" },
    },
    og: {
      marca: "Histopos",
      lema: "Data by place and time",
      alt: "{nombre} on Histopos",
      limites: "Boundaries: {credito}",
      subtitulo: "{nivel} · {padre}",
      error: {
        generar: "Could not generate the image",
        sin_imagen: "There is no image for this page",
        ocupado: "Generating other images; try again",
      },
    },
    h: {
      datos: "Key data",
      jerarquia: "Where it is",
      hijos: "Divisions",
      hermanos: "Territories at the same level",
      relaciones: "Relationships",
      codigos: "Codes",
      fuentes: "Sources and licenses",
      interactiva: "Explore the data",
    },
    enlace: {
      mapa: "View {nombre} on the map",
      todas: "View all divisions of {nombre}",
    },
    dato: { periodo: "latest data: {anyo}" },
    fuentes: { intro: "The data on this page comes from:" },
    licencia: {
      por_confirmar: "license to be confirmed",
      sin_clasificar: "unclassified license",
      prevalece: "Translated for reference only: the original text of each license prevails.",
      original: "Original text, which prevails: {licencia}",
    },
    sin_datos: "This entity has no publishable data series yet.",
    cabecera: { volver: "Map" },
  },
};
