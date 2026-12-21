/**
 * La ÉPOCA del logo, derivada del año que enseña la cinta.
 *
 * La app no tiene eras con nombre: el tiempo son años con signo (`asOf`, `anioVisto`,
 * `dato.periodo`). Esta tabla es la única que les pone nombre, y solo para elegir qué
 * ruina asoma bajo el topo y qué gorro lleva. Los cortes son convencionales y europeos
 * (476, 1492, 1789, 1945); se ajustan aquí y en ningún otro sitio.
 */
export type Epoca =
  | "prehistoria"
  | "antiguedad"
  | "medieval"
  | "moderna"
  | "contemporanea"
  | "actual";

export const EPOCAS: readonly Epoca[] = [
  "prehistoria",
  "antiguedad",
  "medieval",
  "moderna",
  "contemporanea",
  "actual",
];

/** Último año (incluido) de cada época, de la más antigua a la más reciente. */
const CORTES: ReadonlyArray<readonly [Epoca, number]> = [
  ["prehistoria", -801],
  ["antiguedad", 476],
  ["medieval", 1492],
  ["moderna", 1788],
  ["contemporanea", 1945],
];

/** `null` (sin año: el mapa de hoy) es la época actual. */
export function epocaDeAnio(anio: number | null | undefined): Epoca {
  if (anio === null || anio === undefined || !Number.isFinite(anio)) return "actual";
  for (const [epoca, hasta] of CORTES) if (anio <= hasta) return epoca;
  return "actual";
}
