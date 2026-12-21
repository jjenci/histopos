"use client";

import { textoVigenciaHist } from "@/lib/core/historico";
import { labelPrecision } from "@/lib/core/tooltip";
import { tieneInterpretacion } from "@/lib/core/cartografia";
import { useCartografias } from "@/lib/query/useCartografias";
import { useFuentesEntidad } from "@/lib/query/useFuentesEntidad";
import { textoValorHist } from "@/lib/dominios/historico/atribucionFronteras";
import type { FuenteHistDeEntidad } from "@/lib/types";
import { formatearNumero } from "@/lib/i18n/formato";
import { useLocale, useT } from "@/lib/i18n/navegacion";
import { EtiquetaBeta } from "@/components/ui/EtiquetaBeta";
import { manifiestoHistorico } from "@/lib/dominios/historico/manifiesto";
import type { ClaveI18n } from "@/lib/i18n";

/** Una fila de la tarjeta: se omite entera si la fuente no dice nada de eso. */
function Dato({ etiqueta, valor }: { etiqueta: ClaveI18n; valor: string | null | undefined }) {
  const t = useT();
  if (valor === null || valor === undefined || valor === "") return null;
  return (
    <>
      <dt className="text-fg-muted">{t(etiqueta)}</dt>
      <dd data-dato className="min-w-0 break-words text-fg">{valor}</dd>
    </>
  );
}

/**
 * La tarjeta de una fuente. Cada una lleva su propia procedencia y su licencia, porque lo que
 * se compara son afirmaciones de fuentes distintas: una tabla de nombres sin saber de quién es
 * cada uno no serviría para decidir a cuál creer.
 */
function TarjetaFuente({ f }: { f: FuenteHistDeEntidad }) {
  const t = useT();
  const locale = useLocale();
  return (
    <li className="min-w-[11rem] flex-1 rounded-md border border-border p-2" data-testid={`fuente-entidad-${f.interpretacion}`}>
      <p data-dato className="font-medium text-fg">{f.fuente}</p>
      <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5 text-2xs">
        <Dato etiqueta="fronterasHist.entidad.nombre" valor={f.nombre} />
        <Dato
          etiqueta="fronterasHist.entidad.vigencia"
          valor={textoVigenciaHist({ desde: f.vigenciaDesde, hasta: f.vigenciaHasta, precision: f.precision }, locale)}
        />
        <Dato etiqueta="fronterasHist.entidad.precision" valor={f.precision ? labelPrecision(f.precision, locale) : null} />
        <Dato etiqueta="fronterasHist.entidad.certeza" valor={textoValorHist("certeza", f.certainty, locale)} />
        <Dato etiqueta="fronterasHist.entidad.relacion" valor={textoValorHist("relacion", f.relacion, locale)} />
        <Dato etiqueta="fronterasHist.entidad.metodo" valor={textoValorHist("metodo", f.metodo, locale)} />
        <Dato etiqueta="fronterasHist.entidad.solape" valor={f.iou === null ? null : formatearNumero(f.iou, { maximumFractionDigits: 2 }, locale)} />
        <Dato etiqueta="fronterasHist.entidad.confianza" valor={textoValorHist("confianza", f.confidence, locale)} />
        <Dato etiqueta="fronterasHist.entidad.evidencia" valor={f.evidencia} />
        <Dato etiqueta="fronterasHist.entidad.procedencia" valor={f.srcRef ?? f.locator} />
      </dl>
      {f.atribucion && <p data-dato className="mt-1 text-2xs text-fg-subtle">{f.atribucion}</p>}
      {f.aviso && <p data-dato title={f.aviso} className="mt-0.5 line-clamp-3 text-2xs text-fg-subtle">{f.aviso}</p>}
      <div className="mt-0.5 flex flex-wrap gap-x-2 text-2xs">
        {f.licencia &&
          (f.licenciaUrl ? (
            <a href={f.licenciaUrl} target="_blank" rel="noreferrer" className="text-accent hover:underline" data-dato>
              {f.licencia}
            </a>
          ) : (
            <span data-dato className="text-fg-subtle">{f.licencia}</span>
          ))}
        {f.origenUrl && (
          <a href={f.origenUrl} target="_blank" rel="noreferrer" className="text-accent hover:underline">
            {t("fronterasHist.entidad.origen")}
          </a>
        )}
      </div>
    </li>
  );
}

/**
 * «Qué dice cada fuente»: la misma entidad en la misma fecha según OHM, Cliopatria, CShapes…,
 * lado a lado. Solo pinta lo que `hist.equivalencia` da por la misma entidad: la identidad no
 * se deduce aquí, y una unidad sin equivalencia no sale, porque no se sabe que hable de esto.
 *
 * Se calla si solo responde OHM: no hay nada que comparar, y la ficha de OHM ya lo cuenta.
 * Las no comerciales con el flag apagado no llegan, las filtra el servidor.
 */
export default function SeccionFuentesEntidad({
  entidadId,
  asOf,
}: {
  entidadId: number | null | undefined;
  asOf: string | null | undefined;
}) {
  const t = useT();
  const { fuentes, cargando, error } = useFuentesEntidad(entidadId, asOf);
  const { cartografiaDe } = useCartografias();
  if (!entidadId || !asOf) return null;
  if (cargando) {
    return <div className="px-4 py-3 border-b border-border text-xs text-fg-subtle">{t("fronterasHist.entidad.cargando")}</div>;
  }
  if (error) {
    return <div className="px-4 py-3 border-b border-border text-xs text-fg-subtle">{t("fronterasHist.entidad.fallo")}</div>;
  }
  // Por las capacidades de su cartografía: alguna con fecha y con interpretación propia.
  const deInterpretacion = (id: string) => {
    const c = cartografiaDe(id);
    return c?.conFecha === true && tieneInterpretacion(c);
  };
  if (!fuentes.some((f) => deInterpretacion(f.interpretacion))) return null;
  return (
    <section className="px-4 py-3 border-b border-border text-xs" data-testid="fuentes-entidad">
      <h3 className="font-semibold uppercase tracking-wide text-2xs text-fg-subtle">
        {t("fronterasHist.entidad.titulo")}
        <EtiquetaBeta dominio={manifiestoHistorico.id} />
      </h3>
      <ul className="mt-1.5 flex gap-2 overflow-x-auto pb-1">
        {fuentes.map((f) => (
          <TarjetaFuente key={f.interpretacion} f={f} />
        ))}
      </ul>
    </section>
  );
}
