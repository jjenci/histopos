import type { QueryDef, QueryMetric } from "@/lib/store/types";
import type { IdDominio } from "@/lib/core/medida";
import { catalogo } from "@/lib/core/medida";
import type { InterfazRegistrada } from "@/lib/dominios/interfaz";
import type { CtxConsulta } from "@/lib/dominios/tipos";
import { t, type Locale } from "@/lib/i18n";

/**
 * Una plantilla de consulta: lo que ofrece la lista «Plantillas» de Consultas y la consulta que
 * construye. El `label` de lo que construye (`build`) se guarda con la consulta, en el idioma en
 * que se creó: es un nombre que el usuario puede cambiar, como el que él mismo escribe.
 */
export interface PlantillaConsulta {
  label: string;
  description: string;
  build: (params?: Record<string, string>) => Omit<QueryDef, "id">;
}

/**
 * Las plantillas del DATO que se mira, construidas sobre su medida: lo único que se puede
 * preguntar de antemano de cualquier dato es «dónde supera (o no llega a) un umbral» y
 * «píntalo en gradiente». El umbral arranca en 0 y lo ajusta el usuario en la condición.
 */
export function plantillasDelDato(metrica: QueryMetric, nombre?: string, locale: Locale = "es"): PlantillaConsulta[] {
  const dato = nombre ?? (metrica.kind === "indicador" ? metrica.codigo : metrica.kind);
  return [
    {
      label: t("datos.plantillas.dato.porEncima.label", { dato }, locale),
      description: t("datos.plantillas.dato.porEncima.descripcion", undefined, locale),
      build: () => ({
        label:          t("datos.plantillas.dato.porEncima.rotulo", { dato }, locale),
        highlightColor: "#2563eb",
        periodo:        null,
        nivel:          null,
        mode:           "match",
        gradientMetric: null,
        root: { kind: "leaf", condition: { metric: metrica, operator: "gte", value: 0 } },
      }),
    },
    {
      label: t("datos.plantillas.dato.porDebajo.label", { dato }, locale),
      description: t("datos.plantillas.dato.porDebajo.descripcion", undefined, locale),
      build: () => ({
        label:          t("datos.plantillas.dato.porDebajo.rotulo", { dato }, locale),
        highlightColor: "#e11d48",
        periodo:        null,
        nivel:          null,
        mode:           "match",
        gradientMetric: null,
        root: { kind: "leaf", condition: { metric: metrica, operator: "lt", value: 0 } },
      }),
    },
    {
      label: t("datos.plantillas.dato.gradiente.label", { dato }, locale),
      description: t("datos.plantillas.dato.gradiente.descripcion", undefined, locale),
      build: () => ({
        label:          t("datos.plantillas.dato.gradiente.rotulo", { dato }, locale),
        highlightColor: "#f59e0b",
        periodo:        null,
        nivel:          null,
        mode:           "gradient",
        gradientMetric: metrica,
        root:           { kind: "and", children: [] },
      }),
    },
  ];
}

/**
 * ¿Tiene plantillas del dato la medida que se mira? Las del núcleo que se ofrecen en una consulta
 * (un indicador; una fórmula no se elige en una condición). Las de una medida de dominio, si las
 * quiere, las aporta su dominio (`InterfazDominio.plantillasConsulta`).
 */
function conPlantillasDelDato(m: QueryMetric): boolean {
  const d = catalogo().medida(m.kind);
  return !!d && d.dominio === null && d.ofrecidaEn.has("consulta");
}

/**
 * Las plantillas que ofrece Consultas mirando lo que se mira, con la misma regla para todos los
 * dominios: las que registra el dominio activo (`interfaz.plantillasConsulta`; el electoral, las
 * de votos y escaños) y las del dato del núcleo que se mira (`plantillasDelDato`). Sin dato y
 * sin dominio, ninguna. Si solo hay de un lado, la misma lista que da ese lado.
 */
export function plantillasDeConsulta(
  interfaz: Pick<InterfazRegistrada, "plantillasConsulta">,
  activo: IdDominio | null,
  ctx: CtxConsulta,
): readonly PlantillaConsulta[] {
  const delDominio = interfaz.plantillasConsulta(activo, ctx);
  const delDato = ctx.medida && conPlantillasDelDato(ctx.medida) ? plantillasDelDato(ctx.medida, ctx.nombre, ctx.locale) : [];
  if (delDato.length === 0) return delDominio;
  return delDominio.length === 0 ? delDato : [...delDominio, ...delDato];
}

export function instantiateTemplate(
  t: PlantillaConsulta,
  params?: Record<string, string>,
): QueryDef {
  return { id: Math.random().toString(36).slice(2, 10), ...t.build(params) };
}
