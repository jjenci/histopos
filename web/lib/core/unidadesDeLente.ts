// ─────────────────────────────────────────────────────────────────────────────
// LAS UNIDADES DE UNA LENTE QUE PINTA UNA MEDIDA POR UNIDAD (generalización, fase 6, H7). Una lente
// que declara `deUnidades` (`DescriptorLente`, `lib/core/medida.ts`) no pinta las filas de la vista:
// pide su medida CATEGÓRICA por `/api/datos` para las unidades pintadas (`u=`), en la fecha del mapa y
// con `regla=vigente`, y la pinta por el camino general de las categóricas (`lib/core/categoria.ts`).
// Nació para «quién gobierna» (la lente Gobierno del módulo histórico), que hasta H7 tenía su propio
// camino (`/api/gobierno`, `useGobierno`, `lenteGobierno.ts`).
//
// Aquí: qué unidad se pide por cada feature, en qué fecha, y cómo se leen las celdas de la respuesta
// (la categoría, de quién se hereda y el detalle del dominio, `filas.d`). Puro: sin React ni BD.
// ─────────────────────────────────────────────────────────────────────────────

import { codigoOficial, esFusion, esVirtual, nivelDeAgregado } from "./ambito";
import { fechaDeAsOf } from "./asOf";
import { cartografiaDe, type Cartografia } from "./cartografia";
import { escribirClave, leerClave } from "./clave";
import { categoriaDeCelda, type CategoriaEnFila } from "./categoria";
import { claveDeUbicacion, type RespuestaDatos, type TokenUbicacion } from "./datos";
import { OBSERVADO, type Procedencia } from "./procedencia";

/**
 * El token de una unidad. Una nombrada por su clave (`id:N`: los países desde C3, las divisiones desde
 * C2b, las comunidades desde C5a, las provincias desde C6a) se pide por su clave sola, que ya es su
 * entidad: `provincia:id:N` no lo resuelve nadie.
 */
export function tokenDeUnidad(u: { id: number } | { nivel: string; codigo: string }): string {
  if ("id" in u) return escribirClave(u);
  const clave = leerClave(u.codigo.trim());
  if (clave && "id" in clave) return clave.clave;
  return escribirClave({ prefijo: u.nivel, codigo: u.codigo });
}

/** Lo que hace falta de la geometría pintada: las `properties` de cada feature. */
export interface GeomDeUnidades {
  features: readonly { properties?: Record<string, unknown> | null }[];
}

/**
 * El token de cada feature, por su `clave`.
 *
 *  · con `entidad_id` (mapa histórico, circunscripciones) → `id:N`, que no hay que resolver;
 *  · si no, el nivel es el de la propia feature —`nivel_hijo` de un hijo desplegado, el
 *    del agregado de un padre colapsado (`AGG:ccaa:id:N` → `ccaa`)— o el de la vista, con su
 *    código oficial (`ccaa:09`, `adm1:ADM:123`);
 *  · una fusión (`FUS:`) o una unidad virtual (`VIR:`) solo existen en el escenario: no tienen
 *    dato, salen como «sin datos». Igual una unidad de una cartografía que la lente no admite
 *    (`admite`, la capacidad de su cartografía: una interpretación propia, `dato: "ninguno"`), aunque
 *    tenga entidad equivalente: esa equivalencia enlaza la ficha, no pinta datos sobre sus lindes.
 */
export function unidadesDeGeom(
  geom: GeomDeUnidades | null | undefined,
  nivel: string,
  admite: (c: Cartografia | null) => boolean = () => true,
): Map<string, string> {
  const out = new Map<string, string>();
  for (const f of geom?.features ?? []) {
    const p = f.properties ?? {};
    const c = p.clave;
    if (typeof c !== "string" || !c || out.has(c)) continue;
    if (esFusion(c) || esVirtual(codigoOficial(c))) continue;
    // Antes que el `id`: su código es de la fuente y su entidad, una equivalencia.
    if (typeof p.fuente === "string" && p.fuente && !admite(cartografiaDe(p.fuente))) continue;
    const id = typeof p.entidad_id === "number" ? p.entidad_id : typeof p.entidad_id === "string" ? Number(p.entidad_id) : NaN;
    if (Number.isInteger(id) && id > 0) {
      out.set(c, tokenDeUnidad({ id }));
      continue;
    }
    const nivelF = (typeof p.nivel_hijo === "string" && p.nivel_hijo) || nivelDeAgregado(c) || nivel;
    out.set(c, tokenDeUnidad({ nivel: nivelF, codigo: codigoOficial(c) }));
  }
  return out;
}

/**
 * La fecha a la que se pregunta: la del mapa si el mapa tiene año (fronteras históricas o
 * asentamientos); si no, el año del cursor de la cinta, el 1 de julio (la convención de
 * `fechaDeAsOf`); y si tampoco, hoy. `null` antes de Cristo: `/api/datos` no la pide así.
 */
export function fechaDeLaLente(c: {
  asOf: string | null;
  mapaConTiempo: boolean;
  anioEje: number | null;
  hoy?: Date;
}): string | null {
  const deMapa = c.mapaConTiempo && c.asOf ? fechaDeAsOf(c.asOf) : null;
  const deEje = !deMapa && c.anioEje !== null ? fechaDeAsOf(String(c.anioEje)) : null;
  const f = deMapa ?? deEje ?? (c.mapaConTiempo && c.asOf ? null : (c.hoy ?? new Date()).toISOString().slice(0, 10));
  return f && /^\d{4}-\d{2}-\d{2}$/.test(f) ? f : null;
}

/** Una celda categórica de una unidad: lo que vale, de quién lo hereda y el detalle del dominio. */
export interface CeldaDeUnidad extends CategoriaEnFila {
  origen: Procedencia;
  /** `filas.d` de la fila (lo que el proveedor del dominio cuenta de la celda), o `null`. */
  detalle: unknown;
}

/**
 * Las celdas de la PRIMERA medida de una respuesta de `/api/datos`, por token de ubicación. Pedida con
 * `regla=vigente` hay un periodo por ubicación; si hubiera más, se queda el último. Solo las categóricas
 * (las filas de una serie sin diccionario no entran).
 */
export function celdasDeUnidades(r: RespuestaDatos): Map<TokenUbicacion, CeldaDeUnidad> {
  const out = new Map<TokenUbicacion, CeldaDeUnidad>();
  const { s, u, v, o, d } = r.filas;
  for (let i = 0; i < s.length; i++) {
    const se = r.series[s[i]!];
    if (!se || se.medida !== 0 || !se.categorias) continue;
    const ub = r.ubicaciones[u ? u[i]! : i];
    const categoria = se.categorias[v[i]!];
    if (!ub || !categoria) continue;
    const origen = o?.[i] ?? OBSERVADO;
    const c = categoriaDeCelda({ v: categoria.valor, origen, categoria });
    if (!c) continue;
    out.set(claveDeUbicacion(ub), { ...c, origen, detalle: d?.[i] ?? null });
  }
  return out;
}
