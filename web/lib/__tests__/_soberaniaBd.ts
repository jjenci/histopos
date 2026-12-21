// Para los tests del mapa político: pone en unas propiedades `soberano` y `paisActual` como los pone el
// servidor desde la 189 (`lib/territorios/soberania.ts`), con la foto de la BD de `fixtures/soberaniaBd.json`
// (por el código o el QID de la feature, que en la BD es su entidad).
import foto from "./fixtures/soberaniaBd.json";

const SOBERANO = foto.soberano as Record<string, string>;
const PAIS_ACTUAL = foto.paisActual as Record<string, string>;

/** Las propiedades con lo que diría la BD (sin pisar las que ya trae). */
export function conBd<T extends Record<string, unknown>>(props: T): T & { soberano: string | null; paisActual: string | null } {
  const cods = [props.clave, props.codigo, props.iso_a3, props.codigo_iso].filter((c): c is string => typeof c === "string");
  const qid = typeof props.qid === "string" ? props.qid : null;
  const soberano = cods.map((c) => SOBERANO[c]).find(Boolean) ?? null;
  const paisActual = cods.map((c) => PAIS_ACTUAL[c]).find(Boolean) ?? (qid ? (PAIS_ACTUAL[qid] ?? null) : null);
  // Lo que ya traiga la feature, se respeta.
  return {
    ...props,
    soberano: Object.hasOwn(props, "soberano") ? (props.soberano as string | null) : soberano,
    paisActual: Object.hasOwn(props, "paisActual") ? (props.paisActual as string | null) : paisActual,
  };
}

export const FOTO_SOBERANIA = { soberano: SOBERANO, paisActual: PAIS_ACTUAL };
