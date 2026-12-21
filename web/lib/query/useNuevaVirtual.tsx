"use client";

/**
 * Crear una unidad VIRTUAL del escenario a partir de ubicaciones: «Independizar» (clic
 * derecho sobre una ubicación de cualquier nivel: León pasa a ser su propia comunidad,
 * Treviño su propia provincia…) y «+ Nueva … a partir de la selección» (la tarjeta de
 * Reasignar, en Grupos › Unidades del escenario: León, Zamora y Salamanca forman una
 * comunidad nueva). Son la misma operación con uno o con N hijos, así que comparten hook,
 * textos y diálogo: escribirlos dos veces sería dos sitios en que la misma acción puede
 * contarse distinto.
 *
 * Qué nivel tiene la virtual y de quién cuelga lo decide el núcleo (`planNuevaVirtual`:
 * el nivel de la virtual es el de arriba del de los hijos, y su padre el abuelo, o ninguno
 * si ese nivel es la cima); la escritura, el slice
 * (`crearVirtualConHijos`, una sola escritura para la virtual y sus N reasignaciones).
 * Aquí solo se pide el nombre, se traduce el motivo de un «no» a una frase y, al crear,
 * se enseña el resultado (como `fusionar`: seleccionar la unidad nueva y abrir el
 * Inspector), para que nadie se quede preguntándose si ha pasado algo.
 *
 * El diálogo es `useConfirm` con dos campos dentro, no un componente nuevo: es la misma
 * carcasa que el resto de confirmaciones del escenario y no pide dependencias.
 */

import { useCallback, useState } from "react";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { useAppStore } from "@/lib/store";
import { MAX_REASIGNACIONES, MAX_VIRTUALES } from "@/lib/store/reasignacionSlice";
import { etiquetaPorDefecto } from "@/lib/store/fusionSlice";
import { useTerritoryInteraction } from "@/lib/store/useTerritoryInteraction";
import { useHierarchy } from "@/lib/query/useHierarchy";
import { useNombreDeMiembro } from "@/lib/query/useReasignacion";
import { codigoOficial, virtualCode } from "@/lib/core/ambito";
import { enMinuscula } from "@/lib/core/unidadDeNivel";
import {
  planNuevaVirtual,
  type MotivoNuevaVirtual,
  type PlanNuevaVirtual,
} from "@/lib/core/reasignacion";
import type { Miembro } from "@/lib/types";
import { t as tBase, type ClaveI18n, type Locale } from "@/lib/i18n";
import { useLocale, useT, type TFn } from "@/lib/i18n/navegacion";

const MOTIVOS: Record<MotivoNuevaVirtual, ClaveI18n> = {
  sin_hijos: "datos.nuevaVirtual.motivo.sinHijos",
  niveles: "datos.nuevaVirtual.motivo.niveles",
  sin_nivel_superior: "datos.nuevaVirtual.motivo.sinNivelSuperior",
  reasignada: "datos.nuevaVirtual.motivo.reasignada",
  sin_padre: "datos.nuevaVirtual.motivo.sinPadre",
  padres_distintos: "datos.nuevaVirtual.motivo.padresDistintos",
  tope_virtuales: "datos.nuevaVirtual.motivo.topeVirtuales",
  tope_reasignaciones: "datos.reasignacion.maximoReasignaciones",
};

/** La frase de cada motivo por el que `planNuevaVirtual` no deja crear la unidad. */
export function textoMotivoNuevaVirtual(motivo: MotivoNuevaVirtual, locale: Locale = "es"): string {
  return tBase(MOTIVOS[motivo], { max: motivo === "tope_virtuales" ? MAX_VIRTUALES : MAX_REASIGNACIONES }, locale);
}

/** @deprecated usa textoMotivoNuevaVirtual(motivo, locale) */
export const TEXTO_MOTIVO_NUEVA_VIRTUAL = Object.fromEntries(
  (Object.keys(MOTIVOS) as MotivoNuevaVirtual[]).map((m) => [m, textoMotivoNuevaVirtual(m)]),
) as Record<MotivoNuevaVirtual, string>;

/** «León», «León y Zamora», «León, Zamora y Salamanca». */
function enumerar(nombres: string[], t: TFn): string {
  if (nombres.length <= 1) return nombres[0] ?? "";
  if (nombres.length === 2) return t("datos.nuevaVirtual.enumeracionDos", { a: nombres[0], b: nombres[1] });
  return t("datos.nuevaVirtual.enumeracionVarios", {
    lista: nombres.slice(0, -1).join(", "),
    ultimo: nombres[nombres.length - 1],
  });
}

/** Lo que el llamante sabe de las ubicaciones y la jerarquía no: de quién cuelga cada una
 *  (`nivel:código` → su padre). Lo trae la feature pulsada para los niveles sin arista
 *  cargada (divisiones del mundo, municipios, secciones). */
export interface OpcionesNuevaVirtual {
  padresDeclarados?: ReadonlyMap<string, Miembro>;
}

interface Valores {
  nombre: string;
  desdeAhora: boolean;
}

/**
 * Los campos del diálogo. Llevan su propio estado (el mensaje de `useConfirm` se crea al
 * abrir y no se vuelve a renderizar desde fuera) y avisan de cada cambio con `onCambio`:
 * quien abrió el diálogo lo apunta y lo lee al confirmar, cuando el campo ya está
 * desmontado.
 */
function CamposNuevaVirtual({
  ayuda,
  etiquetaNombre,
  inicial,
  anio,
  onCambio,
}: {
  ayuda: string;
  etiquetaNombre: string;
  inicial: Valores;
  anio: number | null;
  onCambio: (v: Valores) => void;
}) {
  const t = useT();
  const [nombre, setNombre] = useState(inicial.nombre);
  const [desdeAhora, setDesdeAhora] = useState(inicial.desdeAhora);
  return (
    <div className="flex flex-col gap-3">
      <p>{ayuda}</p>
      <label className="flex flex-col gap-1">
        <span className="text-2xs text-fg-subtle">{etiquetaNombre}</span>
        <input
          type="text"
          value={nombre}
          onChange={(e) => {
            setNombre(e.target.value);
            onCambio({ nombre: e.target.value, desdeAhora });
          }}
          aria-label={etiquetaNombre}
          className="h-7 w-full rounded-md border border-border bg-surface-2 px-2 text-xs text-fg placeholder:text-fg-subtle hover:border-border-strong focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
        />
      </label>
      {anio !== null && (
        <label className="flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            className="h-3.5 w-3.5"
            checked={desdeAhora}
            onChange={(e) => {
              setDesdeAhora(e.target.checked);
              onCambio({ nombre, desdeAhora: e.target.checked });
            }}
          />
          {t("datos.reasignacion.soloDesdeAnio", { anio })}
        </label>
      )}
    </div>
  );
}

export function useNuevaVirtual() {
  const t = useT();
  const locale = useLocale();
  const { confirm, dialog } = useConfirm();
  const { hierarchy } = useHierarchy();
  const reasignaciones = useAppStore((s) => s.reasignaciones);
  const virtuales = useAppStore((s) => s.virtuales);
  const anioVigente = useAppStore((s) => s.anioVigente);
  const nivelVista = useAppStore((s) => s.nivel);
  const crearVirtualConHijos = useAppStore((s) => s.crearVirtualConHijos);
  const setWbPanelTab = useAppStore((s) => s.setWbPanelTab);
  const { selectMiembro } = useTerritoryInteraction();
  const nombreDe = useNombreDeMiembro();

  /** Qué virtual saldría de estos hijos, o por qué no puede salir (sin abrir nada). */
  const planDe = useCallback(
    (hijos: readonly Miembro[], opciones: OpcionesNuevaVirtual = {}): PlanNuevaVirtual =>
      planNuevaVirtual(
        hijos.map((h) => ({ nivel: h.nivel, codigo: codigoOficial(h.codigo) })),
        { hierarchy, reasignaciones, virtuales, padresDeclarados: opciones.padresDeclarados },
      ),
    [hierarchy, reasignaciones, virtuales],
  );

  /**
   * Pide el nombre y crea la virtual con `hijos`. Devuelve su id, o null si no se pudo o
   * se canceló. Con un solo hijo es «Independizar» y lo dice así.
   */
  const crear = useCallback(
    async (hijosEntrada: readonly Miembro[], opciones: OpcionesNuevaVirtual = {}): Promise<string | null> => {
      const hijos = hijosEntrada.map((h) => ({ nivel: h.nivel, codigo: codigoOficial(h.codigo) }));
      const plan = planDe(hijos, opciones);
      const nombres = hijos.map(nombreDe);
      const uno = hijos.length === 1;
      if (!plan.ok) {
        // El menú y la tarjeta ya apagan casi todo con su motivo; lo que llega aquí (un
        // tope alcanzado entre medias) se dice igual, no se traga.
        await confirm({
          title: uno ? t("datos.nuevaVirtual.noSePuedeIndependizar", { nombre: nombres[0] }) : t("datos.nuevaVirtual.noSePuedeCrear"),
          message: textoMotivoNuevaVirtual(plan.motivo, locale),
          confirmLabel: t("datos.nuevaVirtual.entendido"),
        });
        return null;
      }

      // Los nombres de los dos niveles salen del catálogo: la nueva unidad es del nivel de
      // arriba del de los hijos (una provincia en la que se independiza un municipio, un
      // país si lo que se independiza es una comunidad…).
      const etiquetaDe = (nivel: string, porDefecto: string) =>
        enMinuscula(hierarchy.level(nivel)?.labelSing ?? porDefecto);
      const etiquetaNivel = etiquetaDe(plan.nivel, t("datos.nuevaVirtual.unidad"));
      const etiquetaHijo = etiquetaDe(hijos[0].nivel, t("datos.nuevaVirtual.ubicacion"));
      // El padre actual: el que la jerarquía conoce o, si no, el que trae la feature.
      const padreActual = uno
        ? (hierarchy.parentOf(hijos[0].codigo, hijos[0].nivel) ??
          opciones.padresDeclarados?.get(`${hijos[0].nivel}:${hijos[0].codigo}`)?.codigo ??
          null)
        : null;
      const origen = padreActual ? nombreDe({ nivel: plan.nivel, codigo: padreActual }) : null;
      // Sin adjetivos que concuerden con el nivel («propia», «nueva»): el género no viaja en
      // `geo.nivel`. El nivel va entre paréntesis tras «unidad superior», que es fija.
      const ayuda = !uno
        ? t("datos.nuevaVirtual.ayudaVarios", { nivel: etiquetaNivel, nombres: enumerar(nombres, t) })
        : origen
          ? t("datos.nuevaVirtual.ayudaUnoConOrigen", { nivel: etiquetaNivel, nombre: nombres[0], hijo: etiquetaHijo, origen })
          : t("datos.nuevaVirtual.ayudaUno", { nivel: etiquetaNivel, nombre: nombres[0], hijo: etiquetaHijo });
      const porDefecto = uno ? nombres[0] : etiquetaPorDefecto(nombres);
      let valores: Valores = { nombre: porDefecto, desdeAhora: false };

      const ok = await confirm({
        title: uno
          ? t("datos.nuevaVirtual.tituloIndependizar", { nombre: nombres[0] })
          : t("datos.nuevaVirtual.tituloCrear", { nivel: etiquetaNivel, n: hijos.length }),
        message: (
          <CamposNuevaVirtual
            ayuda={ayuda}
            etiquetaNombre={t("datos.nuevaVirtual.nombre")}
            inicial={valores}
            anio={anioVigente}
            onCambio={(v) => {
              valores = v;
            }}
          />
        ),
        confirmLabel: uno ? t("datos.nuevaVirtual.independizar") : t("datos.nuevaVirtual.crear"),
      });
      if (!ok) return null;

      const id = crearVirtualConHijos({
        nivel: plan.nivel,
        label: valores.nombre.trim() || porDefecto,
        padre: plan.padre,
        hijos,
        desde: valores.desdeAhora && anioVigente !== null ? anioVigente : null,
      });
      if (id === null) {
        // El plan dijo que sí y el slice dice que no: lo que el plan no ve es un solape con
        // una reasignación (o un tope alcanzado entre medias). Callarlo dejaría al usuario
        // sin saber si ha pasado algo.
        await confirm({
          title: uno ? t("datos.nuevaVirtual.noSePudoIndependizar", { nombre: nombres[0] }) : t("datos.nuevaVirtual.noSePudoCrear"),
          message: t("secciones.unidades.reasignacionPrevia"),
          confirmLabel: t("datos.nuevaVirtual.entendido"),
        });
        return null;
      }
      // Se enseña lo creado: la unidad nueva si esta vista la dibuja (comunidades) y, si
      // no, la ubicación que se ha movido, que es lo que sí está en pantalla.
      selectMiembro(nivelVista === plan.nivel ? { nivel: plan.nivel, codigo: virtualCode(id) } : hijos[0]);
      setWbPanelTab("inspector");
      return id;
    },
    [
      planDe, nombreDe, confirm, hierarchy, anioVigente, crearVirtualConHijos, selectMiembro,
      nivelVista, setWbPanelTab, t, locale,
    ],
  );

  return { crear, planDe, dialog };
}
