/** Textos en español: `lib/query`, `lib/store`, `lib/vista`, `lib/export`, `lib/map`, `lib/clasificacion`. */
export const datos = {
  datos: {
    comun: {
      total: "Total",
    },
    http: {
      estado: "HTTP {status}",
      estadoEn: "HTTP {status} en {url}",
      sinSesion: "Sin sesión: entra en /acceso para guardar",
    },
    // Nombres por defecto de lo que se guarda. Se guardan siempre en español y se traducen al
    // pintarlos: `lib/store/rotulos.ts` reconoce estas plantillas, así que cambiarlas deja de
    // reconocer lo ya guardado.
    rotulos: {
      real: "Real",
      simulacion: "Simulación",
      simulacionN: "Simulación {n}",
      globalN: "Global {n}",
      derivadaDe: "Derivada de {base}",
      copia: "{nombre} (copia)",
      grupoN: "Grupo {n}",
      fusion: "Fusión",
      fusionN: "Fusión {n}",
      unidadN: "Unidad {n}",
      clasificacion: "Clasificación",
      miClasificacion: "Mi clasificación",
      misClases: "Mis clases",
      claseN: "Clase {n}",
      nuevaConsulta: "Nueva consulta",
    },
    clasificacion: {
      pactometro: "Pactómetro",
      aFavor: "A favor",
      enContra: "En contra",
      abstencion: "Abstención",
      espectro: "Espectro (sistema)",
      izquierda: "Izquierda",
      centro: "Centro",
      derecha: "Derecha",
    },
    grupos: {
      yaCuentaDentro: "ya cuenta dentro de {nombre}",
    },
    comparacion: {
      ganador: "Ganador",
      sinDato: "Sin dato",
      ultimoPeriodo: "último periodo",
      fuentePrincipal: "fuente principal",
      aqui: "aquí",
    },
    combinacion: {
      esperandoPeriodo: "esperando el periodo de la fuente principal",
    },
    edicion: {
      mundoSoloLectura: "el dato mundial es de solo lectura",
      esCalculo: "es un cálculo: edita sus operandos",
      sinRelacion: "esta métrica no participa en ninguna relación",
    },
    ejeTiempo: {
      calculo: "Cálculo (años con todos los operandos)",
    },
    fuentes: {
      enLugarDe: "{sustituta} (en lugar de {nombre})",
    },
    tiempo: {
      municipio: "{nombre} (municipio)",
    },
    exportar: {
      codigo: "codigo",
      nombre: "nombre",
      ambito: "ambito",
      delta: "delta",
      fuente: "fuente",
    },
    mapa: {
      atribucionRelieve: "Relieve: AWS Terrain Tiles (SRTM, GMTED, ETOPO1…)",
    },
    vista: {
      enlaceRoto: "Este enlace apunta a una vista guardada que ya no existe.",
      vistaBorrada: "Esta vista ya no existe.",
      escenarioAnterior: "Este enlace es de un escenario de una versión anterior de la aplicación, que ya no se lee.",
      vistaAnterior: "Esta vista se guardó con una versión anterior de la aplicación y ya no se lee.",
      motivos: {
        calculo: "el dato es un cálculo: compártelo como escenario",
        ganadorBloque: "el dato es un ganador de bloque, que lleva los grupos y sus colores dentro",
        consulta: "la codificación es una consulta guardada",
        grupos: "hay grupos de ubicaciones",
        fusiones: "hay ubicaciones fusionadas",
        reasignaciones: "hay ubicaciones reasignadas en el escenario",
        simulacion: "hay una simulación activa",
        comparacion: "la comparación es contra una simulación",
      },
    },
    reasignacion: {
      motivo: {
        nivelPadre: "Esa unidad no es del nivel superior que le corresponde a esta ubicación.",
        mismoPadre: "Ya pertenece a esa unidad: no cambiaría nada.",
        ciclo: "Esa unidad depende de la que quieres mover: no puede ser su unidad superior.",
        destinoDesconocido: "La unidad elegida ya no existe en este escenario.",
        fechas: "El tramo de años no es válido.",
        rama: "Esa unidad virtual ya contiene unidades de otro nivel.",
      },
      motivoVirtual: {
        nivelPadre: "Esa unidad no es del nivel superior que le corresponde a esta unidad virtual.",
        rama: "Esa unidad es de otra rama de la jerarquía: no puede contener a esta unidad virtual.",
      },
      noMoverVirtual: "No se pudo mover la unidad virtual.",
      maximoReasignaciones: "Máximo {max} reasignaciones: deshaz alguna para crear otra.",
      noCrear: "No se pudo crear la reasignación.",
      unidadSuperior: "unidad superior",
      laQueElijas: "la que elijas",
      cifrasOrigenDestino: "Las cifras de {origen} y de {destino} se recomponen con la nueva pertenencia.",
      cifrasDestino: "Las cifras de {destino} se recomponen con la nueva pertenencia.",
      cargandoOpciones: "Cargando las opciones de {nivel}…",
      sinDestinos: "No hay destinos de {nivel} con esta cartografía.",
      titulo: "¿De qué {nivel} depende {nombre} en este escenario?",
      ayuda: "Solo en este escenario: no cambia la base de datos. {cifras}",
      soloDesdeAnio: "Solo desde el año actual ({anio})",
      mover: "Mover",
      destino: "Destino",
    },
    nuevaVirtual: {
      motivo: {
        sinHijos: "Selecciona antes alguna ubicación (Ctrl + clic derecho en el mapa).",
        niveles: "Las ubicaciones seleccionadas son de niveles distintos: una unidad virtual se hace de un solo nivel.",
        sinNivelSuperior: "Ya es el nivel más alto del mapa: no hay unidad superior que crear.",
        reasignada: "Alguna ya está reasignada en este escenario: deshaz esa reasignación antes.",
        sinPadre: "No se sabe a qué unidad superior pertenece alguna de ellas.",
        padresDistintos: "Cuelgan de unidades superiores distintas: la unidad nueva solo puede colgar de una.",
        topeVirtuales: "Máximo {max} unidades virtuales: borra alguna para crear otra.",
      },
      enumeracionDos: "{a} y {b}",
      enumeracionVarios: "{lista} y {ultimo}",
      noSePuedeIndependizar: "No se puede independizar {nombre}",
      noSePuedeCrear: "No se puede crear la unidad",
      noSePudoIndependizar: "No se pudo independizar {nombre}",
      noSePudoCrear: "No se pudo crear la unidad",
      entendido: "Entendido",
      unidad: "unidad",
      ubicacion: "ubicación",
      ayudaUno:
        "Se crea una unidad superior ({nivel}) solo con {nombre} ({hijo}). Solo en este escenario: no cambia la base de datos. Las cifras de las dos se recomponen.",
      ayudaUnoConOrigen:
        "Se crea una unidad superior ({nivel}) solo con {nombre} ({hijo}), que sale de {origen}. Solo en este escenario: no cambia la base de datos. Las cifras de las dos se recomponen.",
      ayudaVarios:
        "Se crea una unidad superior ({nivel}) con {nombres}, que salen de la que tienen ahora. Solo en este escenario: no cambia la base de datos. Las cifras se recomponen con la nueva pertenencia.",
      tituloIndependizar: "Independizar {nombre}",
      tituloCrear: "Crear {nivel} con {n} ubicaciones",
      nombre: "Nombre",
      independizar: "Independizar",
      crear: "Crear",
    },
    plantillas: {
      dato: {
        porEncima: {
          label: "{dato} por encima de un umbral",
          descripcion: "Territorios donde el dato activo supera el valor que fijes en la condición.",
          rotulo: "{dato} ≥ umbral",
        },
        porDebajo: {
          label: "{dato} por debajo de un umbral",
          descripcion: "Territorios donde el dato activo no llega al valor que fijes en la condición.",
          rotulo: "{dato} < umbral",
        },
        gradiente: {
          label: "{dato} (gradiente)",
          descripcion: "Todos los territorios coloreados por intensidad del dato activo.",
          rotulo: "Gradiente {dato}",
        },
      },
    },
  },
} as const;
