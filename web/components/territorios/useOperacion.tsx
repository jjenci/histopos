"use client";

// Toda escritura de /admin/territorios pasa por aquí: primero se SIMULA (la misma
// función SQL dentro de una transacción que se deshace), se enseña qué haría —avisos
// y lo que se espejaría en el mapa principal— y solo con la confirmación se ejecuta.

import { useCallback, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { useT } from "@/lib/i18n/navegacion";
import type { ResultadoGestion } from "@/lib/core/territorios";
import { enviar } from "./datos";
import { Resultado } from "./Resultado";

export interface Peticion {
  titulo: string;
  url: string;
  method: "POST" | "PATCH" | "DELETE";
  body?: Record<string, unknown>;
  peligro?: boolean;
  confirmar?: string;
  /** Sin previsualización (operaciones triviales). */
  directo?: boolean;
  /** Id de la entidad que la operación borra: su ficha y su mapa no se vuelven a pedir (darían 404). */
  borra?: number;
}

export function useOperacion(alTerminar?: (r: ResultadoGestion) => void) {
  const t = useT();
  const qc = useQueryClient();
  const { confirm, dialog } = useConfirm();
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ultimo, setUltimo] = useState<{ titulo: string; r: ResultadoGestion } | null>(null);

  const ejecutar = useCallback(
    async (p: Peticion): Promise<ResultadoGestion | null> => {
      setError(null);
      setOcupado(true);
      try {
        const conSimular = (simular: boolean) =>
          p.body !== undefined
            ? enviar<ResultadoGestion>(p.url, p.method, { ...p.body, simular })
            : enviar<ResultadoGestion>(simular ? `${p.url}${p.url.includes("?") ? "&" : "?"}simular=1` : p.url, p.method);
        if (!p.directo) {
          const sim = await conSimular(true);
          const ok = await confirm({
            title: p.titulo,
            message: <Resultado r={sim} previa /> as ReactNode,
            confirmLabel: p.confirmar ?? t("territorios.comun.aplicar"),
            danger: p.peligro,
          });
          if (!ok) return null;
        }
        const r = await conSimular(false);
        setUltimo({ titulo: p.titulo, r });
        await qc.invalidateQueries({
          queryKey: ["territorios"],
          predicate: (q) => p.borra == null || !(q.queryKey[2] === p.borra && (q.queryKey[1] === "ficha" || q.queryKey[1] === "mapa")),
        });
        // El explorador de agentes lee el mismo modelo.
        void qc.invalidateQueries({ queryKey: ["agentes"] });
        alTerminar?.(r);
        return r;
      } catch (e) {
        setError(e instanceof Error ? e.message : t("territorios.comun.errorMayuscula"));
        return null;
      } finally {
        setOcupado(false);
      }
    },
    [confirm, qc, alTerminar, t],
  );

  return { ejecutar, ocupado, error, setError, ultimo, setUltimo, dialog };
}
