"use client";

import { useHuecoDominio } from "@/lib/hooks/useHuecoDominio";
import SeriesDatos from "./series/SeriesDatos";

/**
 * Las Series. Lo del núcleo es la evolución del dato por periodos para los sujetos del usuario
 * (`SeriesDatos`). Si lo que se mira es de un dominio que rellena el hueco `series`, pinta lo
 * suyo (con una elección, la evolución por elecciones que aporta el dominio electoral). Las dos se
 * funden en la fase 5 de la generalización.
 */
export default function SeriesPanel() {
  const hueco = useHuecoDominio("series");
  return hueco ? <hueco.Componente /> : <SeriesDatos />;
}
