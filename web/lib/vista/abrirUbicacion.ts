// ─────────────────────────────────────────────────────────────────────────────
// Abrir una ubicación por su CAMINO (generalización, fase 3, C12c): con qué vista se enseña una unidad
// cuyos antepasados se conocen (lo hallado por `/api/ubicaciones?q=`, cada uno con su clave y su
// profundidad declarada). La misma regla para un municipio de España, una provincia, una comunidad, un
// país, una subregión, una región de Francia o un condado de EE. UU.:
//
//   - EL NIVEL de cada paso del camino lo dice la jerarquía cargada bajando por él: el hijo del nivel de
//     su padre por la rama de su padre (`childLevel`: España baja a sus comunidades; Francia, a sus
//     divisiones), si es de su profundidad; si la jerarquía no lo sabe todavía (los niveles servidos de
//     un país llegan cuando el país está en el camino), el nivel servido de su profundidad
//     (`nivelDeProfundidad`). Hasta el país, el único nivel de su profundidad (`nivelDeProfundidadDeclarada`:
//     el país, la subregión). Una unidad sin nivel (una región M49: la jerarquía no tiene ese nivel) no
//     se abre.
//   - LA VISTA es la unidad en su nivel, DENTRO DE SU PADRE y seleccionada, como el enlace por la clave
//     de una ubicación del nivel de la vista (`abrirEnSuPadre`, `lib/vista/enlaceAmbito.ts`, C8). El
//     camino de drill acaba en el padre y lleva delante los antepasados que la jerarquía necesita para
//     situarlo: se añade el de encima mientras la jerarquía no le conozca padre al primero (como
//     `pasosDeUbicacion` pone la provincia delante de un municipio, C7). Así un municipio abre dentro
//     de su provincia (`provincia:…`), una provincia dentro de su comunidad, una comunidad dentro de
//     España (`pais:…`), un país dentro de su subregión, una región de Francia dentro de Francia y un
//     condado dentro de su estado con el país delante (`pais:…/1:…`, como el enlace del explorador).
//
// Lo que no mira: el escenario. El padre es el de la BD (el camino servido), como el buscador de antes.
//
// Puro salvo `aplicarVistaDeUbicacion`, que da el parche del store.
// ─────────────────────────────────────────────────────────────────────────────

import { PROFUNDIDAD_PAIS, nivelDeProfundidad } from "@/lib/core/clave";
import type { Hierarchy } from "@/lib/core/hierarchy";
import { conSeleccion } from "@/lib/store/selectionSlice";
import type { AppState } from "@/lib/store/types";
import { alCambiarDeNivel } from "@/lib/store/viewSlice";
import { nivelDeProfundidadDeclarada, type PasoEnlace } from "./enlaceAmbito";

/** Una unidad y su camino de antepasados (de arriba abajo, sin ella), por su clave y su profundidad. */
export interface UbicacionConCamino {
  clave: string;
  profundidad: number;
  camino: ReadonlyArray<{ clave: string; profundidad: number }>;
}

/** Con qué se abre: el nivel de la vista, el camino de drill (acaba en su padre) y la selección. */
export interface VistaDeUbicacion {
  nivel: string;
  drillPath: PasoEnlace[];
  seleccion: PasoEnlace;
}

/** El nivel de cada paso de `[...camino, unidad]` (ver la cabecera); `null` el que no tiene. */
export function nivelesDelCamino(hierarchy: Hierarchy, u: UbicacionConCamino): (string | null)[] {
  const cadena = [...u.camino, u];
  const niveles: (string | null)[] = [];
  cadena.forEach((x, i) => {
    const arriba = i > 0 ? niveles[i - 1] : null;
    const porRama = arriba ? hierarchy.childLevel(arriba, cadena[i - 1].clave) : null;
    if (porRama && hierarchy.level(porRama)?.profundidad === x.profundidad) {
      niveles.push(porRama);
      return;
    }
    niveles.push(
      x.profundidad > PROFUNDIDAD_PAIS ? nivelDeProfundidad(x.profundidad) : nivelDeProfundidadDeclarada(hierarchy, x.profundidad),
    );
  });
  return niveles;
}

/** La vista con la que se abre `u` (ver la cabecera), o `null` si no tiene nivel. */
export function vistaDeUbicacion(hierarchy: Hierarchy, u: UbicacionConCamino): VistaDeUbicacion | null {
  const niveles = nivelesDelCamino(hierarchy, u);
  const nivel = niveles.at(-1);
  if (!nivel) return null;
  const drillPath: PasoEnlace[] = [];
  for (let i = u.camino.length - 1; i >= 0; i--) {
    const n = niveles[i];
    if (!n) break;
    drillPath.unshift({ nivel: n, codigo: u.camino[i].clave });
    // La jerarquía ya lo sitúa (le conoce padre): no hace falta nada más arriba.
    if (hierarchy.parentOf(u.camino[i].clave, n) !== null) break;
  }
  return { nivel, drillPath, seleccion: { nivel, codigo: u.clave } };
}

/**
 * El parche del store que abre `v`: el nivel (con lo que hace `verNivel` al cambiar de nivel: la
 * frontera de detalle de cada uno), el camino y la selección. Directo y no por `verNivel`/`drillDown`:
 * el nivel de una división de otro país aún no está en la jerarquía (llega con su país en el camino).
 */
export function aplicarVistaDeUbicacion(s: AppState, v: VistaDeUbicacion): Partial<AppState> {
  const cambio = alCambiarDeNivel(s, v.nivel);
  return {
    ...cambio,
    nivel: v.nivel,
    nivelPorConfirmar: null,
    drillPath: v.drillPath,
    ...conSeleccion(v.seleccion, { nivel: v.nivel, hierarchy: s.hierarchy, colapsadas: cambio.colapsadas }),
  };
}
