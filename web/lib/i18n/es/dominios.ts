/** Textos en español: los dominios registrados (`lib/dominios`). Ver `lib/i18n/es/index.ts`. */
export const dominios = {
  dominios: {
    electoral: {
      nombre: "Elecciones",
      // Lo que vale el resultado electoral en una ubicación: la cabecera de su columna al exportar.
      valorResultado: "ganador",
      // El nivel de las circunscripciones de una elección, que aporta su cartografía (fase 3, C13).
      cartografia: {
        circunscripcion: "Circunscripción",
        circunscripciones: "Circunscripciones",
      },
      // Por qué una cifra electoral no se edita en un agregado (`bloqueoEdicion`).
      edicionAgregado: "los campos electorales de un agregado se editan desde «Editar»",
      // La procedencia de lo que mueve un swing o un trasvase (`rotuloDeOrigen`).
      rotuloTransformado: "Swing",
      // Las plantillas de consulta del dominio (`lib/dominios/electoral/plantillas.ts`). Las siglas
      // (`{sigla}`, `{coalicion}`: las de una coalición unidas por «+») y la elección de referencia
      // (`{anio}`, `{fecha}`) son los valores por defecto de la jurisdicción (BD, 183).
      plantillas: {
        // Cómo se dice la fecha de la elección de referencia delante del año (opciones de
        // `Intl.DateTimeFormat`, «opción:valor» separadas por espacios): «10N» de «10N 2019».
        formatoFechaReferencia: "day:numeric month:narrow",
        ganadas: {
          label: "Ganadas por un partido",
          descripcion: "Territorios cuyo ganador sea la sigla indicada.",
          rotulo: "Ganadas por {sigla}",
        },
        noGanadas: {
          label: "NO ganadas por un partido",
          descripcion: "Territorios donde la sigla indicada NO ganó.",
          rotulo: "No ganadas por {sigla}",
        },
        participacionBaja: {
          label: "Participación baja (< 60 %)",
          descripcion: "Territorios con participación inferior al 60 %.",
          rotulo: "Participación < 60 %",
        },
        mayoria: {
          label: "Mayoría absoluta de un partido (> 50 %)",
          descripcion: "Más del 50 % de los votos válidos para una sigla.",
          rotulo: "Mayoría de {sigla}",
        },
        bloqueDerecha: {
          label: "Bloque derecha {coalicion} (> 50 %)",
          descripcion: "Territorios donde {coalicion} suman más del 50 % de los votos.",
          rotulo: "{coalicion} > 50 %",
        },
        bloqueProgresista: {
          label: "Bloque progresista {coalicion} (> 50 %)",
          descripcion: "Territorios donde {coalicion} suman más del 50 % de los votos.",
          rotulo: "{coalicion} > 50 %",
        },
        masEscanos: {
          label: "Más de N escaños (circunscripción)",
          descripcion: "Circunscripciones con más de N escaños a repartir.",
          rotulo: "Más de {n} escaños",
        },
        censo: {
          label: "Censo (gradiente)",
          descripcion: "Todos los territorios coloreados por intensidad del censo electoral.",
          rotulo: "Gradiente censo",
        },
        participacion: {
          label: "Participación (gradiente)",
          descripcion: "Todos los territorios coloreados por tasa de participación.",
          rotulo: "Gradiente participación",
        },
        vuelco: {
          label: "Vuelco de ganador vs {anio}",
          descripcion: "Territorios donde el ganador cambió respecto a las generales del {fecha}.",
          rotulo: "Vuelco vs {anio}",
        },
        sube: {
          label: "Un partido sube vs {anio} (> 5 pp)",
          descripcion: "Territorios donde la sigla indicada ganó más de 5 puntos respecto al {fecha}.",
          rotulo: "{sigla} sube vs {anio}",
        },
        deltaParticipacion: {
          label: "Δ participación vs {anio} (gradiente)",
          descripcion: "Cambio de participación respecto al {fecha}, coloreado por intensidad.",
          rotulo: "Δ participación vs {anio}",
        },
      },
    },
    historico: { nombre: "Histórico" },
    // `EtiquetaBeta` (components/ui): junto a lo que aporta un dominio en beta.
    etiquetaBeta: {
      texto: "beta",
      ayuda: "En pruebas: puede cambiar o tener errores.",
      // Lo que oye el lector de pantalla tras «beta».
      lector: "(en pruebas)",
    },
  },
} as const;
