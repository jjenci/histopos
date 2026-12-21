"use client";

import type { CreditoFronteras } from "@/lib/dominios/historico/atribucionFronteras";
import { useT } from "@/lib/i18n/navegacion";

const CLASE_ENLACE = "text-accent hover:underline";

/**
 * Las condiciones de una fuente de fronteras: qué obliga y dónde están la licencia, el
 * origen y el código. La usan el selector, la leyenda y los créditos.
 *
 * Elegir fuente es elegir con qué condiciones se puede reutilizar lo que salga del mapa, así
 * que van a la vista y no detrás de un clic. El `aviso` es texto de la fuente (dato, no
 * interfaz), y por eso va con `data-dato` y sin traducir. Con `recortarAviso` se corta a tres
 * líneas donde no cabe: el de CShapes lleva la cita entera, y sigue completo en `title`.
 */
export function LicenciaFuente({
  credito,
  recortarAviso = false,
}: {
  credito: CreditoFronteras;
  recortarAviso?: boolean;
}) {
  const t = useT();
  const condiciones = [
    credito.noComercial ? t("fronterasHist.selector.noComercial") : null,
    credito.shareAlike ? t("fronterasHist.selector.compartirIgual") : null,
    // La cláusula SA ya es un copyleft: decirlo dos veces no añade nada.
    credito.copyleft && !credito.shareAlike ? t("fronterasHist.selector.copyleft") : null,
  ].filter((c): c is string => c !== null);

  return (
    <div className="text-2xs leading-snug text-fg-subtle" data-testid="licencia-fuente">
      {condiciones.length > 0 && (
        <div className="flex flex-wrap gap-1 pb-0.5">
          {condiciones.map((c) => (
            <span key={c} className="rounded-xs border border-border-strong px-1 text-fg-muted">
              {c}
            </span>
          ))}
        </div>
      )}
      {credito.aviso && (
        <p data-dato lang="es" title={credito.aviso} className={recortarAviso ? "line-clamp-3" : undefined}>
          {credito.aviso}
        </p>
      )}
      <div className="flex flex-wrap gap-x-2">
        {credito.licenciaUrl && (
          <a href={credito.licenciaUrl} target="_blank" rel="noreferrer" className={CLASE_ENLACE}>
            {t("fronterasHist.selector.enlaceLicencia")}
          </a>
        )}
        {credito.origenUrl && (
          <a href={credito.origenUrl} target="_blank" rel="noreferrer" className={CLASE_ENLACE}>
            {t("fronterasHist.selector.enlaceOrigen")}
          </a>
        )}
        {credito.codigoUrl && (
          <a href={credito.codigoUrl} target="_blank" rel="noreferrer" className={CLASE_ENLACE}>
            {t("fronterasHist.selector.enlaceCodigo")}
          </a>
        )}
      </div>
    </div>
  );
}
