/**
 * Los nombres que el sistema pone por defecto a lo que se guarda (`Simulación 2`, `Mi
 * clasificación`, el `Pactómetro`…) se guardan siempre en español, en `localStorage` y en los
 * escenarios: es la forma de siempre y un valor guardado no cambia de forma. Se traducen AL
 * PINTARLOS, con estas funciones. Lo que el usuario escribió no casa con ningún patrón y se queda.
 *
 * Nunca se guarda ni se compara el resultado. En español devuelven la entrada tal cual.
 */
import { t, type ClaveI18n, type Locale } from "@/lib/i18n";
import { etiquetaCatalogo } from "@/lib/i18n/catalogo";
import { ID_CLASIF_PACTOMETRO } from "@/lib/clasificacion/pactometro";
import { ID_CLASIF_SISTEMA } from "@/lib/clasificacion/sistema";

/** Los rótulos del sistema que se reconocen, con su plantilla española de `{parámetros}`. */
const CLAVES: readonly ClaveI18n[] = [
  "datos.rotulos.real",
  "datos.rotulos.simulacion",
  "datos.rotulos.simulacionN",
  "datos.rotulos.globalN",
  "datos.rotulos.derivadaDe",
  "datos.rotulos.copia",
  "datos.rotulos.grupoN",
  "datos.rotulos.fusion",
  "datos.rotulos.fusionN",
  "datos.rotulos.unidadN",
  "datos.rotulos.clasificacion",
  "datos.rotulos.miClasificacion",
  "datos.rotulos.misClases",
  "datos.rotulos.claseN",
  "datos.rotulos.nuevaConsulta",
  "datos.clasificacion.pactometro",
  "datos.clasificacion.espectro",
];

const escapar = (texto: string) => texto.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

let patrones: { clave: ClaveI18n; re: RegExp; params: string[] }[] | null = null;

/** Cada plantilla española como patrón: `{n}` casa solo cifras; otro parámetro, cualquier texto. */
function patronesDeRotulos() {
  return (patrones ??= CLAVES.map((clave) => {
    const params: string[] = [];
    const cuerpo = t(clave)
      .split(/(\{\w+\})/)
      .map((trozo) => {
        const param = /^\{(\w+)\}$/.exec(trozo)?.[1];
        if (!param) return escapar(trozo);
        params.push(param);
        return param === "n" ? "(\\d+)" : "(.+)";
      })
      .join("");
    return { clave, re: new RegExp(`^${cuerpo}$`, "u"), params };
  }));
}

/**
 * Un nombre guardado, para pintarlo. `Simulación 2 (copia)` sale `Simulation 2 (copy)`: lo que va
 * dentro de un rótulo compuesto se traduce igual, y `Mi versión (copia)` sale `Mi versión (copy)`.
 */
export function rotuloGuardado(label: string, locale: Locale = "es"): string {
  if (locale === "es") return label;
  for (const { clave, re, params } of patronesDeRotulos()) {
    const m = re.exec(label);
    if (!m) continue;
    const valores: Record<string, string> = {};
    params.forEach((p, i) => {
      valores[p] = p === "n" ? m[i + 1] : rotuloGuardado(m[i + 1], locale);
    });
    return t(clave, valores, locale);
  }
  return label;
}

/** El nombre de una clasificación. La del sistema y el pactómetro se reconocen por su id. */
export function rotuloClasificacion(c: { id: string; label: string }, locale: Locale = "es"): string {
  if (locale === "es") return c.label;
  if (c.id === ID_CLASIF_SISTEMA) return t("datos.clasificacion.espectro", undefined, locale);
  if (c.id === ID_CLASIF_PACTOMETRO) return t("datos.clasificacion.pactometro", undefined, locale);
  return rotuloGuardado(c.label, locale);
}

const GRUPOS: Readonly<Record<string, ClaveI18n>> = {
  izquierda: "datos.clasificacion.izquierda",
  centro: "datos.clasificacion.centro",
  derecha: "datos.clasificacion.derecha",
  pacto: "datos.clasificacion.aFavor",
  contra: "datos.clasificacion.enContra",
  abstencion: "datos.clasificacion.abstencion",
};

/**
 * El nombre de un grupo de clasificación. Va por el id y el rótulo a la vez: un grupo del usuario
 * con el id de otro (o que se llame «Centro» sin serlo) se queda como lo escribió. Los bloques
 * que solo conoce la BD salen del catálogo.
 */
export function rotuloGrupoClasificacion(g: { id: string; label: string }, locale: Locale = "es"): string {
  if (locale === "es") return g.label;
  const clave = GRUPOS[g.id];
  if (clave && t(clave) === g.label) return t(clave, undefined, locale);
  return etiquetaCatalogo("bloque", g.id, "label", g.label, locale);
}
