/**
 * Por qué un campo no se edita donde se intenta, preguntado al dominio del campo (ELL-27). El
 * núcleo edita indicadores en cualquier ubicación y los reparte en un agregado; un campo de un
 * dominio lo decide su dominio (`Dominio.bloqueoEdicion`): con una elección, las cifras de una
 * CCAA, de un agregado o del total son la suma de sus circunscripciones y se editan en «Editar».
 * Puro y sin React: lo usan el slice de versiones y la edición desde una celda.
 */
import { dominioDeMedida } from "@/lib/core/dominioActivo";
import { metricaDeClave, type CampoKey } from "@/lib/core/relaciones";
import type { ClaveI18n } from "@/lib/i18n";
import { REGISTRO } from "./registro";

/**
 * La clave del motivo por el que `campo` no se edita en la ubicación `codigo` (`null`: en un
 * agregado sin ubicación propia, que reparte la edición entre sus miembros), o `null` si se
 * edita. Un indicador, un campo del núcleo o de un dominio apagado no lo bloquea nadie.
 */
export function bloqueoEdicionDe(codigo: string | null, campo: CampoKey): ClaveI18n | null {
  const metrica = metricaDeClave(campo);
  const id = metrica ? dominioDeMedida(metrica) : null;
  if (id === null) return null;
  return REGISTRO.dominios.find((d) => d.id === id)?.bloqueoEdicion?.(codigo, campo) ?? null;
}
