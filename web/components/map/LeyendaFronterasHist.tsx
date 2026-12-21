"use client";

import { LicenciaFuente } from "@/components/map/LicenciaFuente";
import { ANCLAJE } from "@/components/map/anclajes";
import { textoAnio } from "@/lib/core/historico";
import { useFronterasHist, type EstadoFronterasHist } from "@/lib/query/useFronterasHist";
import { useLocale, useT } from "@/lib/i18n/navegacion";
import type { ClaveI18n } from "@/lib/i18n";

const MENSAJE_VACIO: Record<Exclude<EstadoFronterasHist, "ok" | "noDisponible">, ClaveI18n> = {
  antesDePrimera: "fronterasHist.aviso.antesDePrimera",
  sinUnidades: "fronterasHist.aviso.sinUnidades",
};

/** El texto de un mapa que no enseña nada de esta fuente, o `null` si enseña algo. */
function useMensajeVacio(): string | null {
  const t = useT();
  const locale = useLocale();
  const { estado, principal, anio } = useFronterasHist();
  if (estado === "ok") return null;
  if (estado === "noDisponible") return t("fronterasHist.aviso.noDisponible");
  return t(MENSAJE_VACIO[estado], {
    fuente: principal?.nombre ?? "",
    anio: anio === null ? "" : textoAnio(anio, locale),
  });
}

/**
 * La parte de la leyenda de una fuente histórica con licencia propia: su texto literal, las
 * condiciones, qué instantánea se está viendo y que no casa con los indicadores. Con segunda
 * opinión, lo mismo de ella y la muestra de su trazo.
 *
 * «Instantánea de 1880» y nunca «la más cercana»: `hist.shape_de` elige la anterior más
 * reciente, así que en 1900 se puede estar viendo 1880 aunque exista la de 1914.
 */
export function LeyendaFronterasHist() {
  const t = useT();
  const locale = useLocale();
  const { creditos, interpretacion, segundaVacia, anio } = useFronterasHist();
  const vacio = useMensajeVacio();
  if (creditos.length === 0 && !vacio) return null;

  return (
    <div
      className="pointer-events-auto mt-1.5 pt-1.5 border-t border-border text-2xs leading-snug text-fg-muted space-y-1.5"
      data-testid="leyenda-fronteras-hist"
    >
      {creditos.map((c) => (
        <div key={c.sourceId} data-testid={`leyenda-fuente-${c.sourceId}`}>
          {c.rol === "segunda" && (
            <div className="flex items-center gap-1.5 text-fg" data-testid="leyenda-segunda">
              <span aria-hidden className="inline-block w-6 shrink-0 border-t-2 border-dotted border-fg" />
              <span className="min-w-0">{t("fronterasHist.leyenda.segundaPunteada", { fuente: c.nombre })}</span>
            </div>
          )}
          {/* Sin esto, una muestra de trazo punteado que no se ve en ninguna parte del mapa. */}
          {c.rol === "segunda" && segundaVacia && anio !== null && (
            <div className="text-fg" data-testid="leyenda-segunda-vacia">
              {t("fronterasHist.leyenda.segundaSinLindes", { anio: textoAnio(anio, locale) })}
            </div>
          )}
          {c.instantanea !== null && (
            <div className="text-fg" data-testid="leyenda-instantanea">
              {t("fronterasHist.leyenda.instantanea", { fuente: c.nombre, anio: textoAnio(c.instantanea, locale) })}
            </div>
          )}
          <p data-dato data-testid="leyenda-atribucion">{c.atribucion}</p>
          <LicenciaFuente credito={c} recortarAviso />
        </div>
      ))}
      {interpretacion && <p data-testid="leyenda-sin-indicadores">{t("fronterasHist.leyenda.sinIndicadores")}</p>}
      {vacio && <p className="font-medium text-fg" data-testid="leyenda-vacio">{vacio}</p>}
    </div>
  );
}

/**
 * El mismo mensaje sobre el mapa vacío. En la leyenda no basta: en móvil está plegada, y un
 * lienzo en blanco sin explicación se lee como «no había nada» en vez de como «esta fuente no
 * dice nada de esa fecha».
 */
export function AvisoFronterasHist() {
  const vacio = useMensajeVacio();
  if (!vacio) return null;
  return (
    <div
      role="status"
      data-testid="aviso-fronteras-hist"
      // En móvil, de la izquierda hasta la columna de controles: centrado tapaba el + y el −.
      className={`pointer-events-none ${ANCLAJE.arribaCentro} max-sm:left-3 max-sm:right-14 max-sm:w-auto max-sm:max-w-none max-sm:translate-x-0 z-30 w-max rounded-lg border border-border-strong bg-surface-1/95 px-3 py-1.5 text-center text-xs text-fg-muted shadow-lg backdrop-blur`}
    >
      <span className="block max-w-md">{vacio}</span>
    </div>
  );
}
