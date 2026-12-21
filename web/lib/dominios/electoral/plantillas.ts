/**
 * Las plantillas de consulta del dominio electoral (`InterfazDominio.plantillasConsulta`): todas
 * leen votos, escaños o participación de la elección activa (o de otra, las cruzadas), así que
 * solo se ofrecen mirando una elección. Antes vivían en `lib/query/queryTemplates.ts` y se
 * elegían con `dominio === "elecciones"`; ahora las registra el dominio y Consultas las pide al
 * registro (`plantillasDeConsulta`), como las de cualquier otro.
 *
 * Sus valores por defecto —la sigla, las siglas de cada coalición y la elección de referencia de
 * las cruzadas— son de la jurisdicción de la elección que se mira (`elections.v_consulta_defecto`,
 * 183; fase 5, P10b): llegan con el catálogo electoral (`ConsultaDefecto`, `consultaDefectoDe`) y
 * los textos (`dominios.electoral.plantillas`) los reciben como parámetros. Sin valores por defecto
 * (sin catálogo) solo se ofrecen las que no necesitan ninguno; sin la elección de referencia cargada
 * (`eleccion_referencia_cargada`), no se ofrecen las cruzadas; y una plantilla de coalición sin sus
 * siglas en la jurisdicción, tampoco. `build(params)` sigue admitiendo `sigla`, `color`, `n` y `ref`.
 *
 * Puro y sin React: no lo importa el registro, solo la interfaz del dominio (`ui/index.tsx`).
 */
import { memoPorIdioma } from "@/lib/core/porIdioma";
import { t, type Locale } from "@/lib/i18n";
import type { PlantillaConsulta } from "@/lib/query/queryTemplates";
import { periodoDelCatalogo, type ConsultaDefecto } from "./catalogo";

/** Las plantillas de coalición: su id es el de sus textos y el de sus siglas en `coaliciones`. */
const COALICIONES = [
  { id: "bloqueDerecha", color: "#0ea5e9" },
  { id: "bloqueProgresista", color: "#e11d48" },
] as const;

/** Cómo se nombra la elección de referencia en los textos: su año y su fecha corta. */
interface Referencia {
  id: string;
  anio: string;
  /** «10N 2019», «November 2019» (`dominios.electoral.plantillas.fechaReferencia`). */
  fecha: string;
}

/** La elección de referencia de unos valores por defecto, si está cargada y en el catálogo. */
function referenciaDe(d: ConsultaDefecto, locale: Locale): Referencia | null {
  if (!d.eleccion_referencia || !d.eleccion_referencia_cargada) return null;
  const p = periodoDelCatalogo(d.eleccion_referencia);
  if (!p) return null;
  const [anio, mes, dia] = p.fecha.slice(0, 10).split("-");
  const fecha = new Date(Date.UTC(Number(anio), Number(mes) - 1, Number(dia)));
  // El día y el mes como los dice el idioma (sin lo que los separa: «10N», «November»), y el año.
  const opciones = Object.fromEntries(
    t("dominios.electoral.plantillas.formatoFechaReferencia", undefined, locale)
      .split(" ")
      .map((o) => o.split(":")),
  ) as Intl.DateTimeFormatOptions;
  const diaMes = new Intl.DateTimeFormat(locale, { ...opciones, timeZone: "UTC" })
    .formatToParts(fecha)
    .filter((x) => x.type !== "literal")
    .map((x) => x.value)
    .join("");
  return { id: d.eleccion_referencia, anio, fecha: `${diaMes} ${anio}` };
}

/** Las plantillas con unos valores por defecto (`null`: sin ellos, solo las que no necesitan ninguno). */
function construir(locale: Locale, d: ConsultaDefecto | null): PlantillaConsulta[] {
  const sigla = d?.sigla ?? null;
  const ref = d ? referenciaDe(d, locale) : null;
  const conSigla = (p: PlantillaConsulta): PlantillaConsulta[] => (sigla === null ? [] : [p]);
  const conRef = (p: PlantillaConsulta): PlantillaConsulta[] => (ref === null ? [] : [p]);
  const coaliciones = COALICIONES.flatMap(({ id, color }): PlantillaConsulta[] => {
    const siglas = d?.coaliciones[id];
    if (!siglas || siglas.length === 0) return [];
    const coalicion = siglas.join("+");
    return [
      {
        label: t(`dominios.electoral.plantillas.${id}.label`, { coalicion }, locale),
        description: t(`dominios.electoral.plantillas.${id}.descripcion`, { coalicion }, locale),
        build: () => ({
          label:          t(`dominios.electoral.plantillas.${id}.rotulo`, { coalicion }, locale),
          highlightColor: color,
          periodo:        null,
          nivel:          null,
          mode:           "match",
          gradientMetric: null,
          root: {
            kind: "leaf",
            condition: {
              metric: { kind: "coalicion_pct", siglas: [...siglas] },
              operator: "gte",
              value: 0.5,
            },
          },
        }),
      },
    ];
  });
  return [
    ...conSigla({
      label: t("dominios.electoral.plantillas.ganadas.label", undefined, locale),
      description: t("dominios.electoral.plantillas.ganadas.descripcion", undefined, locale),
      build: (p = {}) => ({
        label:          t("dominios.electoral.plantillas.ganadas.rotulo", { sigla: p.sigla ?? sigla! }, locale),
        highlightColor: p.color ?? "#3b82f6",
        periodo:        null,
        nivel:          null,
        mode:           "match",
        gradientMetric: null,
        root: {
          kind: "leaf",
          condition: { metric: { kind: "ganador" }, operator: "eq", value: p.sigla ?? sigla! },
        },
      }),
    }),
    ...conSigla({
      label: t("dominios.electoral.plantillas.noGanadas.label", undefined, locale),
      description: t("dominios.electoral.plantillas.noGanadas.descripcion", undefined, locale),
      build: (p = {}) => ({
        label:          t("dominios.electoral.plantillas.noGanadas.rotulo", { sigla: p.sigla ?? sigla! }, locale),
        highlightColor: "#ef4444",
        periodo:        null,
        nivel:          null,
        mode:           "match",
        gradientMetric: null,
        root: {
          kind: "not",
          child: {
            kind: "leaf",
            condition: { metric: { kind: "ganador" }, operator: "eq", value: p.sigla ?? sigla! },
          },
        },
      }),
    }),
    {
      label: t("dominios.electoral.plantillas.participacionBaja.label", undefined, locale),
      description: t("dominios.electoral.plantillas.participacionBaja.descripcion", undefined, locale),
      build: () => ({
        label:          t("dominios.electoral.plantillas.participacionBaja.rotulo", undefined, locale),
        highlightColor: "#ef4444",
        periodo:        null,
        nivel:          null,
        mode:           "match",
        gradientMetric: null,
        root: {
          kind: "leaf",
          condition: { metric: { kind: "participacion" }, operator: "lt", value: 0.6 },
        },
      }),
    },
    ...conSigla({
      label: t("dominios.electoral.plantillas.mayoria.label", undefined, locale),
      description: t("dominios.electoral.plantillas.mayoria.descripcion", undefined, locale),
      build: (p = {}) => ({
        label:          t("dominios.electoral.plantillas.mayoria.rotulo", { sigla: p.sigla ?? sigla! }, locale),
        highlightColor: p.color ?? "#8b5cf6",
        periodo:        null,
        nivel:          null,
        mode:           "match",
        gradientMetric: null,
        root: {
          kind: "leaf",
          condition: { metric: { kind: "pct_votos", sigla: p.sigla ?? sigla! }, operator: "gte", value: 0.5 },
        },
      }),
    }),
    ...coaliciones,
    {
      label: t("dominios.electoral.plantillas.masEscanos.label", undefined, locale),
      description: t("dominios.electoral.plantillas.masEscanos.descripcion", undefined, locale),
      build: (p = {}) => ({
        label:          t("dominios.electoral.plantillas.masEscanos.rotulo", { n: p.n ?? "6" }, locale),
        highlightColor: "#10b981",
        periodo:        null,
        nivel:          null,
        mode:           "match",
        gradientMetric: null,
        root: {
          kind: "leaf",
          condition: { metric: { kind: "escanos_total" }, operator: "gt", value: Number(p.n ?? 6) },
        },
      }),
    },
    {
      label: t("dominios.electoral.plantillas.censo.label", undefined, locale),
      description: t("dominios.electoral.plantillas.censo.descripcion", undefined, locale),
      build: () => ({
        label:          t("dominios.electoral.plantillas.censo.rotulo", undefined, locale),
        highlightColor: "#f59e0b",
        periodo:        null,
        nivel:          null,
        mode:           "gradient",
        gradientMetric: { kind: "censo" },
        root:           { kind: "and", children: [] },
      }),
    },
    {
      label: t("dominios.electoral.plantillas.participacion.label", undefined, locale),
      description: t("dominios.electoral.plantillas.participacion.descripcion", undefined, locale),
      build: () => ({
        label:          t("dominios.electoral.plantillas.participacion.rotulo", undefined, locale),
        highlightColor: "#6366f1",
        periodo:        null,
        nivel:          null,
        mode:           "gradient",
        gradientMetric: { kind: "participacion" },
        root:           { kind: "and", children: [] },
      }),
    },
    // ─── Cruzadas: contra la elección de referencia de la jurisdicción ─────────────
    ...conRef({
      label: t("dominios.electoral.plantillas.vuelco.label", { anio: ref?.anio }, locale),
      description: t("dominios.electoral.plantillas.vuelco.descripcion", { fecha: ref?.fecha }, locale),
      build: (p = {}) => ({
        label:          t("dominios.electoral.plantillas.vuelco.rotulo", { anio: ref?.anio }, locale),
        highlightColor: "#f97316",
        periodo:        null,
        nivel:          null,
        mode:           "match",
        gradientMetric: null,
        root: {
          kind: "leaf",
          condition: {
            metric: { kind: "flip_vs", periodo: p.ref ?? ref!.id },
            operator: "eq",
            value: 1,
          },
        },
      }),
    }),
    ...(sigla === null ? [] : conRef({
      label: t("dominios.electoral.plantillas.sube.label", { anio: ref?.anio }, locale),
      description: t("dominios.electoral.plantillas.sube.descripcion", { fecha: ref?.fecha }, locale),
      build: (p = {}) => ({
        label:          t("dominios.electoral.plantillas.sube.rotulo", { sigla: p.sigla ?? sigla, anio: ref?.anio }, locale),
        highlightColor: "#22c55e",
        periodo:        null,
        nivel:          null,
        mode:           "match",
        gradientMetric: null,
        root: {
          kind: "leaf",
          condition: {
            metric: { kind: "delta_pct_votos", sigla: p.sigla ?? sigla, periodo: p.ref ?? ref!.id },
            operator: "gt",
            value: 0.05,
          },
        },
      }),
    })),
    ...conRef({
      label: t("dominios.electoral.plantillas.deltaParticipacion.label", { anio: ref?.anio }, locale),
      description: t("dominios.electoral.plantillas.deltaParticipacion.descripcion", { fecha: ref?.fecha }, locale),
      build: (p = {}) => ({
        label:          t("dominios.electoral.plantillas.deltaParticipacion.rotulo", { anio: ref?.anio }, locale),
        highlightColor: "#0ea5e9",
        periodo:        null,
        nivel:          null,
        mode:           "gradient",
        gradientMetric: { kind: "delta_participacion", periodo: p.ref ?? ref!.id },
        root:           { kind: "and", children: [] },
      }),
    }),
  ];
}

const sinDefecto = memoPorIdioma((locale) => construir(locale, null));
const porDefecto = new WeakMap<ConsultaDefecto, (locale?: Locale) => PlantillaConsulta[]>();

/**
 * Las plantillas electorales con los valores por defecto `defecto` (los de la jurisdicción de la
 * elección que se mira, `consultaDefectoDe`), en el idioma pedido. La misma lista (misma identidad)
 * para los mismos valores y el mismo idioma.
 */
export function plantillasElectorales(locale: Locale, defecto: ConsultaDefecto | null): PlantillaConsulta[] {
  if (!defecto) return sinDefecto(locale);
  let m = porDefecto.get(defecto);
  if (!m) {
    m = memoPorIdioma((l) => construir(l, defecto));
    porDefecto.set(defecto, m);
  }
  return m(locale);
}
