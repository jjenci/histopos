"use client";

// ─────────────────────────────────────────────────────────────────────────────
// CRUD de Bloques del sistema (`elections.bloque`) + asignación de espectro
// (familia→bloque, temporal). Un Bloque es una FUENTE PROPIA: agrupación
// permanente de partidos que se proyecta sobre la fuente activa (no un escenario).
//
// Con la plantilla de Administración (§6.11): las familias de cada bloque se ven y se
// reasignan en su detalle, que es también donde se lee por qué no se puede borrar.
// ─────────────────────────────────────────────────────────────────────────────

import { useId, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { BloqueAdmin, EspectroVigente } from "@/lib/types";
import { Button } from "@/components/ui/Button";
import { cn } from "@/components/ui/cn";
import { avisar } from "@/lib/store/toastSlice";
import { useLocale, useT, type TFn } from "@/lib/i18n/navegacion";
import { enviar, leerJSON } from "./api";
import {
  CLASE_CONTROL,
  MuestraColor,
  PlantillaCrud,
  enumerar,
  type Borrador,
  type CampoCrud,
  type ColumnaCrud,
} from "./PlantillaCrud";

const KEY_B = ["admin", "bloques"];
const KEY_E = ["admin", "espectro"];
const HEX = /^#[0-9a-fA-F]{6}$/;
/** El color de un bloque nuevo (y el que enseña el selector si el guardado no es #rrggbb). */
const COLOR_POR_DEFECTO = "#888888";

type Clave = "id" | "label" | "color_hex" | "orden";

const detalleError = (e: unknown, t: TFn) => (e instanceof Error && e.message ? e.message : t("admin.crud.falloDesconocido"));

export default function BloquesAdmin({ id }: { id?: string }) {
  const t = useT();
  const locale = useLocale();
  const qc = useQueryClient();
  const bloquesQ = useQuery({ queryKey: KEY_B, queryFn: () => leerJSON<BloqueAdmin[]>("/api/admin/bloques") });
  const espectroQ = useQuery({ queryKey: KEY_E, queryFn: () => leerJSON<EspectroVigente[]>("/api/admin/espectro") });
  const bloques = bloquesQ.data ?? [];
  const espectro = espectroQ.data ?? [];
  const familiasDe = (b: BloqueAdmin) => espectro.filter((e) => e.bloque_id === b.id).map((e) => e.familia);
  const refrescar = () =>
    Promise.all([qc.invalidateQueries({ queryKey: KEY_B }), qc.invalidateQueries({ queryKey: KEY_E })]);
  const ordenSiguiente = bloques.reduce((m, b) => Math.max(m, b.orden), 0) + 1;

  const columnas: ColumnaCrud<BloqueAdmin>[] = [
    { clave: "etiqueta", etiqueta: t("admin.bloques.etiqueta"), valor: (b) => b.label },
    { clave: "id", etiqueta: t("admin.bloques.id"), valor: (b) => b.id, mono: true },
    {
      clave: "color",
      etiqueta: t("admin.bloques.color"),
      valor: (b) => b.color_hex,
      celda: (b) => <MuestraColor color={b.color_hex} />,
    },
    { clave: "orden", etiqueta: t("admin.bloques.orden"), valor: (b) => b.orden, numerica: true },
    { clave: "familias", etiqueta: t("admin.bloques.familias"), valor: (b) => familiasDe(b).length, numerica: true },
  ];

  const campos: CampoCrud<Clave>[] = [
    {
      clave: "id",
      etiqueta: t("admin.bloques.id"),
      obligatorio: true,
      soloAlta: true,
      maximo: 40,
      mono: true,
      ejemplo: t("admin.bloques.idEjemplo"),
      ayuda: t("admin.bloques.idAyuda"),
      normalizar: (v) => v.toLowerCase(),
      validar: (v) =>
        !/^[a-z0-9_-]+$/.test(v)
          ? t("admin.bloques.idFormato")
          : bloques.some((b) => b.id === v)
            ? t("admin.bloques.idRepetido", { id: v })
            : null,
    },
    { clave: "label", etiqueta: t("admin.bloques.etiqueta"), obligatorio: true, maximo: 80 },
    { clave: "color_hex", etiqueta: t("admin.bloques.color"), tipo: "color" },
    { clave: "orden", etiqueta: t("admin.bloques.orden"), tipo: "numero", obligatorio: true },
  ];

  const borradorDe = (b: BloqueAdmin | null): Borrador<Clave> => ({
    id: b?.id ?? "",
    label: b?.label ?? "",
    color_hex: b && HEX.test(b.color_hex) ? b.color_hex : COLOR_POR_DEFECTO,
    orden: String(b?.orden ?? ordenSiguiente),
  });

  return (
    <PlantillaCrud<BloqueAdmin, Clave>
      entidad="bloques"
      textos={{
        titulo: t("cabecera.admin.bloques"),
        nuevo: t("admin.bloques.nuevo"),
        buscar: t("admin.bloques.buscar"),
        vacio: t("admin.bloques.vacio"),
        borrarTitulo: (nombre) => t("admin.bloques.borrarTitulo", { nombre }),
      }}
      // Hasta tener las dos listas no se sabe cuántas familias tiene cada bloque.
      filas={bloquesQ.data && espectroQ.data ? bloquesQ.data : undefined}
      errorCarga={bloquesQ.error ?? espectroQ.error}
      recargar={() => {
        void bloquesQ.refetch();
        void espectroQ.refetch();
      }}
      refrescar={refrescar}
      idDe={(b) => b.id}
      textoBusqueda={(b) => `${b.id} ${b.label}`}
      columnas={columnas}
      ordenPorDefecto="orden"
      idSeleccionado={id}
      campos={campos}
      borradorDe={borradorDe}
      nombreDe={(b) => b.label || b.id}
      guardar={async (b, original) => {
        const cuerpo = { label: b.label, color_hex: b.color_hex, orden: Number(b.orden) };
        if (!original) {
          await enviar("/api/admin/bloques", "POST", { id: b.id, ...cuerpo });
          return b.id;
        }
        await enviar(`/api/admin/bloques/${encodeURIComponent(original.id)}`, "PATCH", cuerpo);
        return original.id;
      }}
      borrar={(b) => enviar(`/api/admin/bloques/${encodeURIComponent(b.id)}`, "DELETE").then(() => undefined)}
      impacto={(b) => {
        const familias = familiasDe(b);
        const lista = enumerar(familias, undefined, locale);
        return {
          resumen: familias.length
            ? t("admin.bloques.nFamilias", { count: familias.length, familias: lista })
            : t("admin.bloques.sinFamilias"),
          bloquea: familias.length ? t("admin.bloques.motivoBorrar", { count: familias.length }) : undefined,
          aviso: t("admin.bloques.avisoBorrar"),
        };
      }}
      extra={(b) => (
        <FamiliasBloque bloque={b} bloques={bloques} familias={familiasDe(b)} alCambiar={refrescar} />
      )}
    />
  );
}

/**
 * Las familias de un bloque: cambiarlas de bloque, quitarlas o asignar una nueva. Cada
 * cambio se aplica al momento (no espera a «Guardar»): es otra tabla (`elections.espectro`)
 * y cada reasignación cierra una vigencia y abre otra.
 */
function FamiliasBloque({
  bloque,
  bloques,
  familias,
  alCambiar,
}: {
  bloque: BloqueAdmin;
  bloques: readonly BloqueAdmin[];
  familias: readonly string[];
  alCambiar: () => Promise<unknown>;
}) {
  const t = useT();
  const [familia, setFamilia] = useState("");
  const idTitulo = useId();
  const idCampo = useId();

  async function asignar(fam: string, bloqueId: string): Promise<boolean> {
    const destino = bloques.find((b) => b.id === bloqueId)?.label ?? bloqueId;
    try {
      await enviar("/api/admin/espectro", "POST", { familia: fam, bloque_id: bloqueId });
      await alCambiar();
      avisar({
        id: `admin:espectro:${fam}`,
        tono: "ok",
        mensaje: t("admin.bloques.espectro.asignada", { familia: fam, bloque: destino }),
      });
      return true;
    } catch (e) {
      avisar({
        id: `admin:espectro:${fam}`,
        tono: "error",
        alerta: true,
        mensaje: t("admin.bloques.espectro.falloAsignar", { familia: fam, detalle: detalleError(e, t) }),
        accion: { etiqueta: t("admin.crud.reintentar"), alPulsar: () => void asignar(fam, bloqueId) },
      });
      return false;
    }
  }

  async function quitar(fam: string) {
    try {
      await enviar(`/api/admin/espectro?familia=${encodeURIComponent(fam)}`, "DELETE");
      await alCambiar();
      avisar({ id: `admin:espectro:${fam}`, tono: "ok", mensaje: t("admin.bloques.espectro.quitada", { familia: fam }) });
    } catch (e) {
      avisar({
        id: `admin:espectro:${fam}`,
        tono: "error",
        alerta: true,
        mensaje: t("admin.bloques.espectro.falloQuitar", { familia: fam, detalle: detalleError(e, t) }),
        accion: { etiqueta: t("admin.crud.reintentar"), alPulsar: () => void quitar(fam) },
      });
    }
  }

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const fam = familia.trim();
    if (!fam) return;
    if (await asignar(fam, bloque.id)) setFamilia("");
  };

  return (
    <section aria-labelledby={idTitulo} className="flex flex-col gap-2 border-t border-border pt-3">
      <h3 id={idTitulo} className="text-xs font-semibold text-fg">
        {t("admin.bloques.espectro.titulo")}
      </h3>
      <p className="text-xs text-fg-subtle">{t("admin.bloques.espectro.nota")}</p>
      {familias.length === 0 ? (
        <p className="text-xs text-fg-muted">{t("admin.bloques.espectro.ninguna")}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border">
          {familias.map((f) => (
            <li key={f} className="flex items-center gap-2 py-1">
              <span className="min-w-0 flex-1 truncate font-mono text-xs text-fg">{f}</span>
              <select
                aria-label={t("admin.bloques.espectro.moverA", { familia: f })}
                value={bloque.id}
                onChange={(e) => void asignar(f, e.target.value)}
                className={cn(CLASE_CONTROL, "h-7 w-36")}
              >
                {bloques.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.label}
                  </option>
                ))}
              </select>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                aria-label={t("admin.bloques.espectro.quitarFamilia", { familia: f })}
                onClick={() => void quitar(f)}
              >
                {t("admin.bloques.espectro.quitar")}
              </Button>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={(e) => void onSubmit(e)} className="flex items-end gap-2">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <label htmlFor={idCampo} className="text-xs font-medium text-fg-muted">
            {t("admin.bloques.espectro.familia")}
          </label>
          <input
            id={idCampo}
            value={familia}
            onChange={(e) => setFamilia(e.target.value.toUpperCase())}
            placeholder={t("admin.bloques.espectro.familiaEjemplo")}
            className={cn(CLASE_CONTROL, "font-mono")}
          />
        </div>
        <Button
          type="submit"
          motivoDeshabilitado={familia.trim() ? undefined : t("admin.bloques.espectro.motivoAsignar")}
        >
          {t("admin.bloques.espectro.asignar")}
        </Button>
      </form>
    </section>
  );
}
