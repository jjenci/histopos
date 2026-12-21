// El cuerpo de `/explorador/[urn]`: el resumen del servidor y, debajo, la isla interactiva.
// Una función de `(urn, locale)` para que `/en/explorador/[urn]` sea un envoltorio de tres
// líneas. Los datos llegan de `cargar`, que la página envuelve en `React.cache` para que
// `generateMetadata` y el cuerpo no consulten dos veces.

import { notFound } from "next/navigation";
import { Suspense } from "react";
import { cargarFichaSeo } from "@/lib/agentes/seo";
import { Spinner } from "@/components/ui/Spinner";
import { jsonLdFicha } from "@/lib/seo/jsonld";
import { LOCALE_DEFECTO } from "@/lib/seo/sitio";
import { t } from "@/lib/seo/textos";
import { AgenteInteractivo } from "./AgenteInteractivo";
import { JsonLd } from "./JsonLd";
import { ResumenFicha } from "./ResumenFicha";

export async function FichaSeoPagina({
  urn,
  locale = LOCALE_DEFECTO,
  cargar = cargarFichaSeo,
}: {
  urn: string;
  locale?: string;
  cargar?: typeof cargarFichaSeo;
}) {
  const r = await cargar(urn, locale);
  if (r.tipo === "invalida" || r.tipo === "no_encontrada") notFound();
  return (
    <main className="flex-1 overflow-auto min-h-0">
      {r.tipo === "entidad" && <JsonLd datos={jsonLdFicha(r.ficha, { locale })} />}
      {r.tipo === "entidad" && <ResumenFicha ficha={r.ficha} locale={locale} />}
      <section aria-labelledby="seo-interactiva" className="mx-auto w-full max-w-6xl">
        <h2 id="seo-interactiva" className="px-4 pt-2 text-base font-semibold text-fg">
          {t("seo.h.interactiva", {}, locale)}
        </h2>
        {/* La isla lee `useSearchParams`: en el HTML sale el fallback, que reserva su alto. */}
        <Suspense
          fallback={
            <div className="grid min-h-[24rem] place-items-center">
              <Spinner />
            </div>
          }
        >
          <AgenteInteractivo urn={urn} />
        </Suspense>
      </section>
    </main>
  );
}
