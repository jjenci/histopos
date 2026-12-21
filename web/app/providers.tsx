"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import { ToastViewport } from "@/components/ui/Toast";
import { AvisoBeta } from "@/components/shell/AvisoBeta";
import { pedirMetaDatoSiFalta } from "@/lib/query/metaDatoCliente";
import { NivelDemasiadoGrandeError } from "@/lib/query/territorio/nivelServido";

export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 60 * 60 * 1000,
            refetchOnWindowFocus: false,
            /**
             * Un reintento, no los tres por defecto. Las consultas caras de esta
             * app tardan segundos contra Postgres; si una falla por sobrecarga, tres
             * reintentos con backoff exponencial la vuelven a lanzar tres veces y
             * empeoran justo lo que la tumbó. Con uno se cubre el corte de red
             * puntual sin convertir un fallo en una tormenta. Un nivel que no cabe
             * (`NivelDemasiadoGrandeError`) no cabrá al reintentar: ese, ninguno.
             */
            retry: (fallos, e) => fallos < 1 && !(e instanceof NivelDemasiadoGrandeError),
          },
        },
      }),
  );
  // Si el script de arranque no dejó los metadatos del dato, se piden otra vez: sin ellos
  // nada se agrega (`lib/core/indicadores.ts`).
  useEffect(() => {
    void pedirMetaDatoSiFalta();
  }, []);
  return (
    <QueryClientProvider client={client}>
      {children}
      {/* La región de avisos: una sola para toda la app (Workbench, Admin, Ingesta…). */}
      <ToastViewport />
      {/* El aviso de beta (`DATAMAPS_BETA=1`): no pinta nada, usa la región de avisos. */}
      <AvisoBeta />
    </QueryClientProvider>
  );
}
