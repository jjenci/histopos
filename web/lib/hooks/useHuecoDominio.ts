"use client";

import { INTERFAZ } from "@/lib/dominios/interfaz";
import type { HuecoPanel, HuecosDominio } from "@/lib/dominios/tipos";
import { useDominioActivo } from "@/lib/hooks/useDominioActivo";

/**
 * Lo que pone en `hueco` el dominio de lo que se mira (`InterfazRegistrada.hueco`); `null` si
 * no lo rellena, y entonces el panel pinta lo suyo, lo del núcleo.
 */
export function useHuecoDominio<H extends HuecoPanel>(hueco: H): HuecosDominio[H] | null {
  return INTERFAZ.hueco(hueco, useDominioActivo()?.id ?? null);
}
