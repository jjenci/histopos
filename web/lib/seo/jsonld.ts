// ─────────────────────────────────────────────────────────────────────────────
// Datos estructurados (schema.org, JSON-LD) de una ficha pública: el lugar (`Place`, o su
// subtipo según la política de indexado), el conjunto de datos (`Dataset`, solo si la ficha
// enseña datos) y las migas (`BreadcrumbList`).
//
// La entrada es SOLO `FichaSeo`, es decir, lo que la licencia ya dejó servir (lo decide
// `lib/datos/licencia.ts`, a través de `destacadosSujeto` o de `servirDatos`) y lo que el HTML de la
// ficha enseña. Este módulo no consulta nada: por construcción no puede publicar
// una serie que la ficha no muestre, y las migas, el padre y los códigos son los visibles.
//
// Puro: sin BD ni React. Devuelve `null` si no hay `SITE_URL` o la ficha no es indexable
// (coherente con su `noindex`: no se anuncian datos estructurados de lo que no se indexa).
// ─────────────────────────────────────────────────────────────────────────────

import type { FichaSeo } from "@/lib/agentes/seo";
import { POLITICA_INDEXABLE } from "./indexable";
import { formatearValor } from "./metadatos";
import { LOCALE_DEFECTO, prefijoLocale, urlFicha, urlSitio } from "./sitio";
import { t } from "./textos";

export type JsonLd = Record<string, unknown>;

export interface OpcionesJsonLd {
  sitio?: string | null;
  locale?: string;
}

/** Quita lo que no aporta: `undefined`, `null`, cadenas vacías, arrays y objetos vacíos. */
function limpiar<T>(v: T): T | undefined {
  if (Array.isArray(v)) {
    const a = v.map(limpiar).filter((x) => x !== undefined);
    return (a.length > 0 ? a : undefined) as T | undefined;
  }
  if (v && typeof v === "object") {
    const o: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v)) {
      const l = limpiar(x);
      if (l !== undefined) o[k] = l;
    }
    return (Object.keys(o).length > 0 ? o : undefined) as T | undefined;
  }
  if (v === null || v === undefined) return undefined;
  if (typeof v === "string" && v.trim() === "") return undefined;
  if (typeof v === "number" && !Number.isFinite(v)) return undefined;
  return v;
}

/** Solo URL http(s): la BD puede traer cualquier cosa en `official_url`. */
function urlWeb(valor: string | null | undefined): string | undefined {
  if (!valor) return undefined;
  try {
    const u = new URL(valor.trim());
    return u.protocol === "http:" || u.protocol === "https:" ? u.href : undefined;
  } catch {
    return undefined;
  }
}

function tipoSchema(urnCanonico: string): "Country" | "AdministrativeArea" | "Place" {
  const esquema = urnCanonico.split(":")[1];
  return POLITICA_INDEXABLE.find((r) => r.esquema === esquema)?.schemaOrg ?? "Place";
}

function unicos<T>(xs: readonly T[]): T[] {
  return [...new Set(xs)];
}

/**
 * El grafo de la ficha, o `null` si no se debe anunciar nada (sin sitio, sin urn canónico,
 * o la política de indexado no deja entrar la ficha).
 */
export function jsonLdFicha(f: FichaSeo, opciones: OpcionesJsonLd = {}): JsonLd | null {
  const locale = opciones.locale ?? LOCALE_DEFECTO;
  const sitio = opciones.sitio === undefined ? urlSitio() : opciones.sitio;
  if (!sitio || !f.indexable || !f.urnCanonico) return null;
  const url = urlFicha(f.urnCanonico, locale, sitio);
  if (!url) return null;
  const nombre = f.ficha.nombre;
  const idLugar = `${url}#lugar`;

  const wikidata = f.ficha.codigos.find((c) => c.esquema === "wikidata" && /^Q\d+$/.test(c.codigo));
  const lugar: JsonLd = {
    "@type": tipoSchema(f.urnCanonico),
    "@id": idLugar,
    url,
    name: nombre,
    identifier: f.ficha.codigos.map((c) => ({ "@type": "PropertyValue", propertyID: c.esquema, value: c.codigo })),
    containedInPlace: f.padre
      ? { "@type": "Place", name: f.padre.nombre, url: urlFicha(f.padre.urn, locale, sitio) }
      : undefined,
    sameAs: wikidata ? [`https://www.wikidata.org/entity/${wikidata.codigo}`] : undefined,
  };

  const grafo: JsonLd[] = [lugar];

  if (f.datos.length > 0) {
    const licencias = unicos(f.fuentes.map((c) => c.licencia));
    const creditos = unicos(f.fuentes.flatMap((c) => (c.credito ? [c.credito] : [])));
    const proveedores = unicos(f.fuentes.flatMap((c) => (c.proveedor ? [c.proveedor] : [])));
    const anyos = f.datos.map((d) => d.anyo);
    const desde = Math.min(...anyos);
    const hasta = Math.max(...anyos);
    grafo.push({
      "@type": "Dataset",
      "@id": `${url}#datos`,
      url,
      name: t("seo.jsonld.dataset.nombre", { nombre }, locale),
      description: t(
        "seo.jsonld.dataset.descripcion",
        {
          nombre,
          nivel: (f.nivel ?? t("seo.nivel.defecto", {}, locale)).toLocaleLowerCase(locale),
          indicadores: f.datos.map((d) => d.indicador).join(", "),
        },
        locale,
      ),
      isAccessibleForFree: true,
      spatialCoverage: { "@id": idLugar },
      temporalCoverage: desde === hasta ? String(desde) : `${desde}/${hasta}`,
      variableMeasured: f.datos.map((d) => ({
        "@type": "PropertyValue",
        name: d.indicador,
        value: d.valor,
        unitText: d.unidad,
        description: `${formatearValor(d.valor, d.unidad, locale)}, ${t("seo.jsonld.dato.periodo", { anyo: d.periodo }, locale)}`,
      })),
      creator: proveedores.map((p) => ({ "@type": "Organization", name: p })),
      license: licencias.map((l) => ({ "@type": "CreativeWork", name: l })),
      creditText: creditos.join("; "),
      isBasedOn: f.fuentes.map((c) => ({
        "@type": "Dataset",
        name: c.fuente,
        url: urlWeb(c.urlOficial),
        creator: c.proveedor ? { "@type": "Organization", name: c.proveedor } : undefined,
      })),
    });
  }

  const migas: { name: string; item?: string }[] = [
    { name: t("seo.breadcrumb.inicio", {}, locale), item: `${sitio}${prefijoLocale(locale)}/` },
    ...f.ancestros.map((a) => ({ name: a.nombre, item: urlFicha(a.urn, locale, sitio) ?? undefined })),
    { name: nombre },
  ];
  grafo.push({
    "@type": "BreadcrumbList",
    "@id": `${url}#migas`,
    itemListElement: migas.map((m, i) => ({ "@type": "ListItem", position: i + 1, name: m.name, item: m.item })),
  });

  return limpiar({ "@context": "https://schema.org", "@graph": grafo }) ?? null;
}

/**
 * JSON listo para ir dentro de `<script type="application/ld+json">`: `<`, `>` y `&` (y los
 * separadores de línea de JS) escapados, para que un nombre con `</script>` no cierre la
 * etiqueta ni inyecte HTML.
 */
export function serializarJsonLd(datos: JsonLd): string {
  return JSON.stringify(datos)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}
