// Modelo de clasificación de partidos en grupos (bloques). Una clasificación
// agrupa siglas en grupos; la consumen el gráfico de series agrupadas y, a futuro,
// lentes de mapa por bloque.

export type ClasifFuente = "sistema" | "usuario" | "pactometro";

export interface Grupo {
  id: string;
  label: string;
  color: string;       // hex '#RRGGBB'
  /** Siglas canónicas del grupo (se comparan normalizadas; ver normalizeSigla). */
  siglas: string[];
}

export interface Clasificacion {
  id: string;
  label: string;
  fuente: ClasifFuente;
  grupos: Grupo[];
  /** false para la del sistema: el editor debe duplicarla antes de tocarla. */
  editable: boolean;
}
