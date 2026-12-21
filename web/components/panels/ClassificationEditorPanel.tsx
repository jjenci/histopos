"use client";

import { useHuecoDominio } from "@/lib/hooks/useHuecoDominio";
import ClasesDatoEditor from "./ClasesDatoEditor";

/**
 * Panel «Clasificar». Lo del núcleo son las «Clases»: el VALOR de cada ubicación en tramos con
 * etiqueta y color, para cualquier dato numérico (`ClasesDatoEditor`). Si lo que se mira es de un
 * dominio que rellena el hueco `clasificar`, pinta lo suyo (con una elección, «Bloques»: los
 * partidos en bloques, que aporta el dominio electoral).
 */
export default function ClassificationEditorPanel() {
  // pendiente fase 5: mirando una medida electoral como coropleta (el % de un partido) el hueco
  // pinta «Bloques», así que sus clases de valor (`claveClases`, que ya las admite) no se
  // alcanzan desde aquí (UI-53 en parte). Se resuelve con la clasificación del eje partido.
  const hueco = useHuecoDominio("clasificar");
  return hueco ? <hueco.Componente /> : <ClasesDatoEditor />;
}
