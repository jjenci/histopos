"use client";

import { Popover } from "@/components/ui/Popover";
import { FichaFuente } from "@/components/procedencia/FichaFuente";
import { LicenciaFuente } from "@/components/map/LicenciaFuente";
import { creditoBasemap } from "@/lib/core/linaje";
import { useLocale, useT } from "@/lib/i18n/navegacion";
import type { Creditos } from "@/lib/query/useCreditos";

// Literales completos: Tailwind escanea el fuente, una clase compuesta en tiempo
// de ejecución ("line-clamp-" + n) no llega nunca a la hoja de estilos.
const CORTE = { 1: "truncate", 2: "line-clamp-2", 3: "line-clamp-3" } as const;

/**
 * La atribución de lo que hay en pantalla: una línea con los créditos que abre la
 * ficha completa de cada fuente.
 *
 * Es un componente y no un trozo de la barra inferior porque el crédito tiene que
 * poder acompañar al mapa allá donde esté la interfaz — la barra de 8 px de alto
 * que lo enseñaba se retira en el rediseño y `attribution_required` vale `true` por
 * defecto en el catálogo, así que perderlo por el camino no es cosmético.
 */
export function CreditosFuentes({
  creditos,
  placement = "top",
  className = "",
  lineas = 1,
}: {
  creditos: Creditos;
  placement?: "top" | "bottom" | "left" | "right";
  /** Clases del botón que dispara la ficha (tamaño y color los pone quien lo usa). */
  className?: string;
  /** Cuántas líneas de texto se dejan ver antes de cortar. */
  lineas?: 1 | 2 | 3;
}) {
  const t = useT();
  const locale = useLocale();
  const { geom, dominio, datos } = creditos;

  return (
    <Popover
      placement={placement}
      content={() => (
        <div className="space-y-2">
          <p className="font-semibold">{t("analisis.creditos.titulo")}</p>
          {geom && (
            <section>
              <h3 className="text-2xs uppercase tracking-wide text-fg-subtle">{t("analisis.creditos.geometrias")}</h3>
              <FichaFuente fuente={geom} />
            </section>
          )}
          {creditos.fronteras.map((c) => (
            <section key={c.sourceId} data-testid={`creditos-fronteras-${c.sourceId}`}>
              <h3 className="text-2xs uppercase tracking-wide text-fg-subtle">
                {c.rol === "segunda" ? t("fronterasHist.segunda.titulo") : t("analisis.creditos.geometrias")}
              </h3>
              <p data-dato className="font-medium">{c.nombre}</p>
              <p data-dato className="text-2xs">{c.atribucion}</p>
              <LicenciaFuente credito={c} />
            </section>
          ))}
          {/* Lo del dominio que se mira (con una elección, la fuente de sus resultados). */}
          {dominio.map(({ fuente, claveTitulo }) =>
            fuente ? (
              <section key={fuente.sourceId} className="border-t border-border pt-2">
                <h3 className="text-2xs uppercase tracking-wide text-fg-subtle">{t(claveTitulo)}</h3>
                <FichaFuente fuente={fuente} />
              </section>
            ) : null,
          )}
          {datos.map((f) => (
            <section key={f.sourceId} className="border-t border-border pt-2">
              <h3 className="text-2xs uppercase tracking-wide text-fg-subtle">
                {f.periodo
                  ? t("analisis.creditos.datoActivoPeriodo", { periodo: f.periodo })
                  : t("analisis.creditos.datoActivo")}
              </h3>
              <FichaFuente fuente={f} />
            </section>
          ))}
          <p className="border-t border-border pt-2 text-2xs text-fg-subtle">
            {creditoBasemap(locale)}
          </p>
        </div>
      )}
    >
      <button
        type="button"
        title={t("analisis.creditos.ayuda")}
        className={`text-left focus-visible:outline focus-visible:outline-1 focus-visible:outline-accent ${CORTE[lineas]} ${className}`}
      >
        {creditos.lineas.join(" · ")}
      </button>
    </Popover>
  );
}
