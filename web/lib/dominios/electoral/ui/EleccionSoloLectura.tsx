"use client";

// Los paneles electorales con una elección que NO se simula (tarea 12; fase 5, P5: la que no
// tiene una regla que reproduzca lo publicado, decisión 9). No se reparte nada: Reparto enseña
// los escaños PUBLICADOS (y cuánto cubren de la cámara), Pactos solo si lo publicado es la
// cámara entera, y Editar, la simulación y las reglas se apagan con el motivo escrito.
//
// Senado, europeas y municipales (tarea 11) entran por aquí también, con lo que dice
// `capacidadesEleccion`: el Senado y las europeas, su hemiciclo sin Pactos; las
// municipales, el pleno del ayuntamiento elegido en el mapa, con su mayoría.

import { useMemo } from "react";
import { useAppStore } from "@/lib/store";
import type { CapacidadesEleccion } from "@/lib/core/eleccion";
import { capacidadesEleccion } from "../capacidades";
import { useVersionCatalogoElectoral } from "../useVersionCatalogo";
import {
  escanosDeCircunscripcion,
  mayoriaAbsoluta,
  textoCobertura,
  textoPleno,
  type EscanoPartido,
  type EscanosCircunscripcion,
} from "../escanosPublicados";
import { useEscanosPublicados } from "@/lib/query/useEscanosPublicados";
import Hemiciclo from "./Hemiciclo";
import { BotonFuenteElectoral } from "@/components/procedencia/LinajePopover";
import { LoadingRow } from "@/components/ui/Spinner";
import { formatearNumero } from "@/lib/i18n/formato";
import { useLocale, useT } from "@/lib/i18n/navegacion";
import type { Eleccion } from "@/lib/types";
import type { ResultadoAmbito } from "@/lib/dominios/electoral/tipos";

/**
 * Las capacidades de la elección activa, leídas del store (`eleccionActiva`, que fija la
 * coherencia de la vista al llegar la lista) y del catálogo electoral (se recalculan cuando
 * llega). Sin fila todavía, simulable: lo de siempre.
 */
export function useCapacidadesEleccion(): CapacidadesEleccion & { eleccion: Eleccion | null } {
  const eleccion = useAppStore((s) => s.eleccionActiva) ?? null;
  const locale = useLocale();
  const version = useVersionCatalogoElectoral();
  return useMemo(
    () => ({ ...capacidadesEleccion(eleccion, locale), eleccion }),
    // `version`: las capacidades se leen del registro, que cambia cuando llega el catálogo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [eleccion, locale, version],
  );
}

/** El motivo de un panel apagado. Se PINTA: un panel vacío sin explicación es un callejón. */
export function MotivoApagado({ titulo, motivo }: { titulo: string; motivo: string | null }) {
  return (
    <div className="h-full overflow-y-auto p-3 text-sm" role="note" aria-label={titulo}>
      <p className="text-2xs uppercase tracking-wide text-fg-subtle">{titulo}</p>
      <p className="mt-1 text-xs leading-snug text-fg-muted">{motivo}</p>
    </div>
  );
}

/** La lista de partidos con sus escaños. */
function ListaEscanos({ items, mayoria }: { items: EscanoPartido[]; mayoria?: number }) {
  const t = useT();
  return (
    <ul className="space-y-1">
      {items.map((p) => (
        <li key={p.sigla} className="flex items-center gap-2 text-xs">
          <span className="block w-3 h-3 rounded-xs shrink-0" style={{ background: p.color }} aria-hidden />
          <span className="flex-1 truncate">{p.sigla}</span>
          <span className="num font-semibold">{p.escanos}</span>
          {mayoria !== undefined && p.escanos >= mayoria && <span className="text-2xs text-accent">{t("paneles.soloLectura.mayoriaSola")}</span>}
        </li>
      ))}
    </ul>
  );
}

/** El pleno del municipio elegido en el mapa, o `null` si no hay ninguno elegido. */
function usePleno(listas: ResultadoAmbito[][] | null): EscanosCircunscripcion | null {
  const codigo = useAppStore((s) => s.selectedCodigo);
  return useMemo(() => (codigo && listas ? escanosDeCircunscripcion(listas, codigo) : null), [codigo, listas]);
}

/** Reparto en solo lectura: el hemiciclo de los escaños publicados, con su cobertura. */
export function RepartoPublicado({ eleccion, motivo }: { eleccion: Eleccion; motivo: string | null }) {
  const t = useT();
  const locale = useLocale();
  const { escanos, listas, loading } = useEscanosPublicados(eleccion);
  const pleno = usePleno(listas);
  if (loading || !escanos) return <LoadingRow label={t("paneles.soloLectura.cargandoEscanos")} />;
  if (capacidadesEleccion(eleccion, locale).reparto === "por_circunscripcion") {
    return <RepartoPorAyuntamiento eleccion={eleccion} motivo={motivo} pleno={pleno} resumen={escanos.porPartido} />;
  }
  const cobertura = textoCobertura(escanos, eleccion, locale);
  const total = escanos.esperados ?? escanos.total;
  return (
    <div className="h-full overflow-y-auto p-3 space-y-3 text-sm">
      <p className="text-2xs leading-snug text-fg-muted" role="note">
        {motivo}
      </p>
      <Hemiciclo items={escanos.porPartido} total={total} />
      {cobertura && (
        <p className="text-xs text-fg-subtle num" aria-label={t("paneles.soloLectura.coberturaEscanos")}>
          {cobertura}
        </p>
      )}
      <ListaEscanos items={escanos.porPartido} />
      <BotonFuenteElectoral eleccionId={eleccion.id} etiqueta={t("paneles.soloLectura.fuenteEscanos")} />
    </div>
  );
}

/**
 * Reparto de unas municipales: cada ayuntamiento es su propia cámara. Con un municipio
 * elegido, su pleno; sin él, los concejales de toda España por partido (unos 67.000:
 * un hemiciclo de eso no se lee) y la indicación de elegir uno.
 */
function RepartoPorAyuntamiento({
  eleccion,
  motivo,
  pleno,
  resumen,
}: {
  eleccion: Eleccion;
  motivo: string | null;
  pleno: EscanosCircunscripcion | null;
  resumen: EscanoPartido[];
}) {
  const t = useT();
  const locale = useLocale();
  const total = resumen.reduce((t, p) => t + p.escanos, 0);
  return (
    <div className="h-full overflow-y-auto p-3 space-y-3 text-sm">
      <p className="text-2xs leading-snug text-fg-muted" role="note">
        {motivo}
      </p>
      {pleno ? (
        <>
          <p className="text-xs font-semibold">{t("paneles.soloLectura.plenoDe", { nombre: pleno.nombre })}</p>
          <Hemiciclo items={pleno.porPartido} total={pleno.esperados ?? pleno.total} />
          <p className="text-xs text-fg-subtle num" aria-label={t("paneles.soloLectura.coberturaPleno")}>
            {textoPleno(pleno, locale)}
          </p>
          <ListaEscanos items={pleno.porPartido} />
        </>
      ) : (
        <>
          <p className="text-xs text-fg-muted" role="status">
            {t("paneles.soloLectura.eligeMunicipio")}
          </p>
          <p className="text-xs text-fg-subtle num" aria-label={t("paneles.soloLectura.concejalesAria")}>
            {t("paneles.soloLectura.concejales", { total: formatearNumero(total, undefined, locale) })}
          </p>
          <ListaEscanos items={resumen} />
        </>
      )}
      <BotonFuenteElectoral eleccionId={eleccion.id} etiqueta={t("paneles.soloLectura.fuenteConcejales")} />
    </div>
  );
}

/**
 * Pactos en solo lectura: solo con la cámara entera publicada hay mayoría que calcular
 * (la mitad más uno). Si lo publicado no la cubre, apagado con el porqué. El Senado y
 * las europeas no tienen Pactos (`capacidadesEleccion`); las municipales, el del pleno
 * elegido, con la mayoría de su magnitud legal.
 */
export function PactosPublicados({ eleccion, motivo }: { eleccion: Eleccion; motivo: string | null }) {
  const t = useT();
  const locale = useLocale();
  const cap = capacidadesEleccion(eleccion, locale);
  const { escanos, listas, loading } = useEscanosPublicados(cap.pactos ? eleccion : null);
  const pleno = usePleno(listas);
  const titulo = t("paneles.registro.pactos.titulo");
  if (!cap.pactos) return <MotivoApagado titulo={titulo} motivo={cap.motivoPactos} />;
  if (loading || !escanos) return <LoadingRow label={t("paneles.soloLectura.cargandoEscanos")} />;
  if (cap.reparto === "por_circunscripcion") {
    if (!pleno) {
      return <MotivoApagado titulo={titulo} motivo={t("paneles.soloLectura.eligeMunicipioMayoria")} />;
    }
    const magnitud = pleno.esperados ?? pleno.total;
    const mayoria = mayoriaAbsoluta(magnitud);
    return (
      <div className="h-full overflow-y-auto p-3 space-y-3 text-sm">
        <p className="text-xs font-semibold">{t("paneles.soloLectura.plenoDe", { nombre: pleno.nombre })}</p>
        <Hemiciclo items={pleno.porPartido} total={magnitud} mayoria={mayoria} />
        <p className="text-xs text-fg-subtle num">
          {t("paneles.soloLectura.mayoriaDe", { mayoria, total: magnitud })}
        </p>
        <ListaEscanos items={pleno.porPartido} mayoria={mayoria} />
      </div>
    );
  }
  if (!escanos.completo) {
    const cobertura = textoCobertura(escanos, eleccion, locale);
    const sinCamara = cobertura
      ? t("paneles.soloLectura.sinCamaraCobertura", { cobertura })
      : t("paneles.soloLectura.sinCamara");
    return (
      <MotivoApagado
        titulo={titulo}
        motivo={`${motivo ?? ""} ${sinCamara}`.trim()}
      />
    );
  }
  const mayoria = mayoriaAbsoluta(escanos.total);
  return (
    <div className="h-full overflow-y-auto p-3 space-y-3 text-sm">
      <p className="text-2xs leading-snug text-fg-muted" role="note">
        {motivo}
      </p>
      <Hemiciclo items={escanos.porPartido} total={escanos.total} mayoria={mayoria} />
      <p className="text-xs text-fg-subtle num">
        {t("paneles.soloLectura.mayoriaDe", { mayoria, total: escanos.total })}
      </p>
      <ListaEscanos items={escanos.porPartido} mayoria={mayoria} />
    </div>
  );
}
