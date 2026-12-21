"use client";

import { useAppStore } from "@/lib/store";
import { vistaParaCartografia } from "@/lib/core/datoActivo";
import { REGISTRO } from "@/lib/dominios/registro";
import type { Dominio } from "@/lib/dominios/tipos";
import type { Lens } from "@/lib/store/types";

/**
 * El dominio de lo que se está mirando (`idDominioActivo`, `lib/core/dominioActivo.ts`): el de
 * la medida; sin medida, el de la lente; si no, ninguno (`null`: sin dato, o el mapa político).
 * Sobre la cartografía de la vista (`vistaParaCartografia`): el store ya quita lo que no admite,
 * y así un estado que no pasó por sus acciones tampoco hace electoral un mapa histórico.
 * Suscripción rebanada a la medida, a la CLASE de lente y a las fronteras: cambiar de periodo,
 * de edición o de color no re-renderiza a quien solo pregunta por el dominio.
 */
export function useDominioActivo(): Dominio | null {
  const metrica = useAppStore((s) => s.dato.metrica);
  const lensKind = useAppStore((s) => s.lens.kind);
  const fuente = useAppStore((s) => s.fuenteFronteras);
  // Solo cuenta la clase de lente: los descriptores la buscan por su `kind`.
  const vista = vistaParaCartografia(metrica, { kind: lensKind } as Lens, fuente);
  return REGISTRO.dominioActivo(vista.metrica, vista.lens);
}
