"use client";

// ─────────────────────────────────────────────────────────────────────────────
// Un objeto: sus campos y, si es nativo, sus registros con sus relaciones.
//
// Es donde se cierra el círculo que pedía el encargo: dar de alta un Objeto,
// definirle Campos, crear Registros y relacionarlos con lo que ya existe
// (municipios, partidos) sin escribir una sola migración.
// ─────────────────────────────────────────────────────────────────────────────

import { use, useState } from "react";
import { Link, useLocale, useT } from "@/lib/i18n/navegacion";
import { mensajeDeError } from "@/lib/adminErroresCliente";
import { etiquetaCatalogo, textoCampo } from "@/lib/i18n/catalogo";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Spinner } from "@/components/ui/Spinner";
import { CamposAdmin } from "@/components/ingesta/modelo/CamposAdmin";
import { FormularioRegistro } from "@/components/ingesta/modelo/FormularioRegistro";
import { PanelRelaciones } from "@/components/ingesta/modelo/PanelRelaciones";
import { formatearValor } from "@/lib/ingesta/metamodelo";
import type { MetaCampo, MetaObjeto, PaginaRegistros } from "@/lib/ingesta/tipos";

export default function ObjetoModeloPage({ params }: { params: Promise<{ objeto: string }> }) {
  const { objeto: clave } = use(params);
  const t = useT();
  const locale = useLocale();
  const qc = useQueryClient();
  const [creando, setCreando] = useState(false);
  const [sel, setSel] = useState<Record<string, unknown> | null>(null);
  const [error, setError] = useState<string | null>(null);

  const { data, isLoading } = useQuery<{ objeto: MetaObjeto; campos: MetaCampo[] }>({
    queryKey: ["ingesta", "meta", "objeto", clave],
    queryFn: async () => {
      const r = await fetch(`/api/ingesta/meta/objetos/${clave}`);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    },
  });

  const KEY_REG = ["ingesta", "registros", clave];
  const { data: pagina } = useQuery<PaginaRegistros>({
    queryKey: KEY_REG,
    queryFn: async () => {
      const r = await fetch(`/api/ingesta/registros/${clave}?limite=100`);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    },
    enabled: data?.objeto.clase === "nativo",
  });

  const crearM = useMutation({
    mutationFn: async (v: { datos: Record<string, unknown>; clave_natural?: string }) => {
      const r = await fetch(`/api/ingesta/registros/${clave}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(v),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(mensajeDeError(j, r.status));
      return j;
    },
    onSuccess: () => {
      setCreando(false);
      setError(null);
      qc.invalidateQueries({ queryKey: KEY_REG });
    },
    onError: (e: Error) => setError(e.message),
  });

  if (isLoading || !data) {
    return (
      <main className="flex-1 grid place-items-center">
        <Spinner />
      </main>
    );
  }

  const { objeto, campos } = data;
  const nativo = objeto.clase === "nativo";

  return (
    <main className="flex-1 overflow-auto p-4 max-w-6xl w-full flex flex-col gap-4">
      <header className="flex items-baseline gap-2">
        <Link href="/ingesta/modelo" className="text-xs text-fg-subtle hover:text-fg">
          {t("ingestaUi.modelo.volver")}
        </Link>
        <h1 className="text-lg font-semibold text-fg">
          {etiquetaCatalogo("meta_objeto", objeto.clave, "label_plur", objeto.label_plur, locale)}
        </h1>
        <span className="text-xs font-mono text-fg-subtle">{objeto.clave}</span>
        {nativo ? (
          <Badge tono="acento">{t("ingestaUi.objetos.nativo")}</Badge>
        ) : (
          <Badge tono="apagado">{t("ingestaUi.objetos.mapeado")}</Badge>
        )}
        <Link
          href={`/ingesta/datos/${objeto.clave}`}
          className="ml-auto text-xs text-accent hover:underline"
        >
          {t("ingestaUi.modelo.verDatos")}
        </Link>
      </header>

      {error && (
        <div className="text-sm text-danger bg-danger/10 rounded px-3 py-2">{error}</div>
      )}

      <section>
        <h2 className="text-sm font-medium text-fg mb-2">{t("ingestaUi.objetos.campos")}</h2>
        <CamposAdmin objetoClave={clave} />
      </section>

      {nativo && (
        <section>
          <div className="flex items-center gap-2 mb-2">
            <h2 className="text-sm font-medium text-fg">{t("ingestaUi.modelo.registros")}</h2>
            <Button size="sm" variant="primary" onClick={() => setCreando((c) => !c)}>
              <Plus className="h-3 w-3" />
              {t("ingestaUi.modelo.nuevo")}
            </Button>
          </div>

          {creando && (
            <div className="border border-dashed border-border rounded p-3 mb-2 max-w-lg">
              <FormularioRegistro
                objeto={objeto}
                campos={campos}
                enviando={crearM.isPending}
                onGuardar={(datos, clave_natural) => crearM.mutate({ datos, clave_natural })}
                onCancelar={() => setCreando(false)}
              />
            </div>
          )}

          <div className="flex gap-4">
            <div className="flex-1 min-w-0">
              {!pagina || pagina.filas.length === 0 ? (
                <EmptyState
                  compact
                  title={t("ingestaUi.modelo.sinRegistros")}
                  hint={t("ingestaUi.modelo.sinRegistrosPista")}
                />
              ) : (
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="text-left text-fg-subtle border-b border-border">
                      <th className="px-2 py-1.5 font-medium">{t("ingestaUi.campos.clave")}</th>
                      {campos
                        .filter((c) => c.activo && c.en_listado)
                        .map((c) => (
                          <th key={c.clave} className="px-2 py-1.5 font-medium">
                            {textoCampo(objeto.clave, c, "label", locale)}
                          </th>
                        ))}
                    </tr>
                  </thead>
                  <tbody>
                    {pagina.filas.map((f) => (
                      <tr
                        key={String(f.id)}
                        onClick={() => setSel(f)}
                        className={`border-b border-border/60 cursor-pointer hover:bg-surface-2/60 ${
                          sel?.id === f.id ? "bg-accent-soft/40" : ""
                        }`}
                      >
                        <td className="px-2 py-1 text-fg">
                          {String(f.clave_natural ?? String(f.id).slice(0, 8))}
                        </td>
                        {campos
                          .filter((c) => c.activo && c.en_listado)
                          .map((c) => (
                            <td key={c.clave} className="px-2 py-1 text-fg-muted truncate max-w-xs">
                              {formatearValor(c, f[c.clave], locale)}
                            </td>
                          ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            <aside className="w-96 shrink-0">
              <h3 className="text-xs font-medium text-fg-muted mb-1">{t("ingestaUi.modelo.relacionesTitulo")}</h3>
              {sel?.entity_id ? (
                <PanelRelaciones entityId={String(sel.entity_id)} />
              ) : (
                <EmptyState
                  compact
                  title={t("ingestaUi.modelo.eligeRegistro")}
                  hint={t("ingestaUi.modelo.eligeRegistroPista")}
                />
              )}
            </aside>
          </div>
        </section>
      )}
    </main>
  );
}
