import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { conIntegridad } from "@/lib/adminErrores";
import { crear } from "@/lib/territorios/gestion";
import { FechaOpcional, Fuente, Simular, leerCuerpo } from "@/lib/territorios/ruta";

export const dynamic = "force-dynamic";

// Alta de una entidad (país o subnivel), opcionalmente colgada de un padre en una
// fuente y con sus códigos. Con ISO alfa-2 y alfa-3 se da también de alta en
// world.country; bajo la cadena española, en geo.* en cuanto tenga código INE y contorno.
const Body = z
  .object({
    nombre: z.string().trim().min(1).max(200),
    tipo: z.enum(["territorio", "agrupacion", "asentamiento"]).default("territorio"),
    desde: FechaOpcional,
    padre: z.number().int().positive().nullable().optional(),
    fuente: Fuente.nullable().optional(),
    codigos: z
      .array(z.object({ esquema: z.string().trim().min(1).max(60), codigo: z.string().trim().min(1).max(80), primario: z.boolean().optional() }))
      .max(20)
      .default([]),
    simular: Simular,
  })
  .refine((b) => b.padre == null || !!b.fuente, { message: "con padre hace falta la fuente de la jerarquía", path: ["fuente"] });

export async function POST(req: NextRequest) {
  return conIntegridad(async () => {
    const b = await leerCuerpo(req, Body);
    if (!b.ok) return b.res;
    const d = b.data;
    const r = await crear(
      { nombre: d.nombre, tipo: d.tipo, desde: d.desde ?? null, padre: d.padre ?? null, fuente: d.fuente ?? null, codigos: d.codigos },
      d.simular,
    );
    return NextResponse.json(r, { status: d.simular ? 200 : 201 });
  });
}
