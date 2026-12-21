import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { conIntegridad } from "@/lib/adminErrores";
import { entidadFuenteEspejada, respuestaSoloLectura } from "@/lib/territorios/espejo";
import { fronteraDerivar } from "@/lib/territorios/gestion";
import { FechaOpcional, Fuente, Simular, leerCuerpo } from "@/lib/territorios/ruta";

export const dynamic = "force-dynamic";

/** Contorno = unión de los de sus hijos vigentes (jerarquía de una fuente, formas de esa u otra). */
const Body = z.object({
  entidad: z.number().int().positive(),
  fuenteJerarquia: Fuente,
  fuenteFrontera: Fuente.nullable().optional(),
  desde: FechaOpcional,
  modo: z.enum(["version", "correccion"]).default("version"),
  simular: Simular,
});

export async function POST(req: NextRequest) {
  return conIntegridad(async () => {
    const b = await leerCuerpo(req, Body);
    if (!b.ok) return b.res;
    const d = b.data;
    if (await entidadFuenteEspejada([d.entidad], d.fuenteFrontera ?? d.fuenteJerarquia)) return respuestaSoloLectura();
    return NextResponse.json(
      await fronteraDerivar(
        { entidad: d.entidad, fuenteJerarquia: d.fuenteJerarquia, fuenteFrontera: d.fuenteFrontera ?? null, desde: d.desde ?? null, modo: d.modo },
        d.simular,
      ),
    );
  });
}
