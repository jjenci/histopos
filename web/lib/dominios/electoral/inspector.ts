/**
 * Lo que el dominio electoral aporta al Inspector sin React (`Dominio`): los ids de sus secciones,
 * su selección predeterminada («Elecciones», la de cuando se mira una elección) y por qué sus
 * campos no se editan en un agregado. Las secciones (componentes) van en su interfaz
 * (`ui/SeccionesInspector.tsx`, registradas en `ui/index.tsx`).
 */
import { esAgregado, esFusion } from "@/lib/core/ambito";
import { esClaveEntidad } from "@/lib/core/clave";
import { esUnidadDeLaBase } from "./baseConocida";
import type { InspectorItem, PresetInspectorDominio } from "@/lib/core/inspectorFields";
import { RELACION_INFERIORES } from "@/lib/core/seccionesInspector";
import { codigoIndicador, type CampoKey } from "@/lib/core/relaciones";
import type { ClaveI18n } from "@/lib/i18n";
import type { MedidaElectoral } from "./medidas";

/** La tira de escaños de la circunscripción, apilada por partido. */
export const SECCION_ESCANOS = "escanos";
/** El resultado por partido: podio, % de voto y escaños. */
export const SECCION_PARTIDOS = "partidos";
/** El desglose por mesa de la sección seleccionada. */
export const SECCION_MESAS = "mesas";
/** La última elección celebrada del país enfocado. */
export const SECCION_ULTIMA_ELECCION = "ultima_eleccion";

/** Los ids de sus secciones, en el orden de su interfaz. */
export const SECCIONES_ELECTORALES: readonly string[] = [
  SECCION_ESCANOS,
  SECCION_PARTIDOS,
  SECCION_MESAS,
  SECCION_ULTIMA_ELECCION,
];

/** La selección del Inspector mirando una elección. */
export const PRESET_ELECCIONES = "elecciones";

const campo = (metrica: MedidaElectoral): InspectorItem => ({ tipo: "campo", metrica });
const seccion = (relacion: string): InspectorItem => ({ tipo: "relacion", relacion });

/**
 * «Elecciones»: el Inspector de siempre mirando una elección. La participación desglosada, la tira
 * de escaños, la lista de partidos, el desglose por ubicaciones inferiores (la sección del núcleo)
 * y las mesas de la sección.
 */
export const PRESETS_INSPECTOR_ELECTORALES: readonly PresetInspectorDominio[] = [
  {
    id: PRESET_ELECCIONES,
    claveLabel: "nucleo.inspector.preset.elecciones.label",
    claveDescripcion: "nucleo.inspector.preset.elecciones.descripcion",
    items: [
      campo({ kind: "censo" }),
      campo({ kind: "votantes" }),
      campo({ kind: "participacion" }),
      campo({ kind: "validos" }),
      campo({ kind: "blancos" }),
      campo({ kind: "nulos" }),
      seccion(SECCION_ESCANOS),
      seccion(SECCION_PARTIDOS),
      seccion(RELACION_INFERIORES),
      seccion(SECCION_MESAS),
    ],
  },
];

/**
 * ¿Es la ubicación un agregado cuyas cifras electorales no son suyas sino la suma de sus
 * circunscripciones (una CCAA, agrupada `AGG:…` o por su clave; un país por su clave, también el total
 * nacional, que es España por la suya desde C9a; una fusión, o un agregado sin ubicación propia,
 * `null`)? Una unidad nombrada por su entidad (`id:N`: un país desde C3, una comunidad desde C5a) lo
 * es salvo que sea una de la base: las provincias, por su clave desde C6a, que el adaptador de la base
 * anota al recibirlas (`./baseConocida.ts`). Hasta C6a se reconocían por llevar su código INE.
 */
function esAgregadoElectoral(codigo: string | null): boolean {
  return (
    codigo === null ||
    esAgregado(codigo) ||
    esFusion(codigo) ||
    (esClaveEntidad(codigo) && !esUnidadDeLaBase(codigo))
  );
}

/**
 * Las cifras electorales de una CCAA, de un agregado o del total son la suma de sus
 * circunscripciones: no hay dónde aplicar la edición (`applyEdits` la busca por código de
 * circunscripción y ninguna lleva el del agregado) y repartirla entre las provincias no está
 * definido aquí (lo hace «Editar», que sabe de circunscripciones). Así que el campo lo dice en vez
 * de aceptarla (ELL-27). Los indicadores de esas mismas ubicaciones sí se editan.
 */
export function bloqueoEdicionElectoral(codigo: string | null, campo: CampoKey): ClaveI18n | null {
  if (codigoIndicador(campo) !== null) return null;
  return esAgregadoElectoral(codigo) ? "dominios.electoral.edicionAgregado" : null;
}
