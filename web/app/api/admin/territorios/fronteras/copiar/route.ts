import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { conIntegridad } from "@/lib/adminErrores";
import { entidadFuenteEspejada, respuestaSoloLectura } from "@/lib/territorios/espejo";
import { fronteraCopiar } from "@/lib/territorios/gestion";
import { FechaOpcional, Fuente, Simular, leerCuerpo } from "@/lib/territorios/ruta";

export const dynamic = "force-dynamic";

/** Copia el contorno vigente de una fuente a otra (p. ej. IGN → CGAZ). */
const Body = z
  .object({
    entidad: z.number().int().positive(),
    origen: Fuente,
    destino: Fuente,
    desde: FechaOpcional,
    modo: z.enum(["version", "correccion"]).default("version"),
    simular: Simular,
  })
  .refine((b) => b.origen !== b.destino, { message: "origen y destino son la misma fuente", path: ["destino"] });

export async function POST(req: NextRequest) {
  return conIntegridad(async () => {
    const b = await leerCuerpo(req, Body);
    if (!b.ok) return b.res;
    const d = b.data;
    // El origen puede ser OHM (solo se lee); el destino no.
    if (await entidadFuenteEspejada([d.entidad], d.destino)) return respuestaSoloLectura();
    return NextResponse.json(
      await fronteraCopiar({ entidad: d.entidad, origen: d.origen, destino: d.destino, desde: d.desde ?? null, modo: d.modo }, d.simular),
    );
  });
}
