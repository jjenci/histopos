// ─────────────────────────────────────────────────────────────────────────────
// Overrides de indicador CON PERIODO.
//
// `VersionEscenario.indicadores` es clave de la ubicación → clave del campo → valor. Hasta
// ahora la clave del campo era el código del indicador a secas (`pib`) y la edición pisaba
// el dato en TODOS los periodos: con la cinta en 2016 se veía el PIB que se editó mirando
// 2015. Desde aquí la clave del campo puede llevar el periodo (`pib@2015`) y la edición
// vale solo para él.
//
// La clave del campo pelada se conserva con su significado histórico —vale para cualquier
// periodo— por dos razones: los escenarios ya guardados en BD la usan, y hay
// ediciones que se hacen sin saber el periodo (la respuesta de la API no lo ecoaba).
// Al leer, la clave con periodo GANA a la pelada. No hay cambio de schema: para un
// build anterior `pib@2015` es un indicador desconocido e inerte.
// ─────────────────────────────────────────────────────────────────────────────

/** Clave de la ubicación → clave del campo (`cod` o `cod@periodo`) → valor. */
export type Overrides = Record<string, Record<string, number>>;

const SEP = "@";

/** Clave bajo la que se guarda la edición de `cod` en `periodo` (o en todos, sin él). */
export function claveOverride(cod: string, periodo?: string | null): string {
  return periodo ? `${cod}${SEP}${periodo}` : cod;
}

/** Inversa de `claveOverride`. Un código de indicador nunca lleva `@`. */
export function partirClave(clave: string): { cod: string; periodo: string | null } {
  const i = clave.indexOf(SEP);
  return i < 0 ? { cod: clave, periodo: null } : { cod: clave.slice(0, i), periodo: clave.slice(i + 1) };
}

/**
 * Valor editado de `cod` para una ubicación en `periodo`: la clave con periodo manda;
 * si no la hay, la pelada. Sin `periodo` (no se sabe qué periodo se mira) solo vale
 * la pelada: aplicar la de OTRO periodo sería mentir.
 */
export function leerOverride(
  porUbicacion: Record<string, number> | undefined,
  cod: string,
  periodo?: string | null,
): number | undefined {
  if (!porUbicacion) return undefined;
  if (periodo) {
    const v = porUbicacion[claveOverride(cod, periodo)];
    if (v !== undefined) return v;
  }
  return porUbicacion[cod];
}

/**
 * Todas las ediciones de una ubicación resueltas a `cod → valor` para lo que se está
 * mirando. `periodoDe(cod)` dice qué periodo se muestra de cada indicador (cada uno
 * puede ir en el suyo: el dato activo y su peso no tienen por qué coincidir). Las
 * claves de otros periodos se ignoran; la pelada aplica siempre salvo que la del
 * periodo la pise.
 */
export function overridesDeUbicacion(
  porUbicacion: Record<string, number> | undefined,
  periodoDe?: (cod: string) => string | null | undefined,
): Record<string, number> {
  const out: Record<string, number> = {};
  if (!porUbicacion) return out;
  const conPeriodo = new Set<string>();
  for (const [clave, valor] of Object.entries(porUbicacion)) {
    const { cod, periodo } = partirClave(clave);
    if (periodo === null) {
      if (!conPeriodo.has(cod)) out[cod] = valor;
      continue;
    }
    if (periodo === (periodoDe?.(cod) ?? null)) {
      out[cod] = valor;
      conPeriodo.add(cod);
    }
  }
  return out;
}

/** ¿Hay alguna edición de `cod` que afecte a `periodo` (propia del periodo o pelada)? */
export function tieneOverride(
  porUbicacion: Record<string, number> | undefined,
  cod: string,
  periodo?: string | null,
): boolean {
  return leerOverride(porUbicacion, cod, periodo) !== undefined;
}

/**
 * Las ediciones que llegan a las RANURAS de los operandos de una fórmula
 * (`lib/core/formula.ts`): cada ranura lee la clave de SU indicador con SU periodo
 * (`pib@2008` para el PIB fijado a 2008 de un rebase; la pelada vale siempre). Así,
 * editar el PIB cambia en caliente cualquier fórmula que lo use, en el periodo que
 * corresponda. `periodoDe(ranura)` es el periodo que se muestra de esa ranura.
 */
export function overridesDeRanuras(
  porUbicacion: Record<string, number> | undefined,
  ranuras: Iterable<string>,
  periodoDe?: (ranura: string) => string | null | undefined,
): Record<string, number> {
  const out: Record<string, number> = {};
  if (!porUbicacion) return out;
  for (const ranura of ranuras) {
    const i = ranura.indexOf("~");
    if (i < 0) continue;
    const v = leerOverride(porUbicacion, ranura.slice(0, i), periodoDe?.(ranura) ?? null);
    if (v !== undefined) out[ranura] = v;
  }
  return out;
}
