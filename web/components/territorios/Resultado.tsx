"use client";

import { AlertTriangle, ArrowRightLeft } from "lucide-react";
import {
  URL_PROCEDIMIENTO_EDITORIAL,
  avisoFuenteSoloLectura,
  avisosUnicos,
  conEnlaces,
  textoComoCorregir,
  type ResultadoGestion,
} from "@/lib/core/territorios";
import { useLocale, useT } from "@/lib/i18n/navegacion";

/** Texto con sus URL como enlaces (el 409 de solo lectura lleva la del procedimiento). */
export function TextoConEnlaces({ texto }: { texto: string }) {
  return (
    <>
      {conEnlaces(texto).map((trozo, i) =>
        trozo.url ? (
          <a key={i} href={trozo.texto} target="_blank" rel="noreferrer" className="underline break-all">
            {trozo.texto}
          </a>
        ) : (
          <span key={i}>{trozo.texto}</span>
        ),
      )}
    </>
  );
}

/** Aviso de que la fuente destino espeja a OHM en esta entidad (la operación queda desactivada). */
export function AvisoSoloLectura() {
  const locale = useLocale();
  return (
    <p role="note" className="text-xs text-warning">
      {avisoFuenteSoloLectura(locale)}{" "}
      <a href={URL_PROCEDIMIENTO_EDITORIAL} target="_blank" rel="noreferrer" className="underline">
        {textoComoCorregir(locale)}
      </a>
    </p>
  );
}

/** Avisos y espejo de una operación (simulada o hecha). */
export function Resultado({ r, previa = false }: { r: ResultadoGestion; previa?: boolean }) {
  const t = useT();
  const avisos = avisosUnicos(r.avisos ?? []);
  const espejo = r.espejo ?? [];
  return (
    <div className="flex flex-col gap-2 text-xs">
      {previa && <p className="text-fg-muted">{t("territorios.resultado.previa")}</p>}
      {avisos.length > 0 && (
        <ul className="flex flex-col gap-1">
          {avisos.map((a, i) => (
            <li key={i} className="flex gap-1.5 text-warning">
              <AlertTriangle size={12} className="shrink-0 mt-0.5" />
              <span>{a.mensaje}</span>
            </li>
          ))}
        </ul>
      )}
      {espejo.length > 0 ? (
        <div>
          <p className="text-fg-subtle mb-0.5 flex items-center gap-1">
            <ArrowRightLeft size={11} /> {t(previa ? "territorios.resultado.cambiaria" : "territorios.resultado.cambio")}
          </p>
          <ul className="list-disc pl-4 text-fg-muted max-h-48 overflow-auto">
            {espejo.map((t, i) => (
              <li key={i}>{t}</li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="text-fg-subtle">{t("territorios.resultado.sinCambios")}</p>
      )}
      {r.transferido_km2 != null && <p className="text-fg-muted">{t("territorios.resultado.transferido", { km2: r.transferido_km2 })}</p>}
    </div>
  );
}

/** Banda con el error y el resultado de la última operación. */
export function EstadoOperacion({
  error,
  onCerrarError,
  ultimo,
  onCerrarUltimo,
}: {
  error: string | null;
  onCerrarError: () => void;
  ultimo: { titulo: string; r: ResultadoGestion } | null;
  onCerrarUltimo: () => void;
}) {
  const t = useT();
  return (
    <>
      {error && (
        <div role="alert" className="text-sm text-danger bg-danger/10 rounded px-3 py-2 flex justify-between gap-2">
          <span><TextoConEnlaces texto={error} /></span>
          <button onClick={onCerrarError} className="text-fg-subtle hover:text-fg" aria-label={t("territorios.comun.cerrar")}>×</button>
        </div>
      )}
      {ultimo && (
        <div className="rounded border border-success/30 bg-success/5 px-3 py-2">
          <div className="flex justify-between gap-2 mb-1">
            <span className="text-sm text-success font-medium">{t("territorios.resultado.hecho", { titulo: ultimo.titulo })}</span>
            <button onClick={onCerrarUltimo} className="text-fg-subtle hover:text-fg" aria-label={t("territorios.comun.cerrar")}>×</button>
          </div>
          <Resultado r={ultimo.r} />
        </div>
      )}
    </>
  );
}
