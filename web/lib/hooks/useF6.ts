"use client";

/**
 * F6 / Mayús+F6: el foco salta de zona en zona del shell (cabecera → rail → sección →
 * mapa → cinta → panel → barra) y vuelve a empezar. Con el teclado, llegar al panel
 * de datos desde la cabecera era recorrer con Tab todo lo que hay en medio.
 *
 * Las zonas se dan como selectores CSS, en orden. Uno de ETIQUETA (`header`, `aside`…)
 * se resuelve al landmark de primer nivel del shell, el que no está dentro de otro: la
 * ficha del Inspector lleva su propio `<header>` y no es la cabecera. Cualquier otro
 * selector (`#cinta`) se toma tal cual. Las zonas que no se ven (el rail en móvil, el
 * mapa en la vista «solo datos», el panel en «solo mapa») se saltan.
 *
 * Toca el teclado lo justo: solo F6 sin Ctrl, Alt ni Meta (Ctrl+F6 es del navegador o
 * del sistema), solo si nadie lo ha atendido antes, nunca con un diálogo modal abierto
 * (el foco está atrapado a propósito) y solo cuando de verdad mueve el foco: si no hay
 * zona a la que ir, el navegador hace lo suyo. Dentro de un campo de texto también
 * vale: F6 no escribe nada, y es justo donde más falta hace poder salir.
 */

import { useEffect, type RefObject } from "react";

/** Lo que cuenta como zona al resolver un selector de etiqueta. */
const ETIQUETAS_LANDMARK = "header,nav,section,main,aside,footer";

/** Contorno de foco de una zona que no era enfocable (mismo trazo que el del lienzo). */
const CLASES_FOCO = [
  "focus-visible:outline",
  "focus-visible:outline-2",
  "focus-visible:-outline-offset-2",
  "focus-visible:outline-focus",
];

/** El elemento de la zona `selector` dentro de `raiz`, o `null` si no está montada. */
export function resolverLandmark(raiz: HTMLElement, selector: string): HTMLElement | null {
  if (!/^[a-z]+$/.test(selector)) return raiz.querySelector<HTMLElement>(selector);
  for (const el of raiz.querySelectorAll<HTMLElement>(selector)) {
    const contenedor = el.parentElement?.closest(ETIQUETAS_LANDMARK);
    if (!contenedor || contenedor === raiz || !raiz.contains(contenedor)) return el;
  }
  return null;
}

/** Se ve: montada, sin `hidden`/`inert` encima y con caja (no `display: none`). */
export function esVisible(el: HTMLElement): boolean {
  if (!el.isConnected || el.closest("[hidden],[inert]")) return false;
  return el.getClientRects().length > 0;
}

/**
 * La zona siguiente (o la anterior, `atras`) a la que tiene el foco. La zona actual es
 * la MÁS INTERNA que contiene el foco: la cinta está dentro del mapa, y desde ella F6
 * sigue al panel, no vuelve a la cinta. Fuera de toda zona, F6 va a la primera y
 * Mayús+F6 a la última.
 */
export function siguienteLandmark(
  zonas: readonly HTMLElement[],
  activo: Element | null,
  atras: boolean,
): HTMLElement | null {
  const n = zonas.length;
  if (n === 0) return null;
  let actual = -1;
  zonas.forEach((z, i) => {
    if (activo && z.contains(activo) && (actual === -1 || zonas[actual].contains(z))) actual = i;
  });
  if (actual === -1) return atras ? zonas[n - 1] : zonas[0];
  return zonas[(actual + (atras ? n - 1 : 1)) % n];
}

/**
 * Enfoca `el`. Si no es enfocable (un `<aside>`, un `<header>`), lo hace enfocable solo
 * mientras tiene el foco: `tabindex="-1"` y el contorno, que se quitan al salir.
 */
export function enfocarZona(el: HTMLElement): void {
  if (el.tabIndex < 0 && !el.hasAttribute("tabindex")) {
    el.setAttribute("tabindex", "-1");
    el.classList.add(...CLASES_FOCO);
    el.addEventListener(
      "blur",
      () => {
        el.removeAttribute("tabindex");
        el.classList.remove(...CLASES_FOCO);
      },
      { once: true },
    );
  }
  el.focus();
}

/**
 * Engancha F6 / Mayús+F6 al documento. `selectores` va en el orden del recorrido y
 * tiene que ser estable (una constante de módulo).
 */
export function useF6(raiz: RefObject<HTMLElement | null>, selectores: readonly string[]): void {
  useEffect(() => {
    const alPulsar = (e: KeyboardEvent) => {
      if (e.key !== "F6" || e.ctrlKey || e.altKey || e.metaKey || e.defaultPrevented || e.isComposing) return;
      const r = raiz.current;
      if (!r || document.querySelector('[aria-modal="true"]')) return;
      const zonas: HTMLElement[] = [];
      for (const s of selectores) {
        const el = resolverLandmark(r, s);
        if (el && esVisible(el) && !zonas.includes(el)) zonas.push(el);
      }
      const destino = siguienteLandmark(zonas, document.activeElement, e.shiftKey);
      if (!destino) return;
      e.preventDefault();
      enfocarZona(destino);
    };
    document.addEventListener("keydown", alPulsar);
    return () => document.removeEventListener("keydown", alPulsar);
  }, [raiz, selectores]);
}
