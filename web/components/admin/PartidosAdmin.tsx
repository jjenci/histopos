"use client";

// ─────────────────────────────────────────────────────────────────────────────
// CRUD de Partidos (dato persistente) sobre /api/admin/partidos, con la plantilla de
// Administración (`PlantillaCrud`, §6.11). El historial de nombre/color y la auditoría
// los hace la BD; borrar es un borrado lógico (`deleted_at`).
// ─────────────────────────────────────────────────────────────────────────────

import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { PartidoAdmin } from "@/lib/types";
import { useLocale, useT } from "@/lib/i18n/navegacion";
import { enviar, leerJSON } from "./api";
import { MuestraColor, PlantillaCrud, enumerar, type Borrador, type CampoCrud, type ColumnaCrud } from "./PlantillaCrud";

const KEY = ["admin", "partidos"];
const HEX = /^#[0-9a-fA-F]{6}$/;
/** El color de un partido nuevo (y el que enseña el selector si el guardado no es #rrggbb). */
const COLOR_POR_DEFECTO = "#888888";

type Clave = "sigla" | "nombre" | "color_hex" | "canonico_id";

export default function PartidosAdmin({ id }: { id?: string }) {
  const t = useT();
  const locale = useLocale();
  const qc = useQueryClient();
  const { data: partidos, error, refetch } = useQuery({
    queryKey: KEY,
    queryFn: () => leerJSON<PartidoAdmin[]>("/api/admin/partidos"),
  });
  const lista = partidos ?? [];
  const siglaDe = new Map(lista.map((p) => [p.id, p.sigla]));
  /** Las otras siglas que lo tienen por canónico: mientras haya alguna, no se puede borrar. */
  const agrupadas = (p: PartidoAdmin) => lista.filter((o) => o.canonico_id === p.id && o.id !== p.id);
  const canonicoDe = (p: PartidoAdmin) => (p.canonico_id === p.id ? "" : (siglaDe.get(p.canonico_id) ?? "?"));

  const columnas: ColumnaCrud<PartidoAdmin>[] = [
    { clave: "sigla", etiqueta: t("admin.partidos.sigla"), valor: (p) => p.sigla },
    { clave: "nombre", etiqueta: t("admin.partidos.nombre"), valor: (p) => p.nombre },
    {
      clave: "color",
      etiqueta: t("admin.partidos.color"),
      valor: (p) => p.color_hex,
      celda: (p) => <MuestraColor color={p.color_hex} />,
    },
    {
      clave: "canonico",
      etiqueta: t("admin.partidos.canonico"),
      valor: canonicoDe,
      celda: (p) => (canonicoDe(p) ? `→ ${canonicoDe(p)}` : ""),
    },
  ];

  const campos: CampoCrud<Clave>[] = [
    {
      clave: "sigla",
      etiqueta: t("admin.partidos.sigla"),
      obligatorio: true,
      maximo: 40,
      normalizar: (v) => v.toUpperCase(),
      validar: (v) =>
        lista.some((o) => o.sigla.toUpperCase() === v.toUpperCase() && String(o.id) !== id)
          ? t("admin.partidos.siglaRepetida", { sigla: v })
          : null,
    },
    { clave: "nombre", etiqueta: t("admin.partidos.nombre"), obligatorio: true, maximo: 200 },
    { clave: "color_hex", etiqueta: t("admin.partidos.color"), tipo: "color" },
    {
      clave: "canonico_id",
      etiqueta: t("admin.partidos.canonico"),
      tipo: "seleccion",
      ayuda: t("admin.partidos.canonicoAyuda"),
      opciones: [
        { valor: "", etiqueta: t("admin.partidos.propio") },
        ...lista.filter((o) => String(o.id) !== id).map((o) => ({ valor: String(o.id), etiqueta: o.sigla })),
      ],
    },
  ];

  const borradorDe = (p: PartidoAdmin | null): Borrador<Clave> => ({
    sigla: p?.sigla ?? "",
    nombre: p?.nombre ?? "",
    color_hex: p && HEX.test(p.color_hex) ? p.color_hex : COLOR_POR_DEFECTO,
    canonico_id: p && p.canonico_id !== p.id ? String(p.canonico_id) : "",
  });

  return (
    <PlantillaCrud<PartidoAdmin, Clave>
      entidad="partidos"
      textos={{
        titulo: t("cabecera.admin.partidos"),
        nuevo: t("admin.partidos.nuevo"),
        buscar: t("admin.partidos.buscar"),
        vacio: t("admin.partidos.vacio"),
        borrarTitulo: (nombre) => t("admin.partidos.borrarTitulo", { nombre }),
      }}
      filas={partidos}
      errorCarga={error}
      recargar={() => void refetch()}
      refrescar={() => qc.invalidateQueries({ queryKey: KEY })}
      idDe={(p) => String(p.id)}
      textoBusqueda={(p) => `${p.sigla} ${p.nombre}`}
      columnas={columnas}
      ordenPorDefecto="sigla"
      idSeleccionado={id}
      campos={campos}
      borradorDe={borradorDe}
      nombreDe={(b) => b.sigla}
      guardar={async (b, p) => {
        const cuerpo = { sigla: b.sigla, nombre: b.nombre, color_hex: b.color_hex };
        if (!p) {
          const creado = await enviar<PartidoAdmin>("/api/admin/partidos", "POST", {
            ...cuerpo,
            canonico_id: b.canonico_id ? Number(b.canonico_id) : null,
          });
          return String(creado.id);
        }
        await enviar(`/api/admin/partidos/${p.id}`, "PATCH", {
          ...cuerpo,
          canonico_id: b.canonico_id ? Number(b.canonico_id) : p.id,
        });
        return String(p.id);
      }}
      borrar={(p) => enviar(`/api/admin/partidos/${p.id}`, "DELETE").then(() => undefined)}
      impacto={(p) => {
        const otras = agrupadas(p).map((o) => o.sigla);
        const siglas = enumerar(otras, undefined, locale);
        return {
          resumen: otras.length ? t("admin.partidos.agrupa", { count: otras.length, siglas }) : t("admin.partidos.noAgrupa"),
          bloquea: otras.length ? t("admin.partidos.motivoBorrar", { count: otras.length, siglas }) : undefined,
          aviso: t("admin.partidos.avisoBorrar"),
        };
      }}
    />
  );
}
