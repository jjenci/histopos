"use client";

// Regla 4 del responsive (diseño §8): por debajo de 1024 px NO hay edición. Editar (la
// pestaña del panel), Administración e Ingesta enseñan en su lugar «Disponible en pantallas
// de 1024 px o más» con el enlace de la página listo para copiar y abrir en un ordenador.
//
// Lo que se ve al cargar lo decide el CSS (`lg:hidden` / `hidden lg:contents`): el servidor
// no sabe el ancho. El JS (`useDesde`) solo evita MONTAR en un cliente estrecho lo pesado que
// el CSS ya oculta, como hace `Sidebar` por debajo de `md`. `lg:contents` para que los hijos
// sigan participando del `flex-col` de los layouts que los envuelven.

import { useEffect, useState, type ReactNode } from "react";
import { Copy, Monitor } from "lucide-react";
import { EmptyState } from "@/components/ui/EmptyState";
import { Button } from "@/components/ui/Button";
import { useDesde } from "@/lib/hooks/usePuntoCorte";
import { avisar } from "@/lib/store/toastSlice";
import { useT } from "@/lib/i18n/navegacion";

export function AvisoSoloEscritorio() {
  const t = useT();
  // La URL se lee tras montar: en el servidor no hay `window`, y leerla en el render
  // diferiría del HTML servido.
  const [enlace, setEnlace] = useState("");
  const [fallo, setFallo] = useState<string | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- la URL solo existe en el cliente
    setEnlace(window.location.href);
  }, []);

  // Mismo patrón que «Compartir esta vista»: el copiado se dice con un aviso (id fijo: tres
  // pulsaciones, un aviso) y el fallo se queda junto al campo, que se puede copiar a mano.
  const copiar = async () => {
    setFallo(null);
    try {
      await navigator.clipboard.writeText(enlace);
      avisar({ id: "solo-escritorio-copiado", tono: "ok", mensaje: t("compartir.copiado") });
    } catch {
      setFallo(t("compartir.falloCopiar"));
    }
  };

  return (
    <EmptyState
      icon={Monitor}
      title={t("soloEscritorio.titulo")}
      hint={t("soloEscritorio.pista")}
      className="flex-1"
      action={
        <div className="flex flex-col items-center gap-2">
          <Button size="sm" onClick={() => void copiar()}>
            <Copy className="h-3.5 w-3.5" aria-hidden />
            {t("soloEscritorio.copiarEnlace")}
          </Button>
          {fallo && (
            <>
              <input
                readOnly
                value={enlace}
                onFocus={(e) => e.currentTarget.select()}
                aria-label={t("soloEscritorio.enlace")}
                className="w-64 max-w-full rounded-md border border-border bg-surface-0 px-2 py-1 font-mono text-2xs text-fg-muted"
              />
              <span role="alert" className="text-2xs text-warning">
                {fallo}
              </span>
            </>
          )}
        </div>
      }
    />
  );
}

/** Pinta `children` solo desde `lg`; por debajo, el aviso con el enlace copiable. */
export function SoloEscritorio({ children }: { children: ReactNode }) {
  const escritorio = useDesde("lg");
  return (
    <>
      <div className="lg:hidden flex flex-1 flex-col items-center justify-center min-h-0">
        <AvisoSoloEscritorio />
      </div>
      <div className="hidden lg:contents">{escritorio && children}</div>
    </>
  );
}
