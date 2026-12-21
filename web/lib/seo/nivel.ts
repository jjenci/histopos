// Cómo se llama el nivel de una entidad en una ficha («Provincia»). Cada cartografía lo
// bautiza a su manera (`geo.etiqueta_nivel`): una dice «MUNICIPIOS», otra «Province», otra
// «Municipio». Se prefiere el de la fuente con la que la entidad cuelga de su padre y, si no
// consta, el primero que esté escrito como texto normal (ni en mayúsculas ni vacío).

export interface NivelEtiquetado {
  fuente_id: string;
  label: string | null;
}

export function elegirNivel(
  niveles: readonly NivelEtiquetado[],
  fuentePadre: string | null,
  locale: string = "es",
): string | null {
  const conLabel = niveles.filter((n): n is NivelEtiquetado & { label: string } => Boolean(n.label?.trim()));
  if (conLabel.length === 0) return null;
  const delPadre = fuentePadre ? conLabel.find((n) => n.fuente_id === fuentePadre) : undefined;
  const normal = conLabel.find((n) => n.label !== n.label.toLocaleUpperCase(locale));
  return (delPadre ?? normal ?? conLabel[0]).label.trim();
}
