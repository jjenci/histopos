"use client";

// Ficha de una fuente: quién publica, bajo qué licencia y con qué crédito.
//
// La licencia va VERBATIM. Varias fuentes del catálogo arrastran condiciones sin
// confirmar («confirmar condiciones del dataset antes de activar») y resumirlas o
// traducirlas a «CC-BY» las daría por cerradas. Cuando la fuente no está en
// ingesta (`ingestion_status ≠ active`) se dice explícitamente. En otro idioma, su
// versión del catálogo (`meta.traduccion`), que es traducción y no resumen.

import { Badge } from "@/components/ui/Badge";
import { describirLicencia, licenciaPorConfirmar } from "@/lib/core/linaje";
import { esCopyleft, etiquetaCopyleft } from "@/lib/core/licencias";
import type { Locale } from "@/lib/i18n";
import { etiquetaCatalogo, etiquetaMetadato, etiquetaUnidad } from "@/lib/i18n/catalogo";
import { formatearFecha } from "@/lib/i18n/formato";
import { useLocale, useT } from "@/lib/i18n/navegacion";
import type { FuenteDataset, SerieProcedencia } from "@/lib/types";

function Fila({ etiqueta, children }: { etiqueta: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[5.5rem_1fr] gap-2 py-0.5">
      <dt className="text-fg-subtle">{etiqueta}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  );
}

function Enlace({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer noopener"
      className="text-accent underline underline-offset-2 hover:no-underline"
    >
      {children} ↗
    </a>
  );
}

/** Fecha de captura legible; el instante exacto no aporta y ocupa. */
function fecha(iso: string | null, locale: Locale): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : formatearFecha(d, undefined, locale);
}

export function FichaFuente({ fuente }: { fuente: FuenteDataset }) {
  const t = useT();
  const locale = useLocale();
  const porConfirmar = licenciaPorConfirmar(fuente);
  const flags = fuente.licencia.flags;
  const clasificada = !!flags && flags.clasificacion !== null;
  const sinRestricciones =
    clasificada && flags.redistribuible === true && flags.derivable === true &&
    flags.comercial === true && !esCopyleft(flags);
  return (
    <dl className="text-2xs leading-relaxed">
      <Fila etiqueta={t("analisis.fichaFuente.fuente")}>
        <span className="font-medium">{fuente.proveedor ?? fuente.sourceId}</span>
        {fuente.nombre && fuente.nombre !== fuente.proveedor && (
          <span className="text-fg-muted"> · {fuente.nombre}</span>
        )}
      </Fila>
      <Fila etiqueta={t("analisis.fichaFuente.licencia")}>
        <span>{etiquetaCatalogo("licencia", fuente.sourceId, "license", fuente.licencia.texto ?? "", locale)}</span>
        {porConfirmar && (
          <span className="ml-1.5 align-middle">
            <Badge tono="aviso">{t("analisis.fichaFuente.porConfirmar")}</Badge>
          </span>
        )}
      </Fila>
      {/* Los cuatro ejes (Bloque 5): lo que la app DECIDE con esta licencia. Sin
          clasificar se dice, porque «no consta» cierra la puerta al servir. */}
      <Fila etiqueta={t("analisis.fichaFuente.condiciones")}>
        <span
          className="inline-flex flex-wrap gap-1 align-middle"
          title={describirLicencia(flags, fuente.licencia.texto, locale)}
        >
          {!clasificada && <Badge tono="error">{t("analisis.fichaFuente.sinClasificar")}</Badge>}
          {clasificada && flags.redistribuible !== true && <Badge tono="error">{t("analisis.fichaFuente.noRedistribuible")}</Badge>}
          {clasificada && flags.derivable !== true && <Badge tono="error">{t("analisis.fichaFuente.noDerivable")}</Badge>}
          {clasificada && flags.comercial !== true && <Badge tono="aviso">{t("analisis.fichaFuente.sinUsoComercial")}</Badge>}
          {esCopyleft(flags) && <Badge tono="acento">{etiquetaCopyleft(fuente.licencia.texto)}</Badge>}
          {/* La más larga parte en dos líneas antes que salirse de la ficha de 320 px. */}
          {sinRestricciones && (
            <Badge tono="ok">
              <span className="whitespace-normal leading-snug">{t("analisis.fichaFuente.sinRestricciones")}</span>
            </Badge>
          )}
        </span>
      </Fila>
      {fuente.licencia.requerida && (
        <Fila etiqueta={t("analisis.fichaFuente.atribucion")}>
          <span>{fuente.licencia.atribucion ?? fuente.proveedor ?? fuente.sourceId}</span>
          <span className="text-fg-subtle"> {t("analisis.fichaFuente.obligatoria")}</span>
        </Fila>
      )}
      {fuente.urlOficial && (
        <Fila etiqueta={t("analisis.fichaFuente.origen")}>
          <Enlace href={fuente.urlOficial}>{new URL(fuente.urlOficial).hostname}</Enlace>
        </Fila>
      )}
    </dl>
  );
}

/** La ficha de una fuente más lo propio de la SERIE concreta que sirvió el dato. */
export function FichaSerie({ serie }: { serie: SerieProcedencia }) {
  const t = useT();
  const locale = useLocale();
  const capturado = fecha(serie.captura?.fetchedAt ?? null, locale);
  return (
    <div className="space-y-1">
      <FichaFuente fuente={serie.fuente} />
      <dl className="text-2xs leading-relaxed">
        {(serie.serieNombre || serie.serieExterna) && (
          <Fila etiqueta={t("analisis.fichaFuente.serie")}>
            {serie.serieNombre ?? "—"}
            {serie.serieExterna && (
              <span className="text-fg-subtle"> · {serie.serieExterna}</span>
            )}
          </Fila>
        )}
        {serie.variante && (
          <Fila etiqueta={t("analisis.fichaFuente.variante")}>
            {Object.entries(serie.variante)
              .map(([k, v]) => `${etiquetaMetadato(k, locale)}: ${etiquetaMetadato(v, locale)}`)
              .join(" · ")}
          </Fila>
        )}
        <Fila etiqueta={t("analisis.fichaFuente.periodo")}>
          {serie.periodo ?? "—"}
          {serie.tipoDato && serie.tipoDato !== "Definitivo" && (
            <span className="ml-1.5 align-middle">
              <Badge tono="aviso">{etiquetaMetadato(serie.tipoDato, locale)}</Badge>
            </span>
          )}
        </Fila>
        {serie.unidad && <Fila etiqueta={t("analisis.fichaFuente.unidad")}>{etiquetaUnidad(serie.unidad, locale)}</Fila>}
        {capturado && (
          <Fila etiqueta={t("analisis.fichaFuente.capturado")}>
            {capturado}
            {/* El hash identifica la captura exacta del raw lake de la que salió
                este número: es lo que permite reproducirlo. */}
            {serie.captura?.snapshotId && (
              <span className="text-fg-subtle"> · {serie.captura.snapshotId.slice(0, 8)}</span>
            )}
          </Fila>
        )}
        {serie.url && (
          <Fila etiqueta={t("analisis.fichaFuente.serieEn")}>
            <Enlace href={serie.url}>{new URL(serie.url).hostname}</Enlace>
          </Fila>
        )}
      </dl>
    </div>
  );
}
