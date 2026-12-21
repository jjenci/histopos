"use client";

// ─────────────────────────────────────────────────────────────────────────────
// Grid genérico, dirigido por `meta.campo`. El mismo componente sirve para
// navegar `raw.raw_snapshots` y para editar registros nativos: lo que cambia son
// las filas del metamodelo, no el código.
//
// Dos reglas de coste, visibles en la UI porque también son de producto:
//   · Si el objeto exige un filtro (tabla particionada, tabla de hechos), aquí
//     no se lanza NINGUNA consulta hasta que está puesto.
//   · El total es aproximado y se dice: viene de `pg_class.reltuples`. Contar de
//     verdad medio millón de filas en cada visita no vale lo que cuesta.
// ─────────────────────────────────────────────────────────────────────────────

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Filter, Search } from "lucide-react";
import { EmptyState } from "@/components/ui/EmptyState";
import { Button } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Spinner";
import { Badge } from "@/components/ui/Badge";
import { mensajeDeError } from "@/lib/adminErroresCliente";
import { etiquetaCatalogo, textoCampo } from "@/lib/i18n/catalogo";
import { useLocale, useT } from "@/lib/i18n/navegacion";
import { compacto } from "@/lib/ingesta/estado";
import { columnasGrid, formatearValor } from "@/lib/ingesta/metamodelo";
import type { MetaObjeto, PaginaRegistros } from "@/lib/ingesta/tipos";

async function getPagina(
  objeto: string,
  params: Record<string, string>,
): Promise<PaginaRegistros> {
  const q = new URLSearchParams(params);
  const r = await fetch(`/api/ingesta/registros/${objeto}?${q}`);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(mensajeDeError(j, r.status)), { codigo: j.error });
  return j;
}

export function GridDatos({
  objeto,
  onSeleccionar,
}: {
  objeto: MetaObjeto;
  onSeleccionar?: (fila: Record<string, unknown>) => void;
}) {
  const t = useT();
  const locale = useLocale();
  const [filtros, setFiltros] = useState<Record<string, string>>({});
  const [busqueda, setBusqueda] = useState("");
  const [paginas, setPaginas] = useState<string[]>([]);

  const exigidos = [
    ...(objeto.particionada_por ? [objeto.particionada_por] : []),
    ...objeto.filtro_obligatorio,
  ];
  const faltan = exigidos.filter((f) => !filtros[f]);

  const cursor = paginas[paginas.length - 1] ?? "";
  const { data, isLoading, error } = useQuery({
    queryKey: ["ingesta", "registros", objeto.clave, filtros, busqueda, cursor],
    queryFn: () =>
      getPagina(objeto.clave, {
        ...filtros,
        ...(busqueda ? { q: busqueda } : {}),
        ...(cursor ? { cursor } : {}),
      }),
    // Sin el filtro obligatorio no se lanza NADA: es lo que impide barrer los
    // ~2 M de filas por elección o el medio millón de observaciones.
    enabled: faltan.length === 0,
  });

  // El rótulo, traducido; las claves de los filtros y los valores no.
  const nombrePlural = etiquetaCatalogo("meta_objeto", objeto.clave, "label_plur", objeto.label_plur, locale);

  if (faltan.length > 0) {
    return (
      <div className="flex-1 flex flex-col gap-3 p-4">
        <FiltrosExigidos
            exigidos={exigidos}
            filtros={filtros}
            // Otro filtro es otra consulta: el cursor de la anterior no vale.
            onCambio={(f) => {
              setFiltros(f);
              setPaginas([]);
            }}
          />
        <EmptyState
          icon={Filter}
          title={t("ingestaUi.grid.elige", { campos: faltan.join(t("ingestaUi.grid.separador")) })}
          hint={
            objeto.particionada_por
              ? t("ingestaUi.grid.particionada", { objeto: nombrePlural, columna: objeto.particionada_por })
              : objeto.filas_estimadas
                ? t("ingestaUi.grid.tieneFilas", { objeto: nombrePlural, filas: compacto(objeto.filas_estimadas, locale) })
                : t("ingestaUi.grid.tieneMuchas", { objeto: nombrePlural })
          }
        />
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex-1 grid place-items-center p-6">
        <EmptyState title={t("ingestaUi.grid.falloConsulta")} hint={(error as Error).message} />
      </div>
    );
  }
  if (isLoading || !data) {
    return (
      <div className="flex-1 grid place-items-center">
        <Spinner />
      </div>
    );
  }

  const columnas = columnasGrid(data.campos);
  const porClave = new Map(data.campos.map((c) => [c.clave, c]));

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <header className="shrink-0 flex items-center gap-2 p-2 border-b border-border">
        {exigidos.length > 0 && (
          <FiltrosExigidos exigidos={exigidos} filtros={filtros} onCambio={setFiltros} />
        )}
        {objeto.campo_etiqueta && (
          <label className="flex items-center gap-1 text-xs text-fg-subtle">
            <Search className="h-3 w-3" />
            <input
              className="border border-border rounded px-1.5 py-1 bg-surface-1 text-fg text-xs w-48"
              value={busqueda}
              placeholder={t("ingestaUi.grid.buscarEn", { campo: objeto.campo_etiqueta })}
              onChange={(e) => {
                setBusqueda(e.target.value);
                setPaginas([]);
              }}
            />
          </label>
        )}
        <span className="ml-auto text-xs text-fg-subtle" title={t("ingestaUi.grid.estimadoAyuda")}>
          {data.total_estimado === null
            ? t("ingestaUi.grid.sinEstimar")
            : t("ingestaUi.grid.filasEstimadas", { filas: compacto(data.total_estimado, locale) })}
        </span>
        {!objeto.editable && (
          <Badge tono="apagado" title={t("ingestaUi.grid.gestionaIngesta")}>
            {t("ingestaUi.grid.soloLectura")}
          </Badge>
        )}
      </header>

      <div className="flex-1 overflow-auto min-h-0">
        {data.filas.length === 0 ? (
          <EmptyState compact title={t("ingestaUi.grid.sinResultados")} />
        ) : (
          <table className="w-full text-xs border-collapse">
            <thead className="sticky top-0 bg-surface-1">
              <tr className="text-left text-fg-subtle border-b border-border">
                {columnas.map((c) => (
                  <th
                    key={c.clave}
                    title={c.ayuda ? textoCampo(objeto.clave, c, "ayuda", locale) : undefined}
                    className={`px-2 py-1.5 font-medium whitespace-nowrap ${c.numerica ? "text-right" : ""}`}
                  >
                    {textoCampo(objeto.clave, c, "label", locale)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.filas.map((fila, i) => (
                <tr
                  key={String(fila[objeto.pk_fisica[0]] ?? i)}
                  onClick={() => onSeleccionar?.(fila)}
                  className={`border-b border-border/60 ${
                    onSeleccionar ? "cursor-pointer hover:bg-surface-2/60" : ""
                  }`}
                >
                  {columnas.map((c) => (
                    <td
                      key={c.clave}
                      className={`px-2 py-1 truncate max-w-xs ${
                        c.numerica ? "text-right num" : ""
                      } text-fg-muted`}
                    >
                      {formatearValor(porClave.get(c.clave)!, fila[c.clave], locale)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <footer className="shrink-0 flex items-center gap-2 p-2 border-t border-border text-xs">
        <Button
          size="sm"
          disabled={paginas.length === 0}
          onClick={() => setPaginas((p) => p.slice(0, -1))}
        >
          {t("ingestaUi.grid.anterior")}
        </Button>
        <Button
          size="sm"
          // Paginación keyset: el cursor es el último valor de orden visto, no
          // un OFFSET. Con OFFSET, avanzar mucho obligaría a Postgres a producir
          // y tirar todas las filas anteriores, y se desincronizaría al llegar
          // filas nuevas entre dos páginas.
          disabled={!data.cursor}
          onClick={() => data.cursor && setPaginas((p) => [...p, data.cursor!])}
        >
          {t("ingestaUi.grid.siguiente")}
        </Button>
        <span className="text-fg-subtle">
          {t("ingestaUi.grid.pie", { filas: data.filas.length, pagina: paginas.length + 1 })}
        </span>
      </footer>
    </div>
  );
}

function FiltrosExigidos({
  exigidos,
  filtros,
  onCambio,
}: {
  exigidos: string[];
  filtros: Record<string, string>;
  onCambio: (f: Record<string, string>) => void;
}) {
  return (
    <div className="flex items-center gap-2 flex-wrap">
      {exigidos.map((f) => (
        <label key={f} className="flex items-center gap-1 text-xs text-fg-subtle">
          <Filter className="h-3 w-3 text-warning" />
          {f}
          <input
            className="border border-border rounded px-1.5 py-1 bg-surface-1 text-fg text-xs w-44"
            value={filtros[f] ?? ""}
            onChange={(e) => onCambio({ ...filtros, [f]: e.target.value })}
          />
        </label>
      ))}
    </div>
  );
}
