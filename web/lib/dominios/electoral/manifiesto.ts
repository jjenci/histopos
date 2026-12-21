import type { ManifiestoDominio } from "@/lib/dominios/tipos";

/**
 * El dominio electoral sin React: lo que necesitan el servidor y `proxy.ts`. Sus rutas de API
 * son las que solo sirven el sistema de clasificación y la administración de partidos, bloques y
 * espectro (los resultados y las elecciones van por `/api/datos` y `/api/catalogo`, fase 5, P11).
 */
export const manifiestoElectoral: ManifiestoDominio = {
  id: "electoral",
  claveNombre: "dominios.electoral.nombre",
  estado: "estable",
  rutasApi: [
    "/api/clasificacion-sistema",
    "/api/admin/partidos",
    "/api/admin/bloques",
    "/api/admin/espectro",
  ],
};
