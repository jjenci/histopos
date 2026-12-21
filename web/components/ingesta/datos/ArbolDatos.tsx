"use client";

// ─────────────────────────────────────────────────────────────────────────────
// Carril de navegación: toda la BD en dos árboles.
//
// **Bruto** sigue el orden en que se produce el dato (fuente → documento →
// snapshot → run → sin mapear), no el alfabético, porque ese orden *es* la
// explicación de cómo llega un dato hasta aquí.
//
// **Normalizado** agrupa por esquema, que es como está organizado de verdad.
// ─────────────────────────────────────────────────────────────────────────────

import { etiquetaCatalogo } from "@/lib/i18n/catalogo";
import { Link, useLocale, usePathname, useT } from "@/lib/i18n/navegacion";
import { compacto } from "@/lib/ingesta/estado";
import type { MetaObjeto } from "@/lib/ingesta/tipos";

const ORDEN_BRUTO = [
  "raw_source",
  "raw_document",
  "raw_snapshot",
  "normalization_run",
  "unmapped_record",
];

export function ArbolDatos({ objetos }: { objetos: MetaObjeto[] }) {
  const t = useT();
  const pathname = usePathname();
  const activos = objetos.filter((o) => o.activo);

  const bruto = ORDEN_BRUTO.map((c) => activos.find((o) => o.clave === c)).filter(
    (o): o is MetaObjeto => Boolean(o),
  );

  const normalizado = new Map<string, MetaObjeto[]>();
  for (const o of activos) {
    if (o.grupo === "bruto") continue;
    const esquema = o.clase === "nativo" ? "nativos" : (o.esquema_fisico ?? "otros");
    normalizado.set(esquema, [...(normalizado.get(esquema) ?? []), o]);
  }

  return (
    <nav className="w-64 shrink-0 border-r border-border overflow-y-auto p-2 text-xs flex flex-col gap-3">
      <Grupo titulo={t("ingestaUi.arbol.bruto")} ayuda={t("ingestaUi.arbol.brutoAyuda")}>
        {bruto.map((o) => (
          <Enlace key={o.clave} o={o} activo={pathname === `/ingesta/datos/${o.clave}`} />
        ))}
      </Grupo>

      {[...normalizado.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([esquema, lista]) => (
          <Grupo
            key={esquema}
            titulo={
              esquema === "nativos"
                ? t("ingestaUi.arbol.nativos")
                : esquema === "otros"
                  ? t("ingestaUi.arbol.otros")
                  : esquema
            }
          >
            {lista
              .sort((a, b) => a.orden - b.orden)
              .map((o) => (
                <Enlace key={o.clave} o={o} activo={pathname === `/ingesta/datos/${o.clave}`} />
              ))}
          </Grupo>
        ))}
    </nav>
  );
}

function Grupo({
  titulo,
  ayuda,
  children,
}: {
  titulo: string;
  ayuda?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-px">
      <h3 className="text-2xs uppercase tracking-wide text-fg-subtle px-1 pb-0.5" title={ayuda}>
        {titulo}
      </h3>
      {children}
    </section>
  );
}

function Enlace({ o, activo }: { o: MetaObjeto; activo: boolean }) {
  const locale = useLocale();
  return (
    <Link
      href={`/ingesta/datos/${o.clave}`}
      className={`flex items-center gap-1.5 rounded px-1.5 py-1 ${
        activo ? "bg-accent-soft/50 text-fg" : "text-fg-muted hover:bg-surface-2"
      }`}
      title={etiquetaCatalogo("meta_objeto", o.clave, "descripcion", o.descripcion, locale)}
    >
      <span className="truncate">{etiquetaCatalogo("meta_objeto", o.clave, "label_plur", o.label_plur, locale)}</span>
      <span className="ml-auto text-fg-subtle num text-2xs">
        {/* NULL = la tabla nunca ha pasado por ANALYZE. Decir "0" de algo que
            tiene datos invita a pensar que la ingesta falló. */}
        {o.filas_estimadas === null ? "—" : compacto(o.filas_estimadas, locale)}
      </span>
    </Link>
  );
}
