"use client";

/**
 * Compartir la vista.
 *
 * La URL de la barra ya ES la vista (`useVistaUrl` la mantiene al día), así que
 * aquí no se construye nada: se copia lo que hay. Lo que sí decide este botón es
 * QUÉ enlace ofrecer, porque la URL corta no lo sabe decir todo.
 *
 * Cuando la vista lleva grupos, fusiones, una simulación o un dato que no cabe en
 * una URL (`expresableEnUrl`), NO se copia en silencio un enlace que enseñaría
 * menos de lo que el emisor está viendo: se dice qué se quedaría fuera y se ofrece
 * guardarla como escenario, que produce un `?e=&v=` con el análisis entero dentro.
 */

import { useState } from "react";
import { Copy, Link2, Save, TriangleAlert } from "lucide-react";
import { useLocale, useT } from "@/lib/i18n/navegacion";
import { useAppStore } from "@/lib/store";
import { avisar } from "@/lib/store/toastSlice";
import { useEscenarios } from "@/lib/query/useEscenarios";
import { expresableEnUrl } from "@/lib/vista/urlVista";
import { Popover } from "@/components/ui/Popover";
import { IconButton } from "@/components/ui/IconButton";
import { Spinner } from "@/components/ui/Spinner";

/**
 * Lo que enseña el popover. Se exporta para el ⋯ de la cabecera, que en móvil lo abre bajo
 * él porque este botón no cabe en la fila (§8).
 */
export function ContenidoCompartir() {
  const t = useT();
  const locale = useLocale();
  const dato = useAppStore((s) => s.dato);
  const lens = useAppStore((s) => s.lens);
  const selectionGroups = useAppStore((s) => s.selectionGroups);
  const fusiones = useAppStore((s) => s.fusiones);
  const reasignaciones = useAppStore((s) => s.reasignaciones);
  const activeVersionId = useAppStore((s) => s.activeVersionId);
  const comparacion = useAppStore((s) => s.comparacion);
  const activeGlobalVersionId = useAppStore((s) => s.activeGlobalVersionId);
  const capturarWorkspace = useAppStore((s) => s.capturarWorkspace);
  const setEscenarioActivo = useAppStore((s) => s.setEscenarioActivo);
  const { create } = useEscenarios();

  const [nombre, setNombre] = useState("");
  const [fallo, setFallo] = useState<string | null>(null);

  const juicio = expresableEnUrl({
    dato,
    lens,
    selectionGroups,
    fusiones,
    reasignaciones,
    activeVersionId,
    activeGlobalVersionId,
    // Una B de simulación tampoco cabe en la URL corta: se dice, como lo demás.
    comparacion,
  }, locale);

  // El «copiado» es un aviso (toast) y no un cambio de la etiqueta del botón: se lee
  // aunque el popover ya se haya cerrado, y lo anuncia la región de avisos. Con id fijo,
  // copiar tres veces seguidas da un aviso, no tres. El fallo se queda AQUÍ, junto al
  // campo que hay que copiar a mano.
  const copiar = async (texto: string, mensaje = t("compartir.copiado")) => {
    setFallo(null);
    try {
      await navigator.clipboard.writeText(texto);
      avisar({ id: "compartir-copiado", tono: "ok", mensaje });
    } catch {
      // Sin permiso de portapapeles (o sin HTTPS): el campo es seleccionable, que
      // es la vía de escape de siempre.
      setFallo(t("compartir.falloCopiar"));
    }
  };

  const enlaceActual = typeof window === "undefined" ? "" : window.location.href;

  const guardarYCompartir = async () => {
    setFallo(null);
    try {
      const esc = await create.mutateAsync({
        nombre: nombre.trim() || t("compartir.nombrePorDefecto"),
        payload: capturarWorkspace(),
      });
      setEscenarioActivo({ id: esc.id, nombre: esc.nombre, version: esc.version_actual });
      const url = `${window.location.origin}${window.location.pathname}?e=${esc.id}&v=${esc.version_actual}`;
      await copiar(url, t("compartir.guardadaYCopiada", { nombre: esc.nombre, version: esc.version_actual }));
    } catch {
      setFallo(t("compartir.falloGuardar"));
    }
  };

  return (
    // El ancho y el relleno son los de la caja del `Popover`: este bloque pedía 22rem
    // dentro de una de 20rem y el «Copiar» quedaba fuera, recortado.
    <div className="text-xs">
      <div className="flex items-center gap-1.5 mb-2 text-fg">
        <Link2 className="h-3.5 w-3.5 text-fg-muted" aria-hidden />
        <span className="font-medium">{t("compartir.titulo")}</span>
      </div>

      <div className="flex items-center gap-1.5">
        <input
          readOnly
          value={enlaceActual}
          onFocus={(e) => e.currentTarget.select()}
          aria-label={t("compartir.titulo")}
          className="min-w-0 flex-1 rounded-md border border-border bg-surface-0 px-2 py-1 text-fg-muted font-mono text-2xs"
        />
        <button
          className="shrink-0 inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-fg-muted hover:border-border-strong hover:text-fg"
          onClick={() => void copiar(enlaceActual)}
        >
          <Copy className="h-3 w-3" aria-hidden />
          {t("compartir.copiar")}
        </button>
      </div>

      {!juicio.ok && (
        <div className="mt-3 rounded-md border border-border bg-surface-2 p-2">
          <div className="flex items-start gap-1.5 text-fg">
            <TriangleAlert className="h-3.5 w-3.5 shrink-0 text-danger mt-px" aria-hidden />
            <div className="min-w-0">
              <p className="font-medium">{t("compartir.incompletoTitulo")}</p>
              <p className="mt-0.5 text-fg-muted">
                {t("compartir.incompletoCuerpo", { motivos: juicio.motivos.join("; ") })}
              </p>
            </div>
          </div>

          <div className="mt-2 flex items-center gap-1.5">
            <input
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              placeholder={t("compartir.nombrePlaceholder")}
              aria-label={t("compartir.nombreEtiqueta")}
              className="min-w-0 flex-1 rounded-md border border-border bg-surface-0 px-2 py-1 text-fg"
            />
            <button
              className="shrink-0 inline-flex items-center gap-1 rounded-md border border-accent/40 bg-accent-soft/40 px-2 py-1 text-fg hover:border-accent disabled:opacity-40"
              onClick={() => void guardarYCompartir()}
              disabled={create.isPending}
            >
              {create.isPending ? <Spinner className="h-3 w-3" /> : <Save className="h-3 w-3" aria-hidden />}
              {t("compartir.guardarYCopiar")}
            </button>
          </div>
        </div>
      )}

      {fallo && <p className="mt-2 text-danger">{fallo}</p>}
    </div>
  );
}

export default function BotonCompartir() {
  const t = useT();
  return (
    // Abre hacia la izquierda, alineado con el borde derecho del botón: está al final
    // de la cabecera y centrado se apoyaba en el borde de la ventana.
    <Popover placement="bottom-end" content={() => <ContenidoCompartir />}>
      {/* `tooltip={false}` venía de cuando el `cloneElement` de `Tooltip` pisaba la
          ref del `Popover`; hoy la fusiona (`Button.test.tsx`), así que es opcional.
          El nombre accesible lo da `aria-label`. */}
      <IconButton
        size="sm"
        tooltip={false}
        label={t("compartir.boton")}
        icon={<Link2 className="h-4 w-4" />}
      />
    </Popover>
  );
}
