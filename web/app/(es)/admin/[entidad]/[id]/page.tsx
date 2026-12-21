// ─────────────────────────────────────────────────────────────────────────────
// /admin/<entidad>/<id>: la misma lista con el detalle de una fila abierto (§6.11:
// «lista + detalle en ruta»). Se puede enlazar, recargar y volver con «atrás».
//
// Un id con mala forma para su entidad (`/admin/partidos/abc`) es un 404 sin ir a la BD;
// uno con buena forma que no existe lo dice el propio panel de detalle, que es quien
// tiene la lista. Se renderiza por petición: los ids no se conocen en el build.
// ─────────────────────────────────────────────────────────────────────────────

import { notFound } from "next/navigation";
import { AdminEntidad } from "@/components/admin/AdminEntidad";
import { esEntidadAdmin, idDeRuta } from "@/components/admin/secciones";

export default async function DetalleAdminPage({
  params,
}: {
  params: Promise<{ entidad: string; id: string }>;
}) {
  const { entidad, id: segmento } = await params;
  if (!esEntidadAdmin(entidad)) notFound();
  const id = idDeRuta(entidad, segmento);
  if (id === null) notFound();
  return <AdminEntidad entidad={entidad} id={id} />;
}
