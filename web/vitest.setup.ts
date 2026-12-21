// Se ejecuta antes de cada fichero de test (`setupFiles` de `vitest.config.ts`).
//
// Registra los metadatos del dato (`lib/core/metaDato.ts`) tal como los serviría
// `/api/indicadores?meta=1` con la BD del PC: el CI no tiene BD y la app los lee de un
// registro de módulo. El fichero lo escribe `scripts/volcar-meta-dato.ts`.
import { metaDatoDe, registrarMetaDato } from "@/lib/core/metaDato";
import fixture from "@/lib/__tests__/fixtures/metaDato.json";

const meta = metaDatoDe(fixture);
if (!meta) throw new Error("lib/__tests__/fixtures/metaDato.json no es un bloque de metadatos válido");
registrarMetaDato(meta);

// Y las reglas de familia de siglas (`normalizeSigla`) como las sirve `/api/catalogo` (parte
// `familias`) con la BD del PC en la 183: en la app llegan con el catálogo electoral antes de que el
// lienzo arranque (fase 5, P10b). El fichero es la tabla `elections.familia_sigla` tal cual.
import { registrarReglasFamilia } from "@/lib/clasificacion/normalize";
import familias from "@/lib/__tests__/fixtures/familias/reglas.json";

const generales = (familias as { jurisdiccion: string | null; exactas: [string, string][]; prefijos: [string, string][] }[]).find(
  (f) => f.jurisdiccion === null,
);
if (!generales) throw new Error("lib/__tests__/fixtures/familias/reglas.json no trae las reglas de todas las jurisdicciones");
registrarReglasFamilia(generales);

// Y la elección por defecto (fase 5, P8a1): en la app se sabe antes de que el lienzo arranque, con el
// catálogo electoral (desde P11 también la lista de elecciones sale de él). Aquí, sin catálogo, con la
// lista de elecciones de la BD del PC (la misma que la prueba diferencial del tiempo): la última del
// Congreso (`lib/__tests__/_eleccionPorDefecto.ts`). Lo que pasa ANTES de saberla lo prueba
// `lib/dominios/electoral/__tests__/eleccionVista.test.ts`, con el resolutor de la app.
import { instalarPorDefectoDePruebas } from "@/lib/__tests__/_eleccionPorDefecto";

instalarPorDefectoDePruebas();
