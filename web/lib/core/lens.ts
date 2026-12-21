// ─────────────────────────────────────────────────────────────────────────────
// Descriptor de lens (Fase 1) — fuente única de etiquetas y leyenda.
//
// Hoy el rótulo de cada lens está duplicado y DESINCRONIZADO entre `DatosPanel` y
// `BottomBar` (la leyenda no contempla `podio`/`query`). Este descriptor centraliza
// `label` (rótulo corto del eje "Mapa") y `leyenda` (texto del BottomBar) para cada
// `Lens.kind`.
// ─────────────────────────────────────────────────────────────────────────────

import type { Lens } from "@/lib/store/types";
import { t, type Locale } from "@/lib/i18n";
import { memoPorIdioma } from "@/lib/core/porIdioma";
import { coloresPorClase } from "@/lib/core/clasesDato";
import type { Fila } from "@/lib/core/fila";
import { catalogo, type QueryMetric, type TemaLente } from "@/lib/core/medida";
import { coloresCategoricos, esMedidaCategorica } from "@/lib/core/categoria";

/** Lo que la leyenda necesita saber del mapa además de la lente. */
export interface ContextoLeyenda {
  /** El nivel que se pinta: a nivel país el mapa político lleva colores de atlas. */
  nivel?: string;
}

export interface LensDescriptor {
  /** Rótulo corto para el lector de coordenada (eje "Mapa"). */
  label: (lens: Lens) => string;
  /** Texto de leyenda (BottomBar). */
  leyenda: (lens: Lens, ctx?: ContextoLeyenda) => string;
}

export const lensDescriptors = memoPorIdioma((locale): Record<Lens["kind"], LensDescriptor> => ({
  ganador: {
    label: () => t("nucleo.lens.ganador.label", undefined, locale),
    leyenda: () => t("nucleo.lens.ganador.leyenda", undefined, locale),
  },
  "ganador-gradual": {
    label: () => t("nucleo.lens.ganadorGradual.label", undefined, locale),
    leyenda: () => t("nucleo.lens.ganadorGradual.leyenda", undefined, locale),
  },
  participacion: {
    label: () => t("nucleo.lens.participacion.label", undefined, locale),
    leyenda: () => t("nucleo.lens.participacion.leyenda", undefined, locale),
  },
  podio: {
    // El puesto no se escribe igual en cada idioma («Podio 2º», «Podium #2»): va en la frase.
    label: (l) =>
      l.kind === "podio"
        ? t("nucleo.lens.podio.labelPuesto", { rank: l.rank }, locale)
        : t("nucleo.lens.podio.label", undefined, locale),
    leyenda: (l) =>
      l.kind === "podio"
        ? t("nucleo.lens.podio.leyendaPuesto", { rank: l.rank }, locale)
        : t("nucleo.lens.podio.label", undefined, locale),
  },
  politico: {
    label: () => t("nucleo.lens.politico.label", undefined, locale),
    leyenda: (_l, ctx) =>
      t(ctx?.nivel === "pais" ? "leyenda.politico.barraAtlas" : "leyenda.politico.barraVecinas", undefined, locale),
  },
  gobierno: {
    label: () => t("nucleo.lens.gobierno.label", undefined, locale),
    leyenda: () => t("nucleo.lens.gobierno.leyenda", undefined, locale),
  },
  query: {
    label: () => t("nucleo.lens.query.label", undefined, locale),
    leyenda: () => t("nucleo.lens.query.leyenda", undefined, locale),
  },
}));

/** @deprecated usa lensDescriptors(locale) */
export const LENS_DESCRIPTORS = lensDescriptors("es");

// Una lente que este build no conoce (un escenario guardado por uno más nuevo) no debe
// tumbar la cabecera: `LENS_DESCRIPTORS[kind]` sería `undefined` y la llamada, un TypeError.
const DESCRIPTOR_DESCONOCIDO: LensDescriptor = {
  label: () => "—",
  leyenda: () => "",
};

function descriptorDe(lens: Lens, locale: Locale): LensDescriptor {
  return (lensDescriptors(locale) as Partial<Record<string, LensDescriptor>>)[lens.kind] ?? DESCRIPTOR_DESCONOCIDO;
}

/** Rótulo corto de la lens activa (eje "Mapa"). */
export function lensLabel(lens: Lens, locale: Locale = "es"): string {
  return descriptorDe(lens, locale).label(lens);
}

/** Texto de leyenda de la lens activa (BottomBar). */
export function lensLeyenda(lens: Lens, ctx?: ContextoLeyenda, locale: Locale = "es"): string {
  return descriptorDe(lens, locale).leyenda(lens, ctx);
}

// ─── Los colores de una lente (fase 5, P6b) ─────────────────────────────────
//
// Un solo camino de color en el mapa: una lente que pinta lo que dicen las filas (las del dominio
// electoral: ganador, ventaja, podio, participación) da su {clave → color} aquí, fuera del mapa, y
// el lienzo se lo pasa al mapa como `coloresOverride`, igual que los de un dato, una consulta, unas
// clases o el Gobierno. El mapa no sabe qué es un ganador ni una participación.

/**
 * ¿La lente da sus propios colores desde las filas (`DescriptorLente.colores` o `clases`)? `false`
 * para las del núcleo (el mapa político colorea la geometría) y para la consulta y el Gobierno, y
 * para una lente de un dominio apagado o que nadie registra.
 */
export function pintaColoresDeLente(lens: Lens): boolean {
  const d = catalogo().lente(lens.kind);
  return !!d && (d.colores !== undefined || d.clases !== undefined || medidaCategoricaDeLente(lens) !== null);
}

/**
 * La medida CATEGÓRICA que pinta la lente (fase 6, H5): la de su `valor` si es de `tipo:
 * "categoria"`. Una lente así no necesita `colores` ni `clases`: el camino general la pinta con el
 * color de la categoría de cada unidad (`coloresCategoricos`), marca lo heredado
 * (`marcaHeredados`) y la leyenda es la categórica. `null` si no pinta una medida categórica (o si
 * declara sus propios `colores`, que mandan).
 */
export function medidaCategoricaDeLente(lens: Lens): QueryMetric | null {
  const d = catalogo().lente(lens.kind);
  if (!d || d.colores || d.clases) return null;
  const m = d.valor?.(lens) ?? null;
  return m && esMedidaCategorica(m) ? m : null;
}

/**
 * Los colores de la lente para `filas`: los suyos (`colores`) o, si pinta una medida numérica por
 * clases (`clases`), los de su clasificación por el mecanismo general (`coloresPorClase`), cada
 * clase en la rampa del tema. `null` si la lente no da colores propios (`pintaColoresDeLente`).
 */
export function coloresDeLente(
  lens: Lens,
  filas: readonly Fila[],
  tema: TemaLente,
): Array<{ clave: string; color: string }> | null {
  const d = catalogo().lente(lens.kind);
  if (!d) return null;
  const porClases = d.clases?.(lens);
  if (porClases) {
    const { medida, clases } = porClases;
    const leer = catalogo().medida(medida.kind);
    if (!leer) return null;
    return coloresPorClase(filas, (f) => leer.leer(f, medida), clases, tema.seq);
  }
  if (d.colores) return d.colores(lens, filas, tema);
  const categorica = medidaCategoricaDeLente(lens);
  return categorica ? coloresCategoricos(filas, categorica) : null;
}

/**
 * Qué filas tienen un valor que enseñe la lente (`DescriptorLente.conValor`); `null` si la lente no
 * lo dice (entonces vale tener color).
 */
export function conValorDeLente(lens: Lens): ((fila: Fila) => boolean) | null {
  return catalogo().lente(lens.kind)?.conValor ?? null;
}
