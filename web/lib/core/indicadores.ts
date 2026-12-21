// ─────────────────────────────────────────────────────────────────────────────
// Cómo se AGREGA cada medida no electoral al subir de nivel o agrupar territorios.
// La consume `agregar()` del núcleo de ámbito, el rollup del servidor, las
// fórmulas, la reasignación y el linaje, todos por `indicadorAgg(codigo, dims)`.
//
// La regla es un METADATO DEL CATÁLOGO (migraciones 161, 162 y 164 de la ingesta), que
// llega por el registro de `lib/core/metaDato.ts`. Tres niveles, de lo más
// específico a lo más general (`docs/nucleo.md` § 1):
//   1. por expresión (`regla_agregacion_expresion`): la primera cuyo `cuando` esté
//      contenido en la expresión pedida;
//   2. por valor de eje (`dimension_valor`): primero el VETO —un eje pedido que
//      declara `no_agregable`, como `moneda=LCU`— y luego la regla del eje que la
//      declare (desempate: menor `dimension.orden`);
//   3. por indicador (`indicador.agregacion`, NOT NULL desde la 164).
// Una media ponderada copia al peso los ejes de `peso_hereda` presentes en la
// expresión pedida. Un código SIN regla no se agrega: nunca se suma por defecto.
//
// Aquí no hay ninguna regla escrita a mano. Si el registro no trae reglas (el script de
// arranque falló y aún no ha llegado el catálogo, o la BD no contesta), NADA se agrega:
// se registra el error y se espera al bloque. Un total vacío se ve; una suma de tasas,
// no.
// ─────────────────────────────────────────────────────────────────────────────

import { claveEfectiva, contiene, hayDimensiones, type Dimensiones } from "./claveIndicador";
import {
  aIndicadorAgg,
  magnitudIndicador,
  metaValorEje,
  reglaIndicador,
  reglasEnBd,
  reglasPorExpresion,
  resolverAlias,
  versionMetaDato,
  NO_AGREGABLE,
  type IndicadorAgg,
  type Magnitud,
  type MetaValorEje,
} from "./metaDato";

/** Cómo combinar un indicador al agregar territorios. Vive con los metadatos del dato. */
export type { IndicadorAgg };

/**
 * De qué nivel sale la regla efectiva. `sin_regla`: el catálogo no tiene regla para ese
 * código (uno que no existe); `sin_catalogo`: el registro no trae reglas. En los dos casos
 * no se agrega.
 */
export type OrigenRegla = "expresion" | "veto_eje" | "eje" | "indicador" | "sin_regla" | "sin_catalogo";

export type ReglaEfectiva = { agg: IndicadorAgg; origen: OrigenRegla };

/** Versión del registro en la que ya se avisó de que faltan las reglas: un aviso por bloque. */
let avisadoSinReglas = -1;

function sinCatalogo(): ReglaEfectiva {
  const version = versionMetaDato();
  if (avisadoSinReglas !== version) {
    avisadoSinReglas = version;
    console.error(
      "[agregacion] el registro de metadatos del dato no trae reglas de agregación " +
        "(meta.reglasEnBd = false): nada se agrega hasta que lleguen",
    );
  }
  return { agg: NO_AGREGABLE, origen: "sin_catalogo" };
}

/**
 * Regla de agregación de un indicador en una EXPRESIÓN concreta, y de qué nivel sale.
 * El código se traduce antes (`resolverAlias`): un código retirado se agrega como su
 * destino.
 */
export function reglaEfectiva(codigoPedido: string, dimsPedidas?: Dimensiones | null): ReglaEfectiva {
  if (!reglasEnBd()) return sinCatalogo();
  const { codigo, dimensiones: dims } = resolverAlias(codigoPedido, dimsPedidas);
  if (hayDimensiones(dims)) {
    const porExpresion = reglaPorExpresion(codigo, dims);
    if (porExpresion) return porExpresion;
    const porEje = reglaPorEje(dims);
    if (porEje) return porEje;
  }
  const regla = reglaIndicador(codigo);
  return regla ? { agg: aIndicadorAgg(regla, dims), origen: "indicador" } : { agg: NO_AGREGABLE, origen: "sin_regla" };
}

/** Cómo combinar `codigo` en la expresión `dims`: `{modo, peso, pesoDim?}`. */
export function indicadorAgg(codigo: string, dims?: Dimensiones | null): IndicadorAgg {
  return reglaEfectiva(codigo, dims).agg;
}

function reglaPorExpresion(codigo: string, dims: Dimensiones): ReglaEfectiva | null {
  for (const r of reglasPorExpresion(codigo)) {
    if (contiene(dims, r.cuando)) return { agg: aIndicadorAgg(r.regla, dims), origen: "expresion" };
  }
  return null;
}

/** Los valores de eje de `dims` que implican algo, por `dimension.orden` (y por eje). */
function valoresEje(dims: Dimensiones): MetaValorEje[] {
  const out: MetaValorEje[] = [];
  for (const [eje, valor] of Object.entries(dims)) {
    const v = metaValorEje(eje, valor);
    if (v) out.push(v);
  }
  return out.sort((a, b) => a.ordenEje - b.ordenEje || (a.eje < b.eje ? -1 : a.eje > b.eje ? 1 : 0));
}

function reglaPorEje(dims: Dimensiones): ReglaEfectiva | null {
  const valores = valoresEje(dims);
  // El veto gana a cualquier otra regla de eje: sumar importes en monedas locales
  // distintas es aritmética sobre unidades incomparables.
  if (valores.some((v) => v.regla?.agregacion === "no_agregable")) return { agg: NO_AGREGABLE, origen: "veto_eje" };
  const conRegla = valores.find((v) => v.regla);
  return conRegla?.regla ? { agg: aIndicadorAgg(conRegla.regla, dims), origen: "eje" } : null;
}

/** ¿El indicador se promedia ponderado (intensivo) en vez de sumarse? */
export function esPonderado(codigo: string, dims?: Dimensiones | null): boolean {
  return indicadorAgg(codigo, dims).modo === "media_ponderada";
}

/**
 * ¿Se puede autocompletar este indicador de abajo a arriba (agregando el dato de las
 * ubicaciones inferiores)? Sí si su regla en esa expresión no es `no_agregable`. Como un
 * código sin regla ya no se suma sino que no se agrega, basta con eso: sumar tasas o
 * porcentajes produciría una cifra falsa que el usuario no tiene forma de detectar.
 */
export function esAutocompletable(codigo: string, dims?: Dimensiones | null): boolean {
  return indicadorAgg(codigo, dims).modo !== "no_agregable";
}

/**
 * Tipo de magnitud de una medida en una expresión: la misma cascada que la regla sin el
 * nivel por expresión (eje que la declare, por `dimension.orden`; luego el indicador).
 * Sin magnitud en el catálogo se deriva de la regla efectiva (suma → extensiva, media
 * ponderada → intensiva, no agregable → índice); `undefined` si tampoco hay regla.
 * Aún sin consumidores: `formula.ts` sigue derivándola de la regla.
 */
export function magnitudDe(codigoPedido: string, dimsPedidas?: Dimensiones | null): Magnitud | undefined {
  const { codigo, dimensiones: dims } = resolverAlias(codigoPedido, dimsPedidas);
  if (hayDimensiones(dims)) {
    const porEje = valoresEje(dims).find((v) => v.magnitud)?.magnitud;
    if (porEje) return porEje;
  }
  const delIndicador = magnitudIndicador(codigo);
  if (delIndicador) return delIndicador;
  const r = reglaEfectiva(codigo, dims);
  if (r.origen === "sin_regla" || r.origen === "sin_catalogo") return undefined;
  return r.agg.modo === "suma" ? "extensiva" : r.agg.modo === "media_ponderada" ? "intensiva" : "indice";
}

/**
 * Códigos de PESO necesarios para agregar `codigos` (los pesos de las magnitudes
 * intensivas presentes). El llamante debe cargar también esos indicadores para que
 * `agregar()` pueda ponderar (si falta el peso, cae a media simple).
 */
export function pesosRequeridos(
  reqs: ReadonlyArray<string | { codigo: string; dimensiones?: Dimensiones | null }>,
): Array<{ codigo: string; dimensiones?: Dimensiones }> {
  const out = new Map<string, { codigo: string; dimensiones?: Dimensiones }>();
  for (const r of reqs) {
    const { codigo, dimensiones } = typeof r === "string" ? { codigo: r, dimensiones: null } : r;
    const a = indicadorAgg(codigo, dimensiones);
    if (a.modo !== "media_ponderada") continue;
    out.set(claveEfectiva(a.peso, a.pesoDim), { codigo: a.peso, dimensiones: a.pesoDim });
  }
  return [...out.values()];
}
