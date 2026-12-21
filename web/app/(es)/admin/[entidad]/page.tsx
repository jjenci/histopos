// ─────────────────────────────────────────────────────────────────────────────
// /admin/<entidad>: la lista de Partidos, Bloques, Grupos o Indicadores (§6.11), sin
// detalle abierto. Cualquier otro valor es un 404. Territorios y Huecos no pasan por
// aquí: tienen carpeta propia y Next resuelve las rutas estáticas antes que `[entidad]`.
//
// Server Component: `params` es una promesa (Next 15+) y `notFound()` responde con
// un 404 de verdad. Las cuatro se prerenderizan en el build (`generateStaticParams`);
// el contenido es de cliente (cada `*Admin` pide sus datos con React Query), así que
// el build no necesita BD. El detalle cuelga de `[id]/page.tsx`.
// ─────────────────────────────────────────────────────────────────────────────

import { notFound } from "next/navigation";
import { AdminEntidad } from "@/components/admin/AdminEntidad";
import { ENTIDADES_ADMIN, esEntidadAdmin } from "@/components/admin/secciones";

export function generateStaticParams() {
  return ENTIDADES_ADMIN.map((entidad) => ({ entidad }));
}

export default async function EntidadAdminPage({ params }: { params: Promise<{ entidad: string }> }) {
  const { entidad } = await params;
  if (!esEntidadAdmin(entidad)) notFound();
  return <AdminEntidad entidad={entidad} />;
}
