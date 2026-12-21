/** Textos en español: fichas en servidor, metadatos y tarjeta OpenGraph (`lib/seo/*`). */
export const seo = {
  seo: {
    sitio: "Histopos",
    // La descripción de la página en los layouts raíz (`app/(es)/layout.tsx`, `app/(en)/en/layout.tsx`).
    pagina: {
      descripcion: "Visualización, exploración y análisis de datos sobre el mapa — con simulación electoral.",
    },
    titulo: { sufijo: "datos y mapa" },
    descripcion: {
      base: "{nombre}, {nivel}{de_padre}.",
      de_padre: " de {padre}",
      dato: "{indicador}: {valor} ({anyo}).",
      fuente: "Fuente: {fuente}.",
      generica: "Ficha de {nombre} en Histopos: códigos, divisiones, relaciones y series de datos con su fuente y licencia.",
    },
    nivel: { pais: "país", defecto: "territorio" },
    breadcrumb: { inicio: "Inicio" },
    jsonld: {
      dataset: {
        nombre: "Datos destacados de {nombre}",
        descripcion:
          "Últimos datos publicados de {nombre} ({nivel}): {indicadores}. Cada serie con su fuente y su licencia.",
      },
      dato: { periodo: "último dato: {anyo}" },
    },
    og: {
      marca: "Histopos",
      lema: "Datos por lugar y por tiempo",
      alt: "Ficha de {nombre} en Histopos",
      limites: "Límites: {credito}",
      subtitulo: "{nivel} · {padre}",
      error: {
        generar: "No se pudo generar la imagen",
        sin_imagen: "No hay imagen para esta ficha",
        ocupado: "Generando otras imágenes; vuelve a intentarlo",
      },
    },
    h: {
      datos: "Datos destacados",
      jerarquia: "Dónde está",
      hijos: "Divisiones",
      hermanos: "Territorios del mismo nivel",
      relaciones: "Relaciones",
      codigos: "Códigos",
      fuentes: "Fuentes y licencias",
      interactiva: "Explorar los datos",
    },
    enlace: {
      mapa: "Ver {nombre} en el mapa",
      todas: "Ver todas las divisiones de {nombre}",
    },
    dato: { periodo: "último dato: {anyo}" },
    fuentes: { intro: "Los datos de esta ficha proceden de:" },
    licencia: {
      por_confirmar: "licencia por confirmar",
      sin_clasificar: "licencia sin clasificar",
      // Solo se pintan cuando la licencia sale traducida, así que en español no se ven.
      prevalece: "Traducción orientativa: prevalece el texto original de cada licencia.",
      original: "Texto original, que prevalece: {licencia}",
    },
    sin_datos: "Esta entidad todavía no tiene series de datos publicables.",
    cabecera: { volver: "Mapa" },
  },
} as const;
