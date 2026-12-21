// La BD DOBLADA de los tests de los proveedores (fase 5, P1): un país con dos comunidades y tres
// provincias en la cartografía `ign`, lo que piden el contexto, la herencia y el tope, y una sola
// serie de `observacion` (la población provincial) para comparar el camino de siempre. Lo de un
// proveedor de dominio no está aquí: lo da `proveedorSintetico.ts`, sin SQL.
//
// Se usa con `vi.mock("@/lib/db", async () => (await import("./bdDoble")).moduloDb)`.

interface Consulta {
  texto: string;
  valores: unknown[];
}

export const PAIS = 10;
export const C1 = 21;
export const C2 = 22;
export const P1 = 101;
export const P2 = 102;
export const P3 = 103;
/**
 * Una entidad sin nivel del dato (fase 6, H7): resuelve, pero sin posición en la cartografía ni código
 * de ningún nivel (como las que solo son de OpenHistoricalMap).
 */
export const SIN_NIVEL = 301;
/** Dos mesas de P1, fuera de la cartografía. */
export const M1 = 201;
export const M2 = 202;

/** Lo que miran los tests: las consultas hechas. */
export const bd = { consultas: [] as Consulta[] };

const NIVELES = [
  { nivel: "pais", esquema: "iso_3166_1_alpha3", alias_de: null, prioridad: 70, entidad_fija_id: null },
  { nivel: "nacion", esquema: "iso_3166_1_alpha2", alias_de: null, prioridad: 10, entidad_fija_id: null },
  { nivel: "ccaa", esquema: "ine_ccaa", alias_de: null, prioridad: 20, entidad_fija_id: null },
  { nivel: "provincia", esquema: "ine_provincia", alias_de: null, prioridad: 30, entidad_fija_id: null },
  // Un nivel fuera de la cartografía (sin `nivel_local`): las mesas de un proveedor (fase 5, P2).
  { nivel: "mesa", esquema: "ine_mesa", alias_de: null, prioridad: 60, entidad_fija_id: null },
];
const LOCALES = [
  { ambito: PAIS, cartografia: "ign", rel: 1, profundidad: 1, nivel: "ccaa" },
  { ambito: PAIS, cartografia: "ign", rel: 2, profundidad: 2, nivel: "provincia" },
];
const CAMINO_PAIS = [150, 39];
const TOKENS: Record<string, { entidad: number | null; profundidad: number | null; camino: number[] | null; codigos: Record<string, string> }> = {
  "id:10": { entidad: PAIS, profundidad: 0, camino: CAMINO_PAIS, codigos: { iso_3166_1_alpha3: "ESP" } },
  "id:21": { entidad: C1, profundidad: 1, camino: [...CAMINO_PAIS, PAIS], codigos: { ine_ccaa: "01" } },
  "id:101": { entidad: P1, profundidad: 2, camino: [...CAMINO_PAIS, PAIS, C1], codigos: { ine_provincia: "01" } },
  "id:103": { entidad: P3, profundidad: 2, camino: [...CAMINO_PAIS, PAIS, C2], codigos: { ine_provincia: "03" } },
  "id:301": { entidad: SIN_NIVEL, profundidad: null, camino: null, codigos: {} },
};

/** `geo.ubicacion_nivel` de `ign`: entidad, padre y profundidad. */
const UNIDADES = [
  { entidad: C1, padre: PAIS, profundidad: 1 },
  { entidad: C2, padre: PAIS, profundidad: 1 },
  { entidad: P1, padre: C1, profundidad: 2 },
  { entidad: P2, padre: C1, profundidad: 2 },
  { entidad: P3, padre: C2, profundidad: 2 },
];
/** Los códigos de cada entidad por esquema. */
const CODIGOS: Record<string, Record<number, string>> = {
  ine_ccaa: { [C1]: "01", [C2]: "02" },
  ine_provincia: { [P1]: "01", [P2]: "02", [P3]: "03" },
  ine_mesa: { [M1]: "01-M1", [M2]: "01-M2" },
};

/** La población provincial (`observacion`), para el camino de siempre. */
const POB = [P1, P2, P3].flatMap((e, i) => ["2020", "2021"].map((p) => ({ entidad: e, codigo: `0${i + 1}`, periodo: p, valor: 1000 * (i + 1) + Number(p), serie: 500 + i })));

const esFrag = (v: unknown): v is { __fragmento: Consulta } => !!v && typeof v === "object" && "__fragmento" in v;

function aplanar(strings: readonly string[], valores: unknown[]): Consulta {
  let texto = strings[0]!;
  const out: unknown[] = [];
  valores.forEach((v, i) => {
    if (esFrag(v)) {
      texto += v.__fragmento.texto;
      out.push(...v.__fragmento.valores);
    } else if (v && typeof v === "object" && "__json" in v) {
      texto += "?";
      out.push((v as { __json: unknown }).__json);
    } else {
      texto += "?";
      out.push(v);
    }
    texto += strings[i + 1];
  });
  return { texto: texto.replace(/--.*$/gm, ""), valores: out };
}

function filasDe(c: Consulta): unknown[] {
  const t = c.texto;
  const v = c.valores;
  if (/FROM indicadores\.nivel_esquema ne\s*$/.test(t.trim())) return NIVELES;
  if (/FROM indicadores\.nivel_esquema ne\s+JOIN geo\.entidad_codigo k/.test(t)) return [];
  if (/WITH declarado AS/.test(t)) {
    return [{ hay_nivel_dato: true, ambito: PAIS, cartografia: "ign", profundidad: 0, rel: [1, 2], niveles: ["ccaa", "provincia"], propios: ["nacion"] }];
  }
  if (/FROM geo\.nivel_local l/.test(t)) return LOCALES;
  if (/WITH pedido AS/.test(t)) {
    const tokens = v[0] as string[];
    const cart = v[1] as string;
    return tokens.map((tk, i) => {
      const x = TOKENS[tk] ?? { entidad: null, profundidad: null, camino: null, codigos: {} };
      return {
        i: i + 1, entidad: x.entidad, unidad: x.entidad, cartografia: x.entidad === null ? null : cart === "ign" ? cart : "ign",
        cartografia_ok: cart === "ign", profundidad: x.profundidad, camino: x.camino, codigos: x.codigos,
      };
    });
  }
  if (/SELECT EXISTS \(\s*SELECT 1 FROM geo\.ubicacion_nivel u JOIN geo\.entidad e/.test(t)) return [{ hay: false }];
  // Las unidades de un nivel sin profundidad: las entidades con código en su esquema (`unidadesEn`).
  if (/count\(DISTINCT k\.entidad_id\)::float8 AS n FROM geo\.entidad_codigo k/.test(t)) {
    return [{ n: Object.keys(CODIGOS[v[0] as string] ?? {}).length }];
  }
  if (/count\(\*\)::float8 AS n FROM geo\.ubicacion_nivel/.test(t)) {
    const prof = v[1] as number;
    return [{ n: UNIDADES.filter((u) => u.profundidad === prof).length }];
  }
  // Las entidades de un nivel (`entidadesEn`): todas cuelgan del país.
  if (/SELECT DISTINCT coalesce\(e\.canonica_id, u\.entidad_id\)::float8 AS entidad/.test(t)) {
    const prof = v[1] as number;
    return UNIDADES.filter((u) => u.profundidad === prof).map((u) => ({ entidad: u.entidad }));
  }
  // Los códigos de unas entidades en un esquema (`codigosDe`).
  if (/SELECT DISTINCT ON \(c\.entidad_id\) c\.entidad_id::float8 AS entidad, c\.codigo/.test(t)) {
    const [ids, esquema] = v as [number[], string];
    return ids.flatMap((id) => (CODIGOS[esquema]?.[id] ? [{ entidad: id, codigo: CODIGOS[esquema]![id] }] : []));
  }
  // Las aristas de un piso (`aristas`): el primer valor es la profundidad del padre.
  if (/SELECT a\.hijo::float8 AS hijo/.test(t)) {
    const prof = (v[0] as number) + 1;
    return UNIDADES.filter((u) => u.profundidad === prof).map((u) => ({ hijo: u.entidad, padre: u.padre, padre_unidad: u.padre }));
  }
  // ─── La población de `observacion` (el camino de siempre) ───
  if (/FROM indicadores\.catalogo_cobertura c\s+WHERE c\.indicador = \?\s*$/.test(t)) {
    if (v[0] !== "poblacion") return [];
    return [{
      metadata: {}, dimensiones: { normalizacion: "total" }, nivel: "provincia", source_id: "pobA", periodos: ["2020", "2021"],
      frecuencia: "anual", fechas: ["2020-01-01", "2021-01-01"], n_obs: 6, orden_metadata: 1,
    }];
  }
  if (/GROUP BY fs\.source_id, fs\.metadata, fs\.dimensiones, fs\.frecuencia/.test(t)) {
    if (v[0] !== "poblacion") return [];
    return [{
      source_id: "pobA", metadata: {}, dimensiones: { normalizacion: "total" }, frecuencia: "anual", n: 3, unidades: ["personas"],
      redistribuible: true, derivable: true, comercial: true, copyleft: false, clasificacion: "evidencia",
    }];
  }
  if (/FROM indicadores\.dataset_version dv/.test(t)) {
    return [{ source_id: "pobA", dataset: "ds_pobA", nombre: "Dataset pobA", vintage: "v1", estado: "vigente" }];
  }
  if (/WITH pref AS \(/.test(t)) return v[0] === "poblacion" ? [{ source_id: "pobA" }] : [];
  if (/indicadores\.orden_fuentes\(/.test(t)) return v[0] === "poblacion" ? [{ source_id: "pobA", orden: 0 }] : [];
  if (/SELECT DISTINCT ON \(o\.entidad_id/.test(t)) {
    const periodos = v[4] as string[];
    if (v[0] !== "poblacion") return [];
    return POB.filter((o) => periodos.includes(o.periodo))
      .map((o) => [o.entidad, o.codigo, o.periodo, o.valor, o.serie, null, null, null, null]);
  }
  if (/WHERE fs\.id = ANY/.test(t)) {
    return (v[0] as number[]).map((id) => ({
      id, unidad: "personas", atribucion: null, nombre: `serie ${id}`, serie_externa: null, metadata: {}, calculo: null,
      derivacion: {}, url: null, redistribuible: true, derivable: true, comercial: true, copyleft: false, clasificacion: "evidencia",
    }));
  }
  if (/FROM raw\.raw_sources rs WHERE rs\.source_id = ANY/.test(t)) {
    return (v[0] as string[]).map((id) => ({
      source_id: id, name: `Fuente ${id}`, provider: "Proveedor", official_url: null, ingestion_status: "active",
      license: "CC BY 4.0", attribution_required: true,
    }));
  }
  return [];
}

function consulta(c: Consulta) {
  const ejecutar = () => {
    bd.consultas.push(c);
    return Promise.resolve(filasDe(c));
  };
  const q = {
    __fragmento: c,
    values: () => q,
    then: (ok: (f: unknown[]) => unknown, mal: (e: unknown) => unknown) => ejecutar().then(ok, mal),
  };
  return q;
}

const sql = Object.assign(
  (strings: TemplateStringsArray | string | readonly string[], ...valores: unknown[]) => {
    if (typeof strings === "string") return consulta({ texto: `"${strings}"`, valores: [] });
    if (!("raw" in (strings as object))) {
      const lista = strings as readonly string[];
      return consulta({ texto: `(${lista.map(() => "?").join(", ")})`, valores: [...lista] });
    }
    return consulta(aplanar(strings as TemplateStringsArray, valores));
  },
  { json: (x: unknown) => ({ __json: x }) },
);

export const moduloDb = { sql };
