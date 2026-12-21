"use client";

// ─────────────────────────────────────────────────────────────────────────────
// CRUD de la taxonomía de Indicadores (`indicadores.indicador`), con la plantilla de
// Administración (§6.11). Las observaciones y series vienen de la ingesta (no editables
// aquí); se muestra el nº de series, que es también lo que impide borrar.
//
// Cada indicador declara su magnitud y su regla de agregación (migración 161): sin ellas un
// grupo de territorios no sabe si sumar, promediar o dejar el hueco. Con media ponderada,
// además, el peso (una medida que se suma), su expresión y los ejes que hereda. Las
// restricciones son las de la 161 (`fallosRegla`), las mismas que comprueba la ruta.
// ─────────────────────────────────────────────────────────────────────────────

import { useId } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { IndicadorCatalogo, VocabularioDimensiones } from "@/lib/types";
import type { ClaveI18n } from "@/lib/i18n";
import { useT, type TFn } from "@/lib/i18n/navegacion";
import { MAGNITUDES_LISTA, MODOS_LISTA, type Magnitud, type ModoAgregacion } from "@/lib/core/metaDato";
import { CAMPO_DEL_FALLO, fallosRegla, type FalloRegla, type ReglaIndicadorAdmin } from "@/lib/core/reglaAgregacion";
import { cn } from "@/components/ui/cn";
import { enviar, leerJSON } from "./api";
import {
  CLASE_CONTROL,
  PlantillaCrud,
  type Borrador,
  type CampoCrud,
  type ColumnaCrud,
  type ControlPropio,
} from "./PlantillaCrud";

const KEY = ["admin", "indicadores"];
const KEY_VOCABULARIO = ["admin", "dimensiones"];

type Clave =
  | "codigo"
  | "nombre"
  | "unidad_defecto"
  | "descripcion"
  | "magnitud"
  | "agregacion"
  | "peso_indicador"
  | "peso_dimensiones"
  | "peso_hereda";

const ROTULO_MAGNITUD: Record<Magnitud, ClaveI18n> = {
  extensiva: "admin.indicadores.magnitudes.extensiva",
  intensiva: "admin.indicadores.magnitudes.intensiva",
  indice: "admin.indicadores.magnitudes.indice",
};
const ROTULO_REGLA: Record<ModoAgregacion, ClaveI18n> = {
  suma: "admin.indicadores.reglas.suma",
  media_ponderada: "admin.indicadores.reglas.media_ponderada",
  no_agregable: "admin.indicadores.reglas.no_agregable",
};
const MENSAJE_FALLO: Partial<Record<FalloRegla, ClaveI18n>> = {
  media_no_intensiva: "admin.indicadores.falloMediaNoIntensiva",
  indice_agregable: "admin.indicadores.falloIndiceAgregable",
  peso_propio: "admin.indicadores.pesoPropio",
};

// ── La regla en el borrador (texto) ──────────────────────────────────────────
// `peso_dimensiones`: «eje=valor» separados por «;», por eje; `peso_hereda`: ejes separados
// por «,», ordenados. Ordenados para que dos formularios iguales den la misma huella.

function codificarDimensiones(d: Readonly<Record<string, string>>): string {
  return Object.keys(d)
    .sort()
    .map((k) => `${k}=${d[k]}`)
    .join(";");
}

function decodificarDimensiones(texto: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const par of texto.split(";")) {
    const i = par.indexOf("=");
    if (i > 0 && i < par.length - 1) out[par.slice(0, i)] = par.slice(i + 1);
  }
  return out;
}

const codificarEjes = (ejes: readonly string[]) => [...new Set(ejes)].sort().join(",");
const decodificarEjes = (texto: string) => texto.split(",").filter(Boolean);

const esMagnitud = (v: string): v is Magnitud => (MAGNITUDES_LISTA as readonly string[]).includes(v);
const esModo = (v: string): v is ModoAgregacion => (MODOS_LISTA as readonly string[]).includes(v);
const esMedia = (b: Borrador<Clave>) => b.agregacion === "media_ponderada";

/** La regla del formulario, como la recibe la API. El peso solo cuenta con media ponderada. */
function reglaDeBorrador(b: Borrador<Clave>): ReglaIndicadorAdmin | null {
  if (!esMagnitud(b.magnitud) || !esModo(b.agregacion)) return null;
  const media = esMedia(b);
  return {
    magnitud: b.magnitud,
    agregacion: b.agregacion,
    peso_indicador: media && b.peso_indicador ? b.peso_indicador : null,
    peso_dimensiones: media ? decodificarDimensiones(b.peso_dimensiones) : {},
    peso_hereda: media ? decodificarEjes(b.peso_hereda) : [],
  };
}

/** El primer fallo de la regla que se achaca a `campo`, como texto, o `null`. */
function falloEn(b: Borrador<Clave>, campo: keyof ReglaIndicadorAdmin, t: TFn): string | null {
  const regla = reglaDeBorrador(b);
  if (!regla) return null;
  for (const f of fallosRegla(regla, b.codigo || undefined)) {
    const clave = MENSAJE_FALLO[f];
    if (clave && CAMPO_DEL_FALLO[f] === campo) return t(clave);
  }
  return null;
}

function rotuloRegla(i: IndicadorCatalogo, t: TFn): string {
  if (!i.agregacion) return t("admin.indicadores.sinRegla");
  const regla = t(ROTULO_REGLA[i.agregacion]);
  return i.agregacion === "media_ponderada" && i.peso_indicador
    ? t("admin.indicadores.reglaConPeso", { regla, peso: i.peso_indicador })
    : regla;
}

// ── Controles del peso ───────────────────────────────────────────────────────

/** Un selector por eje del vocabulario: el valor que fija la expresión del peso, o ninguno. */
function SelectorPesoDimensiones({
  control,
  vocabulario,
}: {
  control: ControlPropio;
  vocabulario: VocabularioDimensiones;
}) {
  const t = useT();
  const base = useId();
  const dims = decodificarDimensiones(control.valor);
  // Un eje guardado que ya no está en el vocabulario se sigue viendo (y se puede quitar).
  const ejes = [
    ...vocabulario.map((e) => ({ clave: e.clave, nombre: e.nombre, valores: e.valores.map((v) => ({ valor: v.valor, nombre: v.nombre })) })),
    ...Object.keys(dims)
      .filter((k) => !vocabulario.some((e) => e.clave === k))
      .map((k) => ({ clave: k, nombre: k, valores: [{ valor: dims[k], nombre: dims[k] }] })),
  ];
  const cambiar = (eje: string, valor: string) => {
    const siguiente = { ...dims };
    if (valor) siguiente[eje] = valor;
    else delete siguiente[eje];
    control.alCambiar(codificarDimensiones(siguiente));
  };
  return (
    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
      {ejes.map((eje, n) => {
        const id = n === 0 ? control.id : `${base}-${eje.clave}`;
        return (
          <div key={eje.clave} className="flex min-w-0 flex-col gap-0.5">
            <label htmlFor={id} className="text-xs text-fg-muted">
              {eje.nombre}
            </label>
            <select
              id={id}
              value={dims[eje.clave] ?? ""}
              onChange={(e) => cambiar(eje.clave, e.target.value)}
              onBlur={control.alSalir}
              className={CLASE_CONTROL}
            >
              <option value="">{t("admin.indicadores.pesoDimensionLibre")}</option>
              {eje.valores.map((v) => (
                <option key={v.valor} value={v.valor}>
                  {v.nombre}
                </option>
              ))}
            </select>
          </div>
        );
      })}
    </div>
  );
}

/** Una casilla por eje del vocabulario: los que la expresión pedida pasa al peso. */
function SelectorPesoHereda({ control, vocabulario }: { control: ControlPropio; vocabulario: VocabularioDimensiones }) {
  const base = useId();
  const marcados = new Set(decodificarEjes(control.valor));
  const ejes = [
    ...vocabulario.map((e) => ({ clave: e.clave, nombre: e.nombre })),
    ...[...marcados].filter((k) => !vocabulario.some((e) => e.clave === k)).map((k) => ({ clave: k, nombre: k })),
  ];
  const alternar = (eje: string, marcado: boolean) => {
    const siguiente = new Set(marcados);
    if (marcado) siguiente.add(eje);
    else siguiente.delete(eje);
    control.alCambiar(codificarEjes([...siguiente]));
  };
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1">
      {ejes.map((eje, n) => {
        const id = n === 0 ? control.id : `${base}-${eje.clave}`;
        return (
          <label key={eje.clave} htmlFor={id} className="inline-flex items-center gap-1.5 text-xs text-fg">
            <input
              id={id}
              type="checkbox"
              checked={marcados.has(eje.clave)}
              onChange={(e) => alternar(eje.clave, e.target.checked)}
              onBlur={control.alSalir}
              className="h-3.5 w-3.5 accent-accent"
            />
            {eje.nombre}
          </label>
        );
      })}
    </div>
  );
}

// ── La entidad ───────────────────────────────────────────────────────────────

export default function IndicadoresAdmin({ id }: { id?: string }) {
  const t = useT();
  const qc = useQueryClient();
  const { data: catalogo, error, refetch } = useQuery({
    queryKey: KEY,
    queryFn: () => leerJSON<IndicadorCatalogo[]>("/api/admin/indicadores"),
  });
  const { data: vocabulario, error: errorVocabulario } = useQuery({
    queryKey: KEY_VOCABULARIO,
    queryFn: () => leerJSON<VocabularioDimensiones>("/api/admin/dimensiones"),
    staleTime: 5 * 60 * 1000,
  });
  const lista = catalogo ?? [];
  const ejes = vocabulario ?? [];
  const sinVocabulario = errorVocabulario ? t("admin.indicadores.sinVocabulario") : undefined;

  // El peso de una media ponderada: una medida que se suma (y no el propio indicador).
  const sumables = lista.filter((i) => i.agregacion === "suma" && i.codigo !== id);
  const pesoActual = id ? lista.find((i) => i.codigo === id)?.peso_indicador : null;
  // Un indicador que es el peso de otros tiene que seguir sumándose (la ruta lo comprueba
  // también contra las reglas por eje y por expresión, que esta lista no trae).
  const pesoEnUso = (b: Borrador<Clave>): string | null => {
    if (!b.codigo || !b.agregacion || b.agregacion === "suma") return null;
    const usos = lista.filter((i) => i.peso_indicador === b.codigo && i.codigo !== b.codigo).map((i) => i.codigo);
    return usos.length ? t("admin.indicadores.pesoEnUso", { codigo: b.codigo, usos: usos.join(", ") }) : null;
  };
  const opcionesPeso = [
    { valor: "", etiqueta: t("admin.indicadores.elegir") },
    ...sumables.map((i) => ({ valor: i.codigo, etiqueta: `${i.nombre} (${i.codigo})` })),
    // El peso guardado se ve aunque ya no se sume (y el campo lo marca).
    ...(pesoActual && !sumables.some((i) => i.codigo === pesoActual) ? [{ valor: pesoActual, etiqueta: pesoActual }] : []),
  ];

  const columnas: ColumnaCrud<IndicadorCatalogo>[] = [
    { clave: "codigo", etiqueta: t("admin.indicadores.codigo"), valor: (i) => i.codigo, mono: true },
    { clave: "nombre", etiqueta: t("admin.indicadores.nombre"), valor: (i) => i.nombre },
    { clave: "unidad", etiqueta: t("admin.indicadores.unidad"), valor: (i) => i.unidad_defecto },
    {
      clave: "magnitud",
      etiqueta: t("admin.indicadores.magnitud"),
      valor: (i) => (i.magnitud ? t(ROTULO_MAGNITUD[i.magnitud]) : ""),
    },
    {
      clave: "regla",
      etiqueta: t("admin.indicadores.regla"),
      valor: (i) => rotuloRegla(i, t),
      celda: (i) => <span className={cn(!i.agregacion && "text-warning")}>{rotuloRegla(i, t)}</span>,
    },
    { clave: "series", etiqueta: t("admin.indicadores.series"), valor: (i) => i.n_series, numerica: true },
  ];

  const campos: CampoCrud<Clave>[] = [
    {
      clave: "codigo",
      etiqueta: t("admin.indicadores.codigo"),
      obligatorio: true,
      soloAlta: true,
      maximo: 60,
      mono: true,
      ejemplo: t("admin.indicadores.codigoEjemplo"),
      ayuda: t("admin.indicadores.codigoAyuda"),
      normalizar: (v) => v.toLowerCase(),
      validar: (v) =>
        !/^[a-z0-9_]+$/.test(v)
          ? t("admin.indicadores.codigoFormato")
          : lista.some((i) => i.codigo === v)
            ? t("admin.indicadores.codigoRepetido", { codigo: v })
            : null,
    },
    { clave: "nombre", etiqueta: t("admin.indicadores.nombre"), obligatorio: true, maximo: 120 },
    { clave: "unidad_defecto", etiqueta: t("admin.indicadores.unidad"), maximo: 40, ejemplo: t("admin.indicadores.unidadEjemplo") },
    { clave: "descripcion", etiqueta: t("admin.indicadores.descripcion"), tipo: "area", maximo: 400 },
    {
      clave: "magnitud",
      etiqueta: t("admin.indicadores.magnitud"),
      tipo: "seleccion",
      obligatorio: true,
      ayuda: t("admin.indicadores.magnitudAyuda"),
      opciones: [
        { valor: "", etiqueta: t("admin.indicadores.elegir") },
        ...MAGNITUDES_LISTA.map((m) => ({ valor: m, etiqueta: t(ROTULO_MAGNITUD[m]) })),
      ],
    },
    {
      clave: "agregacion",
      etiqueta: t("admin.indicadores.regla"),
      tipo: "seleccion",
      obligatorio: true,
      ayuda: t("admin.indicadores.reglaAyuda"),
      opciones: [
        { valor: "", etiqueta: t("admin.indicadores.elegir") },
        ...MODOS_LISTA.map((m) => ({ valor: m, etiqueta: t(ROTULO_REGLA[m]) })),
      ],
      validar: (_v, b) => falloEn(b, "agregacion", t) ?? pesoEnUso(b),
    },
    {
      clave: "peso_indicador",
      etiqueta: t("admin.indicadores.peso"),
      tipo: "seleccion",
      obligatorio: true,
      visible: esMedia,
      ayuda: t("admin.indicadores.pesoAyuda"),
      opciones: opcionesPeso,
      validar: (v, b) =>
        falloEn(b, "peso_indicador", t) ??
        (lista.length > 0 && !lista.some((i) => i.codigo === v && i.agregacion === "suma")
          ? t("admin.indicadores.pesoNoSuma", { peso: v })
          : null),
    },
    {
      clave: "peso_dimensiones",
      etiqueta: t("admin.indicadores.pesoDimensiones"),
      tipo: "propio",
      visible: esMedia,
      ayuda: sinVocabulario ?? t("admin.indicadores.pesoDimensionesAyuda"),
      control: (c) => <SelectorPesoDimensiones control={c} vocabulario={ejes} />,
    },
    {
      clave: "peso_hereda",
      etiqueta: t("admin.indicadores.pesoHereda"),
      tipo: "propio",
      visible: esMedia,
      ayuda: sinVocabulario ?? t("admin.indicadores.pesoHeredaAyuda"),
      control: (c) => <SelectorPesoHereda control={c} vocabulario={ejes} />,
    },
  ];

  const borradorDe = (i: IndicadorCatalogo | null): Borrador<Clave> => ({
    codigo: i?.codigo ?? "",
    nombre: i?.nombre ?? "",
    unidad_defecto: i?.unidad_defecto ?? "",
    descripcion: i?.descripcion ?? "",
    magnitud: i?.magnitud ?? "",
    agregacion: i?.agregacion ?? "",
    peso_indicador: i?.peso_indicador ?? "",
    peso_dimensiones: codificarDimensiones(i?.peso_dimensiones ?? {}),
    peso_hereda: codificarEjes(i?.peso_hereda ?? []),
  });

  return (
    <PlantillaCrud<IndicadorCatalogo, Clave>
      entidad="indicadores"
      textos={{
        titulo: t("cabecera.admin.indicadores"),
        nuevo: t("admin.indicadores.nuevo"),
        buscar: t("admin.indicadores.buscar"),
        vacio: t("admin.indicadores.vacio"),
        borrarTitulo: (nombre) => t("admin.indicadores.borrarTitulo", { nombre }),
      }}
      filas={catalogo}
      errorCarga={error}
      recargar={() => void refetch()}
      refrescar={() => qc.invalidateQueries({ queryKey: KEY })}
      idDe={(i) => i.codigo}
      textoBusqueda={(i) => `${i.codigo} ${i.nombre}`}
      columnas={columnas}
      ordenPorDefecto="codigo"
      idSeleccionado={id}
      campos={campos}
      borradorDe={borradorDe}
      nombreDe={(b) => b.codigo}
      guardar={async (b, original) => {
        // «Guardar» solo se habilita con magnitud y regla elegidas: aquí siempre hay regla.
        const regla = reglaDeBorrador(b);
        const cuerpo = { nombre: b.nombre, unidad_defecto: b.unidad_defecto, descripcion: b.descripcion, ...regla };
        if (!original) {
          await enviar("/api/admin/indicadores", "POST", { codigo: b.codigo, ...cuerpo });
          return b.codigo;
        }
        await enviar(`/api/admin/indicadores/${encodeURIComponent(original.codigo)}`, "PATCH", cuerpo);
        return original.codigo;
      }}
      borrar={(i) => enviar(`/api/admin/indicadores/${encodeURIComponent(i.codigo)}`, "DELETE").then(() => undefined)}
      impacto={(i) => ({
        resumen: i.n_series
          ? t("admin.indicadores.nSeries", { count: i.n_series })
          : t("admin.indicadores.sinSeries"),
        bloquea: i.n_series > 0 ? t("admin.indicadores.motivoBorrar", { count: i.n_series }) : undefined,
        aviso: t("admin.indicadores.avisoBorrar"),
      })}
    />
  );
}
