/**
 * `/api/catalogo` (generalización, fase 5, P3a): lo que cada dominio ENCENDIDO declara de sí mismo, en
 * una sola ruta. El núcleo no sabe de qué es nada: recorre los aportes registrados por dominio
 * (`CATALOGO_DOMINIOS`, `lib/dominios/servidor.ts`, como `LECTORES_CARTOGRAFIA` y `PROVEEDORES_DATOS`),
 * pide a cada uno las partes que tocan y junta la respuesta. Con un dominio apagado
 * (`dominiosApagados()`), su bloque no sale y su código no se llama.
 *
 *   GET /api/catalogo[?dominio=<id>,…][&partes=<parte>,…][&<filtro de un dominio>=<valor>…]
 *
 *   → { "dominios": { "<id>": { "<parte>": …, … }, … } }
 *
 * - `dominio`: los dominios que se quieren (por defecto, todos los que aportan). Un id que no aporta
 *   nada al catálogo es un 400; uno apagado en este build, simplemente no sale.
 * - `partes`: las partes que se quieren de cada dominio. Sin ella, las `porDefecto` de cada uno (las
 *   ligeras); las pesadas (los partidos del electoral) solo viajan si se piden. Una parte que no
 *   declara ningún dominio pedido es un 400.
 * - Filtros: los que declara un dominio (`filtros`), con su valor tal cual; a los demás no les llegan.
 *   Los parámetros que no son de nadie se ignoran.
 *
 * Los dominios salen en el orden del registro y las partes en el orden en que las declara su
 * dominio, para que el cuerpo (y su ETag) no dependa del orden de la consulta.
 *
 * Solo tipos y lógica pura: la ruta le pasa el registro (el núcleo no importa dominios).
 */
import type { IdDominio } from "@/lib/core/medida";

/** Lo que se le pide a un dominio: las partes (un subconjunto de las suyas) y sus filtros. */
export interface PedidoCatalogo {
  partes: ReadonlySet<string>;
  filtros: Readonly<Record<string, string>>;
}

/** Lo que un dominio aporta al catálogo, en partes que se piden por nombre. */
export interface AporteCatalogo {
  /** Las partes que sabe servir, en el orden en que salen. */
  partes: readonly string[];
  /** Las que salen sin `partes=`. Las demás, solo si se piden. */
  porDefecto: readonly string[];
  /** Los parámetros propios que entiende (p. ej. acotar a una de sus unidades). */
  filtros?: readonly string[];
  /** Lee las partes pedidas: una clave por parte. Lo que falte no sale. */
  leer(pedido: PedidoCatalogo): Promise<Readonly<Record<string, unknown>>>;
}

/** Un aporte del registro, con si su dominio está apagado en este build. */
export interface AporteRegistrado {
  dominio: IdDominio;
  aporte: AporteCatalogo;
  apagado: boolean;
}

/** El cuerpo de `/api/catalogo`. */
export interface RespuestaCatalogo {
  dominios: Record<IdDominio, Record<string, unknown>>;
}

export type ResultadoCatalogo = { ok: true; cuerpo: RespuestaCatalogo } | { ok: false; errores: string[] };

/** Los valores de una lista separada por comas (`null` si el parámetro no viene). */
function lista(params: URLSearchParams, nombre: string): string[] | null {
  const crudos = params.getAll(nombre);
  if (crudos.length === 0) return null;
  return crudos.flatMap((c) => c.split(",")).map((v) => v.trim()).filter((v) => v !== "");
}

/**
 * Lo que pide la consulta, comprobado contra el registro (también los aportes apagados: pedir un
 * dominio apagado o una de sus partes no es un error, es pedir algo que en este build no hay).
 */
export function leerPeticionCatalogo(
  params: URLSearchParams,
  registrados: readonly AporteRegistrado[],
):
  | { ok: true; elegidos: AporteRegistrado[]; partes: ReadonlySet<string> | null; filtros: Map<string, string> }
  | { ok: false; errores: string[] } {
  const errores: string[] = [];
  const conocidos = new Map(registrados.map((r) => [r.dominio, r]));

  const dominios = lista(params, "dominio");
  if (dominios !== null && dominios.length === 0) errores.push("dominio: vacío");
  for (const d of dominios ?? []) {
    if (!conocidos.has(d)) errores.push(`dominio: «${d}» no aporta nada al catálogo (${[...conocidos.keys()].join(", ")})`);
  }
  const elegidos = dominios === null ? [...registrados] : registrados.filter((r) => dominios.includes(r.dominio));

  const partes = lista(params, "partes");
  if (partes !== null && partes.length === 0) errores.push("partes: vacío");
  const declaradas = new Set(elegidos.flatMap((r) => r.aporte.partes));
  for (const p of partes ?? []) {
    if (!declaradas.has(p)) errores.push(`partes: «${p}» no es de ningún dominio pedido (${[...declaradas].join(", ")})`);
  }

  const filtros = new Map<string, string>();
  for (const nombre of new Set(elegidos.flatMap((r) => r.aporte.filtros ?? []))) {
    const valores = params.getAll(nombre);
    if (valores.length > 1) errores.push(`${nombre}: un solo valor`);
    else if (valores.length === 1) {
      const v = valores[0]!.trim();
      if (v === "") errores.push(`${nombre}: vacío`);
      else filtros.set(nombre, v);
    }
  }

  if (errores.length > 0) return { ok: false, errores };
  return { ok: true, elegidos, partes: partes === null ? null : new Set(partes), filtros };
}

/**
 * El catálogo de los dominios encendidos que se piden. Los aportes se leen a la vez; un fallo de
 * cualquiera (la BD) sube tal cual: la ruta decide si es un 503.
 */
export async function servirCatalogo(
  params: URLSearchParams,
  registrados: readonly AporteRegistrado[],
): Promise<ResultadoCatalogo> {
  const peticion = leerPeticionCatalogo(params, registrados);
  if (!peticion.ok) return peticion;
  const { elegidos, partes, filtros } = peticion;

  const lecturas = elegidos
    .filter((r) => !r.apagado)
    .map((r) => ({
      r,
      suyas: r.aporte.partes.filter((p) => (partes === null ? r.aporte.porDefecto.includes(p) : partes.has(p))),
    }))
    .filter(({ suyas }) => suyas.length > 0);

  const bloques = await Promise.all(
    lecturas.map(async ({ r, suyas }) => {
      const suyosFiltros: Record<string, string> = {};
      for (const f of r.aporte.filtros ?? []) {
        const v = filtros.get(f);
        if (v !== undefined) suyosFiltros[f] = v;
      }
      const leido = await r.aporte.leer({ partes: new Set(suyas), filtros: suyosFiltros });
      const bloque: Record<string, unknown> = {};
      for (const p of suyas) if (p in leido) bloque[p] = leido[p];
      return [r.dominio, bloque] as const;
    }),
  );

  const dominios: Record<IdDominio, Record<string, unknown>> = {};
  for (const [id, bloque] of bloques) dominios[id] = bloque;
  return { ok: true, cuerpo: { dominios } };
}
