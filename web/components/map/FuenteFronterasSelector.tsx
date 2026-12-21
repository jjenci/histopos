"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Check, Globe2 } from "lucide-react";
import { ANCLAJE, EN_MOVIL } from "@/components/map/anclajes";
import { LicenciaFuente } from "@/components/map/LicenciaFuente";
import { SegundaOpinionControl } from "@/components/map/SegundaOpinionControl";
import { cn } from "@/components/ui/cn";
import { EtiquetaBeta } from "@/components/ui/EtiquetaBeta";
import { useAppStore } from "@/lib/store";
import { useFuentesFronteras } from "@/lib/query/useFuentesFronteras";
import { tieneInterpretacion } from "@/lib/core/cartografia";
import { useCartografias } from "@/lib/query/useCartografias";
import { creditoDeFuente } from "@/lib/dominios/historico/atribucionFronteras";
import { etiquetaCatalogo } from "@/lib/i18n/catalogo";
import { useLocale, useT } from "@/lib/i18n/navegacion";

/**
 * Con qué fuente se dibujan las FRONTERAS del mapa.
 *
 * No es una opción de dibujo: cambia qué territorios existen. geoBoundaries CGAZ va
 * clipado a fronteras internacionales y trae 198 países; Natural Earth trae 238 porque
 * reconoce entidades sin código ISO (Kosovo, Chipre del Norte, Somalilandia). Elegir
 * una u otra es tomar partido, y por eso lo hace el usuario y no la ingesta —que
 * guarda las dos, cada una con su licencia (ver la evaluación de worldgeo).
 *
 * Se esconde solo cuando el nivel no ofrece alternativas (los niveles españoles salen
 * de una única cartografía del IGN): un selector de una sola opción es ruido.
 *
 * Las fuentes históricas con licencia propia (Cliopatria, CShapes, Historical Basemaps)
 * enseñan además sus condiciones y sus enlaces, y dicen que no casan con los indicadores:
 * mejor saberlo antes de elegirlas que encontrarse el mapa sin dato. Los enlaces van fuera
 * del botón de cada opción, porque un enlace dentro de un botón no es HTML válido, y la lista no
 * es un `listbox`: los hijos de una opción son presentacionales, y sus enlaces no le llegarían al
 * lector de pantalla. Las condiciones describen al botón con `aria-describedby`.
 */
export default function FuenteFronterasSelector() {
  const t = useT();
  const locale = useLocale();
  const { fuentes, activa, porDefecto, hayEleccion } = useFuentesFronteras();
  const { cartografiaDe } = useCartografias();
  const setFuenteFronteras = useAppStore((s) => s.setFuenteFronteras);
  const idCondiciones = useId();
  const [abierto, setAbierto] = useState(false);
  const caja = useRef<HTMLDivElement>(null);

  // Cerrar al pulsar fuera. El mapa se lleva los clics (MapLibre los captura en su
  // canvas), así que no basta con un `onBlur` del botón.
  useEffect(() => {
    if (!abierto) return;
    const fuera = (e: MouseEvent) => {
      if (caja.current && !caja.current.contains(e.target as Node)) setAbierto(false);
    };
    document.addEventListener("mousedown", fuera);
    return () => document.removeEventListener("mousedown", fuera);
  }, [abierto]);

  if (!hayEleccion) return null;

  const actual = fuentes.find((f) => f.sourceId === activa) ?? fuentes[0];

  return (
    <div
      ref={caja}
      // En móvil la fuente se elige desde el ⚙ «Opciones del mapa» (§8). Abierto va por encima
      // de la leyenda, que crece hacia arriba desde la misma columna y tapaba las últimas
      // opciones y la segunda opinión.
      className={`pointer-events-auto ${ANCLAJE.derecha4} ${EN_MOVIL.oculto} ${abierto ? "z-popover" : "z-30"} text-xs`}
    >
      <button
        onClick={() => setAbierto((v) => !v)}
        aria-expanded={abierto}
        title={t("mapa.fuenteFronteras.ayuda")}
        className="flex w-full items-center gap-1.5 rounded-lg border border-border-strong bg-surface-1/95 backdrop-blur px-2 py-1 shadow-lg text-fg-muted hover:bg-surface-2 transition-colors"
      >
        <Globe2 className="h-3.5 w-3.5 text-accent" />
        <span className="font-medium text-fg">{t("mapa.fuenteFronteras.boton")}</span>
        <span className="max-w-[9rem] truncate text-fg-subtle">{actual?.nombre}</span>
      </button>

      {abierto && (
        <div className="mt-1 w-72 max-w-[80vw] max-h-[60vh] overflow-y-auto rounded-lg border border-border-strong bg-surface-1/98 backdrop-blur shadow-xl">
          <ul aria-label={t("lienzo.opcionesMapa.fuenteFronteras")}>
            {fuentes.map((f) => {
              const sel = f.sourceId === activa;
              // Por sus capacidades: con fecha y con interpretación propia (sus condiciones, sin
              // indicadores) y su dominio (la etiqueta «beta» si el dominio está en beta).
              const c = cartografiaDe(f.sourceId);
              const propia = c?.conFecha === true && tieneInterpretacion(c);
              const idDe = `${idCondiciones}-${f.sourceId}`;
              return (
                <li key={f.sourceId} data-testid={`fuente-${f.sourceId}`}>
                  <button
                    aria-pressed={sel}
                    aria-describedby={propia ? idDe : undefined}
                    onClick={() => {
                      // Elegir la de defecto se guarda como `null`: así el enlace no fija
                      // una fuente que nadie pidió y sigue al defecto del día en que se abra.
                      setFuenteFronteras(f.sourceId === porDefecto ? null : f.sourceId);
                      setAbierto(false);
                    }}
                    className={cn(
                      "flex w-full items-start gap-2 px-2.5 py-2 text-left transition-colors",
                      sel ? "bg-surface-2" : "hover:bg-surface-2",
                    )}
                  >
                    <Check
                      className={cn(
                        "mt-0.5 h-3.5 w-3.5 shrink-0",
                        sel ? "text-accent" : "text-transparent",
                      )}
                    />
                    <span className="min-w-0">
                      <span className="block font-medium text-fg">
                        {f.nombre}
                        {/* Las cartografías de un dominio en beta, con su etiqueta. */}
                        <EtiquetaBeta dominio={c?.dominio} />
                      </span>
                      <span className="block text-2xs text-fg-subtle">
                        {f.proveedor}
                        {f.cobertura != null && ` · ${t("mapa.fuenteFronteras.ubicaciones", { n: f.cobertura })}`}
                      </span>
                      {/* La licencia va SIEMPRE a la vista, no escondida en un
                          desplegable: elegir fuente es elegir con qué condiciones se
                          puede reutilizar lo que se exporte del mapa. */}
                      <span className="block text-2xs text-fg-subtle">
                        {etiquetaCatalogo("licencia", f.sourceId, "license", f.licencia, locale)}
                      </span>
                      {propia && (
                        <span className="block text-2xs text-fg-subtle">
                          {f.modoTemporal === "instantanea" && `${t("fronterasHist.selector.instantaneas")} · `}
                          {t("fronterasHist.selector.sinIndicadores")}
                        </span>
                      )}
                    </span>
                  </button>
                  {propia && (
                    <div id={idDe} className="pb-2 pl-8 pr-2.5">
                      <LicenciaFuente credito={creditoDeFuente(f)} />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          {/* Fuera de la lista: esto no es una opción suya. */}
          <SegundaOpinionControl className="border-t border-border px-2.5 py-2" />
        </div>
      )}
    </div>
  );
}
