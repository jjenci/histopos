/** Las fuentes históricas de fronteras (Cliopatria, CShapes, Historical Basemaps): selector, leyenda, ficha y exportación. */
export const fronterasHist = {
  fronterasHist: {
    selector: {
      enlaceLicencia: "Licencia",
      enlaceOrigen: "Origen",
      enlaceCodigo: "Código",
      noComercial: "No comercial",
      compartirIgual: "Compartir igual",
      copyleft: "Con copyleft",
      instantaneas: "Por instantáneas",
      sinIndicadores: "No casa con indicadores",
      sinSubregiones: "Las subregiones unen países de hoy: no existen con una fuente histórica.",
    },
    segunda: {
      titulo: "Segunda opinión",
      ayuda: "Dibuja encima, en punteado y sin relleno, lo que dice otra fuente del mismo año",
      ninguna: "Ninguna",
    },
    leyenda: {
      instantanea: "{fuente}: instantánea de {anio}",
      sinIndicadores:
        "Esta capa no casa con los indicadores: sus unidades son las de la fuente, no países de hoy, y salen sin dato.",
      segundaPunteada: "Punteado: {fuente}",
      segundaSinLindes: "No tiene lindes de {anio}: no dice nada de esa fecha.",
    },
    aviso: {
      antesDePrimera:
        "{fuente} no tiene ninguna instantánea de {anio} o anterior: el mapa está vacío porque la fuente no dice nada de esa fecha, no porque no hubiera nada.",
      sinUnidades:
        "{fuente} no tiene lindes de {anio}: el mapa está vacío porque la fuente no dice nada de esa fecha, no porque no hubiera nada.",
      noDisponible: "Esta fuente de fronteras no está disponible aquí. Elige otra en «Fronteras».",
    },
    unidad: {
      titulo: "Unidad de la fuente",
      nombre: "Nombre",
      fuente: "Fuente",
      vigencia: "Vigencia",
      instantanea: "Instantánea",
      precision: "Precisión",
      certeza: "Certeza",
      tipo: "Tipo",
      tipoDataset: "Unidad de un dataset",
      licencia: "Licencia",
      procedencia: "Procedencia",
      sinEntidad:
        "Esta unidad no está identificada con ninguna entidad del catálogo: es tal como la define la fuente.",
      conEntidad: "Equivale a una entidad del catálogo.",
      verEntidad: "Ver la entidad",
    },
    valores: {
      certeza: {
        exact: "Exacta",
        approximate: "Aproximada",
        schematic: "Esquemática",
        unknown: "Desconocida",
      },
      relacion: {
        misma: "La misma unidad",
        parte_de: "Parte de",
        contiene: "Contiene",
        dependencia_de: "Dependencia de",
        solapa: "Se solapa",
      },
      metodo: {
        qid_verificado: "QID de Wikidata verificado",
        cruce_chronoatlas: "Cruce de ChronoAtlas",
        nombre_vigencia_iou: "Nombre, fechas y solape",
        revision_humana: "Revisión humana",
      },
      confianza: {
        probable: "Probable",
        possible: "Posible",
      },
    },
    entidad: {
      titulo: "Qué dice cada fuente",
      cargando: "Cargando lo que dice cada fuente…",
      fallo: "No se ha podido cargar lo que dice cada fuente.",
      pidaAnio: "Filtra por un solo año para ver qué dice cada fuente de esta entidad en esa fecha.",
      nombre: "Nombre",
      vigencia: "Vigencia",
      precision: "Precisión",
      certeza: "Certeza",
      relacion: "Relación",
      metodo: "Método",
      solape: "Solape (IoU)",
      confianza: "Confianza",
      evidencia: "Evidencia",
      licencia: "Licencia",
      origen: "Origen",
      procedencia: "Procedencia",
    },
    inspector: {
      ausenteEnFuente: "{fuente} no tiene esta ubicación en {anio}.",
    },
    gestor: {
      sinIndicadores:
        "Esta cartografía no casa con los indicadores: sus unidades son las de la fuente, no países de hoy, así que el mapa las deja sin dato. Para pintar un indicador, usa unas fronteras actuales u OpenHistoricalMap.",
    },
    exportar: {
      segunda: "Segunda opinión (contornos punteados): {fuente}",
      licencia: "Licencia de {fuente}: {licencia}",
      licenciaConEnlace: "Licencia de {fuente}: {licencia} ({url})",
      origen: "Origen de {fuente}: {url}",
      instantanea: "{fuente}: instantánea de {anio}",
      avisoNcSa:
        "{fuente}: {licencia}, solo uso no comercial. Lo exportado de este mapa hereda esa licencia: {url}",
      avisoSa: "{fuente}: {licencia}. Lo exportado de este mapa hereda esa licencia: {url}",
      avisoCopyleft:
        "{fuente}: {licencia}. Lo derivado debe ir bajo la misma licencia, con enlace al origen ({origen}) y al código ({codigo}).",
    },
  },
} as const;
