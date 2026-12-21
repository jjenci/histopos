"use client";

// «Pertenencias» (tarea 15): las alianzas y organizaciones de las que el país es miembro
// en la fecha de la vista (ONU, OTAN, UE…), de `hist.relation` por la misma ficha que
// `SeccionGobierno` (la ficha única de agentes, fase 6, H8). La cobertura es la de la fuente: no todos los países tienen todas
// sus organizaciones cargadas, y un país sin ninguna lo dice.

import { useAppStore } from "@/lib/store";
import { useFichaEntidad } from "../useFichaEntidad";
import { iso3DeCodigo, referenciaGobierno } from "@/lib/dominios/historico/gobierno";
import { useLocale, useT } from "@/lib/i18n/navegacion";
import { etiquetaCatalogo } from "@/lib/i18n/catalogo";

export default function SeccionPertenencias({ codigo }: { codigo: string | null }) {
  const t = useT();
  const locale = useLocale();
  const asOf = useAppStore((s) => s.asOf);
  const iso3 = iso3DeCodigo(codigo);
  const ref = referenciaGobierno(asOf);
  const { ficha, cargando } = useFichaEntidad(iso3, iso3 !== null, ref.asOf);

  if (!iso3) {
    return <p className="px-4 pb-3 text-xs text-fg-subtle">{t("panelesDatos.inspector.pertenencias.soloPaises")}</p>;
  }
  if (cargando) return <p className="px-4 pb-3 text-xs text-fg-subtle">{t("panelesDatos.comun.cargandoFrase")}</p>;
  if (!ficha) {
    return <p className="px-4 pb-3 text-xs text-fg-subtle">{t("panelesDatos.inspector.gobierno.sinFicha")}</p>;
  }
  if (ficha.alianzas.length === 0) {
    return (
      <p className="px-4 pb-3 text-xs text-fg-subtle" data-testid="inspector-pertenencias-vacia">
        {t("panelesDatos.inspector.pertenencias.vacia")}
      </p>
    );
  }
  return (
    <ul className="px-4 pb-3 space-y-0.5 text-xs" data-testid="inspector-pertenencias">
      {ficha.alianzas.map((a) => (
        <li key={`${a.tipo}-${a.codigo ?? a.nombre}`} className="text-fg">
          <span className="text-fg-subtle">
            {etiquetaCatalogo("hist_vocab", `relation_type/${a.tipo}`, a.inversa ? "label_inversa" : "label", a.etiqueta, locale)}{" "}
          </span>
          {a.nombre}
        </li>
      ))}
    </ul>
  );
}
