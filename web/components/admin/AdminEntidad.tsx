// ─────────────────────────────────────────────────────────────────────────────
// El cuerpo de `/admin/<entidad>` y de `/admin/<entidad>/<id>`: la plantilla CRUD de
// esa entidad (§6.11), con el detalle abierto si la ruta trae id. Las dos páginas son
// Server Components y Next no deja exportar de ellas más que lo suyo: el reparto vive aquí.
//
// `Suspense`: la plantilla lee `?q=`/`?orden=` con `useSearchParams`, y en una página
// prerenderizada eso tiene que esperar al cliente; mientras, el armazón con su tamaño.
// ─────────────────────────────────────────────────────────────────────────────

import { Suspense, type ComponentType } from "react";
import PartidosAdmin from "./PartidosAdmin";
import BloquesAdmin from "./BloquesAdmin";
import GruposAdmin from "./GruposAdmin";
import IndicadoresAdmin from "./IndicadoresAdmin";
import { EsqueletoCrud } from "./PlantillaCrud";
import type { EntidadAdmin } from "./secciones";

const ADMIN: Record<EntidadAdmin, ComponentType<{ id?: string }>> = {
  partidos: PartidosAdmin,
  bloques: BloquesAdmin,
  grupos: GruposAdmin,
  indicadores: IndicadoresAdmin,
};

export function AdminEntidad({ entidad, id }: { entidad: EntidadAdmin; id?: string }) {
  const Admin = ADMIN[entidad];
  return (
    <main className="w-full max-w-6xl flex-1 p-4">
      <Suspense fallback={<EsqueletoCrud />}>
        <Admin id={id} />
      </Suspense>
    </main>
  );
}
