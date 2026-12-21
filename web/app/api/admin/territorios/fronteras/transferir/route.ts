import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { conIntegridad } from "@/lib/adminErrores";
import { validarGeoJSON } from "@/lib/core/territorios";
import { entidadFuenteEspejada, respuestaSoloLectura } from "@/lib/territorios/espejo";
import { fronteraTransferir } from "@/lib/territorios/gestion";
import { FechaOpcional, Fuente, Simular, leerCuerpo } from "@/lib/territorios/ruta";

export const dynamic = "force-dynamic";

// Pasa territorio de una entidad a una vecina: la parte es el contorno de otra
// entidad (p. ej. un municipio) o un GeoJSON. Con `propagar`, también a los
// ancestros de cada lado hasta el común.
const Body = z
  .object({
    de: z.number().int().positive(),
    a: z.number().int().positive(),
    fuente: Fuente,
    parteEntidad: z.number().int().positive().nullable().optional(),
    parteGeojson: z.unknown().optional(),
    fecha: FechaOpcional,
    propagar: z.boolean().default(true),
    simular: Simular,
  })
  .refine((b) => b.de !== b.a, { message: "origen y destino son la misma entidad", path: ["a"] })
  .refine((b) => b.parteEntidad != null || b.parteGeojson != null, { message: "falta la parte a transferir", path: ["parteEntidad"] });

export async function POST(req: NextRequest) {
  return conIntegridad(async () => {
    const b = await leerCuerpo(req, Body);
    if (!b.ok) return b.res;
    const d = b.data;
    // Los ancestros que añade `propagar` no se miran: la capa de OHM no tiene jerarquía propia.
    if (await entidadFuenteEspejada([d.de, d.a], d.fuente)) return respuestaSoloLectura();
    let parte: unknown = null;
    if (d.parteGeojson != null) {
      const g = validarGeoJSON(d.parteGeojson);
      if (!g.ok) return NextResponse.json({ error: "bad_request", message: g.error }, { status: 400 });
      parte = g.geometria;
    }
    return NextResponse.json(
      await fronteraTransferir(
        { de: d.de, a: d.a, fuente: d.fuente, parteEntidad: d.parteEntidad ?? null, parteGeojson: parte, fecha: d.fecha ?? null, propagar: d.propagar },
        d.simular,
      ),
    );
  });
}
