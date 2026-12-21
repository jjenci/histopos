"use client";
/**
 * `useTokens()`: los tokens de la interfaz del tema vigente, re-exportado por `lib/ui/tokens.ts`.
 * Se apoya en el almacén de `useTokensMapa` (un solo MutationObserver sobre la clase `.dark` de
 * `<html>` para toda la app): re-renderiza solo al cambiar de tema, y entre medias devuelve el
 * MISMO objeto, así que sirve de dependencia de un `useMemo`.
 */
import { useMemo } from "react";
import { useTokensMapa } from "@/lib/map/useTokensMapa";
import { tokensUI, type TokensUI } from "./tokens";

export function useTokens(): TokensUI {
  const t = useTokensMapa();
  return useMemo(() => tokensUI(t), [t]);
}
