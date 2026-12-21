// ─────────────────────────────────────────────────────────────────────────────
// Licencias: los cuatro flags por serie y las decisiones que se toman con ellos.
//
// `raw.raw_sources.license` es texto libre y se muestra verbatim; con él nadie
// puede DECIDIR nada. Desde la migración 078 cada fuente lleva además cuatro ejes
// tri-estado, y cada serie puede llevar una excepción (`fuente_serie.*`, NULL =
// hereda). Lo que llega aquí es el valor EFECTIVO, ya resuelto por el servidor.
//
// La regla que gobierna este módulo, y que ningún llamante debe reimplementar:
// **`null` cierra la puerta**. Un flag que no consta no es «probablemente sí»: es
// «no se puede afirmar», y lo que no se puede afirmar no se sirve ni se deriva.
// Por eso todas las preguntas son `=== true` y nunca `!== false`.
//
// Es núcleo puro (sin `process.env`, sin React): lo usan la ruta de la API, el
// enriquecimiento, `agregar()`, la fusión, el solver de relaciones y el linaje,
// que es justo la lista de sitios donde una serie no derivable podría, sin esto,
// convertirse en silencio en un agregado, una fusión o una fórmula.
// ─────────────────────────────────────────────────────────────────────────────

import { t, type Locale } from "@/lib/i18n";

/** De dónde sale la clasificación de una fuente (`raw_sources.licencia_clasificacion`). */
export type ClasificacionLicencia = "evidencia" | "inferida" | "manual";

/**
 * Los cuatro ejes, tri-estado. `null` = no consta. `clasificacion` dice si salen
 * de un texto citable (`evidencia`), de una inferencia sobre el texto libre
 * (`inferida`) o de una decisión a mano (`manual`); `null` = sin clasificar.
 */
export interface FlagsLicencia {
  /** ¿Se puede republicar el dato tal cual? */
  redistribuible: boolean | null;
  /** ¿Se pueden hacer obras derivadas (agregar, fusionar, fórmulas, rollup)? */
  derivable: boolean | null;
  /** ¿Se puede usar con fines comerciales? Solo corta cuando el sitio monetiza. */
  comercial: boolean | null;
  /** ¿Las derivadas deben llevar la misma licencia (CC BY-SA, ODbL)? Se marca, no se aísla. */
  copyleft: boolean | null;
  clasificacion: ClasificacionLicencia | null;
}

/** Ningún flag consta. Es lo que se afirma de una fuente sin clasificar. */
export const FLAGS_DESCONOCIDOS: FlagsLicencia = Object.freeze({
  redistribuible: null,
  derivable: null,
  comercial: null,
  copyleft: null,
  clasificacion: null,
});

/** ¿Se puede servir el dato? `null` cierra; `comercial` solo cuenta si se monetiza. */
export function puedeServir(f: FlagsLicencia | null | undefined, monetiza: boolean): boolean {
  if (!f) return false;
  if (f.redistribuible !== true) return false;
  if (monetiza && f.comercial !== true) return false;
  return true;
}

/** ¿Se pueden hacer obras derivadas (agregar, fusionar, despejar, reconstruir)? */
export function puedeDerivar(f: FlagsLicencia | null | undefined): boolean {
  return f?.derivable === true;
}

/** ¿Consta que se puede usar con fines comerciales? Describe la licencia; servir lo decide `puedeServir`. */
export function permiteUsoComercial(f: FlagsLicencia | null | undefined): boolean {
  return f?.comercial === true;
}

/** ¿Hay que marcar el resultado como copyleft (componente CC BY-SA / ODbL)? */
export function esCopyleft(f: FlagsLicencia | null | undefined): boolean {
  return f?.copyleft === true;
}

/**
 * ¿La clasificación está respaldada por un texto citable? Es lo que la interfaz
 * llama «por confirmar» cuando no: sustituye al proxy `ingestion_status !== 'active'`,
 * que dejó de valer el día que una fuente activa fue CC BY-SA con evidencia y la
 * fuente de todo lo electoral siguió `candidate`.
 */
export function licenciaConfirmada(f: FlagsLicencia | null | undefined): boolean {
  return f?.clasificacion === "evidencia";
}

/**
 * ¿Es la licencia «sin novedad» — los cuatro constan, todo permitido, sin copyleft
 * y con evidencia? Sirve para mantener DISPERSOS los payloads: solo viaja al
 * cliente lo que puede cambiar una decisión o una marca.
 */
export function esPermisiva(f: FlagsLicencia | null | undefined): boolean {
  return (
    !!f &&
    f.redistribuible === true &&
    f.derivable === true &&
    f.comercial === true &&
    f.copyleft === false &&
    f.clasificacion === "evidencia"
  );
}

/** Flag booleano tri-estado combinado en AND: basta un `false` para negar, y un `null` cierra. */
function and3(a: boolean | null, b: boolean | null): boolean | null {
  if (a === false || b === false) return false;
  if (a === null || b === null) return null;
  return true;
}

/** Copyleft combinado en OR: basta una componente SA para que el resultado quede marcado. */
function or3(a: boolean | null, b: boolean | null): boolean | null {
  if (a === true || b === true) return true;
  if (a === null || b === null) return null;
  return false;
}

const FUERZA: Record<ClasificacionLicencia, number> = { evidencia: 2, manual: 1, inferida: 1 };

/** La clasificación más débil de las dos: un agregado no está más confirmado que su peor pieza. */
function clasificacionDebil(
  a: ClasificacionLicencia | null,
  b: ClasificacionLicencia | null,
): ClasificacionLicencia | null {
  if (a === null || b === null) return null;
  return FUERZA[a] <= FUERZA[b] ? a : b;
}

/**
 * Licencia efectiva de algo compuesto de dos piezas (un agregado, una fusión, una
 * fórmula): permitido solo si lo permiten las dos, copyleft si lo es cualquiera,
 * y tan confirmada como la menos confirmada.
 */
export function combinarFlags(a: FlagsLicencia, b: FlagsLicencia): FlagsLicencia {
  return {
    redistribuible: and3(a.redistribuible, b.redistribuible),
    derivable: and3(a.derivable, b.derivable),
    comercial: and3(a.comercial, b.comercial),
    copyleft: or3(a.copyleft, b.copyleft),
    clasificacion: clasificacionDebil(a.clasificacion, b.clasificacion),
  };
}

/** `combinarFlags` sobre una lista; `null` si está vacía. */
export function combinarFlagsDe(lista: Array<FlagsLicencia | null | undefined>): FlagsLicencia | null {
  let out: FlagsLicencia | null = null;
  for (const f of lista) {
    if (!f) continue;
    out = out ? combinarFlags(out, f) : f;
  }
  return out;
}

/** Qué decide la API para una consulta de indicador, en función de la fuente resuelta. */
export type DecisionServicio =
  /** No se sirve: HTTP 451, sin caer a otra fuente. `flag` es el eje que lo impide. */
  | { servir: false; flag: "redistribuible" | "comercial" }
  /** Se sirve; `derivar` dice si además se puede reconstruir de abajo a arriba. */
  | { servir: true; derivar: boolean };

/**
 * La decisión de `/api/indicadores`, extraída para poder probarla sin ruta ni BD.
 *
 * `flags === null` significa que la consulta NO tiene ninguna serie que clasificar
 * (no hay fuente resuelta): se deja pasar porque la respuesta va a ir vacía de todos
 * modos, y cortar con 451 «por licencia» algo que no existe sería mentir sobre el
 * motivo. Con flags presentes, `null` en cualquier eje cierra.
 */
export function decidirServicio(flags: FlagsLicencia | null, monetiza: boolean): DecisionServicio {
  if (flags === null) return { servir: true, derivar: false };
  if (flags.redistribuible !== true) return { servir: false, flag: "redistribuible" };
  if (monetiza && flags.comercial !== true) return { servir: false, flag: "comercial" };
  return { servir: true, derivar: puedeDerivar(flags) };
}

/** Etiqueta corta del copyleft para créditos y leyendas. ODbL se distingue por el texto. */
export function etiquetaCopyleft(textoLicencia: string | null | undefined): string {
  return /odbl/i.test(textoLicencia ?? "") ? "ODbL" : "CC BY-SA";
}

/**
 * Marcas cortas de una licencia para un selector o una ficha: solo lo que cambia
 * una decisión o una obligación. Permisiva con evidencia → ninguna.
 */
export function marcasLicencia(
  f: FlagsLicencia | null | undefined,
  texto?: string | null,
  locale: Locale = "es",
): string[] {
  if (!f || f.clasificacion === null) return [t("nucleo.licencias.sinClasificar", undefined, locale)];
  const out: string[] = [];
  if (f.redistribuible !== true) out.push(t("nucleo.licencias.noRedistribuible", undefined, locale));
  if (f.derivable !== true) out.push(t("nucleo.licencias.noDerivable", undefined, locale));
  if (f.comercial !== true) out.push(t("nucleo.licencias.sinUsoComercial", undefined, locale));
  if (esCopyleft(f)) out.push(etiquetaCopyleft(texto));
  if (!licenciaConfirmada(f)) out.push(t("nucleo.licencias.porConfirmar", undefined, locale));
  return out;
}
