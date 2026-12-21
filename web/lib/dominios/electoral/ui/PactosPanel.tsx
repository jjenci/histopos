"use client";

import { useMemo } from "react";
import { useAppStore } from "@/lib/store";
import { useBaseDeEdicion } from "../useSimulacion";
import { simular } from "../motor/swing";
import { opsEfectivas } from "../motor/ops";
import {
  ID_CLASIF_PACTOMETRO,
  GRUPO_PACTO_ID,
  GRUPO_CONTRA_ID,
  GRUPO_ABSTENCION_ID,
  COLOR_PACTO,
  COLOR_CONTRA,
  COLOR_ABSTENCION,
  normalizeSigla,
} from "@/lib/clasificacion";
import { LoadingRow } from "@/components/ui/Spinner";
import { colorOtros, useTokens } from "@/lib/ui/tokens";
import { textoSobre } from "@/lib/ui/textoSobre";
import type { ClaveI18n } from "@/lib/i18n";
import { useT } from "@/lib/i18n/navegacion";
import { mayoriaAbsoluta } from "../escanosPublicados";
import { PactosPublicados, useCapacidadesEleccion } from "./EleccionSoloLectura";

// Los tres bloques del pactómetro y su orden de presentación.
type BloqueId = typeof GRUPO_PACTO_ID | typeof GRUPO_CONTRA_ID | typeof GRUPO_ABSTENCION_ID;
const BLOQUES: { id: BloqueId; label: ClaveI18n; corto: ClaveI18n; color: string }[] = [
  { id: GRUPO_PACTO_ID, label: "paneles.pactos.aFavor", corto: "paneles.pactos.cortoSi", color: COLOR_PACTO },
  { id: GRUPO_ABSTENCION_ID, label: "paneles.pactos.abstencion", corto: "paneles.pactos.cortoAbs", color: COLOR_ABSTENCION },
  { id: GRUPO_CONTRA_ID, label: "paneles.pactos.enContra", corto: "paneles.pactos.cortoNo", color: COLOR_CONTRA },
];

/**
 * Pactómetro: el usuario reparte los partidos en tres bloques (a favor / abstención /
 * en contra) y ve si la investidura sale. Doble verdicto realista:
 *  · 1ª votación → necesita mayoría absoluta de "a favor" (≥ mitad+1).
 *  · 2ª votación → basta mayoría simple ("a favor" > "en contra"); la abstención y los
 *    partidos sin posición no bloquean. Usa la versión activa del store.
 */
export default function PactosPanel() {
  // Fuera de España, solo con la cámara entera publicada (tarea 12).
  const cap = useCapacidadesEleccion();
  if (!cap.simulable && cap.eleccion) return <PactosPublicados eleccion={cap.eleccion} motivo={cap.motivo} />;
  return <PactosSimulados />;
}

function PactosSimulados() {
  const t = useT();
  const base = useBaseDeEdicion();
  const activeVersionId = useAppStore((s) => s.activeVersionId);
  const activeVersion = useAppStore((s) =>
    activeVersionId === "real"
      ? null
      : (s.simVersions.find((v) => v.id === activeVersionId) ?? null),
  );
  // El pacto vive en el store como la clasificación "pactómetro" (3 grupos), así es
  // reutilizable en el panel de series por bloque y se persiste.
  const clasificaciones = useAppStore((s) => s.clasificaciones);
  const asignarSigla = useAppStore((s) => s.asignarSigla);
  const quitarSigla = useAppStore((s) => s.quitarSigla);
  const setActiveClasificacion = useAppStore((s) => s.setActiveClasificacion);

  const pactometro = useMemo(
    () => clasificaciones.find((x) => x.id === ID_CLASIF_PACTOMETRO),
    [clasificaciones],
  );

  // sigla normalizada → bloque al que pertenece (o undefined = sin posición).
  const bloqueDe = useMemo(() => {
    const m = new Map<string, BloqueId>();
    for (const g of pactometro?.grupos ?? []) {
      for (const s of g.siglas) m.set(normalizeSigla(s), g.id as BloqueId);
    }
    return m;
  }, [pactometro]);

  // Las operaciones electorales del escenario (las vacías si aún no tiene).
  const { deltas, transferencias, method, umbralPct } = useMemo(() => opsEfectivas(activeVersion), [activeVersion]);

  const { circunscripciones, partidos } = base;
  // Sin color en la BD, el neutro de «Otros»; el texto sobre el color de un bloque, por
  // contraste (§4.2): el blanco fijo daba 2,5:1 sobre el gris de la abstención.
  const tokens = useTokens();
  const sim = useMemo(
    () => simular(circunscripciones, deltas, { method, umbralPct, transferencias }),
    [circunscripciones, deltas, method, umbralPct, transferencias],
  );

  if (base.isLoading || circunscripciones.length === 0) {
    return <LoadingRow label={t("paneles.comun.cargandoSimulador")} />;
  }

  const colorBy = new Map(partidos.map((p) => [p.sigla, p.color]));
  const total = Object.values(sim.totales).reduce((s, v) => s + v, 0);
  const mayoria = mayoriaAbsoluta(total);

  const filas = Object.entries(sim.totales)
    .filter(([, e]) => e > 0)
    .map(([sigla, escanos]) => ({
      sigla,
      escanos,
      color: colorBy.get(sigla) ?? colorOtros(tokens),
      bloque: bloqueDe.get(normalizeSigla(sigla)),
    }))
    .sort((a, b) => b.escanos - a.escanos);

  const sumaBloque = (id: BloqueId) =>
    filas.filter((f) => f.bloque === id).reduce((s, f) => s + f.escanos, 0);
  const aFavor = sumaBloque(GRUPO_PACTO_ID);
  const enContra = sumaBloque(GRUPO_CONTRA_ID);
  const abstencion = sumaBloque(GRUPO_ABSTENCION_ID);
  const sinPosicion = total - aFavor - enContra - abstencion;
  const noVotan = abstencion + sinPosicion; // tramo central de la barra

  const investido1 = aFavor >= mayoria;
  const investido2 = aFavor > enContra;

  // Asigna/quita un partido a un bloque. Clic en el bloque ya activo → "sin posición".
  const setBloque = (sigla: string, id: BloqueId, activo: boolean) => {
    if (activo) quitarSigla(ID_CLASIF_PACTOMETRO, sigla);
    else asignarSigla(ID_CLASIF_PACTOMETRO, id, sigla);
  };

  const pct = (n: number) => (total > 0 ? (n / total) * 100 : 0);

  return (
    <div className="h-full overflow-y-auto p-3 space-y-4 text-sm">
      <section className="space-y-2">
        {/* Recuento por bloque */}
        <div className="grid grid-cols-3 gap-2 text-center">
          {([
            [t("paneles.pactos.aFavor"), aFavor, COLOR_PACTO],
            [t("paneles.pactos.abstencion"), abstencion + sinPosicion, COLOR_ABSTENCION],
            [t("paneles.pactos.enContra"), enContra, COLOR_CONTRA],
          ] as const).map(([label, n, color]) => (
            // El color del bloque, en una muestra junto a su nombre; la cifra, en `fg`: escrita
            // en el color del bloque no llegaba a 4,5:1 (en claro, el verde y el gris daban 2,4).
            <div key={label} className="rounded border border-border bg-surface-2 py-1.5">
              <div className="flex items-center justify-center gap-1 text-2xs uppercase tracking-wide text-fg-subtle">
                <span className="block w-2 h-2 rounded-xs shrink-0" style={{ background: color }} aria-hidden />
                {label}
              </div>
              <div className="text-base font-semibold num text-fg">{n}</div>
            </div>
          ))}
        </div>

        {/* Barra de tres segmentos con la línea de mayoría absoluta */}
        <div className="relative h-6 w-full rounded bg-surface-2 overflow-hidden flex">
          <span className="h-full" style={{ width: `${pct(aFavor)}%`, background: COLOR_PACTO }} title={t("paneles.pactos.barraAFavor", { n: aFavor })} />
          <span className="h-full" style={{ width: `${pct(noVotan)}%`, background: COLOR_ABSTENCION }} title={t("paneles.pactos.barraAbstencion", { n: noVotan })} />
          <span className="h-full" style={{ width: `${pct(enContra)}%`, background: COLOR_CONTRA }} title={t("paneles.pactos.barraEnContra", { n: enContra })} />
          <span
            className="absolute top-0 bottom-0 border-l-2 border-dashed border-fg"
            style={{ left: `${pct(mayoria)}%` }}
            title={t("paneles.pactos.lineaMayoria", { n: mayoria })}
          />
        </div>

        {/* Doble verdicto de investidura */}
        <div className="space-y-1">
          <p className={`text-xs font-semibold ${investido1 ? "text-success" : "text-fg-muted"}`}>
            {investido1
              ? t("paneles.pactos.primeraInvestido", { favor: aFavor, mayoria })
              : t("paneles.pactos.primeraFaltan", { n: mayoria - aFavor })}
          </p>
          <p className={`text-xs font-semibold ${investido2 ? "text-success" : "text-danger"}`}>
            {investido2
              ? t("paneles.pactos.segundaInvestido", { favor: aFavor, contra: enContra })
              : t("paneles.pactos.segundaRechazado", { favor: aFavor, contra: enContra })}
          </p>
        </div>

        {(aFavor > 0 || enContra > 0 || abstencion > 0) && (
          <button
            onClick={() => setActiveClasificacion(ID_CLASIF_PACTOMETRO)}
            className="text-2xs text-accent hover:underline underline-offset-2"
            title={t("paneles.pactos.verEvolucionTitle")}
          >
            {t("paneles.pactos.verEvolucion")}
          </button>
        )}
      </section>

      <section className="space-y-1.5">
        <h3 className="text-2xs uppercase tracking-wide text-fg-subtle">{t("paneles.pactos.posicion")}</h3>
        <ul className="space-y-1">
          {filas.map((f) => (
            <li key={f.sigla} className="flex items-center justify-between gap-2 rounded px-2 py-1.5 border border-border">
              <span className="flex items-center gap-2 min-w-0">
                <span className="block w-3 h-3 rounded-xs shrink-0" style={{ background: f.color }} />
                <span className="text-xs font-medium truncate">{f.sigla}</span>
                <span className="text-2xs num text-fg-subtle shrink-0">{f.escanos}</span>
              </span>
              <span className="flex items-center gap-0.5 shrink-0">
                {BLOQUES.map((b) => {
                  const activo = f.bloque === b.id;
                  return (
                    <button
                      key={b.id}
                      onClick={() => setBloque(f.sigla, b.id, activo)}
                      title={t(b.label)}
                      aria-pressed={activo}
                      // Pulsado, el color del bloque (un dato: va por `style`); sin pulsar, como
                      // los segmentos del PR 24.
                      className={`text-2xs rounded px-1.5 py-1 border transition-colors ${
                        activo ? "" : "border-control bg-surface-1 text-fg-muted hover:bg-surface-2 hover:text-fg"
                      }`}
                      style={activo ? { background: b.color, borderColor: b.color, color: textoSobre(b.color, tokens) } : undefined}
                    >
                      {t(b.corto)}
                    </button>
                  );
                })}
              </span>
            </li>
          ))}
        </ul>
        {(aFavor > 0 || enContra > 0 || abstencion > 0) && (
          <button
            onClick={() => {
              for (const f of filas) quitarSigla(ID_CLASIF_PACTOMETRO, f.sigla);
            }}
            className="text-2xs text-fg-subtle hover:text-fg underline underline-offset-2"
          >
            {t("paneles.pactos.limpiar")}
          </button>
        )}
      </section>
    </div>
  );
}
