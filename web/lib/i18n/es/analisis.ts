/** Textos en español: analisis. Ver `lib/i18n/es/index.ts`. */
export const analisis = {
  // Gráficos (`components/charts/*`, §5.2 y §9.2): el resumen de la `figcaption`, los puntos
  // que se recorren con el teclado y los rótulos.
  graficos: {
    resumen: {
      sinDatos: "Sin datos.",
      cabecera_one: "Una serie, de {desde} a {hasta}.",
      cabecera_other: "{count} series, de {desde} a {hasta}.",
      serie: "{serie}: {inicio} en {xInicio} y {fin} en {xFin}; máximo {max} en {xMax}, mínimo {min} en {xMin}.",
      seriePunto: "{serie}: {valor} en {x}.",
      serieVacia: "{serie}: sin datos.",
      dispersion_one: "Un punto de {ejeX} frente a {ejeY}.",
      dispersion_other: "{count} puntos de {ejeX} frente a {ejeY}.",
      correlacion: "Correlación r = {r} ({fuerza}).",
    },
    puntos: "Puntos del gráfico",
    punto: "{serie}, {x}: {valor}",
    puntoDispersion: "{nombre}: {ejeX} {x}, {ejeY} {y}",
    teclado:
      "Flechas izquierda y derecha: punto anterior y siguiente de la serie. Arriba y abajo: la serie anterior o la siguiente. Inicio y Fin: primer y último punto.",
    tecladoDispersion:
      "Flechas izquierda y derecha: punto anterior y siguiente en el eje X. Arriba y abajo: el siguiente más alto o más bajo. Inicio y Fin: los extremos del eje X.",
    tecladoIntro: "Intro: seleccionarlo.",
    clicIr: "clic: ir a ese periodo",
    sinPares: "Sin pares válidos para estas métricas.",
    gano: "· ganó {etiqueta}",
  },
  // El hemiciclo (`lib/dominios/electoral/ui/Hemiciclo.tsx`, §5.2 y §9.2).
  hemiciclo: {
    resumen_one: "{count} escaño: {desglose}, mayoría {mayoria}",
    resumen_other: "{count} escaños: {desglose}, mayoría {mayoria}",
    resumenParcial_one: "{count} escaño, {asignados} asignados: {desglose}, mayoría {mayoria}",
    resumenParcial_other: "{count} escaños, {asignados} asignados: {desglose}, mayoría {mayoria}",
    vacio: "Hemiciclo sin escaños",
    sinEscanos: "sin escaños",
    mayoria: "Mayoría {mayoria}",
    sector_one: "{sigla}: {count} escaño",
    sector_other: "{sigla}: {count} escaños",
    tabla: "Escaños por partido",
    partido: "Partido",
    escanos: "Escaños",
    asignados: "Asignados",
    mayoriaAbsoluta: "Mayoría absoluta",
  },
  // Procedencia de una cifra (D8, §5.1): el `BadgeProcedencia`, las marcas de las celdas
  // y la ficha que abre (`components/procedencia/*`).
  procedencia: {
    badge: {
      nombre: "Procedencia de {etiqueta}",
      titulo: "¿De dónde sale este dato?",
    },
    marca: {
      deFuente: "de {fuente}",
      valorDe: "Valor de {fuente}",
      derivado: "valor {rotulo}",
      agregado: "Agregado de sus miembros",
    },
    lista: {
      reconstruidos: "{n} de {total} reconstruidos",
      reconstruidosDetalle:
        "Esas ubicaciones no publican el dato a este nivel: su valor se ha agregado desde sus ubicaciones inferiores.",
      repartidos: "{n} de {total} repartidos",
      repartidosDetalle:
        "El dato se publica por país actual: su valor se ha repartido a las fronteras de la época.",
    },
    // La ayuda de «Completar» en el Gestor de datos. El mapa ya no raya lo reconstruido
    // (se retiró a petición del usuario): lo marca el «≈» de la ficha, el Inspector y la Tabla.
    autocompletarAyuda:
      "Si una ubicación no publica el dato a este nivel, se agrega desde sus ubicaciones inferiores y se marca como reconstruido (≈ en la ficha, el Inspector y la Tabla)",
    ficha: {
      cargando: "Cargando la fuente…",
      escenario: "Escenario «{nombre}» v{version}",
      simulacion: "Simulación «{nombre}»",
      derivaDe: " · deriva de «{nombre}»",
      deDondeSale: "De dónde sale {campo}",
      tituloDato: "¿De dónde sale este dato?",
      tituloDatos: "¿De dónde salen estos datos?",
      tituloResultados: "¿De dónde salen estos resultados?",
      sinFuenteNivel: "No hay fuente registrada para este dato en el nivel actual.",
      periodo: "Periodo {periodo}",
      nSeries: "{count} series (una por ubicación)",
      serieEnInspector: "La serie exacta de una ubicación está en su ficha del Inspector.",
      fuenteDe: "Fuente de {etiqueta}",
      fuenteElectoral: "Fuente de los resultados electorales",
      resultadosElectorales: "Resultados electorales",
      eleccionSinFuente: "Esta elección no tiene fuente registrada en la base de datos.",
      electoralSinCaptura:
        "Los resultados electorales no pasan por el raw lake, así que no llevan fecha de captura: la trazabilidad llega hasta el dataset, no hasta la descarga concreta.",
    },
  },
  // Inspector (§6.4): la franja de la cifra principal y el chip del grupo fijado
  // (`components/panels/inspector/FranjaCifra.tsx`, `InspectorPanel`).
  inspector: {
    franja: {
      nombre: "Cifra principal: {rotulo}",
      delta: "{cifra} vs {referencia}",
      deltaIgual: "sin cambio vs {referencia}",
      deltaTitulo: "Variación respecto a {referencia}",
      rango: "Rango {posicion}.º de {total}",
      rangoTitulo: "Puesto, de mayor a menor, entre las {total} ubicaciones del mapa con dato",
      pasoRampa: "Paso {paso} de {pasos} de la escala del mapa",
      cargando: "Cargando la cifra…",
      bloqueado: "Sin dato por licencia",
      motivoLicencia:
        "La serie de origen no permite obras derivadas (agregar, fusionar o despejar), así que la cifra no se compone.",
      motivoLicenciaDe:
        "La serie de origen ({fuente}) no permite obras derivadas (agregar, fusionar o despejar), así que la cifra no se compone.",
      sinDato: "Sin dato",
      sinDatoEn: "Sin dato en {periodo}",
      grupo_one: "≈ {count} ubicación",
      grupo_other: "≈ {count} ubicaciones",
      grupoRegla: "Agregado de sus ubicaciones: {regla}",
      otrasFuentes: "Otras fuentes",
    },
    grupo: {
      fijado: "Fijado",
      soltar: "× soltar",
      soltarTitulo: "Dejar de inspeccionar el grupo y volver a las ubicaciones del mapa",
    },
    // La cabecera (PR 32): bajo el nombre va la ruta («España › Comunidad autónoma»), y
    // el código oficial, con SU esquema (no siempre es INE), se copia desde un botón.
    cabecera: {
      entidadHistorica: "Entidad histórica",
      copiarCodigo: "Copiar el código {esquema}: {codigo}",
      codigoCopiado: "Copiado: {codigo}",
      esquema: {
        ine_ccaa: "INE de comunidad autónoma",
        ine_provincia: "INE de provincia",
        ine_municipio: "INE de municipio",
        ine_seccion: "INE de sección censal",
        iso_3166_1_alpha2: "ISO 3166-1 alfa-2",
        iso_3166_1_alpha3: "ISO 3166-1 alfa-3",
        un_m49: "M49 de la ONU",
      },
    },
  },
  // Qué expresiones publica la fuente elegida en el Gestor (`FuentesDato`, `lib/core/expresionesFuente.ts`).
  fuenteDato: {
    publica: "Publica",
    publicaGrupo: "Expresiones que publica {fuente}",
    noPublicaActiva: "«{fuente}» no publica esta expresión a nivel «{nivel}». Publica:",
    noPublicaNivel: "no se publica a nivel «{nivel}»",
    verExpresion: "Ver «{expresion}» de {fuente}",
    opcionSinExpresion: "no publica esta expresión",
    notaFaceta: "no la publica «{fuente}»",
    rango: "{desde}–{hasta}",
  },
  // La fuerza de una correlación, los créditos y la ficha de las fuentes (`components/procedencia/*`).
  analisis: {
    fuerza: {
      fuerte: "fuerte",
      moderada: "moderada",
      debil: "débil",
    },
    creditos: {
      titulo: "Fuentes de lo que estás viendo",
      geometrias: "Geometrías",
      datoActivo: "Dato activo",
      datoActivoPeriodo: "Dato activo · {periodo}",
      ayuda: "Fuentes y licencias de lo que estás viendo",
    },
    fichaFuente: {
      fuente: "Fuente",
      licencia: "Licencia",
      porConfirmar: "por confirmar",
      condiciones: "Condiciones",
      sinClasificar: "sin clasificar",
      noRedistribuible: "no redistribuible",
      noDerivable: "no derivable",
      sinUsoComercial: "sin uso comercial",
      sinRestricciones: "redistribuible · derivable · uso comercial",
      atribucion: "Atribución",
      obligatoria: "(obligatoria)",
      origen: "Origen",
      serie: "Serie",
      variante: "Variante",
      periodo: "Periodo",
      unidad: "Unidad",
      capturado: "Capturado",
      serieEn: "Serie en",
    },
    linaje: {
      sinFuente: "Este dato no tiene fuente registrada en la base de datos.",
      derivadoOrigen:
        "Ninguna fuente publica este dato: lo calcula la ingesta a partir de {operandos}, dos series de la misma captura.",
      derivadoFactor: "El resultado se convierte de unidad (× {factor}).",
      reconstruido: {
        promedioDe:
          "Esta ubicación no publica el dato a su propio nivel: se ha compuesto promediando (ponderado por {peso}) sus {niveles}.",
        promedioInferiores:
          "Esta ubicación no publica el dato a su propio nivel: se ha compuesto promediando (ponderado por {peso}) sus ubicaciones inferiores.",
        sumaDe: "Esta ubicación no publica el dato a su propio nivel: se ha compuesto sumando sus {niveles}.",
        sumaInferiores:
          "Esta ubicación no publica el dato a su propio nivel: se ha compuesto sumando sus ubicaciones inferiores.",
      },
      cobertura: " Cobertura {pct}.",
      repartidoDefecto: "Repartido desde las fronteras actuales",
      repartidoNota:
        "{descripcion}. La fuente publica el dato por país actual; la ingesta lo reparte a las fronteras de la época.",
      origenPeso: "{nombre} · {pct}",
      origenPesoDe: "{nombre} · {pct} de {valor}",
      aproximadoNota:
        "{descripcion}. La fuente publica el dato solo por país: la parte de cada pieza sale de su peso en otra serie que sí la tiene. No es una observación.",
      piezaCuota: "{nombre} · {pct} de {origen}",
      mediaMiembros: "Media de {n} ubicaciones de nivel {nivel}, ponderada por {peso}.",
      noAgregable: "Esta magnitud no se puede agregar entre territorios.",
      sumaMiembros: "Suma de {n} ubicaciones de nivel {nivel}.",
      bloqueado:
        "No hay valor porque la licencia de la serie de origen no permite obras derivadas: agregarla, fusionarla o despejarla sería derivar de ella. El dato observado sigue disponible en su propio nivel.",
      formulaSinRegistro:
        "Lo movió una relación entre campos, pero este escenario se guardó antes de que se registrara cuál.",
      constante: " · constante {k}",
      editadoFijado: "Valor escrito en la simulación, y fijado: el recálculo no lo mueve.",
      editadoLibre: "Valor escrito en la simulación. Al recalcular puede absorber cambios de otros campos.",
      electoralFueraLake:
        "Los resultados electorales se cargan fuera del raw lake, así que la trazabilidad llega al dataset pero no a la descarga concreta.",
      desconocido: "No consta de dónde sale este valor.",
      ajustado: "Ajustado por reasignación ({lista})",
    },
    traza: {
      editado: "editado",
      periodoFijo: "{periodo} (fijo)",
      bloqueada: "Sin dato por licencia: un operando viene de una serie que no permite obras derivadas.",
      copyleft: "El resultado hereda la licencia copyleft de un operando ({marcas}): compártelo con la misma licencia.",
    },
  },
} as const;
