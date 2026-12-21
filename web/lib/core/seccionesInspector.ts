/**
 * Las secciones del Inspector que trae el núcleo, sin dependencias: lo importan los dominios
 * (su selección «Elecciones» lleva las ubicaciones inferiores) desde el registro, que se carga
 * antes de instalar el catálogo y no puede arrastrar módulos que lo lean al cargarse
 * (`inspectorFields.ts` → `metrics.ts`). Las demás secciones las registran los dominios
 * (`Dominio.seccionesInspector`, `InterfazDominio.seccionesInspector`).
 */
import type { ClaveI18n } from "@/lib/i18n";

/** El desglose del dato activo por las ubicaciones inferiores de la enfocada: la sección del núcleo. */
export const RELACION_INFERIORES = "inferiores";

/** Cómo se ofrece una sección: su rótulo, qué enseña y su puesto entre las demás (menor, antes). */
export interface DescriptorRelacion {
  claveRotulo: ClaveI18n;
  claveDescripcion: ClaveI18n;
  orden: number;
}

/**
 * Las secciones del núcleo. Su `orden` las intercala con las de los dominios en el «+ añadir»
 * (las electorales de la ubicación van antes; las de país, después).
 */
export const RELACIONES_NUCLEO: Readonly<Record<string, DescriptorRelacion>> = {
  [RELACION_INFERIORES]: {
    claveRotulo: "nucleo.inspector.relacion.inferiores.label",
    claveDescripcion: "nucleo.inspector.relacion.inferiores.descripcion",
    orden: 40,
  },
};
