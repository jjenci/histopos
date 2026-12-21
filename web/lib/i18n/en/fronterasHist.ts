import type { fronterasHist as Es } from "../es/fronterasHist";
import type { DeepString } from "../tipos";

/** The historical border sources (Cliopatria, CShapes, Historical Basemaps): selector, legend, card and export. */
export const fronterasHist: DeepString<typeof Es> = {
  fronterasHist: {
    selector: {
      enlaceLicencia: "License",
      enlaceOrigen: "Origin",
      enlaceCodigo: "Code",
      noComercial: "Non-commercial",
      compartirIgual: "Share-alike",
      copyleft: "Copyleft",
      instantaneas: "Snapshots",
      sinIndicadores: "Doesn’t match indicators",
      sinSubregiones: "Subregions join today’s countries: they don’t exist with a historical source.",
    },
    segunda: {
      titulo: "Second opinion",
      ayuda: "Draw on top, dotted and without fill, what another source says about the same year",
      ninguna: "None",
    },
    leyenda: {
      instantanea: "{fuente}: snapshot from {anio}",
      sinIndicadores:
        "This layer doesn’t match the indicators: its units are the source’s own, not present-day countries, and they have no data.",
      segundaPunteada: "Dotted: {fuente}",
      segundaSinLindes: "It has no borders for {anio}: it says nothing about that date.",
    },
    aviso: {
      antesDePrimera:
        "{fuente} has no snapshot from {anio} or earlier: the map is empty because the source says nothing about that date, not because nothing was there.",
      sinUnidades:
        "{fuente} has no borders for {anio}: the map is empty because the source says nothing about that date, not because nothing was there.",
      noDisponible: "This border source isn’t available here. Choose another one under “Borders”.",
    },
    unidad: {
      titulo: "Source unit",
      nombre: "Name",
      fuente: "Source",
      vigencia: "Validity",
      instantanea: "Snapshot",
      precision: "Precision",
      certeza: "Certainty",
      tipo: "Type",
      tipoDataset: "Dataset unit",
      licencia: "License",
      procedencia: "Provenance",
      sinEntidad:
        "This unit isn’t identified with any entity in the catalog: it is as the source defines it.",
      conEntidad: "It is equivalent to an entity in the catalog.",
      verEntidad: "View the entity",
    },
    valores: {
      certeza: {
        exact: "Exact",
        approximate: "Approximate",
        schematic: "Schematic",
        unknown: "Unknown",
      },
      relacion: {
        misma: "Same unit",
        parte_de: "Part of",
        contiene: "Contains",
        dependencia_de: "Dependency of",
        solapa: "Overlaps",
      },
      metodo: {
        qid_verificado: "Verified Wikidata QID",
        cruce_chronoatlas: "ChronoAtlas crosswalk",
        nombre_vigencia_iou: "Name, dates and overlap",
        revision_humana: "Human review",
      },
      confianza: {
        probable: "Likely",
        possible: "Possible",
      },
    },
    entidad: {
      titulo: "What each source says",
      cargando: "Loading what each source says…",
      fallo: "What each source says couldn’t be loaded.",
      pidaAnio: "Filter by a single year to see what each source says about this entity on that date.",
      nombre: "Name",
      vigencia: "Validity",
      precision: "Precision",
      certeza: "Certainty",
      relacion: "Relation",
      metodo: "Method",
      solape: "Overlap (IoU)",
      confianza: "Confidence",
      evidencia: "Evidence",
      licencia: "License",
      origen: "Origin",
      procedencia: "Provenance",
    },
    inspector: {
      ausenteEnFuente: "{fuente} doesn’t have this location in {anio}.",
    },
    gestor: {
      sinIndicadores:
        "This map doesn’t match the indicators: its units are the source’s own, not present-day countries, so they have no data. To paint an indicator, use present-day borders or OpenHistoricalMap.",
    },
    exportar: {
      segunda: "Second opinion (dotted outlines): {fuente}",
      licencia: "{fuente} license: {licencia}",
      licenciaConEnlace: "{fuente} license: {licencia} ({url})",
      origen: "{fuente} origin: {url}",
      instantanea: "{fuente}: snapshot from {anio}",
      avisoNcSa:
        "{fuente}: {licencia}, non-commercial use only. Anything exported from this map inherits that license: {url}",
      avisoSa: "{fuente}: {licencia}. Anything exported from this map inherits that license: {url}",
      avisoCopyleft:
        "{fuente}: {licencia}. Derived work must use the same license and link to the origin ({origen}) and the code ({codigo}).",
    },
  },
};
