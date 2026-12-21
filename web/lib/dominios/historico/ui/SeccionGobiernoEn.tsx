"use client";

// «Gobierno» de CUALQUIER unidad (tarea 08, fase 4): quién la gobierna en la fecha del
// mapa, con su partido. Desde la fase 6 (H7) lee la celda de la medida `gobierno` del módulo
// por `/api/datos` (`useCeldasDeUnidades`), la misma que pinta la lente. Es lo que da el
// presidente de Cataluña o el gobernador de un estado: la `SeccionGobierno` de la tarea 15
// solo sabe de países, por su ficha histórica.
//
// Si la unidad no tiene mandato propio y lo toma de la que la contiene (una provincia,
// de su comunidad), lo dice. Sin celda (o con una BD sin la 188) no pinta nada.

import { useMemo } from "react";
import { useAppStore } from "@/lib/store";
import { useHistorico } from "@/lib/query/useHistorico";
import { useCeldasDeUnidades } from "@/lib/query/useCeldasDeUnidades";
import { fechaDeLaLente } from "@/lib/core/unidadesDeLente";
import {
  atribucionGobierno,
  colorDeGobierno,
  mandatoDeCelda,
  motivoSinPartido,
  notaGobernante,
  textoGobernante,
} from "@/lib/dominios/historico/textoGobierno";
import { LENTE_GOBIERNO } from "@/lib/dominios/historico/descriptoresLente";
import { historicoEncendido } from "@/lib/dominios/historico/encendido";
import { useLocale, useT } from "@/lib/i18n/navegacion";
import { EtiquetaBeta } from "@/components/ui/EtiquetaBeta";
import { manifiestoHistorico } from "@/lib/dominios/historico/manifiesto";

export default function SeccionGobiernoEn({ token }: { token: string | null }) {
  const t = useT();
  const locale = useLocale();
  const asOf = useAppStore((s) => s.asOf);
  const anioEje = useAppStore((s) => s.anioEje);
  const representacion = useAppStore((s) => s.representacion);
  const { activo: historicoActivo } = useHistorico();
  const fecha = fechaDeLaLente({ asOf, mapaConTiempo: historicoActivo || representacion === "puntos", anioEje });
  const tokens = useMemo(() => (token ? [token] : []), [token]);
  // Con el dominio apagado no se pide nada (fase 2, E17).
  const { porToken } = useCeldasDeUnidades(historicoEncendido() ? (LENTE_GOBIERNO.deUnidades ?? null) : null, tokens, fecha);

  const g = mandatoDeCelda(token ? porToken.get(token) : undefined);
  if (!g) return null;
  const atribucion = atribucionGobierno([g], locale);
  return (
    <div className="px-4 pb-3 text-xs" data-testid="inspector-gobierno-en">
      <div className="flex items-start gap-1.5">
        <span
          aria-hidden
          className="mt-0.5 inline-block h-2.5 w-2.5 shrink-0 rounded-xs border border-border-strong"
          style={{ background: colorDeGobierno(g) }}
        />
        <span className="min-w-0">
          {/* La sección no tiene cabecera: la etiqueta va en su primera línea. */}
          <span className="text-fg-muted">
            {notaGobernante(g, locale)}
            <EtiquetaBeta dominio={manifiestoHistorico.id} />
          </span>
          <span className="block text-fg" title={motivoSinPartido(g, locale) ?? g.partido?.nombre ?? undefined}>
            {textoGobernante({ ...g, heredado: false }, locale)}
          </span>
          {g.heredado && (
            <span className="block text-2xs text-fg-subtle">
              {t("panelesDatos.inspector.gobiernoEn.heredado", {
                origen: g.origen.nombre ?? t("panelesDatos.inspector.gobiernoEn.unidadSuperior"),
              })}
            </span>
          )}
        </span>
      </div>
      {atribucion.length > 0 && (
        <p className="mt-1 text-2xs text-fg-subtle">
          {t("panelesDatos.comun.segun", { fuentes: atribucion.join(t("panelesDatos.comun.separadorY")) })}
        </p>
      )}
    </div>
  );
}
