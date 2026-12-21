"use client";

// Los tres gestos del mapa que hasta hace poco SOLO existían como atajo de teclado:
// Ctrl + clic derecho (añadir a grupo), Alt + clic (ver sus unidades inferiores) y
// Alt + Mayús + clic (agrupar con su nivel superior). Quien no lo supiera no tenía
// forma de descubrirlos: no había ni un botón ni un menú que los nombrara.
//
// La barra aparece cuando hay una ubicación seleccionada y opera sobre ELLA, con
// las mismas acciones que ejecuta el teclado (`useTerritoryInteraction`) — no hay
// una segunda implementación que pueda divergir. El atajo sigue funcionando: esto
// no lo sustituye, lo enseña (el atajo se nombra en cada botón).
//
// Desde el menú contextual, los TEXTOS y el «por qué no se puede» tampoco se
// escriben aquí: salen de `lib/core/menuUbicacion.ts`, el mismo sitio del que los
// saca el menú. Tenerlos dos veces era exactamente lo que este archivo prohíbe.

import { Boxes, Combine, Layers, ArrowRightLeft, Split } from "lucide-react";
import { ANCLAJE, ANCHO_LIBRE } from "@/components/map/anclajes";
import { useAppStore } from "@/lib/store";
import { MAX_GROUPS } from "@/lib/store/selectionSlice";
import { useTerritoryInteraction } from "@/lib/store/useTerritoryInteraction";
import { grupoContiene } from "@/lib/store/selectors";
import { useHierarchy } from "@/lib/query/useHierarchy";
import { useReasignacion } from "@/lib/query/useReasignacion";
import { useNuevaVirtual } from "@/lib/query/useNuevaVirtual";
import { codigoOficial, esVirtual, idDeVirtual } from "@/lib/core/ambito";
import { useFuentesFronteras } from "@/lib/query/useFuentesFronteras";
import {
  accionesMenuUbicacion,
  collapseDeAccion,
  nivelDeFeature,
  padresDeclaradosDeFeature,
} from "@/lib/core/menuUbicacion";
import type { AccionMenu, AccionMenuId } from "@/lib/core/menuUbicacion";
import { Tooltip } from "@/components/ui/Tooltip";
import { Button } from "@/components/ui/Button";
import type { ClaveI18n } from "@/lib/i18n";
import { useLocale, useT } from "@/lib/i18n/navegacion";

const ICONO: Record<AccionMenuId, React.ComponentType<{ className?: string }>> = {
  inferiores: Layers,
  superior: Combine,
  grupo: Boxes,
  reasignar: ArrowRightLeft,
  independizar: Split,
};

const ATAJO: Record<AccionMenuId, ClaveI18n | null> = {
  inferiores: "mapa.atajos.inferiores",
  superior: "mapa.atajos.superior",
  grupo: "mapa.atajos.grupo",
  // Tampoco atajo: un diálogo con destino y año, no un gesto al vuelo.
  reasignar: null,
  // Tampoco: pide el nombre de la unidad nueva en un diálogo.
  independizar: null,
};

export default function AccionesUbicacion() {
  const t = useT();
  const locale = useLocale();
  const selectedCodigo = useAppStore((s) => s.selectedCodigo);
  const nivel = useAppStore((s) => s.nivel);
  const expandidas = useAppStore((s) => s.expandidas);
  const toggleInActiveGroup = useAppStore((s) => s.toggleInActiveGroup);
  const selectionGroups = useAppStore((s) => s.selectionGroups);
  const activeGroupId = useAppStore((s) => s.activeGroupId);
  const { gestoDetalle, gestoDetallePosible } = useTerritoryInteraction();
  const { hierarchy } = useHierarchy();
  // Si la cartografía activa no publica divisiones internas, desglosar un país no
  // enseñaría nada: la entrada sale apagada con el motivo, no en silencio.
  const { hayDivisiones, profundidadDivisiones } = useFuentesFronteras();
  const { abrir: abrirReasignacion, abrirMoverVirtual, dialog: dialogReasignacion } = useReasignacion();
  const { crear: crearVirtual, dialog: dialogVirtual } = useNuevaVirtual();
  const reasignaciones = useAppStore((s) => s.reasignaciones);
  const drillPath = useAppStore((s) => s.drillPath);

  if (!selectedCodigo) return null;

  const grupo = selectionGroups.find((g) => g.id === activeGroupId) ?? null;
  // La barra no sabe qué feature se pulsó (opera sobre la selección), así que no
  // puede pasar `props`: la selección de una unidad base es el caso que cubre.
  const acciones = accionesMenuUbicacion({
    codigo: selectedCodigo,
    props: null,
    nivel,
    hierarchy,
    gestoDetallePosible,
    expandidas,
    enGrupoActivo: grupoContiene(grupo, selectedCodigo, nivel),
    topeGruposAlcanzado: grupo == null && selectionGroups.length >= MAX_GROUPS,
    hayDivisiones,
    profundidadDivisiones,
    tieneReasignacion: (m) => reasignaciones.some((r) => r.hijo.nivel === m.nivel && r.hijo.codigo === m.codigo),
    drillPath,
  }, locale);

  // `switch` exhaustivo, no `if/else`: mientras esto fue
  // `if (id === "grupo") … else gestoDetalle(…)`, cualquier acción nueva caía en el
  // `else` y desplegaba la ubicación en vez de hacer lo suyo, sin error ni test en rojo.
  const ejecutar = (id: AccionMenuId) => {
    switch (id) {
      case "grupo":
        return toggleInActiveGroup(selectedCodigo);
      case "reasignar": {
        // Una unidad virtual no tiene reasignación propia: se mueve reescribiendo su padre.
        const oficial = codigoOficial(selectedCodigo);
        if (esVirtual(oficial)) {
          const id = idDeVirtual(oficial);
          return id === null ? undefined : abrirMoverVirtual(id);
        }
        const n = nivelDeFeature(selectedCodigo, null, nivel, hierarchy);
        if (n == null) return;
        return abrirReasignacion(selectedCodigo, null, n);
      }
      case "independizar": {
        const n = nivelDeFeature(selectedCodigo, null, nivel, hierarchy);
        if (n == null) return;
        // Sin props (la barra opera sobre la selección), el camino del drill es lo único que
        // dice de quién cuelga una división profunda.
        return void crearVirtual([{ nivel: n, codigo: codigoOficial(selectedCodigo) }], {
          padresDeclarados: padresDeclaradosDeFeature(selectedCodigo, n, null, hierarchy, drillPath),
        });
      }
      case "inferiores":
      case "superior":
        return gestoDetalle(selectedCodigo, { collapse: collapseDeAccion(id) });
    }
  };

  return (
    <div
      // `hidden md:flex`: agrupar, desglosar y fundir son edición, y el móvil es
      // modo consulta. Además esta barra mide bastante más que una pantalla
      // estrecha, así que ocultarla también le devuelve el ancho al lienzo.
      className={`pointer-events-auto ${ANCLAJE.abajoIzquierda3} ${ANCHO_LIBRE} z-30 hidden md:flex items-center gap-1 rounded-lg border border-border-strong bg-surface-1/95 backdrop-blur px-1.5 py-1 shadow-lg text-xs`}
    >
      <span className="pl-1 pr-0.5 text-fg-subtle">{t("mapa.accionesUbicacion.conSeleccion")}</span>
      {acciones.map((a) => (
        <Accion key={a.id} accion={a} onClick={() => ejecutar(a.id)} />
      ))}
      {dialogReasignacion}
      {dialogVirtual}
    </div>
  );
}

function Accion({ accion, onClick }: { accion: AccionMenu; onClick: () => void }) {
  const t = useT();
  const Icono = ICONO[accion.id];
  const claveAtajo = ATAJO[accion.id];
  const atajo = claveAtajo ? t(claveAtajo) : "";
  // Apagada con motivo: `Button` la deja enfocable y enseña el motivo en su propio
  // tooltip (y al lector de pantalla). El tooltip de fuera, con el atajo, solo cuando se
  // puede usar; sin contenido no hace nada, así el árbol no cambia y no se pierde el foco.
  const motivo = accion.deshabilitada ? accion.motivo : undefined;
  return (
    <Tooltip content={motivo ? null : `${accion.etiqueta} · ${atajo}`}>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={onClick}
        disabled={accion.deshabilitada}
        motivoDeshabilitado={motivo}
      >
        <Icono className="h-3.5 w-3.5" />
        {accion.etiqueta}
      </Button>
    </Tooltip>
  );
}
