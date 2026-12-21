/**
 * Las tres agregaciones TAL COMO ERAN antes de cerrar con la regla única (fase 4, D1b), copiadas
 * sin tocar una operación del commit base `90161e99` (`lib/core/rollup.ts`, `lib/core/agregado.ts`
 * y `lib/core/ambito.ts`). Solo cambian los nombres (`…Antes`) y los imports. Las usa
 * `cierreUnico.test.ts` para cruzar antes y después, bit a bit. No se importa fuera de los tests.
 */
import { partirClaveEfectiva } from "@/lib/core/claveIndicador";
import type { Dimensiones } from "@/lib/core/claveIndicador";
import { clavesDePeso, recordarBaseRanuras, type CoberturaAgregado, type OpcionesAgregado } from "@/lib/core/agregado";
import { tieneValores, type Fila, type ValoresFila } from "@/lib/core/fila";
import { FUENTE_MIXTA } from "@/lib/core/fuentes";
import { indicadorAgg } from "@/lib/core/indicadores";
import { combinarFlagsDe, puedeDerivar, type FlagsLicencia } from "@/lib/core/licencias";
import { catalogo } from "@/lib/core/medida";
import {
  bloqueado, combinarProcedencia, esReconstruido, esRepartido, reconstruido, type Procedencia,
} from "@/lib/core/procedencia";
import type { ObservacionRollup, ObservacionUbicacion } from "@/lib/types";
import { columnas, conColumnas, type ColumnasPlanas } from "@/lib/__tests__/_columnas";

// ─── lib/core/rollup.ts ──────────────────────────────────────────────────────

export function combinarRollupAntes(
  indicador: string,
  filas: ObservacionRollup[],
  dims?: Dimensiones | null,
): ObservacionUbicacion[] {
  const agg = indicadorAgg(indicador, dims);
  const out: ObservacionUbicacion[] = [];
  for (const f of filas) {
    let valor: number | null;
    if (agg.modo === "media_ponderada") {
      valor = f.wden > 0 ? f.wnum / f.wden : f.scnt > 0 ? f.snum / f.scnt : null;
    } else {
      valor = f.snum;
    }
    if (valor === null || !Number.isFinite(valor)) continue;
    out.push({
      clave: f.clave,
      ...(f.entidad_id != null ? { entidad_id: f.entidad_id } : {}),
      valor,
      ...(f.nivel_origen
        ? {
            procedencia: reconstruido({
              nivelOrigen: f.nivel_origen,
              nHijos: f.n_hijos,
              nHijosTotal: f.n_hijos_total,
              ...(f.cobertura_peso != null ? { coberturaPeso: f.cobertura_peso } : {}),
            }),
          }
        : {}),
    });
  }
  return out;
}

// ─── lib/core/agregado.ts ────────────────────────────────────────────────────

/**
 * Fase 4 (D6c): las filas llevan sus medidas en celdas (`Fila.valores`). La copia de antes sigue
 * operando en columnas planas, sin tocar una operación: se le dan las columnas de cada fila
 * (`columnas`, `_columnas.ts`) y lo que devuelve se vuelve a celdas (`conColumnas`).
 */
export function agregarValoresAntes(
  miembros: readonly Fila[],
  opts: CoberturaAgregado,
  universo: readonly Fila[] = miembros,
): ValoresFila {
  const planos = miembros.map((m) => columnas(m));
  return conColumnas(
    agregarValoresPlano(planos, opts, universo === miembros ? planos : universo.map((m) => columnas(m))),
  );
}

function agregarValoresPlano(
  miembros: readonly ColumnasPlanas[],
  opts: CoberturaAgregado,
  universo: readonly ColumnasPlanas[] = miembros,
): ColumnasPlanas {
  // Indicadores (población, PIB, renta…) enriquecidos en los miembros. Solo aparecen si algún
  // miembro ya trae `indicadores` (los paneles de ámbito y el Inspector enriquecen ANTES de
  // agregar).
  const indSuma = new Map<string, number>();                 // Σ valor (extensivos)
  const indPondNum = new Map<string, number>();              // Σ valor·peso (intensivos)
  const indPondDen = new Map<string, number>();              // Σ peso (miembros CON valor)
  const indMediaSum = new Map<string, number>();             // Σ valor (reserva: media simple)
  const indMediaCnt = new Map<string, number>();             // nº miembros con valor
  const indCnt = new Map<string, number>();                  // nº miembros con valor (todos los modos)
  const indPondCnt = new Map<string, number>();              // nº miembros con valor Y peso
  const pesoTotal = new Map<string, number>();               // Σ peso sobre TODOS los miembros

  // Licencia (Bloque 5): un código cuya serie no permite derivadas en ALGÚN miembro se omite
  // entero —como `no_agregable`— y su procedencia dice por qué; ausencia de `licencias[cod]` =
  // permisiva. Los flags del agregado son la combinación de los de sus miembros (basta un SA
  // para quedar marcado).
  const licPorCodigo = new Map<string, FlagsLicencia[]>();
  const bloqueadosPorLicencia = new Map<string, string | null>(); // cod → fuente (si consta)
  for (const it of miembros) {
    if (!it.licencias) continue;
    for (const [cod, lic] of Object.entries(it.licencias)) {
      (licPorCodigo.get(cod) ?? licPorCodigo.set(cod, []).get(cod)!).push(lic);
      if (!puedeDerivar(lic) && !bloqueadosPorLicencia.has(cod)) {
        bloqueadosPorLicencia.set(cod, null);
      }
    }
  }

  for (const it of universo) {
    // Σ de cada posible peso sobre todos los miembros (tengan o no el indicador
    // ponderado): es el denominador de la COBERTURA, no el de la media.
    if (it.indicadores) {
      for (const [cod, val] of Object.entries(it.indicadores)) {
        pesoTotal.set(cod, (pesoTotal.get(cod) ?? 0) + val);
      }
    }
  }

  for (const it of miembros) {
    if (!it.indicadores) continue;
    for (const [cod, val] of Object.entries(it.indicadores)) {
      // La clave puede ser un código pelado o llevar su expresión
      // (`pib#normalizacion=per_capita`): la regla depende de las dos cosas.
      const agg = indicadorAgg(...Object.values(partirClaveEfectiva(cod)) as [string, null]);
      // Número índice y demás magnitudes sin sentido al combinarse: se OMITEN del
      // agregado en vez de emitir una cifra inventada. Y lo que la licencia no deja
      // derivar, igual.
      if (agg.modo === "no_agregable" || bloqueadosPorLicencia.has(cod)) continue;
      indCnt.set(cod, (indCnt.get(cod) ?? 0) + 1);
      if (agg.modo === "media_ponderada") {
        const clavePeso = clavesDePeso(cod).find((k) => it.indicadores![k] != null);
        const pesoMiembro = clavePeso === undefined ? null : it.indicadores[clavePeso];
        // Un miembro que es a su vez un agregado trae el peso de TODOS sus hijos, pero
        // su media sale solo de los que tenían el valor. Lo que aporta es el peso
        // cubierto: si no, una provincia con renta en el 1 % de su población arrastra
        // la media de la CCAA con el 100 %, y esa cobertura se pierde al subir.
        const proc = it.indicadoresProcedencia?.[cod];
        // Un miembro REPARTIDO (143) solo describe la fracción `cobertura` de su
        // territorio: cuenta igual que la cobertura ponderada de un reconstruido.
        const cubre = esRepartido(proc)
          ? proc.cobertura
          : esReconstruido(proc) ? (proc.coberturaPeso ?? 1) : 1;
        const peso = pesoMiembro == null ? null : pesoMiembro * cubre;
        if (peso != null && peso > 0) {
          indPondNum.set(cod, (indPondNum.get(cod) ?? 0) + val * peso);
          indPondDen.set(cod, (indPondDen.get(cod) ?? 0) + peso);
          indPondCnt.set(cod, (indPondCnt.get(cod) ?? 0) + 1);
        }
        indMediaSum.set(cod, (indMediaSum.get(cod) ?? 0) + val);
        indMediaCnt.set(cod, (indMediaCnt.get(cod) ?? 0) + 1);
      } else {
        indSuma.set(cod, (indSuma.get(cod) ?? 0) + val);
      }
    }
  }

  let indicadores: Record<string, number> | undefined;
  const setInd = (cod: string, v: number) => { (indicadores ??= {})[cod] = v; };
  for (const [cod, v] of indSuma) setInd(cod, v);
  for (const [cod, cnt] of indMediaCnt) {
    const den = indPondDen.get(cod) ?? 0;
    if (den > 0) setInd(cod, (indPondNum.get(cod) ?? 0) / den);   // media ponderada
    else if (cnt > 0) setInd(cod, (indMediaSum.get(cod) ?? 0) / cnt); // reserva: media simple
  }

  // Procedencia de cada indicador del agregado: por construcción es un valor
  // RECONSTRUIDO respecto al nivel del agregado (sale de sus miembros, no de una
  // observación propia). Un `enriquecerConIndicadores` posterior con el dato
  // directo de esta ubicación lo pisará —valor y procedencia— y volverá a
  // "observado", que es la regla «el dato directo gana».
  let indicadoresProcedencia: Record<string, Procedencia> | undefined;
  // El hueco por licencia se explica SIEMPRE, se haya pedido procedencia o no: un
  // silencio aquí es justo lo que el Bloque 5 viene a evitar.
  for (const [cod, fuente] of bloqueadosPorLicencia) {
    (indicadoresProcedencia ??= {})[cod] = bloqueado({ fuente });
  }
  // Con varias fuentes para un dato: el agregado dice de cuál sale si todos sus
  // miembros con valor vienen de la misma, y `FUENTE_MIXTA` («varias fuentes») si no.
  // Solo cuentan los miembros marcados: un valor editado a mano no es de ninguna.
  let indicadoresFuente: Record<string, string> | undefined;
  if (indicadores) {
    for (const cod of Object.keys(indicadores)) {
      const ids = new Set<string>();
      for (const it of miembros) {
        const id = it.indicadores?.[cod] != null ? it.indicadoresFuente?.[cod] : undefined;
        if (id) ids.add(id);
      }
      if (ids.size > 0) (indicadoresFuente ??= {})[cod] = ids.size === 1 ? [...ids][0] : FUENTE_MIXTA;
    }
  }
  let licencias: Record<string, FlagsLicencia> | undefined;
  for (const [cod, lista] of licPorCodigo) {
    const lic = combinarFlagsDe(lista);
    if (lic) (licencias ??= {})[cod] = lic;
  }
  if (indicadores && opts.nivelMiembros !== undefined) {
    const total = Math.max(opts.nMiembrosTotal ?? miembros.length, miembros.length);
    for (const cod of Object.keys(indicadores)) {
      const { codigo, dimensiones } = partirClaveEfectiva(cod);
      const agg = indicadorAgg(codigo, dimensiones);
      const den =
        agg.modo === "media_ponderada"
          ? (clavesDePeso(cod).map((k) => pesoTotal.get(k) ?? 0).find((t) => t > 0) ?? 0)
          : 0;
      const cubierto = indPondDen.get(cod) ?? 0;
      (indicadoresProcedencia ??= {})[cod] = combinarProcedencia({
        nivelMiembros: opts.nivelMiembros,
        // Con media ponderada solo entran los miembros que traen peso: uno con valor
        // y sin peso queda FUERA de la cifra, así que no puede contar como cubierto
        // (antes salía «2 de 2» con la media hecha de uno solo).
        nHijos: cubierto > 0 ? (indPondCnt.get(cod) ?? 0) : (indCnt.get(cod) ?? 0),
        nHijosTotal: total,
        ...(den > 0 && cubierto > 0 ? { coberturaPeso: Math.min(cubierto / den, 1) } : {}),
      });
    }
  }

  return {
    ...(indicadores ? { indicadores } : {}),
    ...(indicadoresProcedencia ? { indicadoresProcedencia } : {}),
    ...(licencias ? { licencias } : {}),
    ...(indicadoresFuente ? { indicadoresFuente } : {}),
  };
}

// ─── lib/core/ambito.ts ──────────────────────────────────────────────────────

export function agregarAntes<T extends Fila>(items: readonly T[], opts: OpcionesAgregado): T | null {
  if (items.length === 0) return null;
  const agregado: Fila = { id: opts.id, clave: opts.clave, nombre: opts.nombre };
  for (const agregarBloque of catalogo().agregadores()) {
    const bloque = agregarBloque(items, opts);
    if (bloque) Object.assign(agregado, bloque);
  }
  Object.assign(agregado, agregarValoresAntes(items, opts));
  // Para las fórmulas: sus operandos se recomponen sobre los MISMOS miembros (`agregadoConjunto`).
  if (tieneValores(agregado)) recordarBaseRanuras(agregado, items, opts, items);
  return agregado as T;
}
