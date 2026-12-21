"use client";

// Formulario mínimo de acceso: la clave es `DATAMAPS_ADMIN_TOKEN`. Al entrar,
// vuelve al `destino` que puso `proxy.ts` en la redirección (o a "/").

import { Suspense, useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import { useLocale, useRouter, useT } from "@/lib/i18n/navegacion";
import { Button } from "@/components/ui/Button";
import { PieApp } from "@/components/shell/PieApp";
import { destinoSeguro } from "@/lib/core/acceso";
import type { ClaveI18n } from "@/lib/i18n";

/** `/api/acceso` contesta en español: en otro idioma, su `error` dice qué texto pintar. */
const ERRORES: Record<string, ClaveI18n> = {
  auth_no_configurada: "explorar.acceso.error.auth_no_configurada",
  bad_request: "explorar.acceso.error.bad_request",
  demasiados_intentos: "explorar.acceso.error.demasiados_intentos",
  clave_invalida: "explorar.acceso.error.clave_invalida",
};

function FormularioAcceso() {
  const t = useT();
  const locale = useLocale();
  const router = useRouter();
  const sp = useSearchParams();
  // Solo rutas de esta app: el destino llega en la URL y la puede escribir cualquiera.
  const destino = destinoSeguro(sp.get("destino"));
  const [clave, setClave] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setEnviando(true);
    setError(null);
    try {
      const r = await fetch("/api/acceso", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clave }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        const traducido = locale === "es" ? undefined : ERRORES[String(j?.error)];
        setError(traducido ? t(traducido) : (j?.message ?? `HTTP ${r.status}`));
        return;
      }
      router.replace(destino);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="flex-1 flex items-center justify-center">
      <form onSubmit={onSubmit} className="flex flex-col gap-3 w-full max-w-xs p-6 border border-border rounded">
        <h1 className="text-base font-semibold text-fg">{t("explorar.acceso.titulo")}</h1>
        <input
          type="password"
          value={clave}
          onChange={(e) => setClave(e.target.value)}
          placeholder={t("explorar.acceso.clave")}
          autoFocus
          className="h-8 px-2 text-sm rounded border border-border bg-surface-1 text-fg"
        />
        {error && <p className="text-xs text-danger">{error}</p>}
        <Button type="submit" variant="primary" disabled={enviando || !clave}>
          {t("explorar.acceso.entrar")}
        </Button>
      </form>
    </div>
  );
}

export default function AccesoPage() {
  return (
    <>
      <Suspense>
        <FormularioAcceso />
      </Suspense>
      <PieApp />
    </>
  );
}
