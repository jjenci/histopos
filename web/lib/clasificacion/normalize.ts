// Normalización de siglas de partido: cada sigla se reduce a la clave de su «familia».
//
// Los datos históricos (1996–2023) NO están consolidados: el mismo partido aparece con siglas
// distintas según la elección (PSOE / P.S.O.E. / PSOE-PROGR., IU / I.U. / IU-LV, ERC / ESQUERRA /
// ERC-CATSÍ, PNV / EAJ-PNV, PODEMOS-IU-EQUO…). Para que una consulta, un bloque, una serie o una
// fusión casen a lo largo de los años, cada sigla se reduce a una clave canónica de familia.
//
// Las REGLAS son datos de la BD (migración 183, `elections.familia_sigla`: equivalencias exactas y
// prefijos, cada tipo en su orden), no del código (fase 5, P10b, ELL-30). Las sirve `/api/catalogo`
// (parte `familias`) y las registra el catálogo electoral al llegar (`registrarReglasFamilia`); lo
// que pinta el lienzo no arranca sin ellas (`esperaDeArranque` del dominio electoral). Aquí solo
// queda el algoritmo: la forma compacta (lo mismo que `elections.sigla_compacta`) y el orden de las
// reglas. Una sigla que ninguna regla reconoce es su propia familia, en su forma compacta.

/** Compacta: mayúsculas, sin acentos, sin puntos/espacios/apóstrofos/guiones. */
export function siglaCompacta(raw: string): string {
  return raw
    .toUpperCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[.\s'’\-]/g, "");
}

/** Una regla: la forma compacta (o su principio) y la familia que le corresponde. */
export type ReglaFamilia = readonly [clave: string, familia: string];

/** Las reglas de familia: las exactas se prueban antes que los prefijos, y estos en su orden. */
export interface ReglasFamilia {
  exactas: readonly ReglaFamilia[];
  prefijos: readonly ReglaFamilia[];
}

/** Las reglas indexadas para leerlas deprisa. */
interface ReglasIndexadas {
  exactas: ReadonlyMap<string, string>;
  prefijos: readonly ReglaFamilia[];
}

const indexar = (r: ReglasFamilia): ReglasIndexadas => ({ exactas: new Map(r.exactas), prefijos: r.prefijos });

function familiaIndexada(raw: string, reglas: ReglasIndexadas): string {
  const c = siglaCompacta(raw);
  const exacta = reglas.exactas.get(c);
  if (exacta !== undefined) return exacta;
  for (const [pre, familia] of reglas.prefijos) if (c.startsWith(pre)) return familia;
  return c;
}

/** La familia de una sigla con unas reglas dadas. Pura. */
export function familiaDeSigla(raw: string, reglas: ReglasFamilia): string {
  return familiaIndexada(raw, indexar(reglas));
}

const SIN_REGLAS: ReglasIndexadas = { exactas: new Map(), prefijos: [] };
let registradas: ReglasIndexadas | null = null;

/** Pone las reglas de familia a disposición de `normalizeSigla` (las del catálogo electoral). */
export function registrarReglasFamilia(r: ReglasFamilia): void {
  registradas = indexar(r);
}

/** ¿Han llegado ya las reglas? (Sin ellas, cada sigla es su propia familia.) */
export function reglasFamiliaRegistradas(): boolean {
  return registradas !== null;
}

/** Olvida las reglas registradas. Solo para tests. */
export function olvidarReglasFamilia(): void {
  registradas = null;
}

/** Reduce una sigla a su clave canónica de familia, con las reglas registradas. */
export function normalizeSigla(raw: string): string {
  return familiaIndexada(raw, registradas ?? SIN_REGLAS);
}
