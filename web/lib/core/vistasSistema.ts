// ─────────────────────────────────────────────────────────────────────────────
// LAS VISTAS DE SISTEMA (tarea 15; fase 2, E20): las de fábrica, como CONFIGURACIÓN.
//
// Viven en `lib/config/vistasSistema.json`, no en código: añadir o cambiar una vista es editar
// ese fichero (y, si lleva selección propia del Inspector, su entrada de `seleccionesInspector`
// en el mismo fichero, que lee `inspectorFields.ts`). Este módulo solo las lee:
//
//   · los textos, por clave del diccionario (`claveNombre`, `claveDescripcion`): la lista se
//     construye por idioma;
//   · el dato del mapa: `null` (sin dato), un `DatoActivo` (lo ausente, al defecto) o una
//     expresión destacada del catálogo por su id (`{ "destacada": "pib_pc" }`,
//     `lib/core/destacadas.ts`), que sin el catálogo deja la vista sin dato en vez de romperla;
//   · VALIDADAS con el saneado de las vistas guardadas (`sanearVista`, `lib/core/vistas.ts`): una
//     vista que el saneado cambia —una lente o un preset que este build no conoce, un nivel sin
//     forma de clave, una clave que no es de vista— se descarta con un error en la consola, en
//     vez de abrirse distinta de lo escrito. Que su nivel exista lo dice la jerarquía cargada, no
//     el build: lo fija `vistasSistema.test.ts` contra la jerarquía grabada (`/api/ubicaciones`).
//
// Dos marcas, fuera del paquete: `aterrizaje` (la vista con la que abre la app, «Política»: de
// ella salen la lente y el nivel de partida del store, `viewSlice.ts`) y `destacada` (las que
// ofrece el primer paso del onboarding, en el orden del fichero).
//
// Destino final: filas de `analysis.saved_view` como vistas de sistema, cuando la tarea 23 dé
// propietario a las vistas (docs/ux-workbench.md, «Vistas»).
// ─────────────────────────────────────────────────────────────────────────────

import CONFIG from "@/lib/config/vistasSistema.json";
import type { DatoActivo } from "@/lib/store/types";
import { DATO_INICIAL } from "@/lib/core/datoActivo";
import { destacadaPorId } from "@/lib/core/destacadas";
import { versionMetaDato } from "@/lib/core/metaDato";
import { memoPorIdioma } from "@/lib/core/porIdioma";
import { sanearVista, type VistaPaquete } from "@/lib/core/vistas";
import { esClaveI18n, t, type Locale } from "@/lib/i18n";

/** Una vista de sistema leída del fichero, con sus marcas. */
export interface VistaSistema {
  paquete: VistaPaquete;
  /** La vista con la que abre la app. Una sola: si hay varias, manda la primera. */
  aterrizaje: boolean;
  /** Se ofrece en el primer paso del onboarding. */
  destacada: boolean;
}

/** Lo que una vista del fichero lleva además del paquete: no pasa por el saneado tal cual. */
const SOLO_FICHERO: readonly string[] = ["claveNombre", "claveDescripcion", "aterrizaje", "destacada", "nota", "dato"];

const esObjeto = (x: unknown): x is Record<string, unknown> =>
  !!x && typeof x === "object" && !Array.isArray(x);

/** Igualdad de valores JSON, sin importar el orden de las claves; una clave `undefined` es una ausente. */
function igual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => igual(x, b[i]));
  }
  if (!esObjeto(a) || !esObjeto(b)) return false;
  const ka = Object.keys(a).filter((k) => a[k] !== undefined);
  const kb = Object.keys(b).filter((k) => b[k] !== undefined);
  return ka.length === kb.length && ka.every((k) => Object.hasOwn(b, k) && igual(a[k], b[k]));
}

/**
 * El dato del mapa de una vista del fichero, o `null` si no tiene forma de dato. Una destacada
 * que el catálogo no tiene (o que aún no ha llegado) deja la vista sin dato, como la política.
 */
function datoDe(raw: unknown): DatoActivo | null {
  if (raw === null || raw === undefined) return { ...DATO_INICIAL };
  if (!esObjeto(raw)) return null;
  if ("destacada" in raw) {
    if (typeof raw.destacada !== "string" || Object.keys(raw).length !== 1) return null;
    const d = destacadaPorId(raw.destacada);
    return d
      ? { ...DATO_INICIAL, metrica: { kind: "indicador", codigo: d.indicador }, dimensiones: { ...d.dimensiones } }
      : { ...DATO_INICIAL };
  }
  // Una copia: el saneado no debe poder compartir objetos con el fichero importado.
  return { ...DATO_INICIAL, ...(JSON.parse(JSON.stringify(raw)) as Partial<DatoActivo>) };
}

/** Una vista del fichero, validada; `null` (con el motivo en `descartar`) si no vale. */
function leerVista(raw: unknown, locale: Locale, descartar: (id: string, motivo: string) => void): VistaSistema | null {
  if (!esObjeto(raw) || typeof raw.id !== "string" || !raw.id) {
    descartar("?", "no es un objeto con «id»");
    return null;
  }
  const id = raw.id;
  if (!esClaveI18n(raw.claveNombre) || !esClaveI18n(raw.claveDescripcion)) {
    descartar(id, "«claveNombre» o «claveDescripcion» no son claves del diccionario");
    return null;
  }
  const dato = datoDe(raw.dato);
  if (!dato) {
    descartar(id, "«dato» no es null, un dato ni una destacada");
    return null;
  }
  const paquete = Object.fromEntries(Object.entries(raw).filter(([k]) => !SOLO_FICHERO.includes(k)));
  const cruda: Record<string, unknown> = {
    // Una copia: el paquete no debe compartir objetos con el fichero importado.
    ...(JSON.parse(JSON.stringify(paquete)) as Record<string, unknown>),
    nombre: t(raw.claveNombre, undefined, locale),
    descripcion: t(raw.claveDescripcion, undefined, locale),
    dato,
  };
  const saneada = sanearVista(cruda, locale);
  if (!saneada) {
    descartar(id, "el saneado no la acepta");
    return null;
  }
  // Los huecos se derivan siempre de la selección: solo cuentan si el fichero los escribe.
  const cambia = Object.keys({ ...cruda, ...saneada }).filter(
    (k) => (k !== "huecos" || "huecos" in cruda) && !igual(cruda[k], (saneada as unknown as Record<string, unknown>)[k]),
  );
  if (cambia.length > 0) {
    descartar(id, `el saneado cambia ${cambia.map((k) => `«${k}»`).join(", ")}`);
    return null;
  }
  return { paquete: saneada, aterrizaje: raw.aterrizaje === true, destacada: raw.destacada === true };
}

/**
 * Las vistas de un fichero de vistas de sistema, en su orden, validadas. Lo que no vale se
 * descarta con un error en la consola (una vista, no el fichero entero); un id repetido, también.
 * Pura salvo por ese aviso: la usan las tablas de este módulo y los tests, con otro fichero.
 */
export function leerVistasSistema(config: unknown, locale: Locale = "es"): VistaSistema[] {
  const lista = esObjeto(config) && Array.isArray(config.vistas) ? config.vistas : null;
  if (!lista) {
    console.error("[vistasSistema] el fichero no trae la lista «vistas»: no hay vistas de sistema");
    return [];
  }
  const descartar = (id: string, motivo: string) =>
    console.error(`[vistasSistema] la vista «${id}» se descarta: ${motivo}`);
  const out: VistaSistema[] = [];
  for (const raw of lista) {
    const v = leerVista(raw, locale, descartar);
    if (!v) continue;
    if (out.some((x) => x.paquete.id === v.paquete.id)) {
      descartar(v.paquete.id, "id repetido");
      continue;
    }
    out.push(v);
  }
  return out;
}

interface Tabla {
  vistas: readonly VistaPaquete[];
  aterrizaje: VistaPaquete;
  destacadas: readonly VistaPaquete[];
}

/**
 * La vista de aterrizaje de unas vistas leídas: la primera marcada `aterrizaje`. Sin ninguna
 * válida, la app abre en lo que deja el saneado de una vista vacía (el mundo por países, sin dato
 * y con el mapa político), y se avisa.
 */
export function vistaAterrizajeDe(leidas: readonly VistaSistema[]): VistaPaquete {
  const marcadas = leidas.filter((v) => v.aterrizaje);
  if (marcadas.length > 1) {
    console.error(
      `[vistasSistema] varias vistas marcadas «aterrizaje» (${marcadas.map((v) => v.paquete.id).join(", ")}): manda la primera`,
    );
  }
  if (marcadas.length > 0) return marcadas[0].paquete;
  console.error("[vistasSistema] ninguna vista válida lleva la marca «aterrizaje»: se abre la vista vacía");
  return sanearVista({})!;
}

/** Por idioma y por versión de los metadatos del dato: una destacada puede llegar después. */
const tabla = memoPorIdioma((locale): Tabla => {
  const leidas = leerVistasSistema(CONFIG, locale);
  return {
    vistas: leidas.map((v) => v.paquete),
    aterrizaje: vistaAterrizajeDe(leidas),
    destacadas: leidas.filter((v) => v.destacada).map((v) => v.paquete),
  };
}, versionMetaDato);

/** Las vistas de sistema, en el orden del fichero (el del menú de vistas). */
export function vistasSistema(locale: Locale = "es"): readonly VistaPaquete[] {
  return tabla(locale).vistas;
}

/** La vista de sistema con este id (slug), o `null`. */
export function vistaSistema(id: string, locale: Locale = "es"): VistaPaquete | null {
  return vistasSistema(locale).find((v) => v.id === id) ?? null;
}

/** La vista con la que abre la app (la marcada `aterrizaje`). */
export function vistaAterrizaje(locale: Locale = "es"): VistaPaquete {
  return tabla(locale).aterrizaje;
}

/** Las vistas que ofrece el primer paso del onboarding (las marcadas `destacada`), en su orden. */
export function vistasDestacadas(locale: Locale = "es"): readonly VistaPaquete[] {
  return tabla(locale).destacadas;
}
