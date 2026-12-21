// ─────────────────────────────────────────────────────────────────────────────
// Editar el número de un AGREGADO (grupo, fusión, total del ámbito).
//
// Un agregado no es una ubicación de la BD: no tiene dónde guardar un override. Lo
// que sí tiene son miembros, y el valor del agregado sale de ellos por una regla
// conocida (`indicadorAgg`). Editarlo es, por tanto, repartir el cambio entre los
// miembros de forma que el agregado recompuesto dé EXACTAMENTE el valor escrito:
//
//   · `suma`            → cada miembro con dato se escala por `nuevo/actual`; la suma
//                         escala con ellos.
//   · `media_ponderada` → el mismo factor a cada miembro: Σ(k·v·p)/Σp = k·Σ(v·p)/Σp,
//                         así que la media ponderada sale escalada sin tocar los pesos.
//   · `no_agregable`    → el agregado no existe (se omite), así que no hay nada que
//                         editar.
//
// Excepción al factor: miembros de SIGNO OPUESTO (saldos, variaciones) que se cancelan
// —|agregado| por debajo del 10 % de Σ|miembros|— o un factor negativo. El factor sale
// entonces de una diferencia casi nula y multiplicaría cada miembro por decenas, o les
// daría la vuelta a todos. Se reparte la DIFERENCIA sumando: en suma, `Δ/n` a cada
// miembro con dato; en media, `Δ` a cada uno (Σ((v+Δ)·p)/Σp = media + Δ). El agregado
// sigue dando exactamente el valor escrito.
//
// Los miembros SIN dato no se tocan: inventarles un valor sería publicar un número que
// nadie observó. Con el agregado a cero (o sin él) el factor no está definido: en suma
// se reparte a partes iguales entre los miembros con dato; en media, cada miembro toma
// el valor nuevo (la media de iguales es ese valor). Es una decisión, no una
// derivación; la UI lo enseña como cualquier otra edición.
// ─────────────────────────────────────────────────────────────────────────────

import type { IndicadorAgg } from "./indicadores";
import { memoPorIdioma } from "./porIdioma";
import { t } from "@/lib/i18n";

export interface MiembroEditable {
  codigo: string;
  /** Valor actual del miembro para el campo; `null` = sin dato (no se toca). */
  valor: number | null;
}

export type MotivoReparto =
  /** Número índice: el agregado se omite y no hay nada que repartir. */
  | "no_agregable"
  /** Ningún miembro con dato. */
  | "sin_miembros"
  /** Algún miembro con dato es a su vez una reconstrucción (no tiene override propio). */
  | "miembro_reconstruido"
  /** Alguna serie implicada no permite obras derivadas. */
  | "licencia"
  /**
   * El campo es de un dominio, que lo reparte con su propio editor (con una elección, «Editar»,
   * que sabe de circunscripciones): el núcleo solo reparte indicadores (ELL-27).
   */
  | "dominio";

export type ResultadoReparto =
  | { ok: true; escrituras: Array<{ codigo: string; valor: number }> }
  | { ok: false; motivo: MotivoReparto };

export const motivoRepartoLabels = memoPorIdioma((locale): Record<MotivoReparto, string> => ({
  no_agregable: t("nucleo.repartoEdicion.noAgregable", undefined, locale),
  sin_miembros: t("nucleo.repartoEdicion.sinMiembros", undefined, locale),
  miembro_reconstruido: t("nucleo.repartoEdicion.miembroReconstruido", undefined, locale),
  licencia: t("nucleo.repartoEdicion.licencia", undefined, locale),
  dominio: t("nucleo.repartoEdicion.dominio", undefined, locale),
}));

/**
 * Por debajo de esta fracción |saldo| / Σ|miembros| se considera que los miembros de
 * signo opuesto se CANCELAN y el factor `nuevo/actual` ya no dice nada de ellos.
 */
const UMBRAL_CANCELACION = 0.1;

export function repartirEdicion(args: {
  miembros: MiembroEditable[];
  regla: IndicadorAgg;
  valorNuevo: number;
  /** Valor actual del agregado (el que la celda enseñaba). */
  valorActual: number | null;
}): ResultadoReparto {
  const { regla, valorNuevo, valorActual } = args;
  if (regla.modo === "no_agregable") return { ok: false, motivo: "no_agregable" };
  const conDato = args.miembros.filter(
    (m): m is MiembroEditable & { valor: number } => typeof m.valor === "number" && Number.isFinite(m.valor),
  );
  if (conDato.length === 0) return { ok: false, motivo: "sin_miembros" };

  const factorDefinido =
    typeof valorActual === "number" && Number.isFinite(valorActual) && valorActual !== 0;

  if (factorDefinido) {
    const k = valorNuevo / valorActual;
    // Con miembros de signo opuesto el agregado es un SALDO, y escalar deja de tener
    // sentido en cuanto se cancelan (+5 y −5,1 llevados a 2 serían −100 y +102) o el
    // factor es negativo (cada miembro cambiaría de signo). Ahí el cambio se reparte
    // sumando; ver la cabecera.
    const bruto = conDato.reduce((s, m) => s + Math.abs(m.valor), 0);
    const signosMixtos = conDato.some((m) => m.valor > 0) && conDato.some((m) => m.valor < 0);
    if (signosMixtos && (k < 0 || Math.abs(valorActual) < UMBRAL_CANCELACION * bruto)) {
      const delta = valorNuevo - valorActual;
      const porMiembro = regla.modo === "suma" ? delta / conDato.length : delta;
      return { ok: true, escrituras: conDato.map((m) => ({ codigo: m.codigo, valor: m.valor + porMiembro })) };
    }
    return { ok: true, escrituras: conDato.map((m) => ({ codigo: m.codigo, valor: m.valor * k })) };
  }
  // Factor indefinido: ver la cabecera.
  const porMiembro = regla.modo === "suma" ? valorNuevo / conDato.length : valorNuevo;
  return { ok: true, escrituras: conDato.map((m) => ({ codigo: m.codigo, valor: porMiembro })) };
}
