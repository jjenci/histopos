// ─────────────────────────────────────────────────────────────────────────────
// APROXIMACIÓN por proxy en el escenario (fase 3 del reparto, migración 149).
//
// Mover Cataluña fuera de España deja sin valor el PIB del FMI de los dos lados: el
// FMI solo publica por país, así que no hay «PIB de Cataluña» que restar ni que
// sumar (`ajustarPorReasignacion` quita el indicador; es lo honesto sin más datos).
// Con un PROXY que sí tiene dato por comunidad (el PIB regional de Eurostat) se puede
// decir cuánto pesa Cataluña dentro de España —su cuota— y atribuirle esa parte del
// dato del FMI de España. Es el reparto por proxy de la ingesta (`pesosProxy`, la
// misma función portada) con un destino más: el RESTO del país, lo que se queda.
//
// Garantías:
//   · Un único punto de resolución (`aproximador`): el MISMO valor sale del origen y
//     entra en el destino, así que la suma se conserva al céntimo.
//   · Solo extensivas. Un intensivo no se aproxima (queda sin valor, como hoy).
//   · Nunca se suman unidades distintas: si la fuente del origen no es la del padre
//     que recibe la pieza, no hay aproximación.
//   · Licencias: un proxy que no deja derivar BLOQUEA (por la vía de siempre); uno
//     copyleft marca el resultado.
//   · Sin reasignaciones, nada de esto se llama: ni peticiones ni objetos nuevos.
// ─────────────────────────────────────────────────────────────────────────────

import type { Miembro } from "@/lib/types";
import { EditorValores, celdaDe, claveDeRanura, conValores, numeroDe, type Fila } from "./fila";
import { claveUnidad } from "./reasignacion";
import { codigoOficial } from "./ambito";
import { combinarFlagsDe, esPermisiva, puedeDerivar, type FlagsLicencia } from "./licencias";
import { indicadorAgg } from "./indicadores";
import { partirClaveEfectiva } from "./claveIndicador";
import { aproximado, bloqueado, type Aproximado, type PiezaAproximada, type Procedencia } from "./procedencia";
import { pesosProxy, sumaComoPython, type PesoBase } from "./repartoProxy";

/** El pseudodestino «lo que se queda en el origen». */
const RESTO = "\u0000resto";

/** Una pieza que sale de un país, y de cuál. */
export interface PiezaReasignada {
  pieza: Miembro;
  /** Código del país de origen tal como lo nombran sus items (ISO-3 del mapa). */
  origen: string;
}

/** La cuota de una pieza: qué fracción del dato de su origen se lleva. */
export interface CuotaProxy {
  cuota: number;
  origen: string;
}

/**
 * Cuota de cada pieza por el proxy, por `claveUnidad`. Por cada origen, los destinos son
 * las piezas que salen CON dato de proxy más el resto del origen (masa = total del proxy
 * en el origen − Σ piezas). Pesos base uniformes (Σ = 1, P = D), así que `pesosProxy` da
 * exactamente masa / total, redondeado como en la ingesta.
 *
 * Sin cuota: una pieza sin dato de proxy (su masa va en el resto, y las demás no se
 * falsean); un origen sin total, con total ≤ 0 o con un resto negativo (el proxy no casa
 * con su propio total: no se inventa nada).
 */
export function cuotasProxy(e: {
  piezas: readonly PiezaReasignada[];
  proxyDe: (pieza: Miembro) => number | undefined;
  totalDe: (origen: string) => number | undefined;
}): Map<string, CuotaProxy> {
  const out = new Map<string, CuotaProxy>();
  const porOrigen = new Map<string, Map<string, number>>();
  for (const { pieza, origen } of e.piezas) {
    const m = e.proxyDe(pieza);
    if (m === undefined || !Number.isFinite(m)) continue;
    (porOrigen.get(origen) ?? porOrigen.set(origen, new Map()).get(origen)!).set(claveUnidad(pieza), m);
  }
  for (const [origen, masas] of porOrigen) {
    const total = e.totalDe(origen);
    if (total === undefined || !Number.isFinite(total)) continue;
    const resto = total - sumaComoPython(masas.values());
    const destinos = [...masas.keys(), RESTO];
    const base: PesoBase[] = destinos.map((destino) => ({ origen, destino, pesoOrigen: 1 / destinos.length }));
    const r = pesosProxy(base, (_o, d) => (d === RESTO ? resto : masas.get(String(d))));
    for (const f of r.filas) {
      if (f.destino !== RESTO) out.set(String(f.destino), { cuota: f.pesoOrigen, origen });
    }
  }
  return out;
}

/** Lo que el escenario sabe del proxy en uso. */
export interface ProxyEnUso {
  clave: string;
  rotulo: string;
  anio: number | null;
  sourceId: string;
  /** Licencia efectiva del proxy si NO es permisiva del todo; `null` = permisiva. */
  licencia: FlagsLicencia | null;
}

/** El dato aproximado de una pieza, o por qué no lo hay. */
export type Aproximacion =
  | { valor: number; pieza: PiezaAproximada; proxy: Aproximado["proxy"]; licencia: FlagsLicencia | null }
  | { bloqueado: true; fuente: string | null };

/** Pregunta de `ajustarPorReasignacion` por una pieza sin el indicador. */
export type Aproximar = (
  miembro: Miembro,
  pieza: Fila,
  cod: string,
  padre: Fila,
  signo: 1 | -1,
) => Aproximacion | null;

/**
 * El único punto de resolución: `cuota × valor del origen SIN ajustar` para la clave
 * activa. `origenes`: los items de país ANTES de cualquier ajuste (así el valor que sale
 * de España y el que entra en el destino son el mismo número).
 */
export function aproximador(ctx: {
  clave: string;
  cuotas: ReadonlyMap<string, CuotaProxy>;
  origenes: ReadonlyMap<string, Fila>;
  proxy: ProxyEnUso;
  nombreDe?: (m: Miembro) => string | undefined;
}): Aproximar {
  const { codigo, dimensiones } = partirClaveEfectiva(ctx.clave);
  const extensiva = indicadorAgg(codigo, dimensiones).modo === "suma";
  return (miembro, pieza, cod, padre, signo) => {
    if (!extensiva || cod !== ctx.clave) return null;
    const c = ctx.cuotas.get(claveUnidad(miembro));
    if (!c) return null;
    const origen = ctx.origenes.get(c.origen);
    const enFila = claveDeRanura(cod);
    const v = origen ? numeroDe(origen, enFila) : undefined;
    if (!origen || v == null || !Number.isFinite(v)) return null;
    // Unidades distintas no se suman: la fuente que da el valor al origen tiene que ser
    // la del padre que recibe (ausente en los dos = una sola fuente sirve a todos).
    const esElOrigen = codigoOficial(padre.clave).trim() === c.origen;
    const fuenteOrigen = celdaDe(origen, enFila)?.fuente;
    const fuentePadre = celdaDe(padre, enFila)?.fuente;
    if (!esElOrigen && numeroDe(padre, enFila) != null && fuenteOrigen !== fuentePadre) return null;
    const licOrigen = celdaDe(origen, enFila)?.licencia;
    if (licOrigen && !puedeDerivar(licOrigen)) return { bloqueado: true, fuente: fuenteOrigen ?? null };
    if (ctx.proxy.licencia && !puedeDerivar(ctx.proxy.licencia)) return { bloqueado: true, fuente: ctx.proxy.sourceId };
    const licencia = combinarFlagsDe([licOrigen, ctx.proxy.licencia]);
    return {
      valor: c.cuota * v,
      licencia: licencia && !esPermisiva(licencia) ? licencia : null,
      proxy: { clave: ctx.proxy.clave, rotulo: ctx.proxy.rotulo, anio: ctx.proxy.anio, sourceId: ctx.proxy.sourceId },
      pieza: {
        miembro: { nivel: miembro.nivel, codigo: codigoOficial(miembro.codigo).trim() },
        nombre: ctx.nombreDe?.(miembro) ?? (pieza.nombre && pieza.nombre !== pieza.clave ? pieza.nombre : undefined),
        cuota: c.cuota,
        signo,
        origen: { codigo: c.origen, ...(origen.nombre ? { nombre: origen.nombre } : {}) },
      },
    };
  };
}

/** Procedencia de un valor que lleva piezas aproximadas (todas del mismo proxy). */
export function procedenciaAproximada(aprox: readonly Extract<Aproximacion, { valor: number }>[]): Procedencia {
  return aproximado({ proxy: aprox[0]!.proxy, piezas: aprox.map((a) => a.pieza) });
}

/**
 * Una unidad que NO tiene el dato porque todo lo suyo son piezas que han entrado (un
 * país virtual de comunidades): su valor es la suma de lo que trae cada pieza, la suya
 * si la tiene y si no la aproximada. Con el dato ya presente, o si alguna pieza no
 * resuelve, el MISMO item. Si alguna lo bloquea, sin valor y marcado `bloqueado`.
 */
export function completarConAproximados<T extends Fila>(
  item: T,
  entradas: readonly { miembro: Miembro; item: Fila }[],
  clave: string,
  aproximar: Aproximar,
): T {
  const enFila = claveDeRanura(clave);
  if (numeroDe(item, enFila) != null || entradas.length === 0) return item;
  let total = 0;
  const usadas: Extract<Aproximacion, { valor: number }>[] = [];
  for (const e of entradas) {
    const x = numeroDe(e.item, enFila);
    if (x != null) {
      total += x;
      continue;
    }
    const a = aproximar(e.miembro, e.item, clave, item, 1);
    if (!a) return item;
    if ("bloqueado" in a) {
      const editor = EditorValores.de(item);
      editor.cambiar(enFila, { origen: bloqueado({ fuente: a.fuente }) });
      return conValores(item, editor.valores());
    }
    total += a.valor;
    usadas.push(a);
  }
  if (usadas.length === 0) return item;
  const licencia = combinarFlagsDe([celdaDe(item, enFila)?.licencia, ...usadas.map((u) => u.licencia)]);
  const editor = EditorValores.de(item);
  editor.cambiar(enFila, {
    v: total,
    origen: procedenciaAproximada(usadas),
    ...(licencia && !esPermisiva(licencia) ? { licencia } : {}),
  });
  return conValores(item, editor.valores());
}
