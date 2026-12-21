"use client";

/**
 * El único error boundary de la app. Antes no había ninguno: cualquier fallo dejaba
 * un «cargando» eterno o una pantalla en blanco, y el usuario no podía distinguir
 * entre «está tardando», «está roto» y «el enlace es malo». Con enlaces compartidos
 * eso deja de ser un detalle: quien llega de fuera no tiene contexto para adivinar.
 *
 * Se usa por PANELES, nunca envolviendo el mapa. `MapCanvas` es un singleton que no
 * se desmonta: desmontarlo pierde la cámara y recrea las fuentes, así que un fallo
 * de un panel no puede llevárselo por delante.
 */

import { Component, type ReactNode } from "react";
import { RotateCcw, TriangleAlert } from "lucide-react";
import { useT } from "@/lib/i18n/navegacion";

interface Props {
  children: ReactNode;
  /** El nombre de lo que estaba mostrando esto, para que el mensaje diga algo útil. */
  que: string;
}

interface State {
  error: Error | null;
}

/** Lo que se pinta al fallar. Aparte de la clase: una clase no puede usar `useT`. */
function AvisoFallo({ que, error, reintentar }: { que: string; error: Error; reintentar: () => void }) {
  const t = useT();
  return (
    <div role="alert" className="flex flex-col items-start gap-2 p-4 text-xs">
      <div className="flex items-center gap-1.5 text-fg">
        <TriangleAlert className="h-4 w-4 text-danger" aria-hidden />
        <span className="font-medium">{t("workbench.errorPanel.noSePudoMostrar", { que })}</span>
      </div>
      <p className="text-fg-muted">{error.message}</p>
      <button
        className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-fg-muted hover:border-border-strong hover:text-fg"
        onClick={reintentar}
      >
        <RotateCcw className="h-3 w-3" aria-hidden />
        {t("workbench.errorPanel.reintentar")}
      </button>
    </div>
  );
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  reintentar = () => this.setState({ error: null });

  render() {
    if (!this.state.error) return this.props.children;
    return <AvisoFallo que={this.props.que} error={this.state.error} reintentar={this.reintentar} />;
  }
}
