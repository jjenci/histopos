import type { datos as Es } from "../es/datos";
import type { DeepString } from "../tipos";

export const datos: DeepString<typeof Es> = {
  datos: {
    comun: {
      total: "Total",
    },
    http: {
      estado: "HTTP {status}",
      estadoEn: "HTTP {status} from {url}",
      sinSesion: "Not signed in: go to /en/acceso to save",
    },
    rotulos: {
      real: "Actual",
      simulacion: "Simulation",
      simulacionN: "Simulation {n}",
      globalN: "Global {n}",
      derivadaDe: "Derived from {base}",
      copia: "{nombre} (copy)",
      grupoN: "Group {n}",
      fusion: "Merge",
      fusionN: "Merge {n}",
      unidadN: "Unit {n}",
      clasificacion: "Classification",
      miClasificacion: "My classification",
      misClases: "My classes",
      claseN: "Class {n}",
      nuevaConsulta: "New query",
    },
    clasificacion: {
      pactometro: "Pacts",
      aFavor: "In favor",
      enContra: "Against",
      abstencion: "Abstention",
      espectro: "Spectrum (system)",
      izquierda: "Left",
      centro: "Center",
      derecha: "Right",
    },
    grupos: {
      yaCuentaDentro: "already counted within {nombre}",
    },
    comparacion: {
      ganador: "Winner",
      sinDato: "No data",
      ultimoPeriodo: "latest period",
      fuentePrincipal: "main source",
      aqui: "here",
    },
    combinacion: {
      esperandoPeriodo: "waiting for the main source’s period",
    },
    edicion: {
      mundoSoloLectura: "world data is read-only",
      esCalculo: "it is a calculation: edit its operands",
      sinRelacion: "this metric is not part of any relationship",
    },
    ejeTiempo: {
      calculo: "Calculation (years with all operands)",
    },
    fuentes: {
      enLugarDe: "{sustituta} (instead of {nombre})",
    },
    tiempo: {
      municipio: "{nombre} (municipality)",
    },
    exportar: {
      codigo: "code",
      nombre: "name",
      ambito: "scope",
      delta: "delta",
      fuente: "source",
    },
    mapa: {
      atribucionRelieve: "Relief: AWS Terrain Tiles (SRTM, GMTED, ETOPO1…)",
    },
    vista: {
      enlaceRoto: "This link points to a saved view that no longer exists.",
      vistaBorrada: "This view no longer exists.",
      escenarioAnterior: "This link is to a scenario from an earlier version of the app, which is no longer read.",
      vistaAnterior: "This view was saved with an earlier version of the app and is no longer read.",
      motivos: {
        calculo: "the data is a calculation: share it as a scenario",
        ganadorBloque: "the data is a bloc winner, which carries the groups and their colors inside it",
        consulta: "the encoding is a saved query",
        grupos: "there are location groups",
        fusiones: "there are merged locations",
        reasignaciones: "there are reassigned locations in the scenario",
        simulacion: "a simulation is active",
        comparacion: "the comparison is against a simulation",
      },
    },
    reasignacion: {
      motivo: {
        nivelPadre: "That unit is not at the parent level for this location.",
        mismoPadre: "It already belongs to that unit: nothing would change.",
        ciclo: "That unit depends on the one you want to move: it cannot be its parent unit.",
        destinoDesconocido: "The selected unit no longer exists in this scenario.",
        fechas: "The year range is not valid.",
        rama: "That virtual unit already contains units from another level.",
      },
      motivoVirtual: {
        nivelPadre: "That unit is not at the parent level for this virtual unit.",
        rama: "That unit is on another branch of the hierarchy: it cannot contain this virtual unit.",
      },
      noMoverVirtual: "The virtual unit could not be moved.",
      maximoReasignaciones: "Maximum of {max} reassignments: undo one to create another.",
      noCrear: "The reassignment could not be created.",
      unidadSuperior: "parent unit",
      laQueElijas: "the one you choose",
      cifrasOrigenDestino: "The figures for {origen} and {destino} are recomputed with the new membership.",
      cifrasDestino: "The figures for {destino} are recomputed with the new membership.",
      cargandoOpciones: "Loading options for {nivel}…",
      sinDestinos: "No {nivel} destinations with these borders.",
      titulo: "Which {nivel} does {nombre} depend on in this scenario?",
      ayuda: "In this scenario only: the database does not change. {cifras}",
      soloDesdeAnio: "Only from the current year ({anio})",
      mover: "Move",
      destino: "Destination",
    },
    nuevaVirtual: {
      motivo: {
        sinHijos: "First select a location (Ctrl + right-click on the map).",
        niveles: "The selected locations are from different levels: a virtual unit is made from a single level.",
        sinNivelSuperior: "This is already the map’s highest level: there is no parent unit to create.",
        reasignada: "One is already reassigned in this scenario: undo that reassignment first.",
        sinPadre: "The parent unit of one of them is unknown.",
        padresDistintos: "They belong to different parent units: the new unit can only have one.",
        topeVirtuales: "Maximum of {max} virtual units: delete one to create another.",
      },
      enumeracionDos: "{a} and {b}",
      enumeracionVarios: "{lista}, and {ultimo}",
      noSePuedeIndependizar: "{nombre} cannot be made independent",
      noSePuedeCrear: "The unit cannot be created",
      noSePudoIndependizar: "{nombre} could not be made independent",
      noSePudoCrear: "The unit could not be created",
      entendido: "Got it",
      unidad: "unit",
      ubicacion: "location",
      ayudaUno:
        "Creates a parent unit ({nivel}) with only {nombre} ({hijo}). In this scenario only: the database does not change. The figures for both are recomputed.",
      ayudaUnoConOrigen:
        "Creates a parent unit ({nivel}) with only {nombre} ({hijo}), which leaves {origen}. In this scenario only: the database does not change. The figures for both are recomputed.",
      ayudaVarios:
        "Creates a parent unit ({nivel}) with {nombres}, which leave their current one. In this scenario only: the database does not change. The figures are recomputed with the new membership.",
      tituloIndependizar: "Make {nombre} independent",
      tituloCrear: "New {nivel} from {n} locations",
      nombre: "Name",
      independizar: "Make independent",
      crear: "Create",
    },
    plantillas: {
      dato: {
        porEncima: {
          label: "{dato} above a threshold",
          descripcion: "Territories where the active data exceeds the value you set in the condition.",
          rotulo: "{dato} ≥ threshold",
        },
        porDebajo: {
          label: "{dato} below a threshold",
          descripcion: "Territories where the active data falls short of the value you set in the condition.",
          rotulo: "{dato} < threshold",
        },
        gradiente: {
          label: "{dato} (gradient)",
          descripcion: "All territories colored by intensity of the active data.",
          rotulo: "{dato} gradient",
        },
      },
    },
  },
};
