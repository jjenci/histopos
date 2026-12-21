import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { conIntegridad } from "@/lib/adminErrores";
import { validarGeoJSON } from "@/lib/core/territorios";
import { entidadFuenteEspejada, respuestaSoloLectura } from "@/lib/territorios/espejo";
import { fronteraPoner } from "@/lib/territorios/gestion";
import { FechaOpcional, Fuente, Simular, leerCuerpo } from "@/lib/territorios/ruta";

export const dynamic = "force-dynamic";

// Pone un contorno subido (GeoJSON) a una entidad en una fuente desde una fecha:
// versiona (cierra el vigente y abre otro) o corrige en sitio.
const Body = z.object({
  entidad: z.number().int().positive(),
  fuente: Fuente,
  geojson: z.unknown(),
  desde: FechaOpcional,
  modo: z.enum(["version", "correccion"]).default("version"),
  certeza: z.string().max(40).nullable().optional(),
  simular: Simular,
});

export async function POST(req: NextRequest) {
  return conIntegridad(async () => {
    const b = await leerCuerpo(req, Body);
    if (!b.ok) return b.res;
    const d = b.data;
    const g = validarGeoJSON(d.geojson);
    if (!g.ok) return NextResponse.json({ error: "bad_request", message: g.error }, { status: 400 });
    // Las fronteras de OHM no se escriben aquí (ni en simulación): las pisaría el sync.
    if (await entidadFuenteEspejada([d.entidad], d.fuente)) return respuestaSoloLectura();
    return NextResponse.json(
      await fronteraPoner(
        { entidad: d.entidad, fuente: d.fuente, geojson: g.geometria, desde: d.desde ?? null, modo: d.modo, certeza: d.certeza ?? null },
        d.simular,
      ),
    );
  });
}
