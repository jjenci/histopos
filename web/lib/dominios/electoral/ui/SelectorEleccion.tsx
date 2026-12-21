"use client";

// La elección que se mira, de CUALQUIER país (tarea 12): país · cámara → elección →
// vuelta y tier. Vive en la ficha «Dato» porque es el dato del escenario electoral (el
// dominio la pone en el hueco `fichaDato`, `ui/index.tsx`); la ficha «Tiempo» sigue
// moviéndose entre las elecciones de la jurisdicción activa.
//
// Elegir una elección es `elegirEleccion`, no `setTiempo({ tipo: "eleccion" })` a secas: una de fuera se
// mira en sus circunscripciones, dentro de su país, y volver a España devuelve a las
// provincias. La vuelta solo aparece si la elección tiene dos; el tier, si tiene dos,
// rotulado según su sistema (Erststimme/Zweitstimme, uninominale/plurinominale).
//
// Con Senado, europeas y municipales (tarea 11), España tiene varias jurisdicciones: la
// primera lista se agrupa por país (`<optgroup>`, el ámbito) con el tipo dentro, y debajo
// una línea dice la regla de la elección activa.

import { useAppStore } from "@/lib/store";
import { useElecciones } from "@/lib/dominios/electoral/useElecciones";
import { etiquetaVuelta, jurisdiccionDe, sanearTier, sanearVuelta, tiersDe, vueltasDe } from "@/lib/core/eleccion";
import { etiquetaTier, gruposPorPais, resumenRegla } from "../rotulos";
import { Select } from "@/components/ui/Select";
import { etiquetaCatalogo } from "@/lib/i18n/catalogo";
import { useLocale, useT } from "@/lib/i18n/navegacion";
import { useEleccionVista } from "../useEleccionVista";
import { tierDeResultado, vueltaDeResultado } from "../resultado";

export default function SelectorEleccion() {
  const t = useT();
  const locale = useLocale();
  const { todas, activa } = useElecciones();
  const eleccionId = useEleccionVista();
  const elegirEleccion = useAppStore((s) => s.elegirEleccion);
  // La vuelta y el tier del resultado que se mira: los de su medida (fase 5, P8a2).
  const vuelta = useAppStore((s) => vueltaDeResultado(s.resultado));
  const tier = useAppStore((s) => tierDeResultado(s.resultado));
  const setVuelta = useAppStore((s) => s.setVuelta);
  const setTier = useAppStore((s) => s.setTier);

  // Sin memo: lleva nombres del catálogo, que llega después del primer pintado, y es corto.
  const grupos = gruposPorPais(todas, locale);
  const jurisdicciones = grupos.flatMap((g) => g.jurisdicciones);
  const jurisdiccion = jurisdiccionDe(activa);
  const opcion = jurisdicciones.find((j) => j.id === jurisdiccion) ?? jurisdicciones[0];
  const vueltas = vueltasDe(activa);
  const tiers = tiersDe(activa);
  const regla = resumenRegla(activa, locale);

  // Sin la lista todavía no hay nada que ofrecer. Con un solo país cargado se omite el
  // primer peldaño (abajo): no hay nada que elegir en él.
  if (todas.length === 0) return null;

  return (
    <div className="grid gap-1.5 pt-1 border-t border-border [&>span]:flex" aria-label={t("workbench.eleccion.etiqueta")}>
      <span className="text-2xs text-fg-subtle uppercase tracking-wide">{t("workbench.eleccion.etiqueta")}</span>
      {jurisdicciones.length > 1 && (
        <Select
          className="w-full"
          aria-label={t("workbench.eleccion.paisTipo")}
          value={opcion?.id ?? ""}
          onChange={(ev) => {
            const j = jurisdicciones.find((x) => x.id === ev.target.value);
            // La más reciente de esa jurisdicción (llegan ordenadas por fecha, desc).
            if (j?.elecciones[0]) elegirEleccion(j.elecciones[0]);
          }}
        >
          {grupos.map((g) => (
            <optgroup key={g.id} label={g.etiqueta}>
              {g.jurisdicciones.map((j) => (
                <option key={j.id} value={j.id}>
                  {j.camara}
                </option>
              ))}
            </optgroup>
          ))}
        </Select>
      )}
      <Select
        className="w-full"
        aria-label={t("workbench.eleccion.etiqueta")}
        value={eleccionId}
        onChange={(ev) => {
          const e = todas.find((x) => x.id === ev.target.value);
          if (e) elegirEleccion(e);
        }}
      >
        {(opcion?.elecciones ?? []).map((e) => (
          <option key={e.id} value={e.id}>
            {etiquetaCatalogo("eleccion", e.id, "denominacion", e.denominacion, locale)}
          </option>
        ))}
      </Select>
      {regla && (
        <p className="text-2xs leading-snug text-fg-subtle" aria-label={t("workbench.eleccion.regla")}>
          {regla}
        </p>
      )}
      {vueltas.length > 1 && (
        <Select
          className="w-full"
          aria-label={t("workbench.eleccion.vuelta")}
          value={String(vuelta)}
          onChange={(ev) => setVuelta(sanearVuelta(ev.target.value))}
        >
          {vueltas.map((v) => (
            <option key={v} value={v}>
              {etiquetaVuelta(v, locale)}
            </option>
          ))}
        </Select>
      )}
      {tiers.length > 1 && (
        <Select
          className="w-full"
          aria-label={t("workbench.eleccion.tier")}
          value={String(tier)}
          onChange={(ev) => setTier(sanearTier(ev.target.value))}
        >
          {tiers.map((ti) => (
            <option key={ti} value={ti}>
              {etiquetaTier(activa, ti, locale)}
            </option>
          ))}
        </Select>
      )}
    </div>
  );
}
