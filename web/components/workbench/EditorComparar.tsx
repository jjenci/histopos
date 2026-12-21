"use client";

// El editor de la ficha «Comparar»: eje + B + modo. Presentacional a propósito —recibe
// las opciones ya resueltas y devuelve la B elegida—, para que la ficha se pueda probar
// sin store ni red y para que la misma pieza sirva desde otro sitio si hace falta.
//
// No sabe de dominios: ofrece cada eje si lo que se mira lo tiene (UI-58). El tiempo es
// otro periodo (fase 5, P8c1): de la coordenada de un dominio —otra elección— o del dato
// (`tiempoPor`); otra simulación si lo que se mira se simula (`simulable`) y otra fuente si
// hay candidatas (`fuentes`). La B de otra elección la hace quien llama (`bDeEleccion`).

import { Select } from "@/components/ui/Select";
import { cn } from "@/components/ui/cn";
import type { ClaveI18n } from "@/lib/i18n";
import { useT } from "@/lib/i18n/navegacion";
import { esBDeDominio, type Comparison, type CompareEje, type CompareModo, type CoordenadaB } from "@/lib/core/compare";
import type { FuenteElegida } from "@/lib/store/types";
import { partirNivelCodigo } from "@/lib/core/ambito";
import { coordenadaBATexto } from "@/lib/vista/urlVista";

export interface Opcion {
  id: string;
  nombre: string;
}

/** De qué es la coordenada del eje tiempo: otra elección u otro periodo del dato. */
export type TiempoComparar = "eleccion" | "periodo";

export interface EditorCompararProps {
  comparacion: Comparison | null;
  /** Qué compara el eje tiempo: otra elección (`elecciones`) u otro periodo (`periodos`). */
  tiempoPor: TiempoComparar;
  /** ¿Se ofrece el eje «otra simulación»? Solo si lo que se mira se simula. */
  simulable: boolean;
  /** Elecciones (sin la activa se filtra aquí) y cuál es la A. */
  elecciones: Opcion[];
  eleccionActiva: string;
  /** Periodos del indicador activo al nivel actual, y cuál es la A (`null` = automático). */
  periodos: string[];
  periodoActivo: string | null;
  /** Simulaciones locales (más «Real», que se añade aquí) y cuál es la A. */
  simulaciones: Opcion[];
  versionActiva: string;
  /**
   * Ubicaciones elegibles como B, por nivel: las de la ficha «Ámbito» (cualquier nivel, cualquier país;
   * `gruposComparables`), con el rótulo plural de su nivel. Antes, solo comunidades y provincias de
   * España (UI-59).
   */
  ubicaciones: Array<{ nivel: string; etiqueta: string; opciones: Array<{ codigo: string; nombre: string }> }>;
  /**
   * Otras fuentes del dato activo con las que se puede contrastar (misma expresión,
   * nivel y unidad). Vacío u omitido = el eje «Otra fuente» no se ofrece: solo las tiene un
   * dato servido por varias fuentes.
   */
  fuentes?: Array<Opcion & { fuente: FuenteElegida }>;
  /**
   * Las B del eje tiempo ya hechas coordenadas (tarea 12): con una elección de fuera se
   * compara también con la otra vuelta o el otro tier de la MISMA elección. Si viene,
   * sustituye a `elecciones` en ese desplegable; `id` es la B en su forma de la URL.
   */
  opcionesB?: Array<Opcion & { b: CoordenadaB }>;
  /**
   * La B de tiempo de una elección de la lista (`elecciones`): su periodo con la medida de su dominio.
   * Ausente, el periodo solo.
   */
  bDeEleccion?: (id: string) => CoordenadaB;
  onComparar: (b: CoordenadaB) => void;
  onModo: (modo: CompareModo) => void;
  onQuitar: () => void;
  /** El eje que se está editando antes de elegir B (estado local del llamante). */
  eje: CompareEje;
  onEje: (eje: CompareEje) => void;
}

const MODOS: Array<{ modo: CompareModo; label: ClaveI18n; disponible: boolean }> = [
  { modo: "lado_a_lado", label: "workbench.comparar.modos.ladoALado", disponible: true },
  { modo: "delta", label: "workbench.comparar.modos.delta", disponible: false },
  { modo: "ratio", label: "workbench.comparar.modos.ratio", disponible: false },
  { modo: "flip", label: "workbench.comparar.modos.flip", disponible: false },
];

export default function EditorComparar(p: EditorCompararProps) {
  const t = useT();
  const cmp = p.comparacion;
  const porEleccion = p.tiempoPor === "eleccion";

  // Qué B hay elegida en el eje que se edita, para que el <select> la enseñe.
  const bEleccion =
    cmp && esBDeDominio(cmp.b) ? (p.opcionesB ? (coordenadaBATexto(cmp.b) ?? "") : cmp.b.periodo) : "";
  const bPeriodo = cmp && "periodo" in cmp.b && !esBDeDominio(cmp.b) ? cmp.b.periodo : "";
  const bVersion = cmp && "versionId" in cmp.b ? cmp.b.versionId : "";
  const bAmbito = cmp && "ambito" in cmp.b ? `${cmp.b.ambito.nivel}:${cmp.b.ambito.codigo}` : "";
  const fuentes = p.fuentes ?? [];
  const bFuente = cmp && "fuente" in cmp.b ? (cmp.b.fuente.sourceId ?? cmp.b.fuente.dataset ?? "") : "";

  return (
    <div className="w-64 space-y-1.5" data-testid="editor-comparar">
      <p className="text-2xs uppercase tracking-wide text-fg-subtle">{t("workbench.comparar.titulo")}</p>

      <Select
        className="w-full"
        aria-label={t("workbench.comparar.eje")}
        value={p.eje}
        onChange={(e) => p.onEje(e.target.value as CompareEje)}
      >
        <option value="tiempo">{t(porEleccion ? "workbench.comparar.otraEleccion" : "workbench.comparar.otroPeriodo")}</option>
        {p.simulable && <option value="escenario">{t("workbench.comparar.otraSimulacion")}</option>}
        <option value="ubicacion">{t("workbench.comparar.otraUbicacion")}</option>
        {fuentes.length > 0 && <option value="fuente">{t("workbench.comparar.otraFuente")}</option>}
      </Select>

      {p.eje === "tiempo" && porEleccion && (
        <Select
          className="w-full"
          aria-label={t("workbench.comparar.eleccionB")}
          value={bEleccion}
          onChange={(e) => {
            if (!e.target.value) return;
            const opcion = p.opcionesB?.find((o) => o.id === e.target.value);
            p.onComparar(opcion ? opcion.b : (p.bDeEleccion?.(e.target.value) ?? { periodo: e.target.value }));
          }}
        >
          <option value="">{t("workbench.comparar.eleccionPlaceholder")}</option>
          {p.opcionesB
            ? p.opcionesB.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.nombre}
                </option>
              ))
            : p.elecciones
                .filter((e) => e.id !== p.eleccionActiva)
                .map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.nombre}
                  </option>
                ))}
        </Select>
      )}

      {p.eje === "tiempo" && !porEleccion && (
        p.periodos.length > 0 ? (
          <Select
            className="w-full"
            aria-label={t("workbench.comparar.periodoB")}
            value={bPeriodo}
            onChange={(e) => e.target.value && p.onComparar({ periodo: e.target.value })}
          >
            <option value="">{t("workbench.comparar.periodoPlaceholder")}</option>
            {[...p.periodos]
              .reverse()
              .filter((per) => per !== (p.periodoActivo ?? p.periodos[p.periodos.length - 1]))
              .map((per) => (
                <option key={per} value={per}>
                  {per}
                </option>
              ))}
          </Select>
        ) : (
          <p className="text-2xs leading-snug text-fg-subtle">
            {t("workbench.fichas.sinPeriodos")}
          </p>
        )
      )}

      {p.eje === "escenario" && (
        <Select
          className="w-full"
          aria-label={t("workbench.comparar.simulacionB")}
          value={bVersion}
          onChange={(e) => e.target.value && p.onComparar({ versionId: e.target.value })}
        >
          <option value="">{t("workbench.comparar.simulacionPlaceholder")}</option>
          {[{ id: "real", nombre: t("workbench.fichas.real") }, ...p.simulaciones]
            .filter((s) => s.id !== p.versionActiva)
            .map((s) => (
              <option key={s.id} value={s.id}>
                {s.nombre}
              </option>
            ))}
        </Select>
      )}

      {p.eje === "ubicacion" && (
        <Select
          className="w-full"
          aria-label={t("workbench.comparar.ubicacionB")}
          value={bAmbito}
          onChange={(e) => {
            const ambito = partirNivelCodigo(e.target.value);
            if (ambito) p.onComparar({ ambito });
          }}
        >
          <option value="">{t("workbench.comparar.ubicacionPlaceholder")}</option>
          {/* Un grupo por nivel, con su rótulo; la B es el par (nivel, código). */}
          {p.ubicaciones.map((g) => (
            <optgroup key={g.nivel} label={g.etiqueta}>
              {g.opciones.map((o) => (
                <option key={o.codigo} value={`${g.nivel}:${o.codigo}`}>
                  {o.nombre}
                </option>
              ))}
            </optgroup>
          ))}
        </Select>
      )}

      {p.eje === "fuente" && (
        <>
          <Select
            className="w-full"
            aria-label={t("workbench.comparar.fuenteB")}
            value={bFuente}
            onChange={(e) => {
              const f = fuentes.find((x) => x.id === e.target.value);
              if (f) p.onComparar({ fuente: f.fuente });
            }}
          >
            <option value="">{t("workbench.comparar.fuentePlaceholder")}</option>
            {fuentes.map((f) => (
              <option key={f.id} value={f.id}>
                {f.nombre}
              </option>
            ))}
          </Select>
          <p className="text-2xs leading-snug text-fg-subtle">
            {t("workbench.comparar.mismaFuente")}
          </p>
        </>
      )}

      <Select
        className="w-full"
        aria-label={t("workbench.comparar.modo")}
        value={cmp?.modo ?? "lado_a_lado"}
        disabled={!cmp}
        onChange={(e) => p.onModo(e.target.value as CompareModo)}
      >
        {MODOS.map((m) => (
          <option key={m.modo} value={m.modo} disabled={!m.disponible}>
            {t(m.label)}
          </option>
        ))}
      </Select>

      {cmp && (
        <button
          type="button"
          onClick={p.onQuitar}
          className={cn(
            "w-full text-left text-xs rounded-md px-2 py-1.5 border transition-colors",
            "bg-surface-2 text-fg border-border hover:border-border-strong",
          )}
        >
          {t("workbench.comparar.quitar")}
        </button>
      )}
    </div>
  );
}
