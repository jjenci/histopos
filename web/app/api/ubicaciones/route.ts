import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { RE_AS_OF, fechaDeAsOf, fechaPostgres } from "@/lib/core/asOf";
import { leerClave } from "@/lib/core/clave";
import { AVISO_SIN_UBICACIONES, OBJETOS_UBICACIONES, conObjetoOpcional } from "@/lib/esquemaOpcional";
import { esErrorTransitorioBd, respuestaNoDisponible } from "@/lib/errorBd";
import { respuestaJson } from "@/lib/respuestaJson";
import {
  CAMPOS_UBICACION,
  LIMITE_BUSQUEDA,
  MAX_NIVELES_PROPIOS,
  leerUbicaciones,
  type CampoUbicacion,
} from "@/lib/territorios/ubicaciones";

export const dynamic = "force-dynamic";

const Parametros = z.object({
  // Tokens de `lib/core/clave` (`id:N`, `esquema:codigo`, `nivel:codigo`); se leen abajo.
  ambito: z.string().optional(),
  padre: z.string().optional(),
  // Un id de `geo.cartografia`; si no existe, 400 (lo dice la BD).
  cartografia: z.string().regex(/^[a-z0-9_]{1,64}$/).optional(),
  asOf: z.string().regex(RE_AS_OF).optional(),
  // Profundidad declarada: país 0, subregión −1, región −2, el primer nivel bajo el país 1.
  nivel: z.string().regex(/^-?\d{1,2}$/).optional(),
  // Lo escrito para buscar: al menos 2 caracteres (con 1 el resultado no informa y el barrido
  // cuesta lo mismo que con 10).
  q: z.string().trim().min(2).max(80).optional(),
  // Ubicaciones halladas como mucho (solo con `q`).
  limite: z.coerce.number().int().min(1).max(50).optional(),
  lang: z.enum(["en"]).optional(),
  // De cada ubicación, solo su clave y estos campos (separados por comas; sin `q`).
  campos: z.string().regex(/^[A-Za-z]+(,[A-Za-z]+)*$/).optional(),
  // En el mundo: los ámbitos con cartografía propia y lo que servirían sus N primeros niveles.
  propios: z.coerce.number().int().min(0).max(MAX_NIVELES_PROPIOS).optional(),
});

const malo = (message: string) => NextResponse.json({ error: "bad_request", message }, { status: 400 });

/**
 * Las ubicaciones por niveles de un ámbito, en una cartografía y una fecha (fase 3, S2): la
 * jerarquía general sobre el modelo único, por ámbito y cartografía, que sustituye a
 * `/api/subregiones` (fase 3, C4), `/api/ccaa` (C5b) y `/api/hierarchy` (C9b).
 *
 * `GET /api/ubicaciones?ambito=<token>&cartografia=<id>&asOf=<año|fecha>[&nivel=<profundidad>][&padre=<token>][&lang=en]`
 * `GET /api/ubicaciones?q=<texto>[&ambito=…][&padre=…][&nivel=…][&limite=N][&lang=en]` (búsqueda, S8;
 * la del buscador universal desde C12c, que sustituye a `/api/buscar`)
 * `GET /api/ubicaciones?nivel=<p>&campos=padre&propios=N[&lang=en]` (la jerarquía del cliente, C9c)
 *
 * `campos` (sin `q`): de cada ubicación, solo su clave y esos campos. `propios` (en el mundo, sin
 * ámbito, padre ni `q`): los ámbitos con cartografía propia (`ambitosPropios`) y, con N ≥ 1, lo que
 * servirían `?ambito=<él>` y sus niveles siguientes hasta el N (`respuestas`): la jerarquía del
 * cliente en UNA petición, sin esperas encadenadas.
 *
 * `{ ambito, cartografia: {id, conFecha}, niveles: [{clave, etiqueta, …, nivelDato}],
 *    ubicaciones: [{clave, nombre, codigo, esquema, padre, nHijos, profundidad
 *                   [, camino, etiqueta, exacto, prefijo]}] }`
 *
 * Sin `ambito`, el mundo: sus niveles y sus raíces. Sin `nivel`, el primer nivel bajo el ámbito
 * (o bajo `padre`). Sin `asOf`, hoy. La forma de la respuesta, la regla del código y el tope, en
 * `lib/territorios/ubicaciones.ts`. Una lista por encima del tope es un 413 con la cuenta.
 *
 * Con `q`, `ubicaciones` son las que casan por nombre o código en el ámbito (o bajo `padre`) y en
 * él mismo, en todos sus niveles o en `nivel`, ordenadas y como mucho `limite` (20; tope 50), cada
 * una por su entidad canónica con su `camino` de antepasados, la etiqueta de su nivel y sus marcas de
 * orden. Sin ámbito, padre ni nivel, la búsqueda general (el mundo y los ámbitos con cartografía
 * propia). La regla, en la cabecera de `lib/territorios/ubicaciones.ts`.
 */
export async function GET(req: NextRequest) {
  const parsed = Parametros.safeParse(Object.fromEntries(req.nextUrl.searchParams.entries()));
  if (!parsed.success) {
    return NextResponse.json({ error: "bad_request", issues: parsed.error.issues }, { status: 400 });
  }
  const { ambito, padre, cartografia, asOf, nivel, q, limite, lang, campos, propios } = parsed.data;
  if (limite !== undefined && q === undefined) return malo("limite va con q");
  const listaCampos = campos === undefined ? null : [...new Set(campos.split(","))];
  if (listaCampos && q !== undefined) return malo("campos va sin q");
  const desconocido = listaCampos?.find((c) => !(CAMPOS_UBICACION as readonly string[]).includes(c));
  if (desconocido !== undefined) return malo(`campo desconocido: ${desconocido} (${CAMPOS_UBICACION.join(", ")})`);
  if (propios !== undefined && (ambito !== undefined || padre !== undefined || q !== undefined)) {
    return malo("propios va sin ambito, padre ni q");
  }
  const claveAmbito = ambito === undefined ? null : leerClave(ambito);
  if (ambito !== undefined && !claveAmbito) return malo("ambito no es una clave (id:N, esquema:codigo o nivel:codigo)");
  const clavePadre = padre === undefined ? null : leerClave(padre);
  if (padre !== undefined && !clavePadre) return malo("padre no es una clave (id:N, esquema:codigo o nivel:codigo)");
  let fecha: string | null = null;
  if (asOf !== undefined) {
    const leida = fechaDeAsOf(asOf);
    if (!leida) return malo("asOf no es un año ni una fecha que exista");
    fecha = fechaPostgres(leida);
  }

  let r: Awaited<ReturnType<typeof leerUbicaciones>> | null;
  try {
    r = await conObjetoOpcional(
      OBJETOS_UBICACIONES,
      () =>
        leerUbicaciones({
          ambito: claveAmbito?.clave ?? null,
          campos: listaCampos as CampoUbicacion[] | null,
          propios: propios ?? null,
          padre: clavePadre?.clave ?? null,
          cartografia: cartografia ?? null,
          fecha,
          nivel: nivel === undefined ? null : Number(nivel),
          locale: lang ?? "es",
          q: q ?? null,
          limite: limite ?? LIMITE_BUSQUEDA,
          senal: req.signal,
        }),
      null,
    );
  } catch (e) {
    // Tiempo agotado (la búsqueda en la BD tiene `TIEMPO_BUSQUEDA_BD`), sin conexión o sobrecarga:
    // 503 con Retry-After, nunca un resultado a medias.
    if (esErrorTransitorioBd(e)) return respuestaNoDisponible("ubicaciones_no_disponibles");
    throw e;
  }
  if (r === null) {
    return NextResponse.json({ error: "esquema_pendiente", message: AVISO_SIN_UBICACIONES }, { status: 503 });
  }
  if (!r.ok) {
    return NextResponse.json({ error: r.error, message: r.mensaje, ...r.detalle }, { status: r.estado });
  }
  // Como las geometrías: la jerarquía cambia con una carga, no con el uso. Gzip y ETag. Una búsqueda,
  // poco: lo que vale el índice en memoria del que sale (`VIGENCIA_INDICE_MS`, 10 min).
  return respuestaJson(req, JSON.stringify(r.respuesta), {
    "Cache-Control": q === undefined ? "public, max-age=3600, s-maxage=86400" : "public, max-age=60, s-maxage=600",
  });
}
