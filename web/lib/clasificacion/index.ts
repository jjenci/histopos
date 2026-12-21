import type { Clasificacion, Grupo } from "./types";
import { normalizeSigla } from "./normalize";

export type { Clasificacion, Grupo, ClasifFuente } from "./types";
export { normalizeSigla } from "./normalize";
export { buildClasificacionSistema, ID_CLASIF_SISTEMA } from "./sistema";
export {
  buildClasificacionPactometro,
  migrarPactometro,
  ID_CLASIF_PACTOMETRO,
  GRUPO_PACTO_ID,
  GRUPO_CONTRA_ID,
  GRUPO_ABSTENCION_ID,
  COLOR_PACTO,
  COLOR_CONTRA,
  COLOR_ABSTENCION,
} from "./pactometro";

/**
 * La clasificación activa de partida de una lista: la del sistema (`fuente: "sistema"`, la que
 * siembra el dominio que las aporta), o ninguna si no la hay (con ese dominio apagado).
 */
export function clasificacionPorDefecto(lista: readonly Clasificacion[]): string | null {
  return lista.find((c) => c.fuente === "sistema")?.id ?? null;
}

/**
 * Grupo al que pertenece una sigla en una clasificación (comparando normalizado),
 * o null si no está clasificada. Si una sigla aparece en varios grupos, gana el
 * primero (la clasificación debería ser una partición).
 */
export function grupoDeSigla(clasif: Clasificacion, sigla: string): Grupo | null {
  const n = normalizeSigla(sigla);
  for (const g of clasif.grupos) {
    if (g.siglas.some((s) => normalizeSigla(s) === n)) return g;
  }
  return null;
}

/** Set de claves canónicas de un grupo (para comparaciones rápidas). */
export function clavesDeGrupo(g: Grupo): Set<string> {
  return new Set(g.siglas.map(normalizeSigla));
}
