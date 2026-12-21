// ─────────────────────────────────────────────────────────────────────────────
// El puente entre los dos espacios de códigos del explorador.
//
// El modelo habla en MIEMBROS —`{nivel, codigo}`, que es lo que evita confundir la
// CCAA «09» (Cataluña) con la provincia «09» (Burgos)—, pero el render habla en
// códigos PLANOS: las features de GeoJSON sólo llevan `clave`, y los filtros de
// MapLibre comparan contra esa propiedad y nada más. Meter ahí un `"provincia:08"`
// no da error de tipos ni rompe ningún test: simplemente deja de casar, en silencio.
//
// Aquí se traduce en un solo sitio, y con la misma regla que usa `componerFrontera`
// para nombrar a un padre colapsado (`aggCode`).
// ─────────────────────────────────────────────────────────────────────────────

import { aggCode, codigoOficial, nivelDeAgregado } from "./ambito";
import type { Hierarchy } from "./hierarchy";
import type { Miembro } from "@/lib/types";

/**
 * Cómo se llama `m` en un render cuyo nivel base es `baseNivel`, o `null` si en ese
 * render no aparece.
 *
 *  - mismo nivel        → su código desnudo, que es lo que trae la feature;
 *  - un nivel MÁS ALTO  → el código sintético del agregado (`AGG:<nivel>:…`),
 *    que es como la frontera de detalle nombra a un padre **colapsado**. Si ese padre
 *    está desplegado no existe tal feature y el filtro no casará con nada, que es la
 *    verdad del caso: lo que se ve en pantalla son sus hijos, no él;
 *  - un nivel MÁS BAJO  → `null`: sus unidades no están en este render.
 *
 * Un nivel que la jerarquía no conoce (una fusión, un código de otro dataset) no se
 * puede situar, así que sólo casa consigo mismo.
 */
export function codigoRender(m: Miembro, baseNivel: string, h: Hierarchy): string | null {
  if (m.nivel === baseNivel) return m.codigo;

  const dm = h.level(m.nivel)?.depth;
  const db = h.level(baseNivel)?.depth;
  if (dm == null || db == null) return null;

  return dm < db ? aggCode(m.nivel, m.codigo) : null;
}

/**
 * Los códigos con los que un ámbito se dibuja en un render de `baseNivel`, en el orden
 * en que se añadieron sus miembros y sin los que no aparecen.
 */
export function codigosRender(
  miembros: readonly Miembro[],
  baseNivel: string,
  h: Hierarchy,
): string[] {
  const out: string[] = [];
  for (const m of miembros) {
    const c = codigoRender(m, baseNivel, h);
    if (c !== null) out.push(c);
  }
  return out;
}

/**
 * El camino de vuelta: qué miembro es un código plano que se acaba de leer del render.
 *
 * Un código de agregado (`AGG:<nivel>:…`) ya lleva su nivel dentro y lo
 * declara; el resto se interpreta contra el nivel que se está pintando, que es de
 * donde salió. La diferencia con lo de antes es que ese nivel se GUARDA en vez de
 * volver a adivinarse en cada lectura.
 */
export function miembroDeCodigo(codigo: string, nivelVista: string): Miembro {
  return { nivel: nivelDeAgregado(codigo) ?? nivelVista, codigo: codigoOficial(codigo) };
}
