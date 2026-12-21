"use client";

import { useSyncExternalStore } from "react";
import {
  cartografiaDe,
  cartografias,
  cartografiasOfrecidas,
  cartografiasRegistradas,
  suscribirCartografias,
  type Cartografia,
} from "@/lib/core/cartografia";

export interface CartografiasCliente {
  /** Todas las del catálogo, en su orden (referencia estable mientras no cambie el registro). */
  cartografias: readonly Cartografia[];
  /** Las que ofrece el servidor (las que se listan para elegir), en su orden. */
  ofrecidas: readonly Cartografia[];
  /** La cartografía `id`, o `null` si el catálogo no la tiene (= sin fecha, la de hoy). */
  cartografiaDe: (id: string | null | undefined) => Cartografia | null;
  /** La que el catálogo marca por defecto, o `null` (decide el servidor). */
  porDefecto: Cartografia | null;
  /** El registro ya se llenó (el bloque de arranque, `?meta=1` o el catálogo). */
  listo: boolean;
}

/**
 * El catálogo de cartografías por capacidades (`lib/core/cartografia.ts`) para un componente: se
 * repinta cuando cambia el registro. No pide nada: el registro lo llena el arranque, y el lienzo no
 * arranca sin él (`EsperarCartografias`). Mismo valor en el servidor y al hidratar que en el cliente,
 * como las funciones síncronas que ya lo leen (`tieneFecha`…).
 */
export function useCartografias(): CartografiasCliente {
  const lista = useSyncExternalStore(suscribirCartografias, cartografias, cartografias);
  return {
    cartografias: lista,
    ofrecidas: cartografiasOfrecidas(),
    cartografiaDe,
    porDefecto: lista.find((c) => c.defecto) ?? null,
    listo: cartografiasRegistradas(),
  };
}

/** La cartografía `id` del catálogo (`null` = sin fecha, la de hoy), repintando cuando cambia el registro. */
export function useCartografia(id: string | null | undefined): Cartografia | null {
  const lista = useSyncExternalStore(suscribirCartografias, cartografias, cartografias);
  return (typeof id === "string" && lista.find((c) => c.id === id)) || null;
}
