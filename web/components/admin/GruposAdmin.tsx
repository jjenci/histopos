"use client";

// ─────────────────────────────────────────────────────────────────────────────
// Gestión de Grupos de ubicaciones (agrupación permanente). Reutiliza el API ya
// existente /api/saved-views (kind='group', payload {color, codigos}). Permite
// renombrar, recolorear y borrar; la edición de los territorios del grupo se hace
// en el cockpit (selección en el mapa), no aquí: por eso «Nuevo» sale deshabilitado
// y dice dónde se crean.
// ─────────────────────────────────────────────────────────────────────────────

import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { Miembro, SavedView } from "@/lib/types";
import { readAmbitoPayload } from "@/lib/core/ambito";
import { useT } from "@/lib/i18n/navegacion";
import { enviar, leerJSON } from "./api";
import { MuestraColor, PlantillaCrud, type Borrador, type CampoCrud, type ColumnaCrud } from "./PlantillaCrud";

const KEY = ["admin", "grupos"];
const HEX = /^#[0-9a-fA-F]{6}$/;
/** El color que enseña el selector si el grupo no tiene uno #rrggbb guardado. */
const COLOR_POR_DEFECTO = "#3b82f6";

// El payload real lo define `core/ambito` (`AmbitoPayload`). Aquí sólo se editan la
// etiqueta y el color; todo lo demás se conserva tal cual, y la forma de los miembros
// se normaliza con el MISMO shim que usa la app para que este editor no pueda dejar
// `codigos` y `miembros` diciendo cosas distintas.
type GroupPayload = { color?: string; codigos?: string[]; miembros?: Miembro[] };

type Clave = "label" | "color";

const payloadDe = (g: SavedView) => (g.payload ?? {}) as GroupPayload;
const colorDe = (g: SavedView) => {
  const c = payloadDe(g).color;
  return c && HEX.test(c) ? c : COLOR_POR_DEFECTO;
};
const nTerritorios = (g: SavedView) => readAmbitoPayload(g.payload)?.miembros?.length ?? 0;

export default function GruposAdmin({ id }: { id?: string }) {
  const t = useT();
  const qc = useQueryClient();
  const { data: grupos, error, refetch } = useQuery({
    queryKey: KEY,
    queryFn: () => leerJSON<SavedView[]>("/api/saved-views?kind=group"),
  });

  const columnas: ColumnaCrud<SavedView>[] = [
    { clave: "nombre", etiqueta: t("admin.grupos.nombre"), valor: (g) => g.label },
    {
      clave: "color",
      etiqueta: t("admin.grupos.color"),
      valor: colorDe,
      celda: (g) => <MuestraColor color={colorDe(g)} />,
    },
    { clave: "territorios", etiqueta: t("admin.grupos.territorios"), valor: nTerritorios, numerica: true },
  ];

  const campos: CampoCrud<Clave>[] = [
    { clave: "label", etiqueta: t("admin.grupos.nombre"), obligatorio: true, maximo: 200 },
    { clave: "color", etiqueta: t("admin.grupos.color"), tipo: "color" },
  ];

  const borradorDe = (g: SavedView | null): Borrador<Clave> => ({
    label: g?.label ?? "",
    color: g ? colorDe(g) : COLOR_POR_DEFECTO,
  });

  return (
    <PlantillaCrud<SavedView, Clave>
      entidad="grupos"
      textos={{
        titulo: t("cabecera.admin.grupos"),
        nuevo: t("admin.grupos.nuevo"),
        buscar: t("admin.grupos.buscar"),
        vacio: t("admin.grupos.vacio"),
        borrarTitulo: (nombre) => t("admin.grupos.borrarTitulo", { nombre }),
      }}
      filas={grupos}
      errorCarga={error}
      recargar={() => void refetch()}
      refrescar={() => qc.invalidateQueries({ queryKey: KEY })}
      idDe={(g) => g.id}
      textoBusqueda={(g) => g.label}
      columnas={columnas}
      ordenPorDefecto="nombre"
      idSeleccionado={id}
      campos={campos}
      borradorDe={borradorDe}
      nombreDe={(b) => b.label}
      motivoNoCrear={t("admin.grupos.motivoNuevo")}
      nota={t("admin.grupos.nota")}
      guardar={async (b, g) => {
        // Sin alta desde aquí: «Nuevo» está deshabilitado.
        if (!g) throw new Error(t("admin.grupos.motivoNuevo"));
        const normalizado = readAmbitoPayload(g.payload);
        await enviar(`/api/saved-views/${g.id}`, "PATCH", {
          label: b.label,
          payload: {
            ...payloadDe(g),
            color: b.color,
            codigos: normalizado?.codigos ?? [],
            miembros: normalizado?.miembros ?? [],
          },
        });
        return g.id;
      }}
      borrar={(g) => enviar(`/api/saved-views/${g.id}`, "DELETE").then(() => undefined)}
      impacto={(g) => {
        const n = nTerritorios(g);
        return {
          resumen: t("admin.grupos.nTerritorios", { count: n }),
          aviso: t("admin.grupos.avisoBorrar", { count: n }),
        };
      }}
    />
  );
}
