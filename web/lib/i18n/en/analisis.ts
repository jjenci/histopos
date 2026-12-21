import type { analisis as Es } from "../es/analisis";
import type { DeepString } from "../tipos";

export const analisis: DeepString<typeof Es> = {
  graficos: {
    resumen: {
      sinDatos: "No data.",
      cabecera_one: "One series, from {desde} to {hasta}.",
      cabecera_other: "{count} series, from {desde} to {hasta}.",
      serie: "{serie}: {inicio} in {xInicio} and {fin} in {xFin}; maximum {max} in {xMax}, minimum {min} in {xMin}.",
      seriePunto: "{serie}: {valor} in {x}.",
      serieVacia: "{serie}: no data.",
      dispersion_one: "One point of {ejeX} against {ejeY}.",
      dispersion_other: "{count} points of {ejeX} against {ejeY}.",
      correlacion: "Correlation r = {r} ({fuerza}).",
    },
    puntos: "Chart points",
    punto: "{serie}, {x}: {valor}",
    puntoDispersion: "{nombre}: {ejeX} {x}, {ejeY} {y}",
    teclado:
      "Left and right arrows: previous and next point in the series. Up and down: previous or next series. Home and End: first and last point.",
    tecladoDispersion:
      "Left and right arrows: previous and next point on the X axis. Up and down: the next higher or lower one. Home and End: the ends of the X axis.",
    tecladoIntro: "Enter: select it.",
    clicIr: "click: go to that period",
    sinPares: "No valid pairs for these metrics.",
    gano: "· won by {etiqueta}",
  },
  hemiciclo: {
    resumen_one: "{count} seat: {desglose}, majority {mayoria}",
    resumen_other: "{count} seats: {desglose}, majority {mayoria}",
    resumenParcial_one: "{count} seat, {asignados} assigned: {desglose}, majority {mayoria}",
    resumenParcial_other: "{count} seats, {asignados} assigned: {desglose}, majority {mayoria}",
    vacio: "Parliament chart with no seats",
    sinEscanos: "no seats",
    mayoria: "Majority {mayoria}",
    sector_one: "{sigla}: {count} seat",
    sector_other: "{sigla}: {count} seats",
    tabla: "Seats by party",
    partido: "Party",
    escanos: "Seats",
    asignados: "Assigned",
    mayoriaAbsoluta: "Absolute majority",
  },
  procedencia: {
    badge: {
      nombre: "Provenance of {etiqueta}",
      titulo: "Where does this data come from?",
    },
    marca: {
      deFuente: "from {fuente}",
      valorDe: "Value from {fuente}",
      derivado: "{rotulo} value",
      agregado: "Aggregate of its members",
    },
    lista: {
      reconstruidos: "{n} of {total} reconstructed",
      reconstruidosDetalle:
        "These locations do not publish the data at this level: their value was aggregated from the locations below them.",
      repartidos: "{n} of {total} apportioned",
      repartidosDetalle:
        "The data is published by present-day country: its value was apportioned to the borders of the period.",
    },
    autocompletarAyuda:
      "If a location does not publish the data at this level, it is aggregated from the locations below it and marked as reconstructed (≈ on the card, the Inspector and the Table)",
    ficha: {
      cargando: "Loading the source…",
      escenario: "Scenario “{nombre}” v{version}",
      simulacion: "Simulation “{nombre}”",
      derivaDe: " · derived from “{nombre}”",
      deDondeSale: "Where {campo} comes from",
      tituloDato: "Where does this data come from?",
      tituloDatos: "Where does this data come from?",
      tituloResultados: "Where do these results come from?",
      sinFuenteNivel: "No source is registered for this data at the current level.",
      periodo: "Period {periodo}",
      nSeries: "{count} series (one per location)",
      serieEnInspector: "A location's exact series is on its Inspector card.",
      fuenteDe: "Source of {etiqueta}",
      fuenteElectoral: "Source of the election results",
      resultadosElectorales: "Election results",
      eleccionSinFuente: "This election has no source registered in the database.",
      electoralSinCaptura:
        "Election results do not go through the raw lake, so they have no capture date: traceability reaches the dataset, not the specific download.",
    },
  },
  inspector: {
    franja: {
      nombre: "Main figure: {rotulo}",
      delta: "{cifra} vs {referencia}",
      deltaIgual: "no change vs {referencia}",
      deltaTitulo: "Change from {referencia}",
      rango: "Rank {posicion} of {total}",
      rangoTitulo: "Position, from highest to lowest, among the {total} locations on the map with data",
      pasoRampa: "Step {paso} of {pasos} on the map scale",
      cargando: "Loading the figure…",
      bloqueado: "No data due to license",
      motivoLicencia:
        "The source series does not allow derivative works (aggregating, merging or disaggregating), so the figure is not composed.",
      motivoLicenciaDe:
        "The source series ({fuente}) does not allow derivative works (aggregating, merging or disaggregating), so the figure is not composed.",
      sinDato: "No data",
      sinDatoEn: "No data in {periodo}",
      grupo_one: "≈ {count} location",
      grupo_other: "≈ {count} locations",
      grupoRegla: "Aggregate of its locations: {regla}",
      otrasFuentes: "Other sources",
    },
    grupo: {
      fijado: "Pinned",
      soltar: "× release",
      soltarTitulo: "Stop inspecting the group and go back to the map locations",
    },
    cabecera: {
      entidadHistorica: "Historical entity",
      copiarCodigo: "Copy the {esquema} code: {codigo}",
      codigoCopiado: "Copied: {codigo}",
      esquema: {
        ine_ccaa: "INE autonomous community",
        ine_provincia: "INE province",
        ine_municipio: "INE municipality",
        ine_seccion: "INE census section",
        iso_3166_1_alpha2: "ISO 3166-1 alpha-2",
        iso_3166_1_alpha3: "ISO 3166-1 alpha-3",
        un_m49: "UN M49",
      },
    },
  },
  fuenteDato: {
    publica: "Publishes",
    publicaGrupo: "Expressions published by {fuente}",
    noPublicaActiva: "“{fuente}” does not publish this expression at “{nivel}” level. It publishes:",
    noPublicaNivel: "not published at “{nivel}” level",
    verExpresion: "View “{expresion}” from {fuente}",
    opcionSinExpresion: "does not publish this expression",
    notaFaceta: "not published by “{fuente}”",
    rango: "{desde}–{hasta}",
  },
  analisis: {
    fuerza: {
      fuerte: "strong",
      moderada: "moderate",
      debil: "weak",
    },
    creditos: {
      titulo: "Sources of what you are viewing",
      geometrias: "Geometries",
      datoActivo: "Active data",
      datoActivoPeriodo: "Active data · {periodo}",
      ayuda: "Sources and licenses of what you are viewing",
    },
    fichaFuente: {
      fuente: "Source",
      licencia: "License",
      porConfirmar: "to be confirmed",
      condiciones: "Conditions",
      sinClasificar: "unclassified",
      noRedistribuible: "not redistributable",
      noDerivable: "no derivatives",
      sinUsoComercial: "no commercial use",
      sinRestricciones: "redistributable · derivatives · commercial use",
      atribucion: "Attribution",
      obligatoria: "(required)",
      origen: "Origin",
      serie: "Series",
      variante: "Variant",
      periodo: "Period",
      unidad: "Unit",
      capturado: "Captured",
      serieEn: "Series at",
    },
    linaje: {
      sinFuente: "This data has no source registered in the database.",
      derivadoOrigen:
        "No source publishes this data: ingestion calculates it from {operandos}, two series from the same capture.",
      derivadoFactor: "The result is converted to another unit (× {factor}).",
      reconstruido: {
        promedioDe:
          "This location does not publish the data at its own level: it was built by averaging (weighted by {peso}) its {niveles}.",
        promedioInferiores:
          "This location does not publish the data at its own level: it was built by averaging (weighted by {peso}) its child locations.",
        sumaDe: "This location does not publish the data at its own level: it was built by adding up its {niveles}.",
        sumaInferiores:
          "This location does not publish the data at its own level: it was built by adding up its child locations.",
      },
      cobertura: " Coverage {pct}.",
      repartidoDefecto: "Apportioned from current borders",
      repartidoNota:
        "{descripcion}. The source publishes the data by current country; ingestion apportions it to the borders of the period.",
      origenPeso: "{nombre} · {pct}",
      origenPesoDe: "{nombre} · {pct} of {valor}",
      aproximadoNota:
        "{descripcion}. The source publishes the data by country only: each piece’s share comes from its weight in another series that does have it. It is not an observation.",
      piezaCuota: "{nombre} · {pct} of {origen}",
      mediaMiembros: "Average of {n} locations at level {nivel}, weighted by {peso}.",
      noAgregable: "This measure cannot be aggregated across territories.",
      sumaMiembros: "Sum of {n} locations at level {nivel}.",
      bloqueado:
        "There is no value because the source series’ license does not allow derivative works: aggregating, merging, or solving for it would derive from it. The observed data is still available at its own level.",
      formulaSinRegistro:
        "A relationship between fields moved it, but this scenario was saved before it was recorded which one.",
      constante: " · constant {k}",
      editadoFijado: "Value written in the simulation, and locked: recalculating does not move it.",
      editadoLibre: "Value written in the simulation. Recalculating may absorb changes from other fields.",
      electoralFueraLake:
        "Election results are loaded outside the raw lake, so traceability reaches the dataset but not the specific download.",
      desconocido: "It is unknown where this value comes from.",
      ajustado: "Adjusted by reassignment ({lista})",
    },
    traza: {
      editado: "edited",
      periodoFijo: "{periodo} (locked)",
      bloqueada: "No data because of the license: an operand comes from a series that does not allow derivative works.",
      copyleft: "The result inherits an operand’s copyleft license ({marcas}): share it under the same license.",
    },
  },
};
