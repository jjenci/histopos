"use client";

// Barra de la frontera de detalle (niveles mixtos), superpuesta al mapa. Resume la frontera
// activa y permite aplicar / guardar / borrar "vistas de detalle" (saved_view kind='frontera')
// y restablecer.
//
// Se pinta allí donde la frontera opera —el mismo alcance que `gestoDetallePosible`
// (`fronteraOpera`: cualquier nivel con hijas que la vista sepa componer; fase 3, C11)—.
// Con el menú contextual se puede desplegar una unidad en cualquiera de esas vistas, y sin
// esta barra no habría cómo deshacerlo salvo repitiendo el gesto.
// Los niveles se NOMBRAN con la jerarquía: escritos a mano, el resumen decía
// "1 provincia en municipios" cuando lo que había era una comunidad en provincias.

import { useState } from "react";
import { Check, Layers, Save, Trash2, X } from "lucide-react";
import { useAppStore } from "@/lib/store";
import { useAmbito } from "@/lib/query/useAmbito";
import { useHierarchy } from "@/lib/query/useHierarchy";
import { fronteraOpera, partirClaveProfunda } from "@/lib/core/frontera";
import { enMinuscula } from "@/lib/core/unidadDeNivel";
import { useSavedFronteras } from "@/lib/query/useSavedFronteras";
import { fronteraParaAplicar, fronteraParaGuardar } from "@/lib/core/fronteraGuardada";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { Select } from "@/components/ui/Select";
import { Spinner } from "@/components/ui/Spinner";
import { ANCLAJE, ANCHO_LIBRE } from "@/components/map/anclajes";
import { useLocale, useT } from "@/lib/i18n/navegacion";
import { etiquetaNivel } from "@/lib/map/nombresMapa";

export default function FronteraToolbar() {
  const t = useT();
  const locale = useLocale();
  const nivel = useAppStore((s) => s.nivel);
  const { ambito } = useAmbito();
  const { hierarchy } = useHierarchy();
  const expandidas = useAppStore((s) => s.expandidas);
  const colapsadas = useAppStore((s) => s.colapsadas);
  const setFrontera = useAppStore((s) => s.setFrontera);
  const resetFrontera = useAppStore((s) => s.resetFrontera);

  const { fronteras, create, remove, saving } = useSavedFronteras();
  const { confirm, dialog } = useConfirm();
  const [naming, setNaming] = useState(false);
  const [label, setLabel] = useState("");
  // Id de la vista guardada que se aplicó por última vez (para poder borrarla).
  const [appliedId, setAppliedId] = useState<string | null>(null);

  // Mismo alcance que el gesto de detalle (`useTerritoryInteraction`): `fronteraOpera`.
  const enVistaConFrontera = fronteraOpera(nivel, ambito, hierarchy);
  const activa = expandidas.length > 0 || colapsadas.length > 0;

  // Donde la frontera no opera no hay nada que resumir; y si no hay nada activo ni
  // vistas guardadas, no estorbamos con una barra vacía.
  if (!enVistaConFrontera || (!activa && fronteras.length === 0)) {
    return dialog;
  }

  // «2 provincias», «1 comunidad autónoma»: la etiqueta la pone `geo.nivel`.
  const nombreNivel = (clave: string | null, n: number, porDefecto: string) => {
    const desc = hierarchy.level(clave ?? "");
    const etiqueta = n === 1 ? desc?.labelSing : desc?.labelPlur;
    const texto = etiqueta ? etiquetaNivel(clave, etiqueta, n === 1 ? "sing" : "plur", locale) : porDefecto;
    return enMinuscula(texto);
  };

  const nivelPadre = hierarchy.parentLevel(nivel);
  // Donde un nivel tiene hijas de dos ramas (bajo «Países», la de la raíz —sus comunidades— y la de
  // los demás países), `childLevel` no elige sin código, y con Francia abierta el resumen decía
  // «1 país en comunidades autónomas». Se pueden abrir varios a la vez, así que ni siquiera hay un
  // nombre correcto: el de la rama que no es exclusiva de la raíz (en el mundo, el genérico de las
  // divisiones, «Divisiones») es el honesto.
  const nivelHijo =
    hierarchy.childLevel(nivel) ?? hierarchy.childLevels(nivel).find((n) => hierarchy.level(n)?.soloRaiz !== true) ?? null;
  const nombreHijos = nombreNivel(nivelHijo, 2, t("mapa.frontera.unidadesInferiores"));
  // Las expansiones que bajan desde un hijo (`nivel:codigo`) no son unidades del nivel
  // base. Se distinguen con `partirClaveProfunda`, no por llevar `:`: una región de Francia
  // (`id:566721`) lo lleva y ES una unidad base.
  const nBase = expandidas.filter((c) => partirClaveProfunda(c) === null).length;
  const resumen = [
    nBase > 0
      ? t("mapa.frontera.enDetalle", {
          n: nBase,
          unidades: nombreNivel(nivel, nBase, t("mapa.frontera.unidades")),
          hijos: nombreHijos,
        })
      : null,
    colapsadas.length > 0
      ? t("mapa.frontera.agrupadas", {
          count: colapsadas.length,
          unidades: nombreNivel(nivelPadre, colapsadas.length, t("mapa.frontera.unidades")),
        })
      : null,
  ].filter(Boolean);

  const onApply = (id: string) => {
    const f = fronteras.find((x) => x.id === id);
    if (!f) return;
    // Las claves guardadas vuelven a los códigos del mapa de esta vista ANTES del store (NIV-70).
    const aplicada = fronteraParaAplicar(f.payload, nivel, nivelPadre);
    setFrontera(aplicada.expandidas, aplicada.colapsadas);
    setAppliedId(id);
  };

  const onSave = async () => {
    const name = label.trim();
    if (!name) return;
    await create(name, fronteraParaGuardar({ expandidas, colapsadas }, nivel, nivelPadre));
    setNaming(false);
    setLabel("");
  };

  const onDeleteApplied = async () => {
    const f = appliedId ? fronteras.find((x) => x.id === appliedId) : null;
    if (!f) return;
    if (
      await confirm({
        title: t("mapa.frontera.borrarTitulo", { nombre: f.label }),
        message: t("mapa.frontera.borrarMensaje"),
        danger: true,
        confirmLabel: t("mapa.frontera.borrarConfirmar"),
      })
    ) {
      await remove(f.id);
      setAppliedId(null);
    }
  };

  return (
    <div className={`pointer-events-auto ${ANCLAJE.arribaIzquierda} ${ANCHO_LIBRE} z-20 flex items-center gap-1.5 rounded-lg border border-border-strong bg-surface-1/95 backdrop-blur px-2 py-1 shadow-lg text-xs text-fg-muted`}>
      <Layers className="h-3.5 w-3.5 text-accent" />
      <span className="font-medium text-fg">{t("mapa.frontera.nivelesMixtos")}</span>
      {activa && <span className="text-fg-subtle">· {resumen.join(" · ")}</span>}

      {/* Aplicar una vista guardada */}
      {fronteras.length > 0 && (
        <Select
          bare
          value={appliedId ?? ""}
          onChange={(e) => e.target.value && onApply(e.target.value)}
          className="ml-1 max-w-[10rem]"
          title={t("mapa.frontera.aplicarAyuda")}
        >
          <option value="">{t("mapa.frontera.vistasGuardadas")}</option>
          {fronteras.map((f) => (
            <option key={f.id} value={f.id}>
              {f.label}
            </option>
          ))}
        </Select>
      )}

      {/* Guardar la frontera actual (input de nombre en línea) */}
      {activa && !naming && (
        <button
          onClick={() => setNaming(true)}
          className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-fg-muted hover:text-fg hover:bg-surface-2 transition-colors"
        >
          <Save className="h-3 w-3" /> {t("mapa.frontera.guardar")}
        </button>
      )}
      {naming && (
        <span className="inline-flex items-center gap-1">
          <input
            autoFocus
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") onSave();
              if (e.key === "Escape") { setNaming(false); setLabel(""); }
            }}
            placeholder={t("mapa.frontera.nombrePlaceholder")}
            className="h-6 w-36 rounded-md border border-border bg-surface-2 px-2 text-xs text-fg focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
          />
          <button
            onClick={onSave}
            disabled={!label.trim() || saving}
            title={t("mapa.frontera.guardar")}
            className="inline-flex items-center rounded-md px-1 py-0.5 text-accent hover:bg-surface-2 disabled:opacity-40 transition-colors"
          >
            {saving ? <Spinner className="h-3 w-3" /> : <Check className="h-3.5 w-3.5" />}
          </button>
          <button
            onClick={() => { setNaming(false); setLabel(""); }}
            title={t("mapa.frontera.cancelar")}
            className="inline-flex items-center rounded-md px-1 py-0.5 text-fg-muted hover:bg-surface-2 transition-colors"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </span>
      )}

      {/* Borrar la vista aplicada */}
      {appliedId && !naming && (
        <button
          onClick={onDeleteApplied}
          title={t("mapa.frontera.borrarAplicada")}
          className="inline-flex items-center rounded-md px-1 py-0.5 text-fg-muted hover:text-danger hover:bg-surface-2 transition-colors"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      )}

      {/* Restablecer */}
      {activa && (
        <button
          onClick={() => { resetFrontera(); setAppliedId(null); }}
          title={t("mapa.frontera.restablecerAyuda")}
          className="inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-fg-muted hover:text-fg hover:bg-surface-2 transition-colors"
        >
          <X className="h-3 w-3" /> {t("mapa.frontera.restablecer")}
        </button>
      )}

      {dialog}
    </div>
  );
}
