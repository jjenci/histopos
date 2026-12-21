import type { CircunscripcionBase } from "@/lib/types";

/**
 * Circunscripción sintética de la RAÍZ como distrito único: suma de votos, censo y
 * participación de todas las circunscripciones, con su capacidad total de escaños
 * (Σ de las capacidades = tamaño de la cámara; 350 para el Congreso español) en un
 * ÚNICO reparto. Es la unidad sobre la que opera el editor cuando no hay ninguna
 * circunscripción seleccionada (la ubicación de mayor jerarquía del mapa). Lleva la clave
 * de la raíz (`raiz.codigo`, de la jerarquía: España por su clave, fase 3, C9a), que es
 * también la de sus edits: se aplican aparte con `applyEdits`, así que esta función produce
 * solo la base bruta. El nombre, el de la raíz; sin él, un rótulo genérico.
 */
export function nacionalCirc(
  circs: CircunscripcionBase[],
  raiz: { codigo: string; nombre?: string },
): CircunscripcionBase | null {
  if (circs.length === 0) return null;
  const votos_por_partido: Record<string, number> = {};
  let votos_validos = 0;
  let censo = 0;
  let votantes = 0;
  let blancos = 0;
  let nulos = 0;
  let escanos = 0;
  for (const c of circs) {
    for (const [sigla, v] of Object.entries(c.votos_por_partido)) {
      votos_por_partido[sigla] = (votos_por_partido[sigla] ?? 0) + v;
    }
    votos_validos += c.votos_validos ?? 0;
    censo += c.censo ?? 0;
    votantes += c.votantes ?? 0;
    blancos += c.blancos ?? 0;
    nulos += c.nulos ?? 0;
    escanos += c.escanos ?? 0;
  }
  return {
    clave: raiz.codigo.trim(),
    nombre: raiz.nombre ?? "Total",
    escanos,
    votos_validos,
    votos_por_partido,
    censo,
    votantes,
    blancos,
    nulos,
  };
}
