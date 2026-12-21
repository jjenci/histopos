// ─────────────────────────────────────────────────────────────────────────────
// Cómo se presenta una ubicación bajo su nombre (Inspector, §6.4): DÓNDE está —su ruta
// en la jerarquía y su nivel, «España › Castilla y León › Provincia»— y, aparte, QUÉ
// CÓDIGO OFICIAL la identifica y en qué esquema.
//
// La `clave` de una fila (`Fila`) no es un código INE: es la clave con la que el mapa nombra
// la unidad (`id:N` desde la fase 3), o un código interno (el urn de una entidad histórica, una
// fusión `FUS:…`, una virtual `VIR:…`, el id de un grupo). El código oficial y su esquema vienen
// SERVIDOS con la unidad (`codigo` y `esquema` de cada feature del camino general y de cada fila de
// `/api/ubicaciones`; en la fila, `codigoMostrar`): ya no se deducen de la forma del código con una
// expresión regular por nivel (fase 3, C12a, NIV-35), que dejaba sin código a las circunscripciones
// y a las divisiones aunque la BD lo tuviera.
//
// Puro y sin datos: la jerarquía y los nombres los pone quien llama.
// ─────────────────────────────────────────────────────────────────────────────

import type { Miembro } from "@/lib/types";
import { esClaveI18n } from "@/lib/i18n";
import type { es } from "@/lib/i18n/es";
import { codigoOficial, esFusion, esVirtual, nivelDeAgregado } from "./ambito";
import { esClaveEntidad } from "./clave";
import type { Hierarchy } from "./hierarchy";
import { esCodigoHistInterno } from "./tooltip";

/**
 * Los esquemas de código que la aplicación sabe NOMBRAR («INE de provincia», «ISO 3166-1 alfa-3»):
 * los que tienen su nombre en el diccionario (`inspector.cabecera.esquema`). Son los de
 * `geo.entidad_codigo` (salvo `un_m49`), así que casan con lo que enseña la ficha del Explorador. Uno
 * servido que no se sabe nombrar (el id de `world.admin_area` de una división, que no dice nada a
 * nadie) no se enseña.
 */
export type EsquemaCodigo = keyof (typeof es)["inspector"]["cabecera"]["esquema"];

export interface CodigoConEsquema {
  esquema: EsquemaCodigo;
  /** El código tal cual lo publica su esquema: sin los prefijos del mapa (`AGG:`). */
  codigo: string;
}

/** ¿Es un esquema que la aplicación sabe nombrar (`EsquemaCodigo`, el diccionario)? */
export function esEsquemaConNombre(esquema: string | null | undefined): esquema is EsquemaCodigo {
  return !!esquema && esClaveI18n(`inspector.cabecera.esquema.${esquema}`);
}

/**
 * El código oficial SERVIDO de una ubicación con su esquema (el `codigo` y el `esquema` de su
 * feature o de su fila en `/api/ubicaciones`), o `null` si no hay código que dar: sin esquema, uno que
 * no se sabe nombrar, o un código que es una clave o algo interno (una entidad por su id, una
 * histórica sin ISO-3, una fusión, una virtual). Nunca se deduce el esquema del código.
 */
export function codigoServido(
  codigo: string | null | undefined,
  esquema: string | null | undefined,
): CodigoConEsquema | null {
  const c = codigoOficial((codigo ?? "").trim()).trim();
  if (!c || !esEsquemaConNombre(esquema)) return null;
  if (esFusion(c) || esVirtual(c) || esClaveEntidad(c) || esCodigoHistInterno(c)) return null;
  return { esquema, codigo: c };
}

/**
 * El código oficial de una fila con su esquema: el que trae servido (`Fila.codigoMostrar`, el de su
 * feature o el de su fila en `/api/ubicaciones`) si es de un esquema que se sabe nombrar (el ISO-3 de
 * un país, el M49 de una subregión, el INE de una provincia; no el id de una división del mundo).
 * Nunca la clave. El nivel ya no hace falta (antes elegía la expresión regular del esquema); la
 * firma lo admite por los llamantes que aún lo pasan.
 */
export function codigoDeFila(item: FilaConCodigo, nivel?: string | null): CodigoConEsquema | null;
export function codigoDeFila(item: FilaConCodigo): CodigoConEsquema | null {
  const m = item.codigoMostrar;
  return m ? codigoServido(m.codigo, m.esquema) : null;
}

/** Lo que `codigoDeFila` lee de una fila. */
type FilaConCodigo = { clave: string; codigoMostrar?: { esquema: string; codigo: string } };

/** La ruta de una ubicación: lo que la contiene y su nivel. */
export interface RutaUbicacion {
  /** Nombres de las unidades que la contienen, de la más amplia a la inmediata. */
  ancestros: string[];
  /** El rótulo de su nivel («Provincia», «País»), o `null` si no se sabe. */
  nivel: string | null;
}

/**
 * Dónde está una ubicación: sus ancestros por nombre y el rótulo de su nivel, para la
 * línea bajo el nombre del Inspector (§6.4, «España › Comunidad autónoma»).
 *
 * La ruta ARRANCA EN EL PAÍS (el nivel de la raíz de la jerarquía): una provincia es
 * «España › Castilla y León», sin la subregión de la ONU por encima. Un país, o lo que
 * esté por encima, sí sube: su contexto es su subregión («Europa Meridional › País»).
 *
 * El padre de cada salto lo dan, por orden, los `padresDeclarados` (claves `nivel:código`,
 * los de las propiedades de la feature y del camino de drill: las divisiones del mundo no
 * tienen aristas) y la jerarquía (`parentOf`: aristas o prefijo de código). Un ancestro
 * cuyo nombre no se sabe se OMITE en vez de pintar su código: la ruta queda más corta,
 * pero lo que dice sigue siendo cierto. Una fusión no está en la jerarquía: no tiene ruta.
 */
export function rutaDeUbicacion(o: {
  codigo: string;
  nivel: string | null | undefined;
  hierarchy: Hierarchy;
  nombreDe: (m: Miembro) => string | null | undefined;
  padresDeclarados?: ReadonlyMap<string, Miembro>;
}): RutaUbicacion {
  const { hierarchy, nombreDe, padresDeclarados } = o;
  const nivelUnidad = nivelDeAgregado(o.codigo) ?? o.nivel ?? null;
  if (esFusion(o.codigo) || !nivelUnidad) return { ancestros: [], nivel: null };

  const nivelRaiz = hierarchy.raiz?.nivel ?? null;
  const cadena: Miembro[] = [];
  let c = codigoOficial(o.codigo).trim();
  let n = nivelUnidad;
  // Tope = número de niveles + 1: la escalera es finita, y un ciclo (una arista mal
  // cargada, una declaración que se apunta a sí misma) no cuelga la interfaz.
  for (let i = 0; i <= hierarchy.levels.length; i++) {
    if (cadena.length > 0 && n === nivelRaiz) break;
    const declarado = padresDeclarados?.get(`${n}:${c}`);
    const pn = declarado?.nivel ?? hierarchy.parentLevel(n);
    const pc = declarado?.codigo ?? (pn ? hierarchy.parentOf(c, n) : null);
    if (!pn || !pc) break;
    cadena.push({ nivel: pn, codigo: pc });
    c = codigoOficial(pc).trim();
    n = pn;
  }

  const ancestros = cadena
    .reverse()
    .map((m) => nombreDe(m)?.trim() || null)
    .filter((nombre): nombre is string => nombre !== null);
  return { ancestros, nivel: hierarchy.level(nivelUnidad)?.labelSing ?? null };
}
