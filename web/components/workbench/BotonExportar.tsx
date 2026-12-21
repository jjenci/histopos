"use client";

// Sacar la vista de la pestaña en los tres formatos que pide la fase: PNG (lo que
// se ve), CSV (los números detrás) y GeoJSON (para llevárselo a un SIG). Un solo
// menú, junto a «Compartir», porque son la misma intención: que esto salga de aquí.

import { useId, useMemo, useState } from "react";
import { Download, FileSpreadsheet, Image as Imagen, Map as MapaIcono } from "lucide-react";
import { useAppStore } from "@/lib/store";
import { useTerritoryData } from "@/lib/query/useTerritoryData";
import { useDatoActivo } from "@/lib/query/useDatoActivo";
import { useCrossEleccionData } from "@/lib/query/useCrossEleccionData";
import { eleccionesDeMetricas } from "@/lib/query/evaluateQuery";
import { pintaPorLente } from "@/lib/core/datoActivo";
import { useCreditos } from "@/lib/query/useCreditos";
import { fuentesCitadasDe } from "@/lib/export/licenciaVista";
import { useFuentesNombradas } from "@/lib/query/useFuentesNombradas";
import { claveEfectiva } from "@/lib/core/claveIndicador";
import { nombreMetrica } from "@/lib/core/nombreMetrica";
import { rotuloValor } from "@/lib/core/metrics";
import { useIndicadores } from "@/lib/query/useIndicadores";
import { useHierarchy } from "@/lib/query/useHierarchy";
import { agregadosDeGrupos, useFilasDeFuera } from "@/lib/query/territorio/miembrosDeFuera";
import { useRepartoGrupo } from "@/lib/store/useRepartoGrupo";
import type { Fila } from "@/lib/core/fila";
import {
  exportarCsvVista,
  exportarGeoJsonVista,
  exportarPngMapa,
  unirCreditos,
  type VistaExportable,
} from "@/lib/export/vista";
import { useComparacionResuelta } from "@/lib/map/comparacionActiva";
import { Popover } from "@/components/ui/Popover";
import { IconButton } from "@/components/ui/IconButton";
import { cn } from "@/components/ui/cn";
import { propsDeshabilitado } from "@/components/ui/deshabilitadoConMotivo";
import { useLocale, useT } from "@/lib/i18n/navegacion";
import { eleccionDeB } from "@/lib/dominios/electoral/comparacion";

/** Una fila del menú. Fuera del componente: definirla dentro creaba un componente
 *  nuevo en cada render y React remontaba el subárbol.
 *
 *  Apagada, dice POR QUÉ (D6): el motivo se escribe en la fila, en lugar del detalle
 *  (en una lista el motivo va en línea, no en un tooltip), y la fila sigue enfocable
 *  con `aria-disabled`. El nombre accesible es el título; el detalle o el motivo, la
 *  descripción. */
function Opcion({
  icono,
  titulo,
  detalle,
  onClick,
  motivoDeshabilitado,
}: {
  icono: React.ReactNode;
  titulo: string;
  detalle: string;
  onClick: () => void;
  motivoDeshabilitado?: string;
}) {
  const id = useId();
  const motivo = motivoDeshabilitado || undefined;
  return (
    <button
      type="button"
      aria-labelledby={`${id}-titulo`}
      aria-describedby={`${id}-detalle`}
      className={cn(
        "flex w-full items-start gap-2 rounded-md px-2 py-1.5 text-left",
        motivo ? "cursor-not-allowed" : "hover:bg-surface-1",
      )}
      {...propsDeshabilitado(motivo, `${id}-detalle`, { onClick })}
    >
      <span className={cn("mt-0.5 shrink-0", motivo ? "text-fg-subtle" : "text-fg-muted")}>{icono}</span>
      <span className="min-w-0">
        <span id={`${id}-titulo`} className={cn("block", motivo ? "text-fg-subtle" : "text-fg")}>
          {titulo}
        </span>
        <span id={`${id}-detalle`} className={cn("block text-2xs", motivo ? "text-fg-subtle" : "text-fg-muted")}>
          {motivo ?? detalle}
        </span>
      </span>
    </button>
  );
}

/**
 * Lo que enseña el popover. Se exporta para el ⋯ de la cabecera, que en móvil lo abre bajo
 * él porque este botón no cabe en la fila (§8).
 */
export function ContenidoExportar({ cerrar }: { cerrar: () => void }) {
  const t = useT();
  const locale = useLocale();
  const nivel = useAppStore((s) => s.nivel);
  const { items, geom } = useTerritoryData();
  // `enriquecer` es imprescindible, no un extra: los items de `useTerritoryData`
  // traen lo electoral, y el valor del indicador se les añade aquí. Es el mismo
  // paso que da `MapCanvas` antes de colorear, así que exportar sin él producía un
  // fichero con todas las celdas vacías —y sin avisar—.
  const { metrica: coropleta, enriquecer, enriquecerFuera } = useDatoActivo();
  // Lo que el mapa enseña en cada ubicación: la coropleta o, si lo pinta una lente, el valor de
  // su medida (el ganador, con el resultado electoral). Sin dato, nada.
  const datoMetrica = useAppStore((s) => s.dato.metrica);
  const metrica = coropleta ?? (pintaPorLente(datoMetrica) ? datoMetrica : null);
  // Una medida que lee otra elección (`ganador_en`, un Δ) necesita sus filas: las mismas que
  // pide el mapa (la caché las comparte), o se exportaría vacía.
  const referenciadas = useMemo(() => eleccionesDeMetricas(metrica ? [metrica] : []), [metrica]);
  const { ctx } = useCrossEleccionData(referenciadas);
  const { indicadores } = useIndicadores();
  const creditos = useCreditos();
  const { lineas, fronteras } = creditos;
  // La comparación, ya resuelta por el lienzo. Sus créditos se acreditan aparte: otra
  // elección u otro periodo pueden venir de otra fuente.
  const comparacion = useAppStore((s) => s.comparacion);
  const resuelta = useComparacionResuelta();
  const b = comparacion?.b;
  // Otra elección (el periodo del dominio electoral; fase 5, P8c1) se acredita como elección.
  const otra = eleccionDeB(b);
  const { lineas: lineasB } = useCreditos(
    otra
      ? { eleccionId: otra.eleccionId }
      : b && "periodo" in b
        ? { periodo: b.periodo }
        : b && "fuente" in b
          ? { fuente: b.fuente }
          : undefined,
  );
  const [fallo, setFallo] = useState<string | null>(null);

  const itemsConDato = useMemo(() => enriquecer(items), [items, enriquecer]);
  // Varias fuentes: el fichero dice de cuál sale cada valor (columna `fuente`).
  const fuentesNombradas = useFuentesNombradas();
  const fuentesExport = useMemo(
    () =>
      fuentesNombradas.length > 1 && metrica?.kind === "indicador"
        ? {
            clave: claveEfectiva(metrica.codigo, metrica.dimensiones),
            nombres: Object.fromEntries(fuentesNombradas.map((f) => [f.id, f.nombre])),
          }
        : null,
    [fuentesNombradas, metrica],
  );

  // El código para mostrar de una unidad por su clave (el `padre` de una feature en el GeoJSON).
  const { hierarchy } = useHierarchy();
  // Una fila por grupo visible (fase 4, D6b), con el valor que pinta el mapa: el agregado de sus
  // miembros, los de otro nivel con su dato (`useFilasDeFuera`), como en `MapCanvas`.
  const selectionGroups = useAppStore((s) => s.selectionGroups);
  const gruposVisibles = useAppStore((s) => s.gruposVisibles);
  const reparto = useRepartoGrupo();
  const filasFuera = useFilasDeFuera();
  const filasGrupos = useMemo<Fila[]>(
    () =>
      gruposVisibles
        ? agregadosDeGrupos(itemsConDato, enriquecerFuera(filasFuera), selectionGroups, { reparto, fallback: { hierarchy, nivel } })
        : [],
    [gruposVisibles, selectionGroups, filasFuera, itemsConDato, enriquecerFuera, reparto, hierarchy, nivel],
  );
  const vista: VistaExportable = {
    codigoMostrarDe: hierarchy.codigoDeClave,
    items: itemsConDato,
    grupos: filasGrupos,
    metrica,
    ctx,
    // La cabecera del fichero nombra el dato con su expresión («PIB per cápita»); una medida de
    // lente, lo que vale en cada ubicación según su descriptor (el resultado electoral, su
    // ganador); sin dato, que no lo hay.
    etiquetaValor: coropleta
      ? nombreMetrica(coropleta, indicadores, locale)
      : metrica
        ? rotuloValor(metrica, locale)
        : t("workbench.exportarVista.columnaSinDato"),
    nivel,
    creditos: resuelta ? unirCreditos(lineas, lineasB) : lineas,
    fronteras,
    // La cabecera de licencia del fichero: cada fuente con su licencia literal y su enlace.
    licencia: { fuentes: fuentesCitadasDe(creditos, { locale }) },
    sitio: typeof window !== "undefined" ? window.location.origin : null,
    geom: geom as VistaExportable["geom"],
    fuentes: fuentesExport,
    comparacion: resuelta
      ? {
          eje: resuelta.eje,
          itemsB: resuelta.itemsB,
          etiquetaA: resuelta.nombreA,
          etiquetaB: resuelta.nombreB,
          tipo: resuelta.tipo,
          rotulo: resuelta.rotulo,
        }
      : null,
  };

  const sinDatos = itemsConDato.length === 0;

  const png = async () => {
    setFallo(null);
    const ok = await exportarPngMapa(vista);
    if (!ok) setFallo(t("workbench.exportarVista.falloImagen"));
    else cerrar();
  };

  return (
    // El ancho es el de la caja del `Popover`: pedir 19rem dentro de una de 20rem con su
    // relleno desbordaba ~10 px y sacaba una barra horizontal (lo mismo que Compartir).
    <div className="text-xs">
      <div className="flex items-center gap-1.5 px-2 pt-1 pb-2 text-fg">
        <Download className="h-3.5 w-3.5 text-fg-muted" aria-hidden />
        <span className="font-medium">{t("exportar.boton")}</span>
      </div>

      <Opcion
        icono={<Imagen className="h-3.5 w-3.5" />}
        titulo={t("workbench.exportarVista.png")}
        detalle={t(resuelta ? "workbench.exportarVista.pngDetalleComparacion" : "workbench.exportarVista.pngDetalle")}
        onClick={() => void png()}
      />
      <Opcion
        icono={<FileSpreadsheet className="h-3.5 w-3.5" />}
        titulo={t("workbench.exportarVista.csv")}
        detalle={
          resuelta
            ? resuelta.eje === "ubicacion"
              ? t("workbench.exportarVista.csvUbicacion", { count: itemsConDato.length + resuelta.itemsB.length })
              : t("workbench.exportarVista.csvComparacion", {
                  count: itemsConDato.length,
                  a: resuelta.nombreA,
                  b: resuelta.nombreB,
                })
            : t("workbench.exportarVista.csvDetalle", { count: itemsConDato.length })
        }
        onClick={() => { exportarCsvVista(vista); cerrar(); }}
        motivoDeshabilitado={sinDatos ? t("exportar.motivo.sinDatos") : undefined}
      />
      <Opcion
        icono={<MapaIcono className="h-3.5 w-3.5" />}
        titulo={t("workbench.exportarVista.geojson")}
        detalle={t("workbench.exportarVista.geojsonDetalle")}
        onClick={() => { exportarGeoJsonVista(vista); cerrar(); }}
        motivoDeshabilitado={
          sinDatos ? t("exportar.motivo.sinDatos") : !geom ? t("exportar.motivo.sinGeometria") : undefined
        }
      />

      {fallo && <p className="px-2 pb-1 pt-2 text-danger">{fallo}</p>}
    </div>
  );
}

export default function BotonExportar() {
  const t = useT();
  return (
    <Popover content={(cerrar) => <ContenidoExportar cerrar={cerrar} />}>
      {/* `tooltip={false}` venía de cuando el `cloneElement` de `Tooltip` pisaba la
          ref del `Popover`; hoy la fusiona (`Button.test.tsx`), así que es opcional.
          El nombre accesible lo da `aria-label`. */}
      <IconButton
        size="sm"
        tooltip={false}
        label={t("exportar.boton")}
        icon={<Download className="h-4 w-4" />}
      />
    </Popover>
  );
}
