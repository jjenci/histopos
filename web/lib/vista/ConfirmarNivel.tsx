"use client";

import { useEffect } from "react";
import { useAppStore } from "@/lib/store";
import { useHierarchy } from "@/lib/query/useHierarchy";
import { confirmarNivel } from "./urlVista";
import { esPasoPorToken, nivelBajoLaRaiz } from "./enlaceAmbito";

/** Sin jerarquía (su carga falló) no se conoce ningún nivel. */
const NINGUNA: ReadonlySet<string> = new Set();

/**
 * Confirma contra la jerarquía cargada el nivel de una vista llegada de fuera (`confirmarNivel`,
 * NIV-02): un enlace se lee antes de que llegue, y de una vista guardada solo se mira la forma.
 * Con la jerarquía ya cargada, se confirma al aplicarla. Si su carga falla, lo pendiente se
 * resuelve como un nivel que no conoce: si no, un `n=` inventado se quedaría en la vista para
 * siempre, sin geometría.
 *
 * Con el ámbito por la clave de una ubicación (`a=id:N`), se espera a que
 * `ResolverAmbitoEnlace` lo traduzca a su paso; con el ámbito en la raíz o en una unidad de su
 * rama, un nivel por su profundidad es el de la escalera bajo él (`n=1` en España: las comunidades;
 * `n=2` en una comunidad: sus provincias; `nivelBajoLaRaiz`, fase 3, C5a).
 *
 * Es un componente que no pinta nada, y no un hook del lienzo, para que lo que `useHierarchy`
 * escucha (el año de la cinta, las reasignaciones) repinte esto y no el shell entero.
 */
export default function ConfirmarNivel() {
  const { hierarchy, clavesNivel, errorJerarquia } = useHierarchy();
  const porConfirmar = useAppStore((s) => s.nivelPorConfirmar);
  // Un paso del camino que aún es el token de una ubicación: se espera a que se resuelva.
  const porResolver = useAppStore((s) => !!clavesNivel && (s.drillPath ?? []).some((d) => esPasoPorToken(d, clavesNivel)));
  useEffect(() => {
    if (porConfirmar == null || porResolver) return;
    const conocidos = clavesNivel ?? (errorJerarquia ? NINGUNA : null);
    if (!conocidos) return;
    useAppStore.setState((s) => confirmarNivel(s, conocidos, (nivel, camino) => nivelBajoLaRaiz(hierarchy, camino, nivel)));
  }, [porConfirmar, porResolver, clavesNivel, errorJerarquia, hierarchy]);
  return null;
}
