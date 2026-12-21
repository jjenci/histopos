// ─────────────────────────────────────────────────────────────────────────────
// LA PUERTA DE LICENCIA DE LAS CAPAS (generalización, fase 6, H2): la mitad de `lib/datos/licencia.ts`
// que decide sobre las CAPAS (cartografías, interpretaciones históricas y unidades cartográficas con
// licencia propia), y que `licencia.ts` reexporta tal cual: `decidirCapa` es UNA función, la misma
// para el catálogo de cartografías, `/api/geom`, sus listados y la ficha de fuentes de una entidad.
//
// Vive en un fichero aparte solo porque el catálogo (`lib/catalogo/cartografias.ts`) lo carga también
// `scripts/volcar-meta-dato.ts` con Node a secas: aquí no hay alias `@/` ni sintaxis que Node no sepa
// quitar. Lo que decide sobre los DATOS sigue en `licencia.ts` (`bloqueoDe`, `condServible`…).
//
// Regla: una capa cuya licencia no deja uso comercial (`comercial` ≠ `true`: el `no_comercial` de
// `raw.v_licencia_efectiva`, y lo que no consta cierra) solo se sirve con
// `DATAMAPS_PERMITIR_NO_COMERCIAL` encendida y el sitio sin monetizar (`permiteNoComercial`), y
// entonces con la caché corta de un solo navegador (`CACHE_NO_COMERCIAL`). Con el interruptor apagado,
// pedirla es un 451 (`respuestaCapaBloqueada` en `licencia.ts`); antes de la fase 6 era un 400.
//
// `unSitio451.test.ts` impide que la configuración de licencias (`lib/licencias.ts`) se lea fuera de
// esta puerta.
// ─────────────────────────────────────────────────────────────────────────────

import { CACHE_NO_COMERCIAL, permiteNoComercial } from "../licencias";

/** Lo que decide una capa: su uso comercial. `noComercial`, si viene, manda (es el de la vista). */
export interface LicenciaCapa {
  comercial: boolean | null;
  noComercial?: boolean | null;
}

/** Con qué se decide: la caché de la respuesta si la capa es comercial y, en los tests, el interruptor. */
export interface ContextoCapa {
  /** `Cache-Control` de la respuesta cuando la capa deja uso comercial. Por defecto, ninguno (`null`). */
  cache?: string | null;
  /**
   * El interruptor de las capas no comerciales. Por defecto, el del entorno (`permiteNoComercial`);
   * quien decide con unas opciones ya leídas (el catálogo, sus tests) lo pasa.
   */
  permiteNoComercial?: boolean;
}

export interface DecisionCapa {
  /** ¿Se sirve (y se lista, y se acredita)? */
  servir: boolean;
  /** El flag que la niega (`comercial`), o `null` si se sirve. */
  flag: "comercial" | null;
  /** `Cache-Control` con que se sirve: el del contexto, el de las no comerciales o `no-store` si no se sirve. */
  cache: string | null;
}

/** ¿Es una capa no comercial? `noComercial` si consta; si no, `comercial` distinto de `true`. */
export function esCapaNoComercial(flags: LicenciaCapa | null | undefined): boolean {
  if (!flags) return true;
  return flags.noComercial ?? flags.comercial !== true;
}

/** LA decisión sobre una capa. Ver la cabecera. */
export function decidirCapa(flags: LicenciaCapa | null | undefined, contexto: ContextoCapa = {}): DecisionCapa {
  if (!esCapaNoComercial(flags)) return { servir: true, flag: null, cache: contexto.cache ?? null };
  const abierta = contexto.permiteNoComercial ?? permiteNoComercial();
  return abierta ? { servir: true, flag: null, cache: CACHE_NO_COMERCIAL } : { servir: false, flag: "comercial", cache: "no-store" };
}

/** Una capa cualquiera sin uso comercial: con ella se pregunta si las no comerciales se sirven aquí. */
const CAPA_NO_COMERCIAL: LicenciaCapa = Object.freeze({ comercial: false, noComercial: true });

/** ¿Se sirven aquí las capas no comerciales? La misma `decidirCapa`, sobre una capa no comercial. */
export function seSirvenNoComerciales(): boolean {
  return decidirCapa(CAPA_NO_COMERCIAL).servir;
}

/**
 * La caché de una respuesta que LISTA capas (el catálogo de cartografías, `/api/geom/fuentes`, las
 * fuentes de una entidad): con las no comerciales encendidas las nombra, y apagarlas tiene que notarse
 * enseguida (`CACHE_NO_COMERCIAL`); si no, la suya (`base`).
 */
export function cacheDeListadoDeCapas(base: string): string {
  return seSirvenNoComerciales() ? CACHE_NO_COMERCIAL : base;
}
