"use client";

// Las secciones del Inspector que aporta el dominio electoral (`InterfazDominio.seccionesInspector`,
// registradas en `ui/index.tsx`): la tira de escaños, el resultado por partido y las mesas de la
// sección seleccionada. Vivían cableadas en `InspectorView` (el `switch` de bloques) y en
// `InspectorPanel` (la petición de mesas); ahora el Inspector las pinta sin saber qué son.

import { useQuery } from "@tanstack/react-query";
import { useHierarchy } from "@/lib/query/useHierarchy";
import type { AmbitoRef } from "@/lib/core/ambitoPeticion";
import { NIVELES_RESULTADOS } from "@/lib/types";
import type { Fila } from "@/lib/core/fila";
import type { PropsSeccionInspector } from "@/lib/dominios/tipos";
import { consultaMesasDe } from "@/lib/dominios/electoral/baseProvincial";
import { resultadoDe, type BloqueElectoral } from "@/lib/dominios/electoral/tipos";
import { useLocale, useT } from "@/lib/i18n/navegacion";
import { formatearFijo, formatearPorcentaje } from "@/lib/i18n/formato";
import { useEleccionVista } from "../useEleccionVista";

// Oro / plata / bronce de las medallas 1º/2º/3º del podio, con la paleta del tema (§4.2):
// `--cat-4` (ámbar), `--fg-subtle` y `--cat-2` (naranja). El color va en el aro (≥ 3:1 sobre
// la superficie en los dos temas) y en un tinte de fondo; el puesto va ESCRITO en `fg`, que
// sobre el tinte pasa de 4,5 en claro y en oscuro (sobre el color lleno, ningún texto fijo
// llegaba: el naranja daba 4,2 en claro como mucho). El puesto no depende del color.
const PODIO_BADGE = [
  "border-cat-4 bg-cat-4/25",
  "border-fg-subtle bg-fg-subtle/25",
  "border-cat-2 bg-cat-2/25",
] as const;

/** Sin sección seleccionada (la consulta de mesas no se lanza). */
const SIN_SELECCION: AmbitoRef = { nivel: "", codigo: "" };

/** Sin resultado electoral: ninguna fila de partidos (identidad estable). */
const SIN_PARTIDOS: BloqueElectoral["partidos"] = [];

/**
 * Los partidos de la fila, si trae el resultado electoral: sin él (un indicador por países, un
 * grupo sin elección) no hay escaños ni partidos que listar.
 */
const partidosDe = (fila: Fila): BloqueElectoral["partidos"] => resultadoDe(fila)?.partidos ?? SIN_PARTIDOS;

/** Los escaños de la circunscripción: la suma de los de sus partidos. */
const totalEscanos = (fila: Fila): number => partidosDe(fila).reduce((s, p) => s + p.escanos, 0);

/** El total de escaños junto al rótulo de la tira; sin escaños, nada. */
export function resumenEscanos(fila: Fila): string | null {
  const total = totalEscanos(fila);
  return total > 0 ? String(total) : null;
}

/** Tira horizontal de escaños apilada por partido (compacta). */
export function TiraEscanos({ ctx }: PropsSeccionInspector) {
  const t = useT();
  const partidos = partidosDe(ctx.fila);
  const total = totalEscanos(ctx.fila);
  const conEscanos = partidos.filter((p) => p.escanos > 0);
  if (total <= 0 || conEscanos.length === 0) {
    return <p className="px-4 pb-3 text-xs text-fg-subtle">{t("panelesDatos.inspector.vista.sinEscanos")}</p>;
  }
  return (
    <div className="px-4 pb-3">
      <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-surface-2">
        {conEscanos.map((p) => (
          <span
            key={p.sigla}
            title={`${p.sigla}: ${p.escanos}`}
            style={{ width: `${(p.escanos / total) * 100}%`, background: p.color }}
          />
        ))}
      </div>
    </div>
  );
}

/**
 * El rótulo de una mesa: lo que su código añade al de su sección (`0905901001A` en la `0905901001`,
 * `A`); si no empieza por él, el código entero. Pura.
 */
export function rotuloMesa(codigoMesa: string, codigoSeccion: string): string {
  return codigoMesa.startsWith(codigoSeccion) ? codigoMesa.slice(codigoSeccion.length) : codigoMesa;
}

/** Resultado por partido: podio, % de voto y escaños. */
export function ListaPartidos({ ctx }: PropsSeccionInspector) {
  const t = useT();
  const locale = useLocale();
  const partidos = partidosDe(ctx.fila);
  const maxPct = partidos[0]?.pct ?? 0;
  if (partidos.length === 0) {
    return <p className="px-4 pb-3 text-xs text-fg-subtle">{t("panelesDatos.inspector.vista.sinResultado")}</p>;
  }
  return (
    <ul className="px-2 pb-2 space-y-1">
      {partidos.map((p, idx) => (
        <li
          key={p.sigla}
          className="grid grid-cols-[12px_1fr_auto_auto] items-center gap-2 px-2 py-1.5 rounded hover:bg-surface-2"
        >
          <span className="block w-3 h-3 rounded-xs" style={{ background: p.color }} aria-hidden />
          <span className="text-sm font-medium truncate flex items-center gap-1.5 text-fg" title={p.nombre ?? p.sigla}>
            {idx < 3 && (
              <span
                className={`inline-flex items-center justify-center w-4 h-4 rounded-full border text-2xs font-bold num text-fg ${PODIO_BADGE[idx]}`}
                title={t("panelesDatos.inspector.vista.puesto", { n: idx + 1 })}
              >
                {idx + 1}
              </span>
            )}
            {p.sigla}
          </span>
          <span className="text-xs num text-fg-subtle">
            {p.escanos > 0 ? t("panelesDatos.inspector.vista.escanos", { n: p.escanos }) : ""}
          </span>
          <span className="text-sm num font-semibold text-fg">{formatearPorcentaje(p.pct, locale)}</span>
          <span className="col-span-4 h-1.5 rounded-full bg-surface-2 overflow-hidden">
            <span
              className="block h-full rounded-full"
              style={{ width: maxPct > 0 ? `${(p.pct / maxPct) * 100}%` : "0%", background: p.color }}
            />
          </span>
        </li>
      ))}
    </ul>
  );
}

/**
 * El nivel que se pide DE una unidad de `nivel` sin ser un nivel del mapa: el siguiente de los de
 * `/api/results` (`NIVELES_RESULTADOS`, el orden en que se piden uno de otro), si `esDelMapa` dice
 * que el mapa no lo pinta (las mesas de una sección). `null` si no hay siguiente o si el mapa lo pinta:
 * lo que el mapa pinta se mira bajando, no se pide aparte. Antes lo decía la escalera de ámbitos de
 * `ambitoPeticion.ts`, que se fue en la fase 3 (C8). Pura.
 */
export function nivelSoloDatoBajo(nivel: string, esDelMapa: (nivel: string) => boolean): string | null {
  const i = (NIVELES_RESULTADOS as readonly string[]).indexOf(nivel);
  const siguiente = i >= 0 ? NIVELES_RESULTADOS[i + 1] : undefined;
  return siguiente && !esDelMapa(siguiente) ? siguiente : null;
}

/**
 * Desglose por mesa de la sección SELECCIONADA (el clic, no el cursor). La mesa es un nivel
 * solo-dato, sin geometría: no es un nivel del mapa y se pide aquí, de la unidad seleccionada,
 * cuando el peldaño que cuelga de ella en la escalera de peticiones no lo pinta el mapa
 * (`nivelSoloDatoBajo`). Solo se pide si la selección lleva esta sección, porque solo entonces se
 * monta; se pide por su clave (`id:N`, fase 3, C8). La mesa se rotula con lo que su código añade al
 * de la sección: el que se enseña (`codigoMostrar`), no su clave.
 */
export function MesasSeccion({ ctx }: PropsSeccionInspector) {
  const t = useT();
  const locale = useLocale();
  const eleccionId = useEleccionVista();
  const { hierarchy } = useHierarchy();
  // Con la jerarquía aún sin cargar no se sabe qué pinta el mapa: no se pide nada.
  const esDelMapa = (n: string) => {
    const d = hierarchy.level(n);
    return !!d && d.tieneGeom !== false;
  };
  const seleccion =
    ctx.foco !== "grupo" && ctx.seleccionado && hierarchy.level(ctx.nivelVista)
      ? { nivel: ctx.nivelVista, codigo: ctx.seleccionado }
      : null;
  const nivelMesa = seleccion ? nivelSoloDatoBajo(seleccion.nivel, esDelMapa) : null;
  // Por `/api/datos` (fase 5, P6a4), con la clave de caché de siempre (`consultaMesasDe`).
  const mesasQuery = useQuery({
    ...consultaMesasDe(eleccionId, nivelMesa ?? "", seleccion ?? SIN_SELECCION),
    enabled: !!seleccion && !!nivelMesa,
  });

  if (ctx.foco === "grupo") {
    return <p className="px-4 pb-3 text-xs text-fg-subtle">{t("panelesDatos.inspector.mesas.grupo")}</p>;
  }
  if (!seleccion || !nivelMesa) {
    return <p className="px-4 pb-3 text-xs text-fg-subtle">{t("panelesDatos.inspector.mesas.seleccionar")}</p>;
  }
  const mesas = mesasQuery.data?.items ?? [];
  // El código de la sección que se enseña (su CUSEC); la selección la nombra por su clave.
  const codigoDeLaSeccion = ctx.fila.codigoMostrar?.codigo ?? seleccion.codigo;
  if (mesas.length === 0) {
    return (
      <p className="px-4 pb-3 text-xs text-fg-subtle">
        {mesasQuery.isLoading ? t("panelesDatos.inspector.mesas.cargando") : t("panelesDatos.inspector.mesas.sinDatos")}
      </p>
    );
  }
  return (
    <ul className="max-h-44 overflow-auto divide-y divide-border">
      {mesas.map((f) => ({ clave: f.clave, ...(resultadoDe(f) ?? { ganador: null, participacion: null }) })).map((m) => (
        <li key={m.clave} className="flex items-center justify-between gap-2 px-4 py-1 text-xs">
          <span className="font-mono text-fg-subtle shrink-0">{rotuloMesa(m.clave, codigoDeLaSeccion) || "·"}</span>
          <span className="flex items-center gap-1.5 min-w-0 flex-1">
            {m.ganador && (
              <span className="inline-block w-2 h-2 rounded-full shrink-0" style={{ background: m.ganador.color }} />
            )}
            <span className="truncate">{m.ganador?.sigla ?? "—"}</span>
          </span>
          <span className="num text-fg-subtle shrink-0">
            {m.participacion ? `${formatearFijo(m.participacion.pct * 100, 0, locale)}%` : "—"}
          </span>
        </li>
      ))}
    </ul>
  );
}
