/** Textos en español: beta, pie común, páginas legales y cabecera de licencia de los exports. Ver `lib/i18n/es/index.ts`. */
export const legal = {
  // Beta (`DATAMAPS_BETA=1`): chip junto a la marca y aviso de la primera visita.
  beta: {
    chip: "beta",
    chipTitulo: "Versión beta: los datos y las funciones pueden cambiar sin aviso",
    aviso: "Versión beta: los datos y las funciones pueden cambiar sin aviso.",
    avisoConContacto: "Versión beta: los datos y las funciones pueden cambiar sin aviso. Si ves algo raro, escribe a {contacto}.",
  },
  // El pie común (`components/shell/PieApp.tsx`), el menú de la marca y la barra inferior.
  pie: {
    copyright: "© {anio} {titular}",
    legal: "Legal",
  },
  // Las páginas legales (`components/legal/*`). Su texto es contenido en español, no interfaz:
  // aquí solo van los títulos, las descripciones de los metadatos y el aviso de la versión `/en`.
  legal: {
    seccion: "Legal",
    soloEspanol: "Este texto legal solo está disponible en español.",
    avisoLegal: { titulo: "Aviso legal", descripcion: "Quién edita el sitio, de dónde salen los datos y qué no garantizamos." },
    privacidad: { titulo: "Privacidad", descripcion: "Qué se guarda de tu visita (casi nada), sin cuentas ni analítica." },
    condicionesApi: { titulo: "Condiciones de la API", descripcion: "Cómo usar la API de lectura y qué licencias llevan los datos." },
    licenciaExports: { titulo: "Licencia de las exportaciones", descripcion: "Qué licencia lleva un CSV, GeoJSON o PNG exportado." },
    licencias: { titulo: "Licencias y créditos", descripcion: "Las fuentes de los datos, sus licencias y cómo se acreditan." },
    // La cabecera de licencia de un fichero exportado (`lib/core/exportLicencia.ts`).
    export: {
      titulo: "{producto} · exportado el {fecha} · vista: {vista}",
      fuentes: "Fuentes y licencias:",
      tratamiento: "Datos tratados por {producto}: {tratamiento}",
      entrega: "Este fichero se entrega bajo: {licencia}",
      mas: "Más información: {url}",
      resultante: {
        sinClasificar: "la de cada fuente citada (sin clasificar)",
        copyleft: "compartir igual ({licencia}): lo que hagas con esto lleva la misma licencia",
        atribucion: "atribución a cada fuente citada",
        noComercial: "sin uso comercial",
        sinDerivadas: "sin obras derivadas",
        porConfirmar: "licencia por confirmar: comprueba la de cada fuente",
      },
    },
  },
} as const;
