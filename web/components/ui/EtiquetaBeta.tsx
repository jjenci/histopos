"use client";

// La etiqueta «beta» junto a lo que aporta un dominio en pruebas: la decide el manifiesto del
// dominio (`estado: "beta"`, `lib/dominios/<id>/manifiesto.ts`), no quien la pinta. Quien la
// pone solo dice de qué dominio es lo que tiene al lado (`DescriptorLente.dominio`, el dominio de
// una cartografía según `Cartografia.dominio`…); un dominio estable, uno apagado o el
// núcleo (`null`) no la llevan. No se oculta nada: la etiqueta avisa, no quita.

import type { IdDominio } from "@/lib/dominios/tipos";
import { REGISTRO } from "@/lib/dominios/registro";
import { useT } from "@/lib/i18n/navegacion";
import { Badge } from "./Badge";
import { cn } from "./cn";

export function EtiquetaBeta({ dominio, className }: { dominio: IdDominio | null | undefined; className?: string }) {
  const t = useT();
  if (!REGISTRO.enBeta(dominio)) return null;
  return (
    <>
      {/* Separa la etiqueta del rótulo en el texto corrido y en el nombre accesible del botón
          que la lleva («Gobierno beta (en pruebas)», no «Gobiernobeta»); en un flex no ocupa. */}{" "}
      <Badge
        tono="acento"
        title={t("dominios.etiquetaBeta.ayuda")}
        // Dentro de una cabecera en versalitas sigue diciendo «beta».
        className={cn("normal-case tracking-normal", className)}
      >
        {t("dominios.etiquetaBeta.texto")}
        <span className="sr-only"> {t("dominios.etiquetaBeta.lector")}</span>
      </Badge>
    </>
  );
}
