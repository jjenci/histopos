"use client";
/**
 * `useTokensMapa()`: los tokens del tema vigente para React, re-exportado por
 * `lib/map/tokensMapa.ts` (importarlo de allí o de aquí es lo mismo).
 *
 * Vive aparte y marcado `"use client"` porque es lo único de los tokens que necesita React:
 * `tokensMapa.ts` queda puro y lo pueden importar el núcleo y el servidor (las rampas de
 * `lib/map/rampas.ts` llegan a rutas de la API y a páginas de servidor por `lib/colors.ts`,
 * `lib/core/puntos.ts` y `lib/core/compare.ts`).
 */
import { useSyncExternalStore } from "react";
import { TOKENS_POR_DEFECTO, leerTokensMapa, type TokensMapa } from "./tokensMapa";

/** Igualdad por valor de dos lecturas (todas planas salvo las rampas). */
function igualesTokens(a: TokensMapa, b: TokensMapa): boolean {
  for (const k of Object.keys(a) as (keyof TokensMapa)[]) {
    const x = a[k];
    const y = b[k];
    if (Array.isArray(x) && Array.isArray(y)) {
      if (x.length !== y.length || x.some((v, i) => v !== y[i])) return false;
    } else if (x !== y) return false;
  }
  return true;
}

// ── Almacén externo: un observador para todos los que escuchan ────────────────

let vigentes: TokensMapa | null = null;
const oyentes = new Set<() => void>();
let observador: MutationObserver | null = null;

/** Vuelve a leer; `true` si algo cambió (y entonces la instantánea es un objeto nuevo). */
function refrescar(): boolean {
  const nuevos = leerTokensMapa();
  if (vigentes && igualesTokens(vigentes, nuevos)) return false;
  vigentes = nuevos;
  return true;
}

function suscribir(oyente: () => void): () => void {
  oyentes.add(oyente);
  if (!observador && typeof MutationObserver !== "undefined" && typeof document !== "undefined") {
    observador = new MutationObserver(() => {
      if (!refrescar()) return;
      for (const o of [...oyentes]) o();
    });
    observador.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    // El tema pudo cambiar mientras nadie escuchaba: React compara la instantánea tras
    // suscribirse y re-renderiza si esta lectura la cambió.
    refrescar();
  }
  return () => {
    oyentes.delete(oyente);
    if (oyentes.size === 0 && observador) {
      observador.disconnect();
      observador = null;
    }
  };
}

function instantanea(): TokensMapa {
  if (!vigentes) refrescar();
  return vigentes!;
}

/** En el servidor no hay CSS que leer: el tema por defecto de la app (oscuro). */
function instantaneaServidor(): TokensMapa {
  return TOKENS_POR_DEFECTO.oscuro;
}

/**
 * Los tokens del tema vigente. Re-renderiza solo cuando un valor cambia de verdad (la
 * clase `.dark` de `<html>`), con la misma identidad de objeto entre medias.
 */
export function useTokensMapa(): TokensMapa {
  return useSyncExternalStore(suscribir, instantanea, instantaneaServidor);
}
