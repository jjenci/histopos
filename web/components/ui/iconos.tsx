import { createElement } from "react";
import { Gauge, Landmark, Map as Mapa, Medal, Trophy, Users, type LucideIcon } from "lucide-react";
import type { IdIcono } from "@/lib/core/medida";

/**
 * Los iconos que un descriptor pide por su id (`IdIcono`, `lib/core/medida.ts`): el núcleo es
 * TypeScript puro y no importa componentes, así que un descriptor (una lente del núcleo o de un
 * dominio) dice el NOMBRE del icono y la interfaz lo pinta. El id es el nombre del icono de
 * lucide en kebab-case. Un descriptor con un icono nuevo lo añade aquí.
 */
const ICONOS: Readonly<Record<IdIcono, LucideIcon>> = {
  gauge: Gauge,
  landmark: Landmark,
  map: Mapa,
  medal: Medal,
  trophy: Trophy,
  users: Users,
};

/** El icono de un id; `null` si no se pide ninguno o no está en la lista (se pinta sin icono). */
export function iconoDe(id: IdIcono | undefined): LucideIcon | null {
  return id !== undefined && Object.hasOwn(ICONOS, id) ? ICONOS[id] : null;
}

/**
 * El icono de un id, pintado (decorativo: `aria-hidden`); nada si no hay. Es un componente y no
 * `iconoDe` + `<Icono />` en el render, que el compilador de React toma por un componente creado
 * al pintar.
 */
export function IconoPorId({ id, className }: { id: IdIcono | undefined; className?: string }) {
  const icono = iconoDe(id);
  return icono ? createElement(icono, { className, "aria-hidden": true }) : null;
}

/** Los ids que la interfaz sabe pintar (para comprobar que ningún descriptor pide uno que falte). */
export const IDS_ICONO: readonly IdIcono[] = Object.keys(ICONOS);
