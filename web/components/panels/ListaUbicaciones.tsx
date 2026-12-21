"use client";

// ─────────────────────────────────────────────────────────────────────────────
// Lista de UBICACIONES con el valor del dato activo en cada una. La comparten las
// dos superficies que desglosan un conjunto de ubicaciones:
//
//   · la sección Grupos, donde el conjunto es la selección del usuario (un grupo) o,
//     en su bloque «Unidades del escenario», las ubicaciones de una fusión;
//   · el Inspector, donde el conjunto son las ubicaciones INFERIORES de la enfocada
//     (sus provincias, sus municipios…).
//
// Es presentacional: quién compone la lista y en qué orden es cosa del llamante
// (`selectGroupMembers` / `lib/core/inferiores.ts`). Así el desglose y la ficha
// agregada que lo encabeza no pueden contar cosas distintas. Las columnas que van tras
// la del dato también las pone el llamante (`columnas`: las del dominio que se mira).
// ─────────────────────────────────────────────────────────────────────────────

import { claveEfectiva } from "@/lib/core/claveIndicador";
import { esReconstruido, esRepartido, type Procedencia } from "@/lib/core/procedencia";
import { BadgeProcedencia } from "@/components/procedencia/BadgeProcedencia";
import { useLocale, useT } from "@/lib/i18n/navegacion";
import type { Locale } from "@/lib/i18n";
import { formatMetricValue, getDescriptor, metricLabel, reglaDeAgregacion } from "@/lib/core/metrics";
import { getMetricValue } from "@/lib/query/evaluateQuery";
import { celdaDe, claveDeRanura, type Fila } from "@/lib/core/fila";
import type { QueryMetric } from "@/lib/store/types";

/** Una fila: el código pedido y su dato, o `null` si no hay dato para ella. */
export interface FilaUbicacion {
  codigo: string;
  item: Fila | null;
  /** El nombre que se enseña, si quien llama lo sabe mejor que la fila (un miembro de otro
   *  nivel sin fila cargada). Sin él, el de la fila o, sin fila, el código. */
  nombre?: string;
  /** Por qué no hay cifra, si se sabe (p. ej. la absorbe otro miembro del ámbito).
   *  Sustituye al genérico «sin datos aquí», que no distingue «falta el dato» de
   *  «está contada en otra fila». */
  motivo?: string;
}

/** Rejilla por número de columnas. Nombres de clase literales (ver `cols`). */
const COLS: Record<number, string> = {
  2: "grid-cols-[1fr_auto]",
  3: "grid-cols-[1fr_auto_auto]",
  4: "grid-cols-[1fr_auto_auto_auto]",
  5: "grid-cols-[1fr_auto_auto_auto_auto]",
  6: "grid-cols-[1fr_auto_auto_auto_auto_auto]",
};

/** Sin columnas añadidas. */
const SIN_COLUMNAS: readonly QueryMetric[] = [];

/** Valor de la métrica activa en una ubicación, ya formateado. */
export function metricCell(metrica: QueryMetric, item: Fila | null, locale: Locale = "es"): string {
  if (!item) return "—";
  return formatMetricValue(getDescriptor(metrica).tipo, getMetricValue(item, metrica), locale);
}

export default function ListaUbicaciones({
  filas,
  titulo,
  metrica,
  etiqueta,
  total,
  onVer,
  onQuitar,
  quitarTitulo,
  vacio,
  columnas = SIN_COLUMNAS,
}: {
  filas: FilaUbicacion[];
  /** Rótulo de la cabecera (el llamante ya decide si lleva el recuento). */
  titulo: string;
  /** Dato activo: la columna de valores. `null` = sin coropleta (sin dato o el resultado electoral): sin columna. */
  metrica: QueryMetric | null;
  /** Rótulo del dato; por defecto el de la métrica. El Inspector pasa el del catálogo
   *  («Población» en vez de «Indicador poblacion»), que es el que ya usa en sus campos. */
  etiqueta?: string;
  /** Cuántas ubicaciones EXISTEN (para «N de M»); por defecto, las filas dadas. */
  total?: number | null;
  /** `i` es la posición de la fila en `filas`: dos filas pueden compartir código
   *  (provincia «09» y CCAA «09» en un grupo), y sólo la posición dice cuál se pulsó. */
  onVer: (codigo: string, i: number) => void;
  /** Si se pasa, cada fila lleva «×». La lista jerárquica no quita nada: no se pasa. */
  onQuitar?: (codigo: string, i: number) => void;
  quitarTitulo?: (nombre: string) => string;
  /** Qué decir cuando no hay ninguna fila. */
  vacio?: string;
  /**
   * Columnas tras la del dato, una por medida (`metricCell`). Las pone el llamante con las
   * del dominio que se mira (`useColumnasLista`: mirando una elección, la participación), no
   * esta lista: iba cableada una de participación, y como este fichero lo comparten Grupos
   * (con sus unidades del escenario) e Inspector, mirando el PIB del FMI todas enseñaban
   * una columna llena de «—».
   *
   * Por defecto ninguna: una superficie nueva que se olvide de pasarlas se queda sin las
   * columnas de un dominio, que es el fallo barato de los dos.
   */
  columnas?: readonly QueryMetric[];
}) {
  const t = useT();
  const locale = useLocale();
  const conDatos = filas.filter((f) => f.item).length;
  const nTotal = total ?? filas.length;
  const contar = (es: (p: Procedencia | undefined) => boolean) => {
    if (metrica?.kind !== "indicador") return 0;
    // Por clave EFECTIVA: con el código pelado, una expresión que no es la de
    // defecto nunca casaba y el recuento de reconstruidos salía a 0.
    const clave = claveDeRanura(claveEfectiva(metrica.codigo, metrica.dimensiones));
    return filas.filter((f) => es(f.item ? celdaDe(f.item, clave)?.origen : undefined)).length;
  };
  const nReconstruidos = contar(esReconstruido);
  // Repartidos a las fronteras de la época (migración 143): también «≈», otro motivo.
  const nRepartidos = contar(esRepartido);
  // Las clases se escriben ENTERAS y se eligen de una tabla literal: Tailwind lee el
  // fuente, no ejecuta el código, así que un `grid-cols-[${...}]` compuesto no llega
  // nunca a la hoja de estilos (la misma trampa documentada en `map/anclajes.ts`).
  // Columnas: nombre + valor, más las añadidas y «×» si se piden.
  const nCols = 2 + columnas.length + (onQuitar ? 1 : 0);
  const cols = COLS[nCols];

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="sticky top-0 z-10 px-3 py-1.5 bg-surface-1 border-b border-border">
        <div className="flex items-center justify-between gap-2">
          <span className="text-2xs font-semibold uppercase tracking-wide text-fg-muted">
            {titulo}
          </span>
          {metrica && (
            <span className="text-2xs text-fg-subtle truncate" title={reglaDeAgregacion(metrica, locale)}>
              {etiqueta ?? metricLabel(metrica, locale)}
            </span>
          )}
        </div>
        {conDatos < nTotal && (
          <div className="text-2xs text-fg-subtle mt-0.5">
            {t("panelesDatos.lista.conDatos", { con: conDatos, total: nTotal })}
          </div>
        )}
        {/* El «≈» de la lista es un `BadgeProcedencia`: su explicación se abre con clic o
            con Enter, en vez de vivir solo en un `title` que el teclado no alcanza. */}
        {metrica && nReconstruidos > 0 && (
          <div className="mt-0.5">
            <BadgeProcedencia
              variante="fila"
              etiqueta={etiqueta ?? metricLabel(metrica, locale)}
              resumen={{
                rotulo: t("procedencia.lista.reconstruidos", { n: nReconstruidos, total: filas.length }),
                detalle: t("procedencia.lista.reconstruidosDetalle"),
              }}
            />
          </div>
        )}
        {metrica && nRepartidos > 0 && (
          <div className="mt-0.5">
            <BadgeProcedencia
              variante="fila"
              etiqueta={etiqueta ?? metricLabel(metrica, locale)}
              resumen={{
                rotulo: t("procedencia.lista.repartidos", { n: nRepartidos, total: filas.length }),
                detalle: t("procedencia.lista.repartidosDetalle"),
              }}
            />
          </div>
        )}
      </div>

      {filas.length === 0 && vacio && (
        <p className="px-3 py-2 text-xs text-fg-subtle">{vacio}</p>
      )}

      <ul className="divide-y divide-border">
        {filas.map(({ codigo, item, motivo, nombre: nombreDado }, i) => {
          const nombre = nombreDado ?? (item ? item.nombre : codigo);
          return (
          <li
            // Con la posición: el código solo puede repetirse (ver `onVer`).
            key={`${i}:${codigo}`}
            className={`grid ${cols} items-center gap-2 px-3 py-1.5 text-xs hover:bg-surface-2`}
          >
            <button
              className="truncate text-left font-medium hover:underline underline-offset-2"
              onClick={() => onVer(codigo, i)}
              title={t("panelesDatos.lista.verEnInspector", { nombre })}
            >
              {nombre}
              {!item && (
                <span className="ml-1 text-fg-subtle italic font-normal">
                  ({motivo ?? t("panelesDatos.lista.sinDatosAqui")})
                </span>
              )}
            </button>
            <span className="num text-fg whitespace-nowrap">
              {metrica ? metricCell(metrica, item, locale) : ""}
            </span>
            {columnas.map((c, j) => (
              <span key={j} className="num text-fg-muted whitespace-nowrap">
                {metricCell(c, item, locale)}
              </span>
            ))}
            {onQuitar && (
              <button
                className="text-fg-subtle hover:text-danger leading-none px-1"
                onClick={() => onQuitar(codigo, i)}
                title={quitarTitulo?.(nombre)}
                aria-label={quitarTitulo?.(nombre)}
              >
                ×
              </button>
            )}
          </li>
          );
        })}
      </ul>
    </div>
  );
}
