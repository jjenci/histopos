// Los datos estructurados de una ficha, en un `<script type="application/ld+json">`. El JSON
// ya viene escapado de `serializarJsonLd`; no se vuelve a tocar.

import { serializarJsonLd, type JsonLd as DatosJsonLd } from "@/lib/seo/jsonld";

export function JsonLd({ datos }: { datos: DatosJsonLd | null }) {
  if (!datos) return null;
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializarJsonLd(datos) }} />;
}
