/**
 * Lo que se dice, en palabras, del periodo que pinta el mapa: de qué año es, qué
 * fuente lo sirve (y a cuál sustituye) y cuántas ubicaciones tienen dato.
 *
 *   «2022 · Eurostat · 19 de 19 con dato»
 *   «2023 · sin dato en Eurostat, se usa INE · 52 de 52 con dato»
 *   «1700 · sin dato»
 *
 * Es el texto de la región de avisos del lienzo (`AvisosVista`) y, sin la cobertura,
 * el `aria-valuetext` de la cinta del tiempo: una sola función para que el lector de
 * pantalla diga lo mismo al mover la cinta que al llegar el dato. Pura, sin React.
 */
import { t, formatearNumero, type ClaveI18n, type Locale } from "@/lib/i18n";
import type { MotivoSustitucion } from "@/lib/core/resolucionFuente";

export interface AvisoPeriodo {
  /** El periodo, ya rotulado: «2022», «44 a. C.», «Generales 2023». */
  periodo: string;
  /** Nombre de la fuente que lo sirve; ausente o `null` = no aplica o aún no se sabe. */
  fuente?: string | null;
  /** La fuente preferida a la que sustituye `fuente`, y por qué. */
  sustituye?: { fuente: string; motivo: MotivoSustitucion } | null;
  /** Ninguna fuente tiene dato en ese periodo. */
  sinDato?: boolean;
  /** Ubicaciones pintadas con dato, de cuántas. Sin ella no se dice nada de cobertura. */
  cobertura?: { conDato: number; total: number } | null;
}

/** Lo que cambia en la vista además del periodo: qué dato y a qué nivel. */
export interface AvisoVista {
  /** El dato con su expresión («PIB per cápita PPA»), o la lente si no hay dato. */
  dato: string;
  /** El nivel, en plural y como lo rotula el catálogo («Provincias»). */
  nivel: string;
  periodo: AvisoPeriodo;
}

const SEPARADOR = " · ";

const SUSTITUCION: Record<MotivoSustitucion, ClaveI18n> = {
  no_cubre_anio: "avisos.sustitucion.noCubreAnio",
  no_cubre_nivel: "avisos.sustitucion.noCubreNivel",
  no_disponible: "avisos.sustitucion.noDisponible",
};

/** «2022 · Eurostat · 19 de 19 con dato». */
export function textoAvisoPeriodo(a: AvisoPeriodo, locale: Locale = "es"): string {
  const partes = [a.periodo];
  if (a.sinDato) {
    // Sin dato no hay fuente que nombrar ni cobertura que contar: «0 de 52» solo
    // repetiría lo mismo con más palabras.
    partes.push(t("avisos.sinDato", undefined, locale));
    return partes.join(SEPARADOR);
  }
  if (a.fuente && a.sustituye) {
    partes.push(t(SUSTITUCION[a.sustituye.motivo], { de: a.sustituye.fuente, usada: a.fuente }, locale));
  } else if (a.fuente) {
    partes.push(a.fuente);
  }
  if (a.cobertura && a.cobertura.total > 0) {
    partes.push(
      t(
        "avisos.cobertura",
        {
          conDato: formatearNumero(a.cobertura.conDato, undefined, locale),
          total: formatearNumero(a.cobertura.total, undefined, locale),
        },
        locale,
      ),
    );
  }
  return partes.join(SEPARADOR);
}

/** «Ahora: Paro por provincias, 2024 · INE · 52 de 52 con dato». */
export function textoAvisoVista(v: AvisoVista, locale: Locale = "es"): string {
  return t(
    "avisos.ahora",
    { dato: v.dato, nivel: minusculaInicial(v.nivel), periodo: textoAvisoPeriodo(v.periodo, locale) },
    locale,
  );
}

/**
 * El resumen del mapa para `aria-describedby`: lo que se oye al llegar al lienzo.
 * «Mapa: Paro por provincias. 2024 · INE · 52 de 52 con dato.»
 */
export function textoResumenMapa(v: AvisoVista, locale: Locale = "es"): string {
  return t(
    "avisos.resumen",
    { dato: v.dato, nivel: minusculaInicial(v.nivel), periodo: textoAvisoPeriodo(v.periodo, locale) },
    locale,
  );
}

/** Una ubicación a la que llega el foco del teclado (modo «Ubicaciones» del mapa, §9.3 punto 2). */
export interface AvisoUbicacion {
  nombre: string;
  /** Su nivel en singular, como lo rotula el catálogo («Provincia»). */
  nivel?: string | null;
  /** Su valor, ya formateado («9,8 %»). `null` = sin dato; ausente = el mapa no pinta un valor. */
  valor?: string | null;
  /** El periodo y la fuente del valor: los mismos que dice la región al cambiar de año. */
  periodo?: AvisoPeriodo | null;
  /** Su puesto en el orden de la Tabla (desde 1), de cuántas. */
  posicion?: { indice: number; total: number } | null;
}

/** «Soria, provincia. 9,8 %. INE 2024. 3 de 52 en el orden actual». */
export function textoAvisoUbicacion(u: AvisoUbicacion, locale: Locale = "es"): string {
  const partes = [
    u.nivel ? t("avisos.ubicacion.nombreNivel", { nombre: u.nombre, nivel: minusculaInicial(u.nivel) }, locale) : u.nombre,
  ];
  if (u.valor === null) partes.push(t("avisos.ubicacion.sinValor", undefined, locale));
  else if (u.valor !== undefined && u.valor !== "") partes.push(u.valor);
  // «INE 2024»: la fuente y su periodo. Sin fuente (una elección, una fórmula), el periodo.
  const p = u.periodo;
  if (p?.periodo) partes.push(p.fuente && !p.sinDato ? `${p.fuente} ${p.periodo}` : p.periodo);
  if (u.posicion && u.posicion.total > 0) {
    partes.push(
      t(
        "avisos.ubicacion.posicion",
        {
          indice: formatearNumero(u.posicion.indice, undefined, locale),
          total: formatearNumero(u.posicion.total, undefined, locale),
        },
        locale,
      ),
    );
  }
  return partes.join(". ");
}

/**
 * «Provincias» → «provincias», para que quepa en mitad de la frase. Una sigla
 * («CCAA») se queda como está.
 */
function minusculaInicial(s: string): string {
  return /^\p{Lu}\p{Ll}/u.test(s) ? s.charAt(0).toLocaleLowerCase() + s.slice(1) : s;
}
