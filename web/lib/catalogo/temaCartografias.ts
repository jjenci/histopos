/**
 * Lo que se SIRVE del catálogo de cartografías (generalización, fase 6, H1; servidor):
 *
 *   GET /api/catalogo?tema=cartografias[&eje=<id>]  →  { cartografias: Cartografia[], eje?: AnioEjeCartografia[] }
 *
 * `cartografias`: las que ofrece este servidor (dominio encendido, licencia servible), en su orden,
 * con la forma del contrato (`lib/core/cartografia.ts`). `eje`: el eje de años de la cartografía
 * `<id>` (que tiene que ser una ofrecida; sin fecha, o sin eje calculado, `[]`).
 *
 * Y los dos adaptadores sobre el catálogo, que conservan el cuerpo de hoy:
 *   · `/api/geom/fuentes` (`fuentesOfrecidas`): lo de siempre, sin las cartografías que el catálogo
 *     conoce y no ofrece, y con el defecto del catálogo si el de siempre se ha ido;
 *   · `/api/hist/anios` (`aniosDeLaCartografiaDelModelo`): el eje de `geo.eje_cartografia` de la
 *     cartografía con dato de época; sin él (BD antes de la 187, o sin poblar), `getAniosHist`.
 *
 * Con la BD antes de la 187 el tema se arma con lo de antes (`geo.cartografia`, el registro de la
 * fase 4 y la puerta de licencia de las interpretaciones) y los adaptadores contestan exactamente lo
 * de antes.
 */
import {
  cartografiaConFecha,
  cartografiaPorDefecto,
  cartografias,
  completarCartografia,
  ofrecidaDe,
  type AnioEjeCartografia,
  type Cartografia,
  type EntradaCartografia,
  type RespuestaCartografias,
} from "@/lib/core/cartografia";
import type { AnioHist } from "@/lib/core/historico";
import { getAniosHist, type FuenteFronteras } from "@/lib/queries";
import { leerCartografiasDeAntes, leerCatalogoCartografias, leerEjeCartografia } from "./cartografias";
import { asegurarCartografias } from "./metaDatoServidor";

/** El nombre del tema en `/api/catalogo`. */
export const TEMA_CARTOGRAFIAS = "cartografias";

export type ResultadoTema = { ok: true; cuerpo: RespuestaCartografias } | { ok: false; errores: string[] };

/** Lo que lee el tema; se dobla en los tests. */
export interface FuentesTema {
  leerCatalogo(): Promise<EntradaCartografia[] | null>;
  leerEje(id: string): Promise<AnioEjeCartografia[] | null>;
  /** Antes de la 187: `geo.cartografia` con la puerta de licencia de hoy, en su orden (las ofrecidas). */
  ofrecidasDeAntes(): Promise<EntradaCartografia[]>;
}

const FUENTES_TEMA: FuentesTema = {
  leerCatalogo: () => leerCatalogoCartografias(),
  leerEje: (id) => leerEjeCartografia(id),
  ofrecidasDeAntes: async () => {
    await asegurarCartografias();
    return (await leerCartografiasDeAntes(cartografiaConFecha)).filter((e) => e.ofrecida !== false);
  },
};

/** El tema `cartografias` de `/api/catalogo`. Un fallo de la BD sube: la ruta decide si es un 503. */
export async function servirTemaCartografias(
  params: URLSearchParams,
  fuentes: FuentesTema = FUENTES_TEMA,
): Promise<ResultadoTema> {
  const ejes = params.getAll("eje").flatMap((v) => v.split(",")).map((v) => v.trim()).filter((v) => v !== "");
  if (params.has("eje") && ejes.length !== 1) return { ok: false, errores: ["eje: una sola cartografía"] };

  const catalogo = await fuentes.leerCatalogo();
  const entradas = catalogo === null ? await fuentes.ofrecidasDeAntes() : catalogo.filter((e) => e.ofrecida !== false);
  const lista: Cartografia[] = entradas.map((e, i) => completarCartografia(e, i));

  const cuerpo: RespuestaCartografias = { cartografias: lista };
  if (ejes.length === 1) {
    const c = lista.find((x) => x.id === ejes[0]);
    if (!c) return { ok: false, errores: [`eje: «${ejes[0]}» no es ninguna cartografía ofrecida`] };
    cuerpo.eje = c.conFecha ? ((await fuentes.leerEje(c.id)) ?? []) : [];
  }
  return { ok: true, cuerpo };
}

// ── Adaptadores ─────────────────────────────────────────────────────────────

/**
 * `/api/geom/fuentes` sobre el catálogo: quita las que el catálogo conoce y no ofrece (dominio
 * apagado, licencia no servible). Si se fue el defecto, el del catálogo si sigue en la lista, o la
 * primera. Lo que el catálogo no conoce (o todo, antes de la 187) pasa tal cual. Puro.
 */
export function fuentesOfrecidas(
  fuentes: readonly FuenteFronteras[],
  porDefecto: string | null,
  catalogo: { ofrecidaDe(id: string): boolean | null; defecto: string | null } = {
    ofrecidaDe,
    defecto: cartografiaPorDefecto()?.id ?? null,
  },
): { fuentes: FuenteFronteras[]; porDefecto: string | null } {
  const quedan = fuentes.filter((f) => catalogo.ofrecidaDe(f.sourceId) !== false);
  if (quedan.length === fuentes.length) return { fuentes: [...fuentes], porDefecto };
  const ids = new Set(quedan.map((f) => f.sourceId));
  const defecto =
    porDefecto !== null && ids.has(porDefecto)
      ? porDefecto
      : catalogo.defecto !== null && ids.has(catalogo.defecto)
        ? catalogo.defecto
        : (quedan[0]?.sourceId ?? null);
  return { fuentes: quedan, porDefecto: defecto };
}

/**
 * `/api/hist/anios` sobre el catálogo: el eje de la (primera) cartografía con fecha y dato de época,
 * con la forma de siempre (`nLindes` = `nUnidades`). Sin eje (BD antes de la 187, vista sin poblar,
 * sin esa cartografía, o un año sin cobertura medida), lo de siempre: `getAniosHist`.
 */
export async function aniosDeLaCartografiaDelModelo(
  leerEje: (id: string) => Promise<AnioEjeCartografia[] | null> = leerEjeCartografia,
  deSiempre: () => Promise<AnioHist[]> = getAniosHist,
): Promise<AnioHist[]> {
  await asegurarCartografias();
  const modelo = cartografias().find((c) => c.conFecha && c.dato === "epoca");
  const eje = modelo ? await leerEje(modelo.id) : null;
  if (!eje || eje.length === 0 || eje.some((a) => a.pct === null)) return deSiempre();
  return eje.map((a) => ({ anio: a.anio, pct: a.pct as number, nLindes: a.nUnidades, nSinFecha: a.nSinFecha }));
}
