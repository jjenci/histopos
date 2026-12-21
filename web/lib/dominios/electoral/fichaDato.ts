/**
 * El valor de la ficha «Dato» mirando el resultado de una elección que no se simula
 * (`HuecoFichaDato.nombreSinCoropleta`): no es «el escenario» —no hay simulación—, así que se
 * nombra la elección, con su tier y su vuelta si tiene más de uno («Bundestag 2025 · Lista»).
 * Con una elección que se simula (el Congreso), `null`: el nombre del núcleo. Pura y sin React:
 * lee la elección activa del estado (`eleccionActiva`, la que fija la lista de elecciones).
 */
import { etiquetaVuelta, tiersDe, vueltasDe } from "@/lib/core/eleccion";
import { capacidadesEleccion } from "./capacidades";
import { eleccionVistaDe } from "./eleccionVista";
import { etiquetaTier } from "./rotulos";
import { etiquetaCatalogo } from "@/lib/i18n/catalogo";
import type { CtxCapacidades } from "@/lib/dominios/tipos";

export function nombreFichaDatoElectoral({ estado, locale }: CtxCapacidades): string | null {
  const e = estado.eleccionActiva;
  // La fila de otra elección (aún no se ha sincronizado con la activa) no nombra a esta.
  if (!e || e.id !== eleccionVistaDe(estado) || capacidadesEleccion(e, locale).simulable) return null;
  return [
    etiquetaCatalogo("eleccion", e.id, "denominacion", e.denominacion, locale),
    tiersDe(e).length > 1 ? etiquetaTier(e, estado.tier ?? 1, locale) : null,
    vueltasDe(e).length > 1 ? etiquetaVuelta(estado.vuelta ?? 1, locale) : null,
  ]
    .filter(Boolean)
    .join(" · ");
}
