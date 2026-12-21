/** Textos en español: shell. Ver `lib/i18n/es/index.ts`. */
export const shell = {
  // La última red de seguridad y el 404 de cada árbol (`components/ErrorApp.tsx`, `NoEncontrada.tsx`).
  errorApp: {
    titulo: "Histopos no ha podido arrancar",
    // En producción no se enseña el mensaje interno del fallo: esto, o la referencia para buscarlo en el log.
    cuerpo: "No se ha podido mostrar esta página. Prueba a recargar; si sigue pasando, vuelve al mapa.",
    referencia: "No se ha podido mostrar esta página. Referencia del fallo: {digest}.",
    reintentar: "Reintentar",
    empezarDeCero: "Empezar de cero",
    noEncontrada: "Esta página no existe",
    noEncontradaDetalle: "Puede que el enlace esté mal o que la página se haya movido.",
    irAlInicio: "Ir al mapa",
  },
  // Navegación global (§3.3): el menú de la marca, común a las cuatro apps.
  appNav: {
    marca: "Histopos",
    conSesion: "Con sesión",
    apps: {
      inicio: { titulo: "Inicio", detalle: "Qué es Histopos" },
      workbench: { titulo: "Workbench", detalle: "Analizar en el mapa" },
      explorador: { titulo: "Explorador", detalle: "Fichas públicas" },
      ingesta: { titulo: "Ingesta", detalle: "Fuentes y procesos" },
      admin: { titulo: "Administración", detalle: "Catálogo y entidades" },
    },
    atajo: "Atajo: {teclas}",
    requiereAcceso: "Requiere acceso",
    acceder: "Acceder",
    accederA: "Acceder a {app}",
    tema: "Tema",
    temaOscuro: "Oscuro",
    temaClaro: "Claro",
    // Escrito en el otro idioma a propósito: es para quien no entiende este.
    otroIdioma: "English",
  },
  // Cabeceras de cada app (`CabeceraApp`): título y subnavegación.
  // El Explorador (§6.9), mobile-first (§8, regla 5): filtros plegables y un índice de facetas.
  explorador: {
    filtros: {
      plegados: "Filtros",
      plegadosN: "Filtros ({n})",
      mostrar: "Mostrar los filtros",
      ocultar: "Ocultar los filtros",
      buscar: "Buscar",
      buscarPlaceholder: "nombre o código",
      desde: "Desde (año)",
      hasta: "Hasta (año)",
      clase: "Clase",
      clases: {
        todas: "Todas las clases",
        territorio: "Territorios",
        asentamiento: "Asentamientos",
        agrupacion: "Agrupaciones",
      },
      fuente: "Fuente",
      fuentePlaceholder: "natural_earth, imf_…",
      indicador: "Indicador",
      indicadorPlaceholder: "pib, poblacion…",
      relacion: "Relación",
      relacionTodas: "Todas",
      relacionPlaceholder: "contiene…",
      limpiar: "Limpiar",
      limpiarTitulo: "Quitar todos los filtros",
    },
    ficha: {
      noCargada: "No se pudo cargar",
      urnInvalido: "Ese urn no es de ningún agente",
      segun: "según {fuente}",
      divisionNivel: "División de nivel {profundidad}",
      vigencia: "vigencia {rango}",
      verEnMapa: "Ver en el mapa →",
      verEnMapaHistorico: "Abrir el mapa histórico de {anio} en {fuente}",
      verEnMapaTitulo: "Abrir el mapa en {nivel} {codigo}",
      abrir: "abrir",
      abrirTitulo: "Abrir en su propia página, enlazable",
      comoRol: "como {rol}",
      codigos: "Códigos",
      indice: "Facetas de la ficha",
    },
  },
  cabecera: {
    workbench: {
      titulo: "Histopos · Workbench",
      version: "v{version}",
      guardarVersion: "Guardar el análisis actual como v{version}",
      // En móvil el chip del escenario no cabe en la fila: guardar va al ⋯ y dice cuál.
      guardarVersionDe: "Guardar «{nombre}» como v{version}",
      sinEscenario: "sin escenario",
      abrirEscenarios: "Abrir la sección Escenarios del sidebar",
      // El menú ⋯ (§5.3): lo que no es la pregunta sale de la fila para dejar sitio a las fichas.
      mas: "Más opciones",
      ayuda: "Ayuda / cómo empezar",
      resetear: "Resetear todo…",
      github: "Código en GitHub",
      resetearTitulo: "¿Resetear todo?",
      resetearMensaje:
        "El workbench vuelve a su estado inicial: dato, vista, paneles, inspector, grupos, " +
        "fusiones, clasificaciones y escenarios sin guardar. Los escenarios guardados en la " +
        "base de datos y el tema no se tocan.",
      resetearConfirmar: "Resetear",
    },
    explorador: { titulo: "Explorador de agentes", tipos: "Tipos de agente" },
    ingesta: {
      titulo: "Ingesta",
      secciones: "Secciones de Ingesta",
      procesos: "Procesos",
      revision: "Revisión",
      datos: "Datos",
      modelo: "Modelo",
    },
    admin: {
      titulo: "Administración",
      secciones: "Secciones de Administración",
      partidos: "Partidos",
      bloques: "Bloques",
      grupos: "Grupos",
      indicadores: "Indicadores",
      territorios: "Territorios",
      huecosOhm: "Huecos de OHM",
    },
    territorios: {
      pestanas: "Vistas de Territorios",
      entidades: "Entidades",
      fronteras: "Fronteras",
      sinMigracion:
        "La base de datos no tiene la migración 132 (gestión de territorios): se puede consultar, pero no guardar cambios.",
    },
  },
} as const;
