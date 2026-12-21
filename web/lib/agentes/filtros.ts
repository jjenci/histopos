// ─────────────────────────────────────────────────────────────────────────────
// Los cuatro ejes del explorador, leídos de la URL y aplicados a TODAS las
// facetas a la vez:
//
//   tiempo     todos · un año (`anyo`) · un intervalo (`desde`/`hasta`). Filtra
//              observaciones por año, y relaciones, fronteras e hijas por
//              SOLAPAMIENTO de vigencia, no por igualdad: una relación de
//              1833-1978 es visible pidiendo 1900.
//   agente     `q` (búsqueda), `padre` (urn), `clase` (territorio | …).
//   datos      `indicador`, `fuente`.
//   relaciones `relacion` (tipo de arista).
//
// Puro: sin fetch ni React, para que la ruta y el componente lean lo mismo.
// ─────────────────────────────────────────────────────────────────────────────

export interface FiltrosAgentes {
  desde: number | null;
  hasta: number | null;
  q: string | null;
  padre: string | null;
  clase: string | null;
  fuente: string | null;
  indicador: string | null;
  relacion: string | null;
}

export const FILTROS_VACIOS: FiltrosAgentes = {
  desde: null,
  hasta: null,
  q: null,
  padre: null,
  clase: null,
  fuente: null,
  indicador: null,
  relacion: null,
};

/** El histórico llega al año 6; el futuro no interesa más allá de un siglo. */
const ANYO_MIN = -5000;
const ANYO_MAX = 2200;
const TEXTO_MAX = 200;

function anyo(v: string | null | undefined): number | null {
  if (v === null || v === undefined || v.trim() === "") return null;
  const n = Number(v);
  if (!Number.isInteger(n) || n < ANYO_MIN || n > ANYO_MAX) return null;
  return n;
}

function texto(v: string | null | undefined): string | null {
  if (v === null || v === undefined) return null;
  const t = v.trim();
  if (t === "" || t.length > TEXTO_MAX) return null;
  return t;
}

type Fuente = URLSearchParams | Record<string, string | undefined>;

function leer(sp: Fuente, k: string): string | null {
  return sp instanceof URLSearchParams ? sp.get(k) : (sp[k] ?? null);
}

export function leerFiltros(sp: Fuente): FiltrosAgentes {
  const unAnyo = anyo(leer(sp, "anyo"));
  let desde = unAnyo ?? anyo(leer(sp, "desde"));
  let hasta = unAnyo ?? anyo(leer(sp, "hasta"));
  // Un intervalo al revés no es un error del usuario que merezca un 400: se endereza.
  if (desde !== null && hasta !== null && desde > hasta) [desde, hasta] = [hasta, desde];
  return {
    desde,
    hasta,
    q: texto(leer(sp, "q")),
    padre: texto(leer(sp, "padre")),
    clase: texto(leer(sp, "clase")),
    fuente: texto(leer(sp, "fuente")),
    indicador: texto(leer(sp, "indicador")),
    relacion: texto(leer(sp, "relacion")),
  };
}

/** Los filtros de vuelta a la URL, omitiendo los vacíos. Un año suelto viaja
 *  como `anyo`, no como `desde=hasta`. */
export function filtrosAParams(f: Partial<FiltrosAgentes>): URLSearchParams {
  const p = new URLSearchParams();
  if (f.desde != null && f.hasta != null && f.desde === f.hasta) p.set("anyo", String(f.desde));
  else {
    if (f.desde != null) p.set("desde", String(f.desde));
    if (f.hasta != null) p.set("hasta", String(f.hasta));
  }
  for (const k of ["q", "padre", "clase", "fuente", "indicador", "relacion"] as const) {
    const v = f[k];
    if (v) p.set(k, v);
  }
  return p;
}

/** El intervalo de años como fechas ISO para un `daterange` semiabierto
 *  `[desde-01-01, (hasta+1)-01-01)`. Sin extremo → null (rango abierto). Un año
 *  negativo se formatea como `0500-01-01 BC`, que Postgres entiende. */
export function rangoFechas(f: Pick<FiltrosAgentes, "desde" | "hasta">): {
  desde: string | null;
  hasta: string | null;
} {
  return {
    desde: f.desde === null ? null : fechaDeAnyo(f.desde),
    hasta: f.hasta === null ? null : fechaDeAnyo(f.hasta + 1),
  };
}

function fechaDeAnyo(a: number): string {
  if (a <= 0) return `${String(1 - a).padStart(4, "0")}-01-01 BC`;
  return `${String(a).padStart(4, "0")}-01-01`;
}

/** ¿Hay algún eje activo? Para el chip de «filtros aplicados». */
export function hayFiltros(f: FiltrosAgentes): boolean {
  return numFiltros(f) > 0;
}

/** Cuántos ejes están puestos: lo que dice el botón «Filtros (N)» de la barra plegada en móvil. */
export function numFiltros(f: FiltrosAgentes): number {
  return Object.values(f).filter((v) => v !== null).length;
}
