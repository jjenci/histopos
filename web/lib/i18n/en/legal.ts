import type { legal as Es } from "../es/legal";
import type { DeepString } from "../tipos";

export const legal: DeepString<typeof Es> = {
  beta: {
    chip: "beta",
    chipTitulo: "Beta version: data and features may change without notice",
    aviso: "Beta version: data and features may change without notice.",
    avisoConContacto: "Beta version: data and features may change without notice. If something looks wrong, write to {contacto}.",
  },
  pie: {
    copyright: "© {anio} {titular}",
    legal: "Legal",
  },
  legal: {
    seccion: "Legal",
    soloEspanol: "This legal text is available in Spanish only.",
    avisoLegal: { titulo: "Legal notice", descripcion: "Who publishes the site, where the data comes from and what we do not guarantee." },
    privacidad: { titulo: "Privacy", descripcion: "What is kept about your visit (almost nothing), with no accounts and no analytics." },
    condicionesApi: { titulo: "API terms", descripcion: "How to use the read API and which licenses the data carries." },
    licenciaExports: { titulo: "License of exports", descripcion: "Which license an exported CSV, GeoJSON or PNG carries." },
    licencias: { titulo: "Licenses and credits", descripcion: "The data sources, their licenses and how they are credited." },
    export: {
      titulo: "{producto} · exported on {fecha} · view: {vista}",
      fuentes: "Sources and licenses:",
      tratamiento: "Data processed by {producto}: {tratamiento}",
      entrega: "This file is provided under: {licencia}",
      mas: "More information: {url}",
      resultante: {
        sinClasificar: "that of each cited source (unclassified)",
        copyleft: "share alike ({licencia}): whatever you make with this carries the same license",
        atribucion: "attribution to each cited source",
        noComercial: "no commercial use",
        sinDerivadas: "no derivative works",
        porConfirmar: "license to be confirmed: check that of each source",
      },
    },
  },
};
