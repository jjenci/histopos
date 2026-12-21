"use client";

import { ANCLAJE } from "@/components/map/anclajes";
import { useAppStore } from "@/lib/store";
import { useEjeTiempo, type EjeTiempoMontado } from "@/lib/query/useEjeTiempo";
import { fuentesDelTick, siguienteMarca, type TickEje } from "@/lib/core/ejeTiempo";
import { textoAnio } from "@/lib/core/historico";
import { etiquetaPeriodoEn } from "@/lib/core/serie";
import { esEtiquetaDeAnio } from "@/lib/core/etiquetaPeriodo";
import { cn } from "@/components/ui/cn";
import type { ClaveI18n } from "@/lib/i18n";
import { useLocale, useT } from "@/lib/i18n/navegacion";
import type { MotivoSustitucion } from "@/lib/core/resolucionFuente";

/** La frase de una sustitución: de aviso si se sustituye lo que el usuario eligió. */
const SUSTITUYE: Record<MotivoSustitucion, ClaveI18n> = {
  no_cubre_nivel: "mapa.leyendaFuente.sustituye.noCubreNivel",
  no_disponible: "mapa.leyendaFuente.sustituye.noDisponible",
  no_cubre_anio: "mapa.leyendaFuente.sustituye.noCubreAnio",
};
const EN_LUGAR: Record<MotivoSustitucion, ClaveI18n> = {
  no_cubre_nivel: "mapa.leyendaFuente.enLugar.noCubreNivel",
  no_disponible: "mapa.leyendaFuente.enLugar.noDisponible",
  no_cubre_anio: "mapa.leyendaFuente.enLugar.noCubreAnio",
};

/** Lo que la leyenda necesita del eje montado: lo justo para poder probarla suelta. */
export type EjeParaLeyenda = Pick<
  EjeTiempoMontado,
  "eje" | "anio" | "tick" | "irAAnio" | "datasets" | "resolucion" | "periodoServido" | "ejeDeDatos" | "historicoActivo"
>;

/**
 * DE DÓNDE sale el dato que pinta el mapa, en el año que se mira.
 *
 * La línea temporal ya no depende de la fuente: se elige un año y la fuente se
 * adapta. Eso solo es honesto si se ve. Aquí se dice, con el mismo color que lleva
 * su franja en la barra del tiempo:
 *
 *  · qué fuente está sirviendo el dato (y con qué periodo, si no es el año a secas:
 *    una serie mensual sirve diciembre cuando se pide 2024);
 *  · si sustituye a la que se prefería —la elegida a mano o, en automático, la de
 *    referencia— y por qué: no llega a ese año, o no publica a ese nivel;
 *  · qué otras fuentes tienen dato ese año, como botones: elegir una la convierte en
 *    la preferida para todos los años que cubra;
 *  · o que ninguna lo tiene, con el año más cercano que sí a cada lado.
 *
 * Lo del año activo lo dice la respuesta del servidor (`resolucion`). Mientras no
 * llega —o si no se ha fijado año— se usa la previsión del catálogo, que es la que
 * pinta el resto de la barra.
 */
export function LeyendaFuente({
  eje,
  preferida,
  onElegir,
  sinCabecera = false,
  excluirAlternativas,
  children,
}: {
  eje: EjeParaLeyenda;
  /** Hay una fuente elegida a mano (dataset o edición fijada) que se puede soltar. */
  preferida: boolean;
  /** Elige el dataset preferido; `null` = volver a la fuente automática. */
  onElegir: (dataset: string | null) => void;
  /**
   * Con varias fuentes combinadas, la lista por fuente (con tramas y recuentos) ya
   * dice qué fuentes sirven el dato: aquí se omite la línea de la usada y solo queda
   * a cuál sustituye la principal y qué más hay.
   */
  sinCabecera?: boolean;
  /** Datasets que no se ofrecen como alternativa (los que ya están en la lista). */
  excluirAlternativas?: readonly string[];
  /** El botón ⓘ de la ficha de la fuente, que ya existía. */
  children?: React.ReactNode;
}) {
  const t = useT();
  const locale = useLocale();
  const { resolucion, datasets, anio, tick, periodoServido } = eje;
  const fuentes = fuentesDelTick(tick);
  const usada = resolucion ? (resolucion.usada?.dataset ?? null) : (fuentes[0] ?? null);
  const sinDato = resolucion ? resolucion.sinDato : fuentes.length === 0;
  const alternativas = (
    resolucion
      ? resolucion.alternativas.map((a) => ({ dataset: a.dataset, servible: a.servible }))
      : fuentes.slice(1).map((dataset) => ({ dataset, servible: true }))
  ).filter((a) => !excluirAlternativas?.includes(a.dataset));
  const sustitucion = resolucion?.sustitucion ?? null;
  // Se pidieron las fronteras de la época y el dato no las tiene (migración 143): se
  // dice siempre, haya dato ese año o no.
  const avisoReferencia = resolucion?.referencia ? (
    <div className="mt-0.5 text-warning" data-testid="aviso-referencia">
      {t("mapa.leyendaFuente.fronterasEpoca")}
    </div>
  ) : null;

  if (sinDato) {
    const conDato = (tk: TickEje) => fuentesDelTick(tk).length > 0;
    const antes = siguienteMarca(eje.eje, anio, -1, conDato);
    const despues = siguienteMarca(eje.eje, anio, 1, conDato);
    return (
      <div className="text-2xs leading-snug" data-testid="leyenda-fuente" data-estado="sin-dato">
        <div className="font-medium text-fg">{t("mapa.leyendaFuente.sinDatoPara", { anio: textoAnio(anio, locale) })}</div>
        {avisoReferencia}
        {resolucion?.preferida && (
          <div className="text-fg-subtle">
            {resolucion.explicita
              ? t("mapa.leyendaFuente.ningunaPublicaTampoco", { fuente: datasets.nombre(resolucion.preferida.dataset) })
              : t("mapa.leyendaFuente.ningunaPublica")}
          </div>
        )}
        {(antes !== null || despues !== null) && (
          <div className="mt-1 flex items-center gap-1.5 text-fg-muted">
            {t("mapa.leyendaFuente.conDato")}
            {antes !== null && (
              <button type="button" className={ENLACE} onClick={() => eje.irAAnio(antes)}>
                ‹ {textoAnio(antes, locale)}
              </button>
            )}
            {despues !== null && (
              <button type="button" className={ENLACE} onClick={() => eje.irAAnio(despues)}>
                {textoAnio(despues, locale)} ›
              </button>
            )}
          </div>
        )}
      </div>
    );
  }

  if (!usada) {
    // Catálogo sin cobertura (BD anterior a la migración 106): la leyenda de siempre.
    return (
      <div className="flex items-center gap-1 text-2xs text-fg-subtle" data-testid="leyenda-fuente">
        {t("mapa.leyendaFuente.fuenteDelDato")}
        {children}
      </div>
    );
  }

  // El periodo servido solo se nombra cuando añade algo al año de la barra.
  const periodo = periodoServido && !esEtiquetaDeAnio(periodoServido) ? etiquetaPeriodoEn(periodoServido, locale) : null;

  return (
    <div
      className="text-2xs leading-snug"
      data-testid="leyenda-fuente"
      data-estado={sustitucion ? (resolucion?.explicita ? "sustituida" : "relevo") : "normal"}
    >
      {!sinCabecera && (
      <div className="flex items-center gap-1 text-fg">
        <Punto color={datasets.color(usada)} />
        <span className="min-w-0 truncate font-medium" title={datasets.nombre(usada)}>
          {datasets.nombre(usada)}
        </span>
        {periodo && <span className="shrink-0 text-fg-subtle">· {periodo}</span>}
        {children}
      </div>
      )}

      {avisoReferencia}

      {sustitucion && (
        // De aviso solo si se sustituye lo que el usuario ELIGIÓ. Que la fuente de
        // referencia no llegue a ese año es lo normal en un eje largo: se cuenta,
        // sin alarma.
        <div
          className={cn("mt-0.5", resolucion?.explicita ? "text-warning" : "text-fg-subtle")}
          data-testid="aviso-sustitucion"
        >
          {t((resolucion?.explicita ? SUSTITUYE : EN_LUGAR)[sustitucion.motivo], {
            fuente: datasets.nombre(sustitucion.de.dataset),
            anio: textoAnio(resolucion!.anio, locale),
          })}
        </div>
      )}

      {alternativas.length > 0 && (
        <div className="mt-1">
          <div className="text-fg-subtle">{t("mapa.leyendaFuente.tambienEn", { anio: textoAnio(anio, locale) })}</div>
          <div className="mt-0.5 flex flex-wrap gap-1">
            {alternativas.map((a) => (
              <button
                key={a.dataset}
                type="button"
                disabled={!a.servible}
                onClick={() => onElegir(a.dataset)}
                title={
                  a.servible
                    ? t("mapa.leyendaFuente.usarSiempre", { fuente: datasets.nombre(a.dataset) })
                    : t("mapa.leyendaFuente.licenciaNoPermite")
                }
                className={cn(
                  "flex max-w-full items-center gap-1 rounded border border-border px-1 py-px text-fg-muted",
                  a.servible ? "hover:border-border-strong hover:text-fg" : "cursor-not-allowed opacity-50",
                )}
              >
                <Punto color={datasets.color(a.dataset)} tenue />
                <span className="truncate">{datasets.nombre(a.dataset)}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {preferida && (
        <button type="button" className={cn(ENLACE, "mt-1")} onClick={() => onElegir(null)}>
          {t("mapa.leyendaFuente.volverAutomatica")}
        </button>
      )}
    </div>
  );
}

const ENLACE = "text-accent hover:underline num";

function Punto({ color, tenue = false }: { color: string; tenue?: boolean }) {
  return (
    <span
      aria-hidden
      className="inline-block h-2 w-2 shrink-0 rounded-full"
      style={{ background: color, opacity: tenue ? 0.45 : 1 }}
    />
  );
}

/**
 * La leyenda de la fuente, conectada al estado. Va dentro de `MapLegend`.
 */
export function LeyendaFuenteActiva({
  children,
  sinCabecera,
  excluirAlternativas,
}: {
  children?: React.ReactNode;
  sinCabecera?: boolean;
  excluirAlternativas?: readonly string[];
}) {
  const eje = useEjeTiempo();
  const dato = useAppStore((s) => s.dato);
  const setDato = useAppStore((s) => s.setDato);
  // Con un dominio en el cursor (las elecciones) no hay fuente del dato que contar.
  if (!eje.ejeDeDatos) return null;
  return (
    <LeyendaFuente
      eje={eje}
      preferida={dato.dataset !== null || dato.vintage.modo === "fijado"}
      // Elegir una fuente la hace PREFERIDA, no obligatoria: el año no se toca y, donde
      // no llegue, el servidor servirá la siguiente y lo dirá aquí mismo.
      onElegir={(dataset) => setDato({ dataset, vintage: { modo: "vigente" } })}
      sinCabecera={sinCabecera}
      excluirAlternativas={excluirAlternativas}
    >
      {children}
    </LeyendaFuente>
  );
}

/**
 * «Sin dato para 1700», dicho SOBRE el mapa. Un mapa entero en blanco se lee como un
 * fallo de carga; con el rótulo es una respuesta: ese año no lo publica nadie. La
 * leyenda da el detalle y los años vecinos que sí; esto es para que se vea de un
 * vistazo sin ir a buscarla.
 */
export function AvisoSinDato() {
  const t = useT();
  const locale = useLocale();
  const { ejeDeDatos, resolucion, anio, cargando } = useEjeTiempo();
  if (!ejeDeDatos || cargando || !resolucion?.sinDato) return null;
  // La frase entera en una clave; aquí se parte para poner el año en negrita.
  const [antes, despues] = t("mapa.leyendaFuente.sinDatoPara").split("{anio}");
  return (
    <div
      role="status"
      data-testid="aviso-sin-dato"
      className={`${ANCLAJE.arribaCentro} z-30 pointer-events-none rounded-full border border-border-strong bg-surface-1/95 px-3 py-1 text-xs text-fg-muted shadow-lg backdrop-blur`}
    >
      {antes}
      <span className="font-semibold num text-fg">{textoAnio(anio, locale)}</span>
      {despues}
    </div>
  );
}
