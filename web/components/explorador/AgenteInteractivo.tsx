"use client";

// La isla interactiva de la ficha: los mismos ejes de filtro que la lista, en la URL,
// aplicados a las facetas del agente. Es lo que antes era toda la página; ahora vive debajo
// del resumen que sale en el HTML del servidor (`ResumenFicha`), por eso no repite el nombre
// ni es un `<main>`.

import { BarraFiltros } from "@/components/explorador/BarraFiltros";
import { FichaAgente } from "@/components/explorador/FichaAgente";
import { EmptyState } from "@/components/ui/EmptyState";
import { TIPO_ENTIDAD } from "@/lib/agentes/registroCliente";
import { parsearUrn } from "@/lib/agentes/urn";
import { useFiltrosUrl } from "@/lib/agentes/useFiltrosUrl";
import { useT } from "@/lib/i18n/navegacion";

export function AgenteInteractivo({ urn }: { urn: string }) {
  const t = useT();
  const { filtros, escribir, limpiar } = useFiltrosUrl();
  const u = parsearUrn(urn);
  if (!u) return <EmptyState title={t("explorador.ficha.urnInvalido")} hint={urn} />;
  return (
    <div className="flex flex-col min-h-0">
      <BarraFiltros filtros={filtros} esEntidad={u.tipo === TIPO_ENTIDAD} onCambio={escribir} onLimpiar={limpiar} />
      <FichaAgente
        urn={decodeURIComponent(urn)}
        filtros={filtros}
        abiertaPorDefecto="ficha"
        enlaceCompleto={false}
        ocultarTitulo
        indice
      />
    </div>
  );
}
