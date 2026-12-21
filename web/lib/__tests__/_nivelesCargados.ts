// Los niveles que nombra la JERARQUÍA CARGADA de las respuestas grabadas de `/api/ubicaciones`
// (`./_jerarquia`, `scripts/nucleo/grabar-api.mjs`), compuesta como en la app: la jerarquía de
// `/api/ubicaciones` (`jerarquiaDeUbicaciones`, fase 3, C9b), los niveles que sirve bajo los países
// (`conNivelesServidos`, los del mundo en CGAZ: «1»…«5», fase 3 C2b) y las circunscripciones de una
// elección de fuera (el nivel que aporta la cartografía electoral, `./_circunscripciones`, con Alemania). Desde la fase 3 (C2a) `Nivel` es una clave
// de dato y no hay una lista de niveles en el código: quien necesite recorrerlos en un test los toma de
// aquí. Puro (sin store ni React): vale también en los tests con `@vitest-environment node`.

import { buildHierarchy, conNivelesServidos } from "@/lib/core/hierarchy";
import { conCircunscripciones } from "./_circunscripciones";
import { clavesDeNivel } from "@/lib/core/clave";
import type { HierarchyData } from "@/lib/types";
import { JERARQUIA_GRABADA } from "./_jerarquia";
import { NIVELES_MUNDO } from "./_nivelesServidos";

/** La jerarquía que la aplicación compone con las respuestas grabadas de `/api/ubicaciones`. */
export const RESPUESTA_JERARQUIA: HierarchyData = JERARQUIA_GRABADA;

/** La misma (sin niveles servidos). */
export const RAW_MUNDO = RESPUESTA_JERARQUIA;

/** La jerarquía compuesta como la compone `useHierarchy` con una elección alemana activa. */
export const JERARQUIA_COMPUESTA = buildHierarchy(
  conCircunscripciones(conNivelesServidos(RESPUESTA_JERARQUIA, NIVELES_MUNDO), ["DEU", "DE"]),
);

/** Las claves de nivel que esa jerarquía sabe nombrar, como `useHierarchy().clavesNivel`. */
export const CLAVES_CARGADAS: ReadonlySet<string> = clavesDeNivel(RESPUESTA_JERARQUIA, JERARQUIA_COMPUESTA)!;

/** Las mismas, en una lista ordenada (para `it.each` y comparaciones). */
export const NIVELES_CARGADOS: readonly string[] = [...CLAVES_CARGADAS].sort();
