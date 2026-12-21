import type { portada as Es } from "../es/portada";
import type { DeepString } from "../tipos";

export const portada: DeepString<typeof Es> = {
  portada: {
    meta: {
      titulo: "Histopos — data by place and by time",
      descripcion:
        "Any data, anywhere, in any year: {indicadores} indicators and {elecciones} elections on a map with a timeline. Every figure, with its source and license.",
    },
    salto: "Skip to content",
    cabecera: {
      titulo: "Home",
      github: "Code on GitHub",
    },
    hero: {
      titulo: "Any data, anywhere, in any year",
      subtitulo:
        "Histopos puts economic, demographic and electoral indicators on one map and moves them through time, from {desde} to {hasta}, with every figure tied to its source and its license.",
      abrirMapa: "Open the map",
      explorar: "Browse the pages",
      nota: "Free, no account, in the browser.",
    },
    cifras: {
      titulo: "What is inside today",
      indicadores: "indicators",
      series: "data series",
      observaciones: "observations",
      municipios: "municipalities of Spain",
      secciones: "census tracts",
      paises: "countries",
      regiones: "regions of the world",
      fuentes: "catalogued sources",
      elecciones: "general elections ({desde}-{hasta})",
      recuento: "Counted on {fecha}. The figures grow with every load.",
    },
    como: {
      titulo: "How it works",
      intro:
        "Everything in Histopos is an observation: an indicator, at a location, in a period, according to a series. Everything else follows from that.",
      formula: "observation = indicator × location × period × series (source + license)",
      ubicacion: {
        titulo: "Location",
        texto:
          "One hierarchy per dataset: country, region, province, municipality and census tract in Spain; country and region elsewhere. Every place has a public page and a stable address.",
      },
      tiempo: {
        titulo: "Time",
        texto:
          "A single axis for everything: yearly series, elections and historical borders. Moving the year changes the data and, when needed, the map itself.",
      },
      dato: {
        titulo: "Data and source",
        texto:
          "Every series carries its source, license and edition. The provenance of any figure is one click away, and whatever a license does not allow to redistribute is not served.",
      },
      escenarios: {
        titulo: "Scenarios",
        texto:
          "Groups of territories, queries, custom metrics and election simulation with D'Hondt seat allocation, saved as versions and shareable by URL.",
      },
      abierto: {
        titulo: "Open source",
        texto:
          "Histopos is free software under the MIT license: the data model, the ingestion and the interface are published and documented.",
        enlace: "See the repository on GitHub",
      },
    },
    fuentes: {
      licencias: {
        datosAbiertos: "Open data · attribution",
        atribucion: "Attribution · non-commercial use",
        publico: "Public use",
      },
      titulo: "Sources and licenses",
      intro:
        "The data comes from public bodies and open projects. Every series keeps its license and its attribution, and the pages show them next to every figure.",
      ine: "economic and demographic indicators of Spain",
      fmi: "World Economic Outlook, Fiscal Monitor and Global Debt Database",
      interior: "election results",
      ign: "administrative boundaries of Spain",
      geoboundaries: "boundaries of the world",
      ohm: "historical borders",
      openfreemap: "base map",
      licencia: "License: {licencia}",
    },
    pie: {
      nav: "Home page links",
      explorador: "Page explorer",
      workbench: "Open the Workbench",
      github: "Code on GitHub",
      idiomas: "Language",
      es: "Spanish",
      en: "English",
      licencia: "Code under the MIT license. Data under its own.",
    },
  },
};
