// La elección por defecto en las pruebas (fase 5, P11). En la app se sabe con el catálogo electoral
// (`eleccionPorDefectoRegistrada`); sin él, no se sabe (`""`). Desde que se borró `/api/elections` no
// hay otra lista de respaldo. Las pruebas, que no cargan el catálogo, la resuelven como antes con la
// lista de elecciones de la BD del PC (`fixtures/tiempoHoy/entorno.json`): la última del Congreso si no
// hay catálogo registrado; con uno registrado por la prueba, la suya. Lo instala `vitest.setup.ts`.
import { jurisdiccionDe } from "@/lib/core/eleccion";
import { instalarEleccionPorDefecto } from "@/lib/store/tiempo";
import { suscribirCatalogoElectoral } from "@/lib/dominios/electoral/catalogo";
import { eleccionPorDefectoDe, eleccionPorDefectoRegistrada } from "@/lib/dominios/electoral/eleccionVista";
import entornoTiempo from "@/lib/__tests__/fixtures/tiempoHoy/entorno.json";

type Fila = { id: string; fecha: string; jurisdiccion_id: string | null };

/** Instala el resolutor de las pruebas: el catálogo registrado y, sin él, la lista dada (por defecto, la del PC). */
export function instalarPorDefectoDePruebas(lista: readonly Fila[] = (entornoTiempo as { elecciones: Fila[] }).elecciones): void {
  const deLaLista = eleccionPorDefectoDe(lista.filter((e) => jurisdiccionDe(e) === jurisdiccionDe(null)));
  instalarEleccionPorDefecto({ resolver: () => eleccionPorDefectoRegistrada() ?? deLaLista, suscribir: suscribirCatalogoElectoral });
}

/** El resolutor de la app (solo el catálogo): lo que pasa ANTES de saberla. Se deshace con `instalarPorDefectoDePruebas()`. */
export function soloElCatalogo(): void {
  instalarEleccionPorDefecto({ resolver: eleccionPorDefectoRegistrada, suscribir: suscribirCatalogoElectoral });
}
