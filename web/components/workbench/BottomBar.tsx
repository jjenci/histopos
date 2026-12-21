"use client";

import { useMemo } from "react";
import { ChevronUp } from "lucide-react";
import { RUTA_LICENCIAS } from "@/lib/core/identidad";
import { useAppStore } from "@/lib/store";
import { ID_HOJA_LEYENDA } from "@/components/map/MapLegend";
import { cn } from "@/components/ui/cn";
import { Link, useLocale, useT } from "@/lib/i18n/navegacion";
import { lensLeyenda } from "@/lib/core/lens";
import { nombreMetrica } from "@/lib/core/nombreMetrica";
import { metricaDelDato } from "@/lib/query/useDatoActivo";
import { useCreditos } from "@/lib/query/useCreditos";
import { useIndicadores } from "@/lib/query/useIndicadores";
import { CreditosFuentes } from "@/components/procedencia/CreditosFuentes";

/**
 * Leyenda de la lens activa (o de la comparación, si hay) + atribuciones.
 *
 * Las atribuciones se DERIVAN de las fuentes que están sirviendo lo que hay en
 * pantalla (`useCreditos`): la geometría del nivel, la elección activa y la serie
 * del indicador elegido. Antes era un literal («Geometrías © IGN · Resultados ©
 * Min. Interior») que dejaba de ser cierto en cuanto cambiaba una fuente, sin que
 * nadie se enterase — y `attribution_required` vale `true` por defecto en el
 * catálogo, así que acreditar mal no es un detalle cosmético.
 *
 * El mismo crédito lo pinta también `MapLegend`, que va pegada al mapa y sobrevive a
 * que esta barra se retire.
 *
 * En MÓVIL (§8) esta barra es además la leyenda plegada: el overlay de `MapLegend` tapaba
 * medio mapa a 390 px, así que ahí no se pinta y la fila lleva un botón «Leyenda · {dato}»
 * que despliega la leyenda como hoja sobre el lienzo (`leyendaMovilAbierta`). Los créditos
 * se quedan en la fila a cualquier ancho: son licencia, no adorno.
 */
export default function BottomBar() {
  const t = useT();
  const locale = useLocale();
  const lens = useAppStore((s) => s.lens);
  // A nivel país el mapa político lleva colores de atlas (`lib/core/coloresPais.ts`).
  const nivel = useAppStore((s) => s.nivel);
  // Con su expresión (`dato.dimensiones`): «PIB PPA per cápita», no «PIB».
  const metricaBase = useAppStore((s) => s.dato.metrica);
  const dimensiones = useAppStore((s) => s.dato.dimensiones);
  const metrica = useMemo(() => metricaDelDato({ metrica: metricaBase, dimensiones }), [metricaBase, dimensiones]);
  // Con un dato concreto el mapa es una coropleta y la lente es estado muerto: la
  // barra decía «Partido más votado» mientras el mapa pintaba población. Mismo
  // criterio que `MapLegend`, que sí bifurcaba bien.
  // El catálogo nombra mejor un indicador que su etiqueta genérica («Indicador
  // poblacion»), y con su expresión («PIB PPA per cápita»): mismo criterio que la
  // leyenda del mapa y la ficha «Dato» de la cabecera (`nombreMetrica`).
  const { indicadores } = useIndicadores();
  const etiqueta = metrica ? nombreMetrica(metrica, indicadores, locale) : lensLeyenda(lens, { nivel }, locale);
  const creditos = useCreditos();
  const abierta = useAppStore((s) => s.leyendaMovilAbierta);
  const setAbierta = useAppStore((s) => s.setLeyendaMovilAbierta);

  return (
    // `min-h-8` + el relleno de la zona segura: en un móvil con barra de gestos el `env()` deja
    // hueco debajo (la raíz usa `dvh` y `viewportFit: "cover"`).
    <footer className="flex items-center justify-between gap-3 px-4 min-h-8 pb-[env(safe-area-inset-bottom)] border-t border-border bg-surface-1 text-xs text-fg-muted">
      {/* En una línea, como los créditos: en un móvil partía en tres y se salía de la barra. */}
      <span className="min-w-0 truncate max-sm:hidden">
        {t("leyenda.movil.boton")}: <span className="font-medium text-fg">{etiqueta}</span>
      </span>
      {/* Móvil: la leyenda plegada. 44 px de alto para el dedo; la fila crece con él. */}
      <button
        type="button"
        data-testid="leyenda-movil"
        aria-expanded={abierta}
        aria-controls={ID_HOJA_LEYENDA}
        title={abierta ? t("leyenda.movil.ocultar") : t("leyenda.movil.mostrar")}
        onClick={() => setAbierta(!abierta)}
        className="sm:hidden -ml-2 flex min-h-11 min-w-0 flex-1 items-center gap-1.5 rounded-md px-2 text-left text-xs text-fg-muted hover:text-fg"
      >
        <ChevronUp
          className={cn("h-3.5 w-3.5 shrink-0 text-fg-subtle transition-transform", abierta && "rotate-180")}
          aria-hidden
        />
        <span className="min-w-0 truncate">
          {t("leyenda.movil.boton")} · <span className="font-medium text-fg">{etiqueta}</span>
        </span>
      </button>
      {/* Los créditos de las fuentes y, siempre a mano, la página de licencias. */}
      <span className="flex min-w-0 items-center gap-3">
        <CreditosFuentes creditos={creditos} className="text-fg-subtle hover:text-fg" />
        <Link href={RUTA_LICENCIAS} className="shrink-0 text-fg-subtle hover:text-fg hover:underline">
          {t("pie.legal")}
        </Link>
      </span>
    </footer>
  );
}
