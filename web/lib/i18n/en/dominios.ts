import type { dominios as Es } from "../es/dominios";
import type { DeepString } from "../tipos";

export const dominios: DeepString<typeof Es> = {
  dominios: {
    electoral: {
      nombre: "Elections",
      valorResultado: "winner",
      cartografia: {
        circunscripcion: "Constituency",
        circunscripciones: "Constituencies",
      },
      edicionAgregado: "the electoral fields of an aggregate are edited from “Edit”",
      rotuloTransformado: "Vote swing",
      plantillas: {
        formatoFechaReferencia: "month:long",
        ganadas: {
          label: "Won by a party",
          descripcion: "Territories whose winner is the given acronym.",
          rotulo: "Won by {sigla}",
        },
        noGanadas: {
          label: "NOT won by a party",
          descripcion: "Territories where the given acronym did NOT win.",
          rotulo: "Not won by {sigla}",
        },
        participacionBaja: {
          label: "Low turnout (< 60%)",
          descripcion: "Territories with turnout below 60%.",
          rotulo: "Turnout < 60%",
        },
        mayoria: {
          label: "Absolute majority for a party (> 50%)",
          descripcion: "More than 50% of valid votes for one acronym.",
          rotulo: "{sigla} majority",
        },
        bloqueDerecha: {
          label: "Right-wing bloc {coalicion} (> 50%)",
          descripcion: "Territories where {coalicion} add up to more than 50% of the votes.",
          rotulo: "{coalicion} > 50%",
        },
        bloqueProgresista: {
          label: "Progressive bloc {coalicion} (> 50%)",
          descripcion: "Territories where {coalicion} add up to more than 50% of the votes.",
          rotulo: "{coalicion} > 50%",
        },
        masEscanos: {
          label: "More than N seats (constituency)",
          descripcion: "Constituencies with more than N seats to apportion.",
          rotulo: "More than {n} seats",
        },
        censo: {
          label: "Registered voters (gradient)",
          descripcion: "All territories colored by number of registered voters.",
          rotulo: "Registered voters gradient",
        },
        participacion: {
          label: "Turnout (gradient)",
          descripcion: "All territories colored by turnout rate.",
          rotulo: "Turnout gradient",
        },
        vuelco: {
          label: "Winner flip vs {anio}",
          descripcion: "Territories where the winner changed compared with the {fecha} general election.",
          rotulo: "Flip vs {anio}",
        },
        sube: {
          label: "A party gains vs {anio} (> 5 pts)",
          descripcion: "Territories where the given acronym gained more than 5 points compared with the {fecha} election.",
          rotulo: "{sigla} gains vs {anio}",
        },
        deltaParticipacion: {
          label: "Δ turnout vs {anio} (gradient)",
          descripcion: "Change in turnout compared with the {fecha} election, colored by intensity.",
          rotulo: "Δ turnout vs {anio}",
        },
      },
    },
    historico: { nombre: "Historical" },
    etiquetaBeta: {
      texto: "beta",
      ayuda: "In testing: it may change or contain errors.",
      lector: "(in testing)",
    },
  },
};
