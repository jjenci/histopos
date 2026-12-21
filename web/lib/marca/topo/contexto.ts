/**
 * Del estado del workbench al par (año, país) del que sale el tema del topo.
 *
 * Funciones puras sobre valores sueltos del store, para que el componente las llame con
 * lo que lee y un test las sujete sin montar nada. Solo dependen de `lib/core/asOf` y de la
 * gramática de las etiquetas, `lib/core/etiquetaPeriodo`
 * (importados en relativo: este módulo también lo ejecuta Node sin bundler).
 */
import { anioDeAsOf } from "../../core/asOf";
import { anioDeEtiqueta } from "../../core/etiquetaPeriodo";

export interface PasoDrill {
  nivel: string;
  codigo: string;
}

/**
 * Lo que dice del país del ámbito la jerarquía, ya resuelto por quien llama (fase 3, C9b, NIV-84, UI-82:
 * sin la lista de los niveles de la escalera española). Todo en ISO 3166-1 alpha-3.
 */
export interface ContextoLugar {
  /** El país del paso del drill en el nivel de los países (un país del mapa mundial), si lo hay. */
  paisDelDrill?: string | null;
  /**
   * El de la raíz del ámbito que se mira si la vista cuelga de ella (su escalera: sus comunidades, sus
   * provincias…, o ella como una sola unidad), aunque el drill no lo diga.
   */
  paisDeLaRaiz?: string | null;
  /** La vista es la de las circunscripciones de una elección. */
  enCircunscripciones?: boolean;
  /** País de la elección activa cuando es de fuera; si no, `null`. */
  paisEleccion?: string | null;
}

/**
 * El país que se mira: el del drill (un país del mapa mundial), el de la raíz en su escalera, el de la
 * elección por circunscripciones (o, sin ella, el de la raíz), y `null` (el mundo) en el resto.
 */
export function paisDeContexto({ paisDelDrill, paisDeLaRaiz, enCircunscripciones, paisEleccion }: ContextoLugar): string | null {
  if (paisDelDrill) return paisDelDrill;
  if (enCircunscripciones) return paisEleccion ?? paisDeLaRaiz ?? null;
  return paisDeLaRaiz ?? null;
}

export interface ContextoTiempo {
  /** El año que enseña la cinta ahora mismo (`anioVisto`). */
  anioVisto: number | null;
  /** El año del mapa histórico (`asOf`). */
  asOf: string | null;
  /** El periodo del dato activo (`'2024'`, `'2024-M12'`). */
  periodo: string | null;
  /** El año de la elección activa, si se conoce. */
  anioEleccion?: number | null;
  /** «Hoy», inyectable para los tests. */
  hoy?: number;
}

/** El año del logo: la cinta manda; si no, el mapa histórico, el dato, la elección, hoy. */
export function anioDeContexto(c: ContextoTiempo): number {
  return (
    c.anioVisto ??
    anioDeAsOf(c.asOf) ??
    anioDeEtiqueta(c.periodo) ??
    c.anioEleccion ??
    c.hoy ??
    new Date().getFullYear()
  );
}
