"use client";

import { Link, useLocale, useT } from "@/lib/i18n/navegacion";
import { LicenciaFuente } from "@/components/map/LicenciaFuente";
import { EtiquetaBeta } from "@/components/ui/EtiquetaBeta";
import { manifiestoHistorico } from "@/lib/dominios/historico/manifiesto";
import { entidadIdDe } from "@/lib/core/itemsDesdeGeom";
import { textoAnio, textoVigenciaHist } from "@/lib/core/historico";
import { labelPrecision, labelTipoEntidad } from "@/lib/core/tooltip";
import { urnAPath } from "@/lib/agentes/urn";
import { etiquetaCatalogo } from "@/lib/i18n/catalogo";
import { textoValorHist } from "@/lib/dominios/historico/atribucionFronteras";
import { useFronterasHist } from "@/lib/query/useFronterasHist";
import type { GeoFeatureCollection } from "@/lib/types";

const texto = (v: unknown): string | null => (typeof v === "string" && v ? v : null);

/**
 * Lo que se sabe de una unidad de una fuente histórica: lo que dice la fuente y nada más.
 *
 * Es una ficha mínima a propósito. Una unidad de Cliopatria o de CShapes no es una entidad del
 * catálogo: el gwcode 710 es Qing, la República y la RPC a la vez, así que no se le buscan
 * códigos, gobiernos ni relaciones. Si `hist.equivalencia` la da por la misma que una entidad,
 * trae su `entidad_id`, y entonces sí se enlaza a esa ficha; si no, se dice que no la hay. Lo
 * que no se hace nunca es deducirla por el nombre.
 */
export default function SeccionUnidadHist({ propiedades }: { propiedades: GeoFeatureCollection["features"][number]["properties"] | null | undefined }) {
  const t = useT();
  const locale = useLocale();
  const { principal, creditos } = useFronterasHist();
  if (!propiedades) return null;
  const credito = creditos.find((c) => c.rol === "principal");
  const entidadId = entidadIdDe(propiedades);
  const tipo = texto(propiedades.tipo);
  const etiquetaTipo = texto(propiedades.tipo_etiqueta);
  const tipoLeido = tipo
    ? labelTipoEntidad(
        tipo,
        etiquetaTipo ? etiquetaCatalogo("hist_vocab", `polity_kind/${tipo}`, "label", etiquetaTipo, locale) : etiquetaTipo,
        locale,
      )
    : null;
  const precision = texto(propiedades.precision);
  const certeza = textoValorHist("certeza", texto(propiedades.certainty), locale);
  const procedencia = texto(propiedades.src_ref) ?? texto(propiedades.locator);
  const instantanea = typeof propiedades.instantanea === "number" ? propiedades.instantanea : null;
  const licencia = texto(propiedades.licencia) ?? principal?.licencia ?? null;

  return (
    <section className="px-4 py-3 border-b border-border text-xs" data-testid="ficha-unidad-hist">
      <h3 className="font-semibold uppercase tracking-wide text-2xs text-fg-subtle">
        {t("fronterasHist.unidad.titulo")}
        <EtiquetaBeta dominio={manifiestoHistorico.id} />
      </h3>
      <dl className="mt-1.5 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
        <dt className="text-fg-muted">{t("fronterasHist.unidad.nombre")}</dt>
        <dd data-dato className="text-fg">{String(propiedades.nombre ?? "")}</dd>
        <dt className="text-fg-muted">{t("fronterasHist.unidad.fuente")}</dt>
        <dd data-dato className="text-fg">{principal?.nombre ?? texto(propiedades.fuente)}</dd>
        {instantanea !== null ? (
          <>
            <dt className="text-fg-muted">{t("fronterasHist.unidad.instantanea")}</dt>
            <dd className="text-fg num">{textoAnio(instantanea, locale)}</dd>
          </>
        ) : (
          <>
            <dt className="text-fg-muted">{t("fronterasHist.unidad.vigencia")}</dt>
            <dd className="text-fg num">
              {textoVigenciaHist(
                {
                  desde: texto(propiedades.vigencia_desde),
                  hasta: texto(propiedades.vigencia_hasta),
                  precision,
                },
                locale,
              )}
            </dd>
          </>
        )}
        {tipoLeido && (
          <>
            <dt className="text-fg-muted">{t("fronterasHist.unidad.tipo")}</dt>
            <dd className="text-fg">{tipoLeido}</dd>
          </>
        )}
        {precision && (
          <>
            <dt className="text-fg-muted">{t("fronterasHist.unidad.precision")}</dt>
            <dd className="text-fg">{labelPrecision(precision, locale)}</dd>
          </>
        )}
        {certeza && (
          <>
            <dt className="text-fg-muted">{t("fronterasHist.unidad.certeza")}</dt>
            <dd className="text-fg">{certeza}</dd>
          </>
        )}
        {licencia && (
          <>
            <dt className="text-fg-muted">{t("fronterasHist.unidad.licencia")}</dt>
            <dd data-dato className="text-fg">{licencia}</dd>
          </>
        )}
        {procedencia && (
          <>
            <dt className="text-fg-muted">{t("fronterasHist.unidad.procedencia")}</dt>
            <dd data-dato className="min-w-0 break-words text-fg-muted">{procedencia}</dd>
          </>
        )}
      </dl>
      {credito && (
        <div className="mt-1.5">
          <p data-dato className="text-2xs text-fg-subtle">{credito.atribucion}</p>
          <LicenciaFuente credito={credito} recortarAviso />
        </div>
      )}
      {entidadId !== undefined ? (
        <p className="mt-1.5 text-2xs text-fg-muted" data-testid="unidad-con-entidad">
          {t("fronterasHist.unidad.conEntidad")}{" "}
          <Link href={`/explorador/${urnAPath(`entidad:id:${entidadId}`)}`} className="text-accent hover:underline">
            {t("fronterasHist.unidad.verEntidad")}
          </Link>
        </p>
      ) : (
        <p className="mt-1.5 text-2xs text-fg-muted" data-testid="unidad-sin-entidad">
          {t("fronterasHist.unidad.sinEntidad")}
        </p>
      )}
    </section>
  );
}
