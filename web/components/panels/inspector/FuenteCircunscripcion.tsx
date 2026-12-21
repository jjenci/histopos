"use client";

// La línea bajo el nombre de una circunscripción de FUERA de España en el Inspector
// (tarea 12): su código en el esquema de la elección y de dónde salen su resultado y su
// frontera. En España esa línea es la ruta («España › Cataluña › Provincia»); un
// Wahlkreis no está en esa jerarquía, y su fuente cambia por país (Bundeswahlleiterin,
// data.gouv, ČSÚ…), así que se dice cuál.
// Las consultas son las mismas (y la misma caché) que la barra de créditos: la de los resultados, por
// `/api/datos` (`lib/dominios/electoral/procedencia.ts`).

import { useFuenteGeom } from "@/lib/query/useProcedencia";
import { useFuenteEleccion } from "@/lib/dominios/electoral/procedencia";
import { nombreFuente } from "@/lib/core/linaje";
import { CARTOGRAFIA_ELECTORAL } from "@/lib/dominios/electoral/cartografia";
import { useT } from "@/lib/i18n/navegacion";

export default function FuenteCircunscripcion({ eleccionId, codigo }: { eleccionId: string; codigo: string }) {
  const t = useT();
  const { data: electoral } = useFuenteEleccion(eleccionId);
  const { data: geom } = useFuenteGeom(CARTOGRAFIA_ELECTORAL.nivel, null, true, eleccionId);
  const resultados = electoral?.fuente ? nombreFuente(electoral.fuente) : null;
  const fronteras = geom?.fuente ? nombreFuente(geom.fuente) : null;
  return (
    <span className="flex flex-col gap-0.5">
      <span>{t("panelesDatos.inspector.circunscripcion.codigo", { codigo })}</span>
      {resultados && (
        <span title={t("panelesDatos.inspector.circunscripcion.resultadosTitulo")}>
          {t("panelesDatos.inspector.circunscripcion.resultados", { fuente: resultados })}
        </span>
      )}
      {fronteras && (
        <span title={t("panelesDatos.inspector.circunscripcion.fronterasTitulo")}>
          {t("panelesDatos.inspector.circunscripcion.fronteras", { fuente: fronteras })}
        </span>
      )}
      {electoral?.indice && (
        <span title={t("panelesDatos.inspector.circunscripcion.indiceTitulo")}>
          {t("panelesDatos.inspector.circunscripcion.indice", { fuente: nombreFuente(electoral.indice) })}
        </span>
      )}
    </span>
  );
}
