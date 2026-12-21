// ─────────────────────────────────────────────────────────────────────────────
// Qué licencia lleva un fichero exportado y cómo se escribe su cabecera. Puro.
//
// Un export (CSV, GeoJSON, PNG) sale de la app y pierde la leyenda: tiene que decir por
// sí mismo de qué fuentes sale, bajo qué licencia se entrega y dónde leer más. La regla
// (página «Licencia de las exportaciones»): la licencia más restrictiva de las fuentes
// manda, combinada con la misma lógica que ya usa la app (`combinarFlagsDe`).
//
// Los textos salen del diccionario (`legal.export.*`): el fichero va en el idioma de la
// página, como sus cabeceras (`lib/export/vista.ts`).
// ─────────────────────────────────────────────────────────────────────────────

import { t, type Locale } from "@/lib/i18n";
import { NOMBRE_PRODUCTO, RUTA_LICENCIAS } from "./identidad";
import {
  combinarFlagsDe,
  esCopyleft,
  etiquetaCopyleft,
  licenciaConfirmada,
  permiteUsoComercial,
  puedeDerivar,
  type FlagsLicencia,
} from "./licencias";

/** Una fuente citada en el fichero: lo que hace falta para la línea de la cabecera. */
export type FuenteCitada = {
  /** Cómo se cita (`creditoDe`): «INE — Padrón» o la fórmula que exija el proveedor. */
  credito: string;
  /** La licencia literal de la fuente, si se conoce. */
  licencia: string | null;
  /** Enlace a la fuente o a su licencia, si lo hay. */
  url: string | null;
  flags: FlagsLicencia | null;
};

export type LicenciaExport = {
  fuentes: FuenteCitada[];
  /** Qué tratamiento hizo la app (sumas, repartos, fórmulas); vacío si ninguno conocido. */
  tratamiento?: string | null;
};

/**
 * La licencia resultante, en una frase: lo que puede hacer quien reciba el fichero.
 * Copyleft si cualquier componente lo es; «por confirmar» si alguna no está confirmada.
 */
export function licenciaResultante(fuentes: readonly FuenteCitada[], locale: Locale = "es"): string {
  const flags = combinarFlagsDe(fuentes.map((f) => f.flags));
  if (!flags) return t("legal.export.resultante.sinClasificar", undefined, locale);
  const partes: string[] = [];
  if (esCopyleft(flags)) {
    const textos = fuentes.filter((f) => esCopyleft(f.flags)).map((f) => f.licencia);
    partes.push(t("legal.export.resultante.copyleft", { licencia: etiquetaCopyleft(textos.find(Boolean)) }, locale));
  } else {
    partes.push(t("legal.export.resultante.atribucion", undefined, locale));
  }
  if (!permiteUsoComercial(flags)) partes.push(t("legal.export.resultante.noComercial", undefined, locale));
  if (!puedeDerivar(flags)) partes.push(t("legal.export.resultante.sinDerivadas", undefined, locale));
  if (!licenciaConfirmada(flags)) partes.push(t("legal.export.resultante.porConfirmar", undefined, locale));
  return partes.join(" · ");
}

export function urlLicencias(sitio: string | null | undefined): string {
  return sitio ? `${sitio.replace(/\/$/, "")}${RUTA_LICENCIAS}` : RUTA_LICENCIAS;
}

/**
 * Las líneas de la cabecera del fichero (sin el `# `: cada formato lo pone a su manera).
 */
export function bloqueLicencia(
  o: {
    licencia: LicenciaExport;
    vista: string;
    fecha: string;
    /**
     * Las líneas de crédito de siempre (`useCreditos().lineas` y lo que exigen las lindes
     * históricas): van tal cual tras el título, porque algunas son el texto literal que fija
     * la fuente. La tabla de fuentes y licencias las completa, no las sustituye.
     */
    creditos?: readonly string[];
    /** Origen público del sitio para que el enlace sea absoluto; sin él, ruta relativa. */
    sitio?: string | null;
    producto?: string;
  },
  locale: Locale = "es",
): string[] {
  const producto = o.producto ?? NOMBRE_PRODUCTO;
  const out = [t("legal.export.titulo", { producto, fecha: o.fecha, vista: o.vista }, locale), ...(o.creditos ?? [])];
  out.push(t("legal.export.fuentes", undefined, locale));
  for (const f of o.licencia.fuentes) {
    const trozos = [f.credito, f.licencia, f.url].filter((x): x is string => !!x);
    out.push(`  - ${trozos.join(" · ")}`);
  }
  if (o.licencia.tratamiento) {
    out.push(t("legal.export.tratamiento", { producto, tratamiento: o.licencia.tratamiento }, locale));
  }
  out.push(t("legal.export.entrega", { licencia: licenciaResultante(o.licencia.fuentes, locale) }, locale));
  out.push(t("legal.export.mas", { url: urlLicencias(o.sitio) }, locale));
  return out;
}
