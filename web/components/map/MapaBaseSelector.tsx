"use client";

import { Mountain } from "lucide-react";
import { ANCLAJE, EN_MOVIL } from "@/components/map/anclajes";
import { cn } from "@/components/ui/cn";
import { Popover } from "@/components/ui/Popover";
import { useAppStore } from "@/lib/store";
import { capasBaseVigentes } from "@/lib/store/selectors";
import { useCartografia } from "@/lib/query/useCartografias";
import {
  CAPAS_BASE_ACTUAL,
  CAPAS_BASE_GEOGRAFICO,
  GRUPOS_CAPAS_BASE,
  modoCapasBase,
  type CapasBase,
} from "@/lib/map/capasBase";
import { useT } from "@/lib/i18n/navegacion";

const ETIQUETA_GRUPO = {
  fronteras: "lienzo.mapaBase.fronteras",
  ciudades: "lienzo.mapaBase.ciudades",
  carreteras: "lienzo.mapaBase.carreteras",
} as const satisfies Record<keyof CapasBase, string>;

/**
 * «Mapa base»: qué se ve del mapa de fondo además de la geografía (`lib/map/capasBase.ts`).
 *
 * Dos modos de un toque —«Solo geográfico» y «Actual»— y, debajo, cada grupo por separado
 * (fronteras y países, ciudades y núcleos, carreteras y vías); una mezcla se lee como
 * «Personalizado». Escribe en la selección VIGENTE: la del presente o, con la cartografía
 * histórica, la suya, que arranca en solo geográfico (`capasBaseVigentes`).
 *
 * Solo gobierna el mapa base: las capas del dato (ámbitos, contexto mundial, fronteras
 * superiores) siguen con sus propios interruptores.
 */
export default function MapaBaseSelector() {
  const t = useT();
  const capas = useAppStore(capasBaseVigentes);
  // Por la capacidad de la cartografía de la vista: con fecha, su propio mapa base.
  const historico = useCartografia(useAppStore((s) => s.fuenteFronteras))?.conFecha === true;
  const setCapasBase = useAppStore((s) => s.setCapasBase);
  const modo = modoCapasBase(capas);
  const rotuloModo =
    modo === "actual"
      ? t("lienzo.mapaBase.actual")
      : modo === "geografico"
        ? t("lienzo.mapaBase.geografico")
        : t("lienzo.mapaBase.personalizado");

  return (
    // En móvil el mapa base se elige desde el ⚙ «Opciones del mapa» (§8).
    <div className={`pointer-events-auto ${ANCLAJE.derecha6} ${EN_MOVIL.oculto} z-20 text-xs`}>
      <Popover
        placement="bottom-end"
        etiqueta={t("lienzo.mapaBase.panel")}
        className="w-72 max-w-[80vw]"
        content={() => (
          <div className="flex flex-col gap-2 p-2.5 text-xs">
            <div role="group" aria-label={t("lienzo.mapaBase.modos")} className="flex gap-0.5 rounded-md bg-surface-2 p-0.5">
              {(
                [
                  ["geografico", CAPAS_BASE_GEOGRAFICO, "lienzo.mapaBase.geografico", "lienzo.mapaBase.geograficoAyuda"],
                  ["actual", CAPAS_BASE_ACTUAL, "lienzo.mapaBase.actual", "lienzo.mapaBase.actualAyuda"],
                ] as const
              ).map(([valor, preset, etiqueta, ayuda]) => (
                <button
                  key={valor}
                  type="button"
                  onClick={() => setCapasBase(preset)}
                  aria-pressed={modo === valor}
                  title={t(ayuda)}
                  className={cn(
                    "flex-1 rounded px-2 py-1 transition-colors",
                    modo === valor
                      ? "bg-accent text-accent-fg font-medium"
                      : "text-fg-muted hover:text-fg hover:bg-surface-1",
                  )}
                >
                  {t(etiqueta)}
                </button>
              ))}
            </div>
            <fieldset className="flex flex-col gap-0.5">
              <legend className="mb-1 text-2xs font-semibold uppercase tracking-wide text-fg-subtle">
                {t("lienzo.mapaBase.capas")}
              </legend>
              {GRUPOS_CAPAS_BASE.map((grupo) => (
                <label
                  key={grupo}
                  className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-fg hover:bg-surface-2"
                >
                  <input
                    type="checkbox"
                    checked={capas[grupo]}
                    onChange={(e) => setCapasBase({ [grupo]: e.target.checked })}
                    className="h-3.5 w-3.5 accent-[var(--accent)]"
                  />
                  {t(ETIQUETA_GRUPO[grupo])}
                </label>
              ))}
            </fieldset>
            {historico && <p className="text-2xs leading-snug text-fg-subtle">{t("lienzo.mapaBase.historico")}</p>}
          </div>
        )}
      >
        <button
          type="button"
          title={t("lienzo.mapaBase.ayuda")}
          className="flex items-center gap-1.5 rounded-lg border border-border-strong bg-surface-1/95 backdrop-blur px-2 py-1 shadow-lg text-fg-muted hover:bg-surface-2 transition-colors"
        >
          <Mountain className="h-3.5 w-3.5 text-accent" aria-hidden />
          <span className="font-medium text-fg">{t("lienzo.mapaBase.boton")}</span>
          <span className="text-fg-subtle">{rotuloModo}</span>
        </button>
      </Popover>
    </div>
  );
}
