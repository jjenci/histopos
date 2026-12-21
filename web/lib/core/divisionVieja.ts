// ─────────────────────────────────────────────────────────────────────────────
// La FORMA VIEJA de las divisiones del mundo en el cable (generalización, fase 3, C2b): los
// niveles `adm1`…`adm5` y el código del mapa `ADM:<id>` (el id de la fila de
// `world.admin_area`). Desde C2b el cliente ya no habla así —sus divisiones son niveles servidos
// por `/api/ubicaciones`, con su profundidad como clave (`"1"`, `"2"`…) y cada unidad por su
// entidad (`id:N`)—. La forma de antes de `/api/geom/efectiva` se fue en C10 y la rama de divisiones
// de `/api/geom` en C14a. Lo que queda tiene aún lectores en el servidor: la tolerancia por nivel del
// contorno efectivo (`./tolerancias`, `profundidadAdm`), el resolvedor y la ficha de los agentes
// (`esNivelAdm`, `idDeDivision`), quién gobierna (`idDeDivision`) y el catálogo de fronteras
// (`profundidadPorFuente`, `getProfundidadDivisiones`). Nada nuevo debería importar de aquí.
//
// Puro: sin React ni `lib/db`.
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Hasta dónde baja la cadena de divisiones de la forma vieja: `adm1 → … → adm5`, los cinco niveles
 * de `world.admin_area.level` (y los cinco que `indicadores.nivel_esquema` traduce a
 * `world_admin_area`).
 */
export const PROFUNDIDAD_DIVISIONES_MUNDO = 5;

const RE_NIVEL_ADM = /^adm([1-5])$/;

/** ¿Es `nivel` uno de los niveles de división de la forma vieja (`adm1`…`adm5`)? */
export function esNivelAdm(nivel: string | null | undefined): boolean {
  return nivel != null && RE_NIVEL_ADM.test(nivel);
}

/** La profundidad (1..5) de un nivel `admN`, o `null` si no es uno. */
export function profundidadAdm(nivel: string | null | undefined): number | null {
  const m = nivel == null ? null : RE_NIVEL_ADM.exec(nivel);
  return m ? Number(m[1]) : null;
}

/** Una clase (fuente, nivel) de `world.admin_area` y de qué fuente cuelgan sus filas. */
export interface ClaseDivision {
  sourceId: string;
  nivel: number;
  /** Fuente del padre de sus filas; `null` en las ADM1 (su padre es el país). */
  padreSourceId: string | null;
}

/**
 * Hasta qué nivel (1..5) se baja partiendo de las ADM1 de cada fuente, recorriendo las CLASES
 * (fuente, nivel) y no las filas: desde las ADM1 de una fuente se alcanzan en el nivel 2 las
 * clases que cuelgan de ella, en el 3 las que cuelgan de ésas, y así hasta que no cuelga
 * ninguna. Pura: `getProfundidadDivisiones` le da las clases leídas de la base. Es el número
 * global por fuente del catálogo de fronteras (`/api/geom/fuentes`); el cliente ya no lo lee: la
 * profundidad de cada país la dicen sus niveles servidos.
 */
export function profundidadPorFuente(clases: readonly ClaseDivision[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const raiz of clases.filter((c) => c.nivel === 1)) {
    let alcanzables = new Set([raiz.sourceId]);
    let profundidad = 1;
    for (let nivel = 2; nivel <= PROFUNDIDAD_DIVISIONES_MUNDO && alcanzables.size > 0; nivel++) {
      const siguientes = new Set(
        clases
          .filter((c) => c.nivel === nivel && c.padreSourceId !== null && alcanzables.has(c.padreSourceId))
          .map((c) => c.sourceId),
      );
      if (siguientes.size > 0) profundidad = nivel;
      alcanzables = siguientes;
    }
    out.set(raiz.sourceId, profundidad);
  }
  return out;
}

// El código del mapa de una división en la forma vieja: `ADM:<id>`, el id de la fila de
// `world.admin_area` con un prefijo que dice de qué espacio de códigos es. Depende de la
// cartografía (California es la 151 en CGAZ y la 6911 en Natural Earth): por eso el cliente
// pasó a la entidad.

const PREFIJO_DIVISION = "ADM:";

/** ¿Es `codigo` una división de la forma vieja (`ADM:<id>`)? */
function esDivision(codigo: string): boolean {
  return codigo.startsWith(PREFIJO_DIVISION);
}

/** El id de `world.admin_area` de un código `ADM:<id>`, o `null` si no lo es. */
export function idDeDivision(codigo: string): string | null {
  return esDivision(codigo) ? codigo.slice(PREFIJO_DIVISION.length) : null;
}
