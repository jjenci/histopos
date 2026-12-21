"use client";

// El aviso de beta: una vez por navegador (`localStorage`), solo con `DATAMAPS_BETA=1`.
// El chip junto a la marca (`AppNav`) se queda mientras dure la beta; esto es el toque en
// el hombro de la primera visita. No pinta nada: usa la región de avisos de la app. Es
// también quien pide la configuración pública al montar (va en `Providers`, una vez por página).

import { useEffect } from "react";
import { CLAVE_BETA_VISTO } from "@/lib/core/configPublica";
import { pedirConfigPublica, useConfigPublica } from "@/lib/hooks/useConfigPublica";
import { useT } from "@/lib/i18n/navegacion";
import { avisar } from "@/lib/store/toastSlice";

export function AvisoBeta() {
  const t = useT();
  const { beta, contacto } = useConfigPublica();
  useEffect(() => {
    void pedirConfigPublica();
  }, []);
  useEffect(() => {
    if (!beta) return;
    let visto = false;
    try {
      visto = window.localStorage.getItem(CLAVE_BETA_VISTO) === "1";
    } catch {
      /* sin almacenamiento: se avisa cada vez, que es lo seguro */
    }
    if (visto) return;
    avisar({
      id: "beta",
      tono: "info",
      mensaje: contacto ? t("beta.avisoConContacto", { contacto }) : t("beta.aviso"),
      duracionMs: 12_000,
    });
    try {
      window.localStorage.setItem(CLAVE_BETA_VISTO, "1");
    } catch {
      /* idem */
    }
  }, [beta, contacto, t]);
  return null;
}
