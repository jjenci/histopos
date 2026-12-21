/**
 * Lo que el dominio histórico aporta a la interfaz (`InterfazDominio`, `lib/dominios/tipos.ts`): en
 * el Inspector, sus secciones de país (Gobierno y Pertenencias, de `hist.*`) y la ficha que enseña
 * siempre de la ubicación enfocada (`FichaInspector.tsx`). Todo lleva la etiqueta «beta» mientras
 * el dominio lo esté: las secciones, en la cabecera que les pone el Inspector; la ficha, en las
 * suyas.
 *
 * Va aparte de `dominioHistorico` (`../index.ts`) porque son componentes: ver la cabecera de
 * `lib/dominios/tipos.ts`. Lo junta con el registro `lib/dominios/interfaz.ts`.
 */
import type { InterfazDominio, PropsSeccionInspector } from "@/lib/dominios/tipos";
import { SECCION_GOBIERNO, SECCION_PERTENENCIAS } from "../inspector";
import { manifiestoHistorico } from "../manifiesto";
import FichaInspectorHistorica from "./FichaInspector";
import SeccionGobierno from "./SeccionGobierno";
import SeccionPertenencias from "./SeccionPertenencias";

/** Quién gobierna el país enfocado (con la ficha de otra cosa, lo dice la sección). */
function Gobierno({ ctx }: PropsSeccionInspector) {
  return <SeccionGobierno codigo={ctx.codigoPais} />;
}

/** Las organizaciones de las que es miembro el país enfocado. */
function Pertenencias({ ctx }: PropsSeccionInspector) {
  return <SeccionPertenencias codigo={ctx.codigoPais} />;
}

export const interfazHistorica: InterfazDominio = {
  id: manifiestoHistorico.id,
  // Tras las del núcleo (las inferiores, 40), con la última elección del electoral (60) en medio.
  seccionesInspector: {
    [SECCION_GOBIERNO]: {
      claveRotulo: "nucleo.inspector.relacion.gobierno.label",
      claveDescripcion: "nucleo.inspector.relacion.gobierno.descripcion",
      orden: 50,
      Componente: Gobierno,
    },
    [SECCION_PERTENENCIAS]: {
      claveRotulo: "nucleo.inspector.relacion.pertenencias.label",
      claveDescripcion: "nucleo.inspector.relacion.pertenencias.descripcion",
      orden: 70,
      Componente: Pertenencias,
    },
  },
  fichaInspector: FichaInspectorHistorica,
};
