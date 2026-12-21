/**
 * Los descriptores de las medidas del núcleo (`lib/core/medida.ts`): el indicador y la fórmula.
 * Son las que la app sabe leer sin ningún dominio; el catálogo sin instalar tiene solo estas.
 */
import { t } from "@/lib/i18n";
import { claveEfectiva } from "./claveIndicador";
import { indicadoresPorOrdenDestacado } from "./destacadas";
import { esAgregable, evaluarFormula, nombreFormula, origenFormula, sanearFormula } from "./formula";
import { indicadorAgg } from "./indicadores";
import type { AgregacionMedida, DescriptorMedida, MedidaNucleo } from "./medida";
import { resolverAlias, versionMetaDato } from "./metaDato";
import { PREFIJO_INDICADOR, SEP_MEDIDA, textoInseguro } from "./textoMedida";
import { claveDeRanura, valorDe } from "./fila";

type Indicador = Extract<MedidaNucleo, { kind: "indicador" }>;
type MedidaFormula = Extract<MedidaNucleo, { kind: "formula" }>;

/**
 * La clave de la celda de un indicador en una fila (`claveDeRanura` de su clave efectiva), por
 * medida: se lee una vez por fila y por pintado, y la clave efectiva depende del registro de
 * metadatos (`versionMetaDato`), así que se guarda con la versión con que se calculó.
 */
const CLAVE_EN_FILA = new WeakMap<Indicador, { version: number; clave: string }>();

function claveEnFila(m: Indicador): string {
  const version = versionMetaDato();
  const memo = CLAVE_EN_FILA.get(m);
  if (memo && memo.version === version) return memo.clave;
  const clave = claveDeRanura(claveEfectiva(m.codigo, m.dimensiones));
  CLAVE_EN_FILA.set(m, { version, clave });
  return clave;
}

/** El de la clave de una fórmula: `fx:<id>`. */
const PREFIJO_FORMULA = "fx";

/**
 * Indicador (esquema `indicadores`): dato por ubicación, enriquecido en `item.indicadores` bajo
 * su clave efectiva. Su regla de agregación es dato del catálogo (`indicadorAgg`): la del `kind`
 * no afirma ninguna.
 */
export const MEDIDA_INDICADOR: DescriptorMedida<Indicador> = {
  kind: "indicador",
  dominio: null,
  tipo: "numero",
  agregacion: "no_agregable",
  agregacionDe(m): AgregacionMedida {
    // Una suma se suma y una media ponderada se RECOMPONE (Σ valor·peso / Σ peso).
    const modo = indicadorAgg(m.codigo, m.dimensiones).modo;
    return modo === "suma" ? "suma" : modo === "media_ponderada" ? "recomponer" : "no_agregable";
  },
  reglaAgregacion(m, locale) {
    // Con su expresión: el PIB total se suma y el per cápita se promedia.
    const agg = indicadorAgg(m.codigo, m.dimensiones);
    if (agg.modo === "media_ponderada") return t("nucleo.metrics.regla.mediaPonderada", { peso: agg.peso }, locale);
    if (agg.modo === "no_agregable") return t("nucleo.metrics.regla.noAgregable", undefined, locale);
    return t("nucleo.metrics.regla.sumaUbicaciones", undefined, locale);
  },
  pintado: "coropleta",
  // También en la Dispersión: cualquier par de datos numéricos (dos indicadores, o un indicador
  // y el % de un partido).
  ofrecidaEn: new Set(["dato", "tabla", "dispersion", "consulta"]),
  param: "indicador",
  label: (m, locale) => t("nucleo.metrics.label.indicador", { codigo: m.codigo ?? "" }, locale),
  optionLabel: (locale) => t("nucleo.metrics.opcion.indicador", undefined, locale),
  prefijo: PREFIJO_INDICADOR,
  // Solo el código: variante, periodo, dataset y edición son del `DatoActivo` y viajan en sus
  // propios parámetros del enlace.
  aTexto: (m) => (textoInseguro(m.codigo) ? null : `${PREFIJO_INDICADOR}${SEP_MEDIDA}${m.codigo}`),
  deTexto(resto) {
    if (!resto) return undefined;
    // Un enlace compartido antes de la fusión del PIB trae el código retirado
    // (`?d=ind:pib_ppp`). Se traduce aquí: los enlaces no se pueden enumerar, así
    // que ninguno se rompe nunca.
    const { codigo, dimensiones } = resolverAlias(resto);
    return {
      kind: "indicador",
      codigo,
      ...(dimensiones ? { dimensiones: dimensiones as Record<string, string> } : {}),
    };
  },
  // Con su expresión: el PIB y el PIB per cápita son dos datos distintos.
  clave: (m, dims) =>
    `${PREFIJO_INDICADOR}${SEP_MEDIDA}${claveEfectiva(m.codigo, dims === undefined ? m.dimensiones : dims)}`,
  validar: (raw) => (typeof raw.codigo === "string" && raw.codigo !== "" ? (raw as Indicador) : null),
  // Sin código previo, el primero que el catálogo ofrece (`orden_destacado`). Sin él (BD anterior
  // a la 163, o antes de que llegue el bloque `meta`), vacío: «indicador…», que el selector admite.
  crear: (prev) => ({
    kind: "indicador",
    codigo: (prev as { codigo?: string } | null)?.codigo ?? indicadoresPorOrdenDestacado()[0] ?? "",
  }),
  // Su celda en la fila: la de su clave de medida sin `dims` (`claveDeRanura` de su clave efectiva).
  leer: (fila, m) => valorDe(fila, claveEnFila(m)),
  ranura: (m) => claveEnFila(m),
};

/**
 * Fórmula (tarea 10): se calcula al leer, sobre las ranuras de sus operandos. Se RECOMPONE desde
 * sus operandos agregados, nunca se suma; con un índice entre ellos no tiene agregado. Lleva su
 * árbol dentro, así que no viaja en un enlace: se comparte por escenario.
 */
export const MEDIDA_FORMULA: DescriptorMedida<MedidaFormula> = {
  kind: "formula",
  dominio: null,
  tipo: "numero",
  // Una fórmula cuya raíz es «% de» se formatea como porcentaje.
  tipoDe: (m) => (m.formula.raiz.tipo === "op" && m.formula.raiz.op === "pct_de" ? "porcentaje" : "numero"),
  agregacion: "recomponer",
  agregacionDe: (m) => (esAgregable(m.formula) ? "recomponer" : "no_agregable"),
  reglaAgregacion: (m, locale) =>
    t(
      esAgregable(m.formula) ? "nucleo.metrics.regla.recompuesta" : "nucleo.metrics.regla.noAgregableIndice",
      undefined,
      locale,
    ),
  pintado: "coropleta",
  ofrecidaEn: new Set(["dato"]),
  param: "formula",
  label: (m, locale) => nombreFormula(m.formula, [], locale),
  optionLabel: (locale) => t("nucleo.metrics.opcion.calculo", undefined, locale),
  aTexto: () => null,
  deTexto: () => undefined,
  // Por id: editar la fórmula en el catálogo no la convierte en otro dato.
  clave: (m) => `${PREFIJO_FORMULA}${SEP_MEDIDA}${m.formula.id}`,
  // Se sanea el árbol entero (topes, constantes, caracteres).
  validar(raw) {
    const formula = sanearFormula(raw.formula);
    return formula ? { kind: "formula", formula } : null;
  },
  // No se llega a una fórmula cambiando de kind: se elige del catálogo de Cálculos. Si alguien
  // lo pide, se conserva la que hubiera.
  crear: (prev) => (prev?.kind === "formula" ? prev : null),
  leer: (fila, m) => evaluarFormula(fila, m.formula),
  origen: (fila, m) => origenFormula(fila, m.formula),
};

/** Las medidas del núcleo, en orden de oferta. */
export const MEDIDAS_NUCLEO: readonly DescriptorMedida[] = [MEDIDA_INDICADOR, MEDIDA_FORMULA];
