import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { conIntegridad } from "@/lib/adminErrores";
import { fronteraEspejada, respuestaSoloLectura } from "@/lib/territorios/espejo";
import { fronteraGeojson } from "@/lib/territorios/consulta";
import { fronteraBorrar, fronteraEditar } from "@/lib/territorios/gestion";
import { Rango, Simular, idDe, idInvalido, leerCuerpo, simularDe } from "@/lib/territorios/ruta";
import { conBdNoDisponible } from "@/lib/errorBd";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** El contorno completo (sin simplificar) como Feature GeoJSON, para descargarlo. */
async function leer(_req: NextRequest, ctx: Ctx) {
  const id = await idDe(ctx);
  if (id === null) return idInvalido();
  const f = await fronteraGeojson(id);
  if (!f) return NextResponse.json({ error: "not_found" }, { status: 404 });
  return new NextResponse(f, {
    headers: {
      "Content-Type": "application/geo+json",
      "Content-Disposition": `attachment; filename="contorno-${id}.geojson"`,
      "Cache-Control": "no-store",
    },
  });
}

/** La BD que no contesta a tiempo o sin conexión: 503 con `Retry-After` (`lib/errorBd.ts`). */
export const GET = conBdNoDisponible("bd_no_disponible", leer);

const PatchBody = z
  .object({
    vigencia: Rango.nullable().optional(),
    vigenciaCierta: Rango.nullable().optional(),
    certeza: z.string().max(40).nullable().optional(),
    quitarCierta: z.boolean().default(false),
    simular: Simular,
  })
  .refine((b) => b.vigencia != null || b.vigenciaCierta != null || b.certeza != null || b.quitarCierta, {
    message: "nada que cambiar",
  });

/** Fechas y certeza de un contorno (la forma se cambia poniendo otro). */
export async function PATCH(req: NextRequest, ctx: Ctx) {
  return conIntegridad(async () => {
    const id = await idDe(ctx);
    if (id === null) return idInvalido();
    const b = await leerCuerpo(req, PatchBody);
    if (!b.ok) return b.res;
    const d = b.data;
    if (await fronteraEspejada(id)) return respuestaSoloLectura();
    return NextResponse.json(
      await fronteraEditar(
        id,
        { vigencia: d.vigencia ?? null, vigenciaCierta: d.vigenciaCierta ?? null, certeza: d.certeza ?? null, quitarCierta: d.quitarCierta },
        d.simular,
      ),
    );
  });
}

export async function DELETE(req: NextRequest, ctx: Ctx) {
  return conIntegridad(async () => {
    const id = await idDe(ctx);
    if (id === null) return idInvalido();
    if (await fronteraEspejada(id)) return respuestaSoloLectura();
    return NextResponse.json(await fronteraBorrar(id, simularDe(req)));
  });
}
