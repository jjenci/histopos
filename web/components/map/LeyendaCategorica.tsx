"use client";

import MarcaFuente from "@/components/ui/MarcaFuente";
import { COLOR_SIN_CATEGORIA, type LeyendaCategorica as DatosLeyenda } from "@/lib/core/categoria";
import type { TextosLeyendaCategorica } from "@/lib/core/medida";
import { useT } from "@/lib/i18n/navegacion";

/** Cuántas categorías caben antes de resumir el resto («y N más»). */
const MAX_CATEGORIAS = 8;

const MUESTRA = "inline-block h-3 w-3 rounded-xs border border-border-strong shrink-0";

/**
 * Leyenda de una medida CATEGÓRICA (fase 6, H5): cada categoría presente con su color y cuántas
 * unidades la llevan, «sin categoría conocida» (hay valor, el diccionario no lo conoce), «sin
 * datos» y lo heredado de la unidad que la contiene (el tinte y el borde discontinuo con que lo
 * pinta el mapa). Presentacional: los recuentos los hace `leyendaCategorica`
 * (`lib/core/categoria.ts`).
 *
 * Una lente que pinta por unidad (`DescriptorLente.deUnidades`, la de Gobierno; fase 6, H7) trae sus
 * propios `textos`, dice de dónde salen los datos (`atribucion`) y, sin nada que contar, si aún se
 * está pidiendo o no hay nada.
 */
export default function LeyendaCategorica({
  titulo,
  datos,
  textos = null,
  atribucion = [],
  cargando = false,
}: {
  titulo: string;
  datos: DatosLeyenda;
  textos?: TextosLeyendaCategorica | null;
  atribucion?: readonly string[];
  cargando?: boolean;
}) {
  const t = useT();
  const visibles = datos.entradas.slice(0, MAX_CATEGORIAS);
  const resto = datos.entradas.length - visibles.length;
  return (
    <div data-testid="leyenda-categorica">
      <div className="font-semibold uppercase tracking-wide text-2xs text-fg-subtle">{titulo}</div>
      <div className="mt-1 flex flex-col gap-0.5">
        {textos && visibles.length === 0 && datos.sinCategoria === 0 && (
          <span className="text-fg-subtle">{t(cargando ? textos.cargando : textos.vacia)}</span>
        )}
        {visibles.map((e) => (
          <span key={e.valor} className="flex items-center gap-1.5" title={e.etiqueta}>
            <span className={MUESTRA} style={{ background: e.color }} />
            <span className="min-w-0 truncate text-fg">{e.rotulo}</span>
            <span className="ml-auto num text-2xs text-fg-subtle">{e.n}</span>
          </span>
        ))}
        {resto > 0 && (
          <span className="text-2xs text-fg-subtle">{t(textos?.mas ?? "leyenda.categorica.masCategorias", { count: resto })}</span>
        )}
        {datos.sinCategoria > 0 && (
          <span className="flex items-center gap-1.5">
            <span className={MUESTRA} style={{ background: COLOR_SIN_CATEGORIA }} />
            <span className="text-fg-muted">{t(textos?.sinCategoria ?? "leyenda.categorica.sinCategoria")}</span>
            <span className="ml-auto num text-2xs text-fg-subtle">{datos.sinCategoria}</span>
          </span>
        )}
        {datos.sinDato > 0 && (
          <span className="flex items-center gap-1.5">
            {/* Sin relleno y con borde: como el mapa pinta lo que no tiene dato (§4.2.4). */}
            <MarcaFuente patron={null} vacia />
            <span className="text-fg-subtle">{t(textos?.sinDato ?? "leyenda.categorica.sinDato")}</span>
            <span className="ml-auto num text-2xs text-fg-subtle">{datos.sinDato}</span>
          </span>
        )}
        {datos.heredadas > 0 && (
          <span className="mt-0.5 flex items-start gap-1.5" data-testid="leyenda-categorica-heredado">
            <MarcaFuente patron={null} heredado className="mt-px" />
            <span className="text-2xs leading-snug text-fg-muted">{t(textos?.heredado ?? "leyenda.categorica.heredado")}</span>
            <span className="ml-auto num text-2xs text-fg-subtle">{datos.heredadas}</span>
          </span>
        )}
      </div>
      {textos && atribucion.length > 0 && (
        <div className="mt-1 text-2xs text-fg-subtle" data-testid="leyenda-categorica-atribucion">
          {t(textos.fuente, { fuentes: atribucion.join(" · ") })}
        </div>
      )}
    </div>
  );
}
