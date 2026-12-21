/** Textos en español: la portada pública `/inicio` (`components/portada/`). Ver `lib/i18n/es/index.ts`. */
export const portada = {
  portada: {
    meta: {
      titulo: "Histopos — datos por lugar y por tiempo",
      descripcion:
        "Cualquier dato, en cualquier lugar, en cualquier año: {indicadores} indicadores y {elecciones} elecciones sobre un mapa con línea temporal. Cada cifra, con su fuente y licencia.",
    },
    salto: "Saltar al contenido",
    cabecera: {
      titulo: "Inicio",
      github: "Código en GitHub",
    },
    hero: {
      titulo: "Cualquier dato, en cualquier lugar, en cualquier año",
      subtitulo:
        "Histopos pone sobre un mismo mapa indicadores económicos, demográficos y electorales, y los mueve en el tiempo: de {desde} a {hasta}, con cada cifra atada a su fuente y a su licencia.",
      abrirMapa: "Abrir el mapa",
      explorar: "Explorar las fichas",
      nota: "Gratis, sin cuenta y en el navegador.",
    },
    cifras: {
      titulo: "Lo que hay dentro hoy",
      indicadores: "indicadores",
      series: "series de datos",
      observaciones: "observaciones",
      municipios: "municipios de España",
      secciones: "secciones censales",
      paises: "países",
      regiones: "regiones del mundo",
      fuentes: "fuentes catalogadas",
      elecciones: "elecciones generales ({desde}-{hasta})",
      recuento: "Recuento del {fecha}. Las cifras crecen con cada carga.",
    },
    como: {
      titulo: "Cómo funciona",
      intro:
        "Todo lo que hay en Histopos es una observación: un indicador, en una ubicación, en un periodo, según una serie. Lo demás se deriva de ahí.",
      formula: "observación = indicador × ubicación × periodo × serie (fuente + licencia)",
      ubicacion: {
        titulo: "Ubicación",
        texto:
          "Una jerarquía por dato: país, comunidad, provincia, municipio y sección censal en España; país y región en el resto del mundo. Cada lugar tiene su ficha pública y una dirección estable.",
      },
      tiempo: {
        titulo: "Tiempo",
        texto:
          "Un solo eje para todo: series anuales, elecciones y lindes históricos. Mover el año cambia el dato y, cuando hace falta, el propio mapa.",
      },
      dato: {
        titulo: "Dato y fuente",
        texto:
          "Cada serie lleva fuente, licencia y edición. La procedencia de cualquier cifra está a un clic, y lo que una licencia no permite redistribuir no se sirve.",
      },
      escenarios: {
        titulo: "Escenarios",
        texto:
          "Grupos de territorios, consultas, métricas propias y simulación electoral con reparto D'Hondt, guardados por versiones y compartibles por URL.",
      },
      abierto: {
        titulo: "Código abierto",
        texto:
          "Histopos es software libre con licencia MIT: el modelo de datos, la ingesta y la interfaz están publicados y documentados.",
        enlace: "Ver el repositorio en GitHub",
      },
    },
    fuentes: {
      licencias: {
        datosAbiertos: "Datos abiertos · atribución",
        atribucion: "Atribución · uso no comercial",
        publico: "Uso público",
      },
      titulo: "Fuentes y licencias",
      intro:
        "Los datos proceden de organismos públicos y proyectos abiertos. Cada serie conserva su licencia y su atribución, y las fichas las enseñan junto a cada cifra.",
      ine: "indicadores económicos y demográficos de España",
      fmi: "World Economic Outlook, Fiscal Monitor y Global Debt Database",
      interior: "resultados electorales",
      ign: "límites administrativos de España",
      geoboundaries: "fronteras del mundo",
      ohm: "lindes históricos",
      openfreemap: "mapa base",
      licencia: "Licencia: {licencia}",
    },
    pie: {
      nav: "Enlaces de la portada",
      explorador: "Explorador de fichas",
      workbench: "Abrir el Workbench",
      github: "Código en GitHub",
      idiomas: "Idioma",
      es: "Español",
      en: "Inglés",
      licencia: "Código bajo licencia MIT. Los datos, cada uno con la suya.",
    },
  },
} as const;
