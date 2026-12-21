// ─────────────────────────────────────────────────────────────────────────────
// La ficha de una entidad tal como la lee el Inspector del histórico (Historia, Gobierno y
// Pertenencias), compuesta de la ficha ÚNICA de agentes (fase 6, H8): tres facetas de
// `/api/agentes/<urn>` en la fecha del mapa —la `ficha` (su cabecera), la `cronologia` (vecinas en
// el tiempo y mandatos) y las `relaciones` (las políticas de ese día)—, que el dominio histórico
// sirve con sus proveedores (`servidor/facetas.ts`). Antes había una ficha propia del histórico
// (`/api/hist/polity`, `getFichaHist`) con esta misma forma; ya no existe.
//
// Pura: sin fetch ni React. Cliente y servidor la importan (el servidor, `CAMPOS_CABECERA`).
// ─────────────────────────────────────────────────────────────────────────────

import { leerClave } from "@/lib/core/clave";
import type { LindeEditorialFicha } from "@/lib/core/lindeEditorial";
import type { PartidoMandato } from "@/lib/queries";

/** Los campos de la cabecera, filas `campo`/`valor` de la faceta `ficha`, en su orden. */
export const CAMPOS_CABECERA = [
  "codigo", "nombre", "qid", "alpha3", "clase", "vigencia", "nombres", "fuentes", "linde_editorial", "fecha",
] as const;

/** Un nombre de la entidad, con su idioma. */
export interface NombreHist {
  nombre: string;
  lang: string | null;
  tipo: string;
  esPrimario: boolean;
}

/** Una entidad vecina en el tiempo: de quién viene o a quién da paso. */
export interface VecinaHist {
  codigo: string;
  nombre: string;
  tipo: string;
  continuidad: string | null;
}

/** Quién gobernó, con qué cargo y cuándo. */
export interface MandatoHist {
  /** El `hist.tenure.id` del mandato. */
  tenureId: string;
  persona: string;
  rol: string;
  desde: string | null;
  hasta: string | null;
  precision: string;
  /**
   * El partido de la persona durante el mandato (`hist.partido_de`, 153), en la fecha
   * de la ficha si cae dentro del mandato y, si no, al empezarlo. Ausente si la fuente
   * no lo dice o la BD no tiene las migraciones 151-153.
   */
  partido?: PartidoMandato | null;
}

/** Otra entidad con la que se tenía una relación política en una fecha. `etiqueta` es
 *  la lectura del vocabulario en el sentido de la ficha («tiene por colonia a»). */
export interface RelacionHist {
  codigo: string | null;
  nombre: string;
  tipo: string;
  etiqueta: string;
  /** `etiqueta` es la lectura inversa del vocabulario (`label_inversa`): la traducción tiene que salir de esa columna. */
  inversa?: boolean;
}

/** La ficha de una entidad para el Inspector del histórico. */
export interface FichaEntidadHist {
  /** El código canónico con el que el mapa la nombra: `id:N` (su entidad) o `hist_polity:<uuid>`. */
  codigo: string;
  /** Su fila de `geo.entidad`. */
  entidadId: number | null;
  /** Su urn en el explorador (`entidad:id:N`). */
  urn: string | null;
  nombre: string;
  qid: string | null;
  alpha3: string | null;
  /** `hist.polity.polity_kind` (`state`, `colony`, `culture`…) y su rótulo del
   *  vocabulario, si lo tiene. Informativo: el mapa dibuja todos los tipos. */
  tipo: string | null;
  tipoEtiqueta: string | null;
  vigenciaDesde: string | null;
  vigenciaHasta: string | null;
  precision: string;
  nombres: NombreHist[];
  predecesores: VecinaHist[];
  sucesores: VecinaHist[];
  mandatos: MandatoHist[];
  /** La fecha a la que se refieren las relaciones de abajo; `null` si no se pidió. */
  fechaRelaciones: string | null;
  /** De quién dependía en esa fecha: la relación directa y, si la cadena sube más (un
   *  protectorado de una colonia), el soberano último. */
  dependeDe: (RelacionHist & { soberano: { codigo: string | null; nombre: string } | null }) | null;
  /** Colonias, protectorados, vasallos… que dependían de ella en esa fecha. */
  dependencias: RelacionHist[];
  /** Alianzas, uniones personales y pertenencias (en los dos sentidos) en esa fecha. */
  alianzas: RelacionHist[];
  /** Fuentes que afirman algo de esta entidad, para los créditos de la ficha. */
  fuentes: string[];
  /** La linde editorial (154) que el mapa pinta de ella en `fechaRelaciones`; `null` si no hay. */
  lindeEditorial: LindeEditorialFicha | null;
}

type Fila = Record<string, unknown>;

const texto = (v: unknown): string | null => (typeof v === "string" ? v : null);

/**
 * La ficha del Inspector desde las filas de las tres facetas en una fecha. `null` si la entidad no
 * tiene nada en `hist.*` (su `ficha` sale sin filas): el Inspector no pinta la sección.
 */
export function fichaDesdeFacetas(ficha: readonly Fila[], cronologia: readonly Fila[], relaciones: readonly Fila[]): FichaEntidadHist | null {
  if (ficha.length === 0) return null;
  const cab = new Map(ficha.map((r) => [String(r.campo), r.valor]));
  const codigo = String(cab.get("codigo"));
  const clave = leerClave(codigo);
  const entidadId = clave && "id" in clave ? clave.id : null;
  const clase = (cab.get("clase") ?? {}) as { clave?: string | null; etiqueta?: string | null };
  const vigencia = (cab.get("vigencia") ?? {}) as { desde?: string | null; hasta?: string | null; precision?: string };

  const vecinas = (relacion: string): VecinaHist[] =>
    cronologia
      .filter((v) => v.clase === "sucesion" && v.relacion === relacion)
      .map((v) => {
        const cod = String(v.otro_codigo);
        return { codigo: cod, nombre: texto(v.otro_nombre) ?? cod, tipo: String(v.detalle), continuidad: texto(v.continuidad) };
      });

  const aRelacion = (r: Fila): RelacionHist => ({
    codigo: texto(r.otro_codigo),
    nombre: texto(r.otro_nombre) ?? texto(r.otro_codigo) ?? "—",
    tipo: String(r.tipo),
    etiqueta: String(r.etiqueta),
    inversa: Boolean(r.inversa),
  });
  const directo = relaciones.find((r) => r.grupo === "directo");
  const soberano = relaciones.find((r) => r.grupo === "soberano");

  return {
    codigo,
    entidadId,
    urn: entidadId !== null ? `entidad:id:${entidadId}` : null,
    nombre: texto(cab.get("nombre")) ?? codigo,
    qid: texto(cab.get("qid")),
    alpha3: texto(cab.get("alpha3")),
    tipo: clase.clave ?? null,
    tipoEtiqueta: clase.etiqueta ?? null,
    vigenciaDesde: vigencia.desde ?? null,
    vigenciaHasta: vigencia.hasta ?? null,
    precision: vigencia.precision ?? "unknown",
    nombres: (cab.get("nombres") as NombreHist[] | undefined) ?? [],
    // `sucede a` = la otra es su predecesora; `precede a`, su sucesora.
    predecesores: vecinas("sucede a"),
    sucesores: vecinas("precede a"),
    mandatos: cronologia
      .filter((m) => m.clase === "mandato" && texto(m.otro_nombre))
      .map((m) => ({
        tenureId: String(m.id),
        persona: String(m.otro_nombre),
        rol: String(m.relacion),
        desde: texto(m.desde),
        hasta: texto(m.hasta),
        precision: String(m.precision),
        partido: (m.partido as PartidoMandato | null | undefined) ?? null,
      })),
    fechaRelaciones: texto(cab.get("fecha")),
    dependeDe: directo
      ? { ...aRelacion(directo), soberano: soberano ? { codigo: texto(soberano.otro_codigo), nombre: aRelacion(soberano).nombre } : null }
      : null,
    dependencias: relaciones.filter((r) => r.grupo === "dependencia").map(aRelacion),
    alianzas: relaciones.filter((r) => r.grupo === "alianza").map(aRelacion),
    fuentes: (cab.get("fuentes") as string[] | undefined) ?? [],
    lindeEditorial: (cab.get("linde_editorial") as LindeEditorialFicha | null | undefined) ?? null,
  };
}

/** Las URL de las tres facetas de la ficha de una entidad en la fecha del mapa (`asOf`, vacío si no hay). */
export function urlsFichaEntidad(urn: string, asOf: string | null | undefined, locale: "es" | "en" = "es") {
  const qs = new URLSearchParams({ asOf: asOf ?? "" });
  if (locale === "en") qs.set("lang", "en");
  const base = `/api/agentes/${encodeURIComponent(urn)}`;
  const q = qs.toString();
  return {
    ficha: `${base}/ficha?${q}`,
    cronologia: `${base}/cronologia?${q}`,
    relaciones: `${base}/relaciones?${q}`,
  };
}

/** La URL con la que se pasa de un código del mapa histórico (ISO-3, `Q…`, `ohm:…`) a su entidad. */
export function urlResolverHist(codigo: string, asOf: string | null | undefined): string {
  const qs = new URLSearchParams({ codigo });
  if (asOf) qs.set("fecha", asOf);
  return `/api/agentes/resolver?${qs.toString()}`;
}

/** El urn de agente de un código del mapa que ya es la clave de una entidad (`id:N`), sin preguntar. */
export function urnDeClave(codigo: string): string | null {
  const c = leerClave(codigo);
  return c && "id" in c ? `entidad:id:${c.id}` : null;
}
