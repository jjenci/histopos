"use client";

// «Última elección» (tarea 15): la elección más reciente ya celebrada del país, una por
// jurisdicción, de la lista que ya sirve `/api/elections` (la misma que la ficha «Dato»).
// Con «Ver en el mapa» la elección pasa a ser el dato del mapa: `elegirEleccion` (tarea
// 12) fija la elección y el nivel que le corresponde —el de sus circunscripciones, que declara su
// catálogo— y pone su resultado (`{ kind: "resultado" }`); aquí, además, con la lente del ganador.

import { useAppStore } from "@/lib/store";
import { useElecciones } from "@/lib/dominios/electoral/useElecciones";
import { iso3DeCodigo, referenciaGobierno } from "@/lib/dominios/historico/gobierno";
import { ultimasEleccionesDePais } from "@/lib/core/ultimaEleccion";
import { comoSeMiraEleccion } from "../catalogo";
import { etiquetaCamara, etiquetaSistema } from "../rotulos";
import { useLocale, useT } from "@/lib/i18n/navegacion";
import { etiquetaCatalogo } from "@/lib/i18n/catalogo";
import type { Eleccion } from "@/lib/types";

export default function SeccionUltimaEleccion({ codigo }: { codigo: string | null }) {
  const t = useT();
  const locale = useLocale();
  const asOf = useAppStore((s) => s.asOf);
  const elegirEleccion = useAppStore((s) => s.elegirEleccion);
  const setLens = useAppStore((s) => s.setLens);
  const verNivel = useAppStore((s) => s.verNivel);
  const { todas, isLoading } = useElecciones();
  const iso3 = iso3DeCodigo(codigo);

  if (!iso3) {
    return <p className="px-4 pb-3 text-xs text-fg-subtle">{t("panelesDatos.inspector.ultimaEleccion.soloPaises")}</p>;
  }
  if (isLoading) return <p className="px-4 pb-3 text-xs text-fg-subtle">{t("panelesDatos.comun.cargandoFrase")}</p>;

  const { fecha } = referenciaGobierno(asOf);
  const ultimas = ultimasEleccionesDePais(todas, iso3, fecha);
  if (ultimas.length === 0) {
    return (
      <p className="px-4 pb-3 text-xs text-fg-subtle" data-testid="inspector-eleccion-vacia">
        {t("panelesDatos.inspector.ultimaEleccion.vacia")}
      </p>
    );
  }

  const verEnElMapa = (e: Eleccion) => {
    elegirEleccion(e);
    // Con la lente del ganador, que pinta el resultado: si se miraba una medida electoral
    // concreta (el % de un partido), `setLens` pasa al resultado entero.
    setLens({ kind: "ganador" });
    // Una elección que se mira en su cartografía, en sus circunscripciones (la fija `elegirEleccion`);
    // una que se mira en el árbol, en el nivel de sus circunscripciones (el Congreso, en sus provincias),
    // venga de donde venga. Lo dice su catálogo (`comoSeMiraEleccion`).
    const como = comoSeMiraEleccion(e.id);
    if (como && !como.enSuCartografia) verNivel(como.nivel);
  };

  return (
    <ul className="px-4 pb-3 space-y-2 text-xs" data-testid="inspector-ultima-eleccion">
      {ultimas.map((e) => (
        <li key={e.id}>
          <div className="text-fg">{etiquetaCatalogo("eleccion", e.id, "denominacion", e.denominacion, locale)}</div>
          <div className="text-fg-subtle">
            {e.fecha}
            {/* En español, el nombre de la BD tal cual, como siempre. */}
            {e.camara ? ` · ${locale === "es" ? e.camara : etiquetaCamara(e, locale)}` : ""}
            {e.sistema ? ` · ${etiquetaSistema(e.sistema, locale)}` : ""}
            {e.escanos_totales ? ` ${t("panelesDatos.inspector.ultimaEleccion.escanos", { n: e.escanos_totales })}` : ""}
          </div>
          <button
            onClick={() => verEnElMapa(e)}
            className="mt-0.5 text-accent hover:underline underline-offset-2"
            title={t("panelesDatos.inspector.ultimaEleccion.verEnMapaTitulo")}
          >
            {t("panelesDatos.inspector.ultimaEleccion.verEnMapa")}
          </button>
        </li>
      ))}
    </ul>
  );
}
