// ─────────────────────────────────────────────────────────────────────────────
// CÓMO SE ESCRIBE QUIÉN GOBIERNA (fase 6, H7: de `lib/core/lenteGobierno.ts`, que se fue con el camino
// propio de la lente). Lo que la lente Gobierno, el Inspector y la Historia escriben de un mandato: el
// gobernante con su partido, el cargo y desde cuándo, por qué no hay partido y de dónde salen los
// datos. Lee el DETALLE de la celda de gobierno (`filas.d` de `/api/datos`, `DetalleGobierno`). Puro.
// ─────────────────────────────────────────────────────────────────────────────

import type { GobiernoEn, PartidoMandato } from "@/lib/queries";
import { COLOR_SIN_CATEGORIA } from "@/lib/core/categoria";
import { etiquetaRol } from "@/lib/dominios/historico/gobierno";
import { textoFechaHist } from "@/lib/core/historico";
import { enMinuscula } from "@/lib/core/unidadDeNivel";
import type { GobiernoFicha } from "@/lib/core/tooltip";
import type { CeldaDeUnidad } from "@/lib/core/unidadesDeLente";
import { t, type ClaveI18n, type Locale } from "@/lib/i18n";

/** Lo que viaja en `filas.d` de una celda de gobierno: el mandato menos lo que ya dice la fila. */
export type DetalleGobierno = Omit<GobiernoEn, "clave" | "entidadId" | "heredado">;

/** Un mandato como lo escriben la leyenda, el hover y el Inspector: el detalle y si es de la unidad superior. */
export type MandatoEn = DetalleGobierno & { heredado: boolean };

/** El mandato de una celda de gobierno; `null` sin detalle. */
export function mandatoDeCelda(c: CeldaDeUnidad | undefined | null): MandatoEn | null {
  const d = c?.detalle as DetalleGobierno | null | undefined;
  return d ? { ...d, heredado: c!.heredadoDe !== null } : null;
}

/** El rótulo de una posición en minúscula, para ir detrás de la sigla: «derecha». */
function posicionEnTexto(label: string | null | undefined): string | null {
  if (!label) return null;
  return enMinuscula(label);
}

/**
 * El partido de un mandato como va entre paréntesis detrás del nombre: «PP, derecha»,
 * o «PP» sin posición. `null` si no hay ni sigla ni nombre.
 */
export function textoPartido(
  p: Pick<PartidoMandato, "sigla" | "nombre" | "posicionLabel"> | null | undefined,
): string | null {
  if (!p) return null;
  const nombre = p.sigla ?? p.nombre;
  if (!nombre) return null;
  const pos = posicionEnTexto(p.posicionLabel);
  return pos ? `${nombre}, ${pos}` : nombre;
}

/** El color de una unidad con gobierno conocido: el de su partido, o el gris de «sin categoría». */
export function colorDeGobierno(g: Pick<GobiernoEn, "partido">): string {
  return g.partido?.color ?? COLOR_SIN_CATEGORIA;
}

export const ATRIBUCION_WIKIDATA = "Wikidata (CC0)";

/** La atribución de unos mandatos: Wikidata si alguno sale de allí, editorial si alguno lo es. */
export function atribucionGobierno(
  gobiernos: Iterable<Pick<GobiernoEn, "licencias" | "fuenteMandato" | "fuentePartido">>,
  locale: Locale = "es",
): string[] {
  let wikidata = false;
  let editorial = false;
  for (const g of gobiernos) {
    if (g.licencias.includes("CC0-1.0") || g.fuenteMandato === "Wikidata" || g.fuentePartido === "Wikidata") wikidata = true;
    if (g.licencias.includes("editorial")) editorial = true;
  }
  return [
    ...(wikidata ? [ATRIBUCION_WIKIDATA] : []),
    ...(editorial ? [t("nucleo.lenteGobierno.atribucionEditorial", undefined, locale)] : []),
  ];
}

const MOTIVOS_SIN_PARTIDO: Record<string, ClaveI18n> = {
  ambiguo: "nucleo.lenteGobierno.motivoAmbiguo",
  sin_afiliacion: "nucleo.lenteGobierno.motivoSinAfiliacion",
};

/** Por qué no hay partido, para el `title`; `null` si lo hay. */
export function motivoSinPartido(g: Pick<GobiernoEn, "partido" | "motivoPartido">, locale: Locale = "es"): string | null {
  if (g.partido) return null;
  return t(MOTIVOS_SIN_PARTIDO[g.motivoPartido ?? ""] ?? MOTIVOS_SIN_PARTIDO.sin_afiliacion, undefined, locale);
}

/**
 * «José María Aznar (PP, derecha)»; sin posición «X (PP)»; sin partido «X (sin partido
 * conocido)»; sin nombre, el QID de la persona. Si el mandato es de la unidad superior,
 * lo dice: «… · gobierno de Cataluña».
 */
export function textoGobernante(
  g: Pick<GobiernoEn, "persona" | "qidPersona" | "partido" | "heredado" | "origen">,
  locale: Locale = "es",
): string {
  const quien = g.persona ?? g.qidPersona ?? "—";
  const partido = g.partido
    ? textoPartido({ sigla: g.partido.sigla, nombre: g.partido.nombre, posicionLabel: g.partido.posicionLabel })
    : null;
  const base = `${quien} (${partido ?? t("nucleo.lenteGobierno.sinPartidoConocido", undefined, locale)})`;
  return g.heredado && g.origen.nombre
    ? t("nucleo.lenteGobierno.gobiernoDe", { base, origen: g.origen.nombre }, locale)
    : base;
}

/** «Jefatura de Gobierno · desde 4 may 1996»: el cargo y desde cuándo. */
export function notaGobernante(g: Pick<GobiernoEn, "rol" | "desde" | "precision">, locale: Locale = "es"): string {
  const rol = etiquetaRol(g.rol, locale);
  if (!g.desde) return rol;
  return t("nucleo.lenteGobierno.notaDesde", { rol, fecha: textoFechaHist(g.desde, g.precision, "inicio", locale) }, locale);
}

/** La fila «Gobierno» de la ficha de hover de una ubicación, de su celda de gobierno. */
export function fichaGobierno(celda: CeldaDeUnidad | undefined, cargando: boolean, locale: Locale = "es"): GobiernoFicha {
  const g = mandatoDeCelda(celda);
  if (!g) return { texto: t(cargando ? "nucleo.lenteGobierno.cargando" : "nucleo.lenteGobierno.sinDatos", undefined, locale) };
  return { texto: textoGobernante(g, locale), color: colorDeGobierno(g), nota: notaGobernante(g, locale) };
}

/** La atribución de las celdas pintadas (sus detalles). */
export function atribucionDeDetalles(detalles: readonly unknown[], locale: Locale): string[] {
  return atribucionGobierno(
    detalles.filter((d): d is DetalleGobierno => !!d && typeof d === "object"),
    locale,
  );
}
