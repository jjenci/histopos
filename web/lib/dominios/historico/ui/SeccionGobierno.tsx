"use client";

// «Gobierno» (tarea 15): jefatura del Estado y jefatura del Gobierno vigentes de un país,
// de `hist.tenure` (Wikidata, CC0) por la misma ficha que `SeccionHistoria` (la única de agentes, fase 6, H8). A diferencia
// de ella NO exige la cartografía histórica: la ficha se pide con el ISO-3 del país.
// La regla de «vigente» y sus rarezas (varios abiertos, sin fecha de inicio, QID sin
// nombre) están en `lib/dominios/historico/gobierno.ts`.

import { useAppStore } from "@/lib/store";
import { useFichaEntidad } from "../useFichaEntidad";
import { etiquetaRol, iso3DeCodigo, mandatosVigentes, referenciaGobierno } from "@/lib/dominios/historico/gobierno";
import { textoFechaHist } from "@/lib/core/historico";
import { textoPartido } from "@/lib/dominios/historico/textoGobierno";
import { useLocale, useT } from "@/lib/i18n/navegacion";

export default function SeccionGobierno({ codigo }: { codigo: string | null }) {
  const t = useT();
  const locale = useLocale();
  const asOf = useAppStore((s) => s.asOf);
  const iso3 = iso3DeCodigo(codigo);
  const ref = referenciaGobierno(asOf);
  const { ficha, cargando } = useFichaEntidad(iso3, iso3 !== null, ref.asOf);

  if (!iso3) {
    return <p className="px-4 pb-3 text-xs text-fg-subtle">{t("panelesDatos.inspector.gobierno.soloPaises")}</p>;
  }
  if (cargando) return <p className="px-4 pb-3 text-xs text-fg-subtle">{t("panelesDatos.comun.cargandoFrase")}</p>;
  if (!ficha) {
    return <p className="px-4 pb-3 text-xs text-fg-subtle">{t("panelesDatos.inspector.gobierno.sinFicha")}</p>;
  }
  const vigentes = mandatosVigentes(ficha.mandatos, ref.fecha);
  if (vigentes.length === 0) {
    return (
      <p className="px-4 pb-3 text-xs text-fg-subtle" data-testid="inspector-gobierno-vacio">
        {t("panelesDatos.inspector.gobierno.sinVigentes")}
      </p>
    );
  }
  return (
    <div className="px-4 pb-3 text-xs" data-testid="inspector-gobierno">
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
        {vigentes.map((m) => (
          <div key={`${m.rol}-${m.persona}`} className="contents">
            <dt className="text-fg-muted">{etiquetaRol(m.rol, locale)}</dt>
            <dd className="text-fg">
              {m.qid ? (
                <a
                  href={`https://www.wikidata.org/wiki/${m.qid}`}
                  target="_blank"
                  rel="noreferrer"
                  className="text-accent hover:underline"
                  title={t("panelesDatos.inspector.gobierno.qidTitulo")}
                >
                  {m.qid}
                </a>
              ) : (
                m.persona
              )}
              {/* El partido del gobernante (tarea 08): «(PP, derecha)». */}
              {textoPartido(m.partido) && (
                <span className="ml-1 text-fg-muted" title={m.partido?.nombre ?? undefined}>
                  ({textoPartido(m.partido)})
                </span>
              )}
              <span className="ml-1 text-fg-subtle">
                {m.sinFecha
                  ? t("panelesDatos.inspector.gobierno.sinFecha")
                  : m.desde
                    ? t("panelesDatos.inspector.gobierno.desde", { fecha: textoFechaHist(m.desde, m.precision, "inicio", locale) })
                    : ""}
              </span>
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 text-2xs text-fg-subtle">
        {vigentes.some((m) => m.partido)
          ? t("panelesDatos.inspector.gobierno.segunConPartidos")
          : t("panelesDatos.inspector.gobierno.segun")}
      </p>
    </div>
  );
}
