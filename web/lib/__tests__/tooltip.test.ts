import { describe, it, expect } from "vitest";
import {
  construirFicha,
  esCodigoHistInterno,
  formatearValor,
  labelTipoEntidad,
  posicionFicha,
  textoAlternativa,
} from "@/lib/core/tooltip";
import "@/lib/i18n/en/registro";
import { FUENTE_MIXTA, fuentesDeItem } from "@/lib/core/fuentes";
import { bloqueado, reconstruido } from "@/lib/core/procedencia";
import type { VotosPartido } from "@/lib/types";

// La ficha del NÚCLEO: dato activo, comparación, vigencia e indicadores, más lo que aporte el
// dominio que se mira (`aportacion`). Lo que aporta el electoral (ganador, ventaja, reparto…) se
// prueba en `lib/dominios/electoral/__tests__/fichaElectoral.test.ts` (fase 2, E15). Aquí las
// filas traen el bloque electoral a propósito: sin aportación, la ficha no lo cuenta.

function partido(sigla: string, pct: number, votos: number, escanos = 0): VotosPartido {
  return { sigla, color: `#${sigla.length}00000`.slice(0, 7), pct, votos, escanos };
}

function ambito(over: Partial<ResultadoPlano> = {}): ResultadoAmbito {
  const partidos = over.partidos ?? [
    partido("PP", 0.4, 40_000, 3),
    partido("PSOE", 0.32, 32_000, 2),
    partido("VOX", 0.12, 12_000, 1),
  ];
  return conBloque({
    id: 1,
    clave: "08",
    nombre: "Barcelona",
    ganador: partidos[0] ?? null,
    partidos,
    participacion: { censo: 200_000, votantes: 120_000, validos: 100_000, blancos: 500, nulos: 300, pct: 0.6 },
    ...over,
  });
}

describe("core/tooltip · formato", () => {
  it("formatea según el tipo de la métrica, en convención española", () => {
    expect(formatearValor("porcentaje", 0.4123)).toBe("41,2 %");
    expect(formatearValor("entero", 40123.6)).toBe("40.124");
    expect(formatearValor("texto", "PP")).toBe("PP");
    // Sin dato se dice que no hay dato, no un 0 que se leería como valor real.
    expect(formatearValor("numero", null)).toBe("—");
    expect(formatearValor("numero", Number.NaN)).toBe("—");
  });
});

describe("core/tooltip · contenido de la ficha", () => {
  it("identifica la ubicación aunque no haya nada que contar de ella", () => {
    const ficha = construirFicha(
      ambito({ ganador: null, partidos: [], participacion: null }),
      { nivelLabel: "Provincia" },
    );
    expect(ficha.titulo).toBe("Barcelona");
    expect(ficha.subtitulo).toBe("Provincia · 08");
    expect(ficha.filas).toEqual([]);
  });

  it("pone el dato activo el primero y destacado (es lo que pinta el mapa)", () => {
    const ficha = construirFicha(ambito(), {
      nivelLabel: "Provincia",
      dato: { label: "Población", valor: 5_700_000, tipo: "entero", color: "#0d9488" },
    });
    expect(ficha.filas[0]).toMatchObject({
      label: "Población",
      valor: "5.700.000",
      destacada: true,
      color: "#0d9488",
    });
  });

  it("nombra los indicadores con el catálogo y no repite el dato activo", () => {
    const ficha = construirFicha(
      ambito(conColumnas({ indicadores: { poblacion: 5_700_000, pib_per_capita: 32_500.5 } })),
      {
        nivelLabel: "Provincia",
        codigoDatoActivo: "poblacion",
        nombresIndicadores: { pib_per_capita: "PIB per cápita" },
        dato: { label: "Población", valor: 5_700_000, tipo: "entero" },
      },
    );
    const extras = ficha.extra.map((f) => f.label);
    expect(extras).toContain("PIB per cápita");
    expect(extras).not.toContain("Población"); // ya está arriba como dato activo
  });

  it("una celda sin valor (un hueco bloqueado por licencia) no sale entre los indicadores", () => {
    const ficha = construirFicha(
      ambito(conColumnas({
        indicadores: { poblacion: 5_700_000 },
        indicadoresProcedencia: { renta: bloqueado({ fuente: null }) },
      })),
      { nivelLabel: "Provincia", nombresIndicadores: { poblacion: "Población", renta: "Renta" } },
    );
    expect(ficha.extra.map((f) => f.label)).toEqual(["Población"]);
  });

  it("con `rotularClave`, un indicador con expresión se nombra con ella y no con valores crudos", () => {
    const clave = "pib#conversion=ppa,moneda=int$,normalizacion=per_capita,precios=corrientes";
    const ficha = construirFicha(ambito(conColumnas({ indicadores: { [clave]: 41_000 } })), {
      nivelLabel: "País",
      nombresIndicadores: { pib: "PIB" },
      rotularClave: (k) => (k === clave ? "PIB PPA per cápita" : null),
    });
    expect(ficha.extra.map((f) => f.label)).toContain("PIB PPA per cápita");
  });

  it("avisa cuando el valor no es observación propia sino reconstruido", () => {
    const proc = reconstruido({ nivelOrigen: "provincia", nHijos: 3, nHijosTotal: 4 });
    const ficha = construirFicha(ambito(), {
      nivelLabel: "Comunidad autónoma",
      dato: { label: "Población", valor: 7_760_000, tipo: "entero", procedencia: proc },
    });
    expect(ficha.filas[0].nota).toBe("Reconstruido desde 3 de 4");
    expect(ficha.aviso).toContain("3 de 4 provincias");
  });

  it("sin dato activo, el aviso lo pone la procedencia de lo que aporta el dominio", () => {
    const procedencia = reconstruido({ nivelOrigen: "municipio", nHijos: 8, nHijosTotal: 8 });
    const ficha = construirFicha(ambito(), { nivelLabel: "Provincia", aportacion: { filas: [], extra: [], procedencia } });
    expect(ficha.aviso).toContain("8 de 8 municipios");
    // Sin aportación, la de la fila no la mira: no sabe de quién es.
    expect(construirFicha(ambito({ procedencia }), { nivelLabel: "Provincia" }).aviso).toBeUndefined();
  });

  it("las filas del dominio van tras las del núcleo y su detalle delante de los indicadores", () => {
    const ficha = construirFicha(ambito(conColumnas({ indicadores: { poblacion: 1 } })), {
      nivelLabel: "Provincia",
      nombresIndicadores: { poblacion: "Población" },
      dato: { label: "Paro", valor: 1, tipo: "numero" },
      vigencia: { desde: "1800", hasta: "1900", precision: "year" },
      aportacion: { filas: [{ label: "Del dominio", valor: "x" }], extra: [{ label: "Detalle", valor: "y" }] },
    });
    expect(ficha.filas.map((f) => f.label)).toEqual(["Paro", "Vigencia", "Del dominio"]);
    expect(ficha.extra.map((f) => f.label)).toEqual(["Detalle", "Población"]);
  });

  it("muestra el código oficial de un agregado sin la fontanería del prefijo", () => {
    const ficha = construirFicha(ambito({ clave: "AGG:ccaa:09", nombre: "Cataluña" }), {
      nivelLabel: "Comunidad autónoma",
    });
    expect(ficha.subtitulo).toBe("Comunidad autónoma · 09");
  });
});

describe("core/tooltip · colocación", () => {
  const ficha = { w: 260, h: 200 };
  const mapa = { w: 1000, h: 700 };

  it("se coloca abajo-derecha del cursor cuando cabe", () => {
    expect(posicionFicha({ x: 100, y: 100 }, ficha, mapa, 14)).toEqual({ x: 114, y: 114 });
  });

  it("vuelca al lado contrario cuando se saldría del mapa", () => {
    const pos = posicionFicha({ x: 980, y: 690 }, ficha, mapa, 14);
    expect(pos.x).toBe(980 - 14 - 260);
    expect(pos.y).toBe(690 - 14 - 200);
  });

  it("nunca se sale del contenedor, ni con la ficha pegada a una esquina", () => {
    const pos = posicionFicha({ x: 5, y: 5 }, ficha, { w: 300, h: 220 }, 14);
    expect(pos.x).toBeGreaterThanOrEqual(8);
    expect(pos.y).toBeGreaterThanOrEqual(8);
    expect(pos.x + ficha.w).toBeLessThanOrEqual(300);
    expect(pos.y + ficha.h).toBeLessThanOrEqual(220);
  });
});

describe("core/tooltip · la ficha calla lo que no se está mirando", () => {
  it("sin aportación del dominio no cuenta ganador, ventaja ni participación aunque la fila los traiga", () => {
    // Pasar el ratón por una provincia con el mapa pintando el paro contaba ganador,
    // ventaja sobre el 2º, participación, reparto por partidos, censo y escaños en
    // juego: seis filas de una elección que el usuario no estaba mirando. Ya no hay
    // camino por defecto: el núcleo solo cuenta lo que le aporta el dominio que se mira.
    const ficha = construirFicha(ambito({ escanos_circunscripcion: 32 }), {
      nivelLabel: "Provincia",
      dato: { label: "Paro registrado", valor: 12345, tipo: "entero" },
    });
    const etiquetas = ficha.filas.map((f) => f.label);
    expect(etiquetas).toEqual(["Paro registrado"]);
    expect(etiquetas).not.toContain("Ganador");
    expect(etiquetas).not.toContain("Participación");
    // Y el detalle al fijarse tampoco lista partidos, censo ni escaños en juego.
    const extra = ficha.extra.map((f) => f.label);
    expect(extra).not.toContain("PP");
    expect(extra).not.toContain("Censo");
    expect(extra).not.toContain("Escaños en juego");
  });

  it("con la lente gobierno, la fila «Gobierno» va destacada y primero, sin resultado electoral", () => {
    const ficha = construirFicha(ambito({ ganador: null, partidos: [] }), {
      nivelLabel: "Comunidad",
      gobierno: { texto: "Jordi Pujol (CDC, centro)", color: "#002782", nota: "Jefatura de Gobierno · desde 1980" },
    });
    expect(ficha.filas[0]).toMatchObject({
      label: "Gobierno", valor: "Jordi Pujol (CDC, centro)", color: "#002782", destacada: true,
    });
    expect(ficha.filas.map((f) => f.label)).not.toContain("Ganador");
  });

  it("los indicadores del item se siguen enseñando sin aportación del dominio", () => {
    const ficha = construirFicha(ambito(conColumnas({ indicadores: { poblacion: 5_700_000 } })), {
      nivelLabel: "Provincia",
      nombresIndicadores: { poblacion: "Población" },
    });
    expect(ficha.extra.map((f) => f.label)).toContain("Población");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Bloque 3 · la ficha enseña A, B y Δ con una comparación activa
// ─────────────────────────────────────────────────────────────────────────────
import { comparar } from "@/lib/core/compare";
import type { ResultadoAmbito, ResultadoPlano } from "@/lib/dominios/electoral/tipos";
import { conColumnas } from "@/lib/__tests__/_columnas";
import { conBloque } from "@/lib/__tests__/_bloque";

describe("core/tooltip — comparación", () => {
  const base = {
    id: 8,
    clave: "08",
    nombre: "Barcelona",
    partidos: [],
    ganador: null,
    participacion: null,
  } as unknown as import("@/lib/dominios/electoral/tipos").ResultadoAmbito;

  it("con dato activo añade la fila «En B» con su Δ justo debajo del dato", () => {
    const f = construirFicha(
      conColumnas({ ...base, indicadores: { pib: 120 } }),
      {
        nivelLabel: "Provincia",
        dato: { label: "PIB", valor: 120, tipo: "numero" },
        comparacion: { etiquetaB: "2015", valorB: 100, delta: comparar(120, 100, "numero"), tipo: "numero" },
      },
    );
    expect(f.filas[0].label).toBe("PIB");
    expect(f.filas[1]).toMatchObject({ label: "En 2015", valor: "100", nota: "Δ +20" });
  });

  it("una B sin dato se dice con guion, no con cero", () => {
    const f = construirFicha(
      conColumnas({ ...base, indicadores: { pib: 120 } }),
      {
        nivelLabel: "Provincia",
        dato: { label: "PIB", valor: 120, tipo: "numero" },
        comparacion: { etiquetaB: "2015", valorB: null, delta: comparar(120, null, "numero"), tipo: "numero" },
      },
    );
    expect(f.filas[1]).toMatchObject({ label: "En 2015", valor: "—" });
    expect(f.filas[1].nota).toBe("Δ —");
  });
});

// ── La vigencia en el mapa histórico ─────────────────────────────────────────

describe("ficha: la vigencia de una linde histórica", () => {
  it("enseña la vigencia con su precisión", () => {
    // Francia aparece 18 veces en OHM: sin la fecha son dieciocho Francias iguales.
    const ficha = construirFicha(ambito(), {
      nivelLabel: "País",
      vigencia: { desde: "1697-09-20", hasta: "1714-09-07", precision: "day" },
    });
    const fila = ficha.filas.find((f) => f.label === "Vigencia");
    // El fin es exclusivo (el primer día de la versión siguiente): el último en que
    // valía es el anterior.
    expect(fila?.valor).toBe("1697-09-20 → 1714-09-06");
    expect(fila?.nota).toBe("precisión día");
  });

  it("una dependencia dice de quién es con palabras, no solo con el color", () => {
    const ficha = construirFicha(ambito(), {
      nivelLabel: "País",
      vigencia: { desde: "1800", hasta: "1900", precision: "year", dependenciaDe: "Imperio español" },
    });
    expect(ficha.filas.find((f) => f.label === "Dependencia de")?.valor).toBe("Imperio español");
    const sin = construirFicha(ambito(), { nivelLabel: "País", vigencia: { desde: "1800", hasta: "1900" } });
    expect(sin.filas.some((f) => f.label === "Dependencia de")).toBe(false);
  });

  it("un extremo desconocido se dice, no se rellena", () => {
    const ficha = construirFicha(ambito(), {
      nivelLabel: "País",
      vigencia: { desde: "1697-09-20", hasta: null, precision: "year" },
    });
    // Con precisión de año se dice el año, no un día que la fuente no afirma.
    expect(ficha.filas.find((f) => f.label === "Vigencia")?.valor).toBe("1697 → ?");
  });

  it("sin ninguna fecha lo dice con esas palabras", () => {
    const ficha = construirFicha(ambito(), {
      nivelLabel: "País",
      vigencia: { desde: null, hasta: null, precision: "unknown" },
    });
    expect(ficha.filas.find((f) => f.label === "Vigencia")?.valor).toBe("sin fecha conocida");
  });

  it("fuera del mapa histórico NO aparece la fila", () => {
    const ficha = construirFicha(ambito(), { nivelLabel: "Provincia" });
    expect(ficha.filas.some((f) => f.label === "Vigencia")).toBe(false);
  });
});

describe("core/tooltip · varias fuentes", () => {
  const nombres = [{ id: "eurostat", nombre: "Eurostat" }, { id: "ine", nombre: "INE" }];

  it("la nota de la fila activa dice la fuente, y los solapes van debajo con su Δ", () => {
    const item = ambito(conColumnas({
      indicadoresFuente: { poblacion: "eurostat" },
      indicadoresPorFuente: { poblacion: { eurostat: 100_000, ine: 101_100 } },
    }));
    const ficha = construirFicha(item, {
      nivelLabel: "Provincia",
      dato: { label: "Población", valor: 100_000, tipo: "entero", ...fuentesDeItem(item, "poblacion", nombres) },
    });
    expect(ficha.filas[0]).toMatchObject({ label: "Población", destacada: true, nota: "Eurostat" });
    expect(ficha.filas[1]).toEqual({ label: "INE", valor: "101.100 (+1,1 %)" });
  });

  it("la fuente y el reconstruido se dicen juntos", () => {
    const ficha = construirFicha(ambito(), {
      nivelLabel: "Provincia",
      dato: {
        label: "Población", valor: 1, tipo: "entero", fuente: "INE",
        procedencia: reconstruido({ nivelOrigen: "municipio", nHijos: 3, nHijosTotal: 4 }),
      },
    });
    expect(ficha.filas[0].nota).toBe("INE · reconstruido desde 3 de 4");
  });

  it("un agregado de varias fuentes lo dice; con una sola fuente no se nombra nada", () => {
    expect(fuentesDeItem(conColumnas({ indicadoresFuente: { p: FUENTE_MIXTA } }), "p", nombres)).toEqual({ fuente: "varias fuentes" });
    expect(fuentesDeItem(conColumnas({ indicadoresFuente: { p: "ine" } }), "p", nombres.slice(0, 1))).toEqual({});
  });

  it("la Δ de un porcentaje va en puntos; sin referencia, solo el valor", () => {
    expect(textoAlternativa("entero", 990, 1000)).toBe("990 (−1,0 %)");
    expect(textoAlternativa("entero", 10_000, 10_000)).toBe("10.000 (igual)");
    expect(textoAlternativa("entero", 5, null)).toBe("5");
    expect(textoAlternativa("porcentaje", 0.12, 0.1)).toMatch(/pp/);
  });
});

describe("core/tooltip · el fin de una vigencia, con las dos convenciones", () => {
  it("año: el 31-dic de la carga vieja y el 1-ene de la nueva dicen lo mismo", () => {
    for (const hasta of ["1959-12-31", "1960-01-01"]) {
      const f = construirFicha(ambito(), {
        nivelLabel: "País", vigencia: { desde: "1671-01-01", hasta, precision: "year" },
      });
      expect(f.filas.find((x) => x.label === "Vigencia")?.valor, hasta).toBe("1671 → 1959");
    }
  });
});

describe("core/tooltip · entidades del mapa histórico", () => {
  const vigencia = { desde: "1800-01-01", hasta: "1900-01-01", precision: "year" };

  it("dice el tipo cuando no es un Estado, con el rótulo de la base o el de reserva", () => {
    const conRotulo = construirFicha(ambito({ clave: "entidad:id:7" }), {
      nivelLabel: "País", vigencia: { ...vigencia, tipo: "colony", tipoEtiqueta: "Colonia" },
    });
    expect(conRotulo.filas.find((f) => f.label === "Tipo")?.valor).toBe("Colonia");
    const reserva = construirFicha(ambito({ clave: "entidad:id:7" }), {
      nivelLabel: "País", vigencia: { ...vigencia, tipo: "culture", tipoEtiqueta: null },
    });
    expect(reserva.filas.find((f) => f.label === "Tipo")?.valor).toBe("Cultura arqueológica");
    const desconocido = construirFicha(ambito(), {
      nivelLabel: "País", vigencia: { ...vigencia, tipo: "trading_post" },
    });
    expect(desconocido.filas.find((f) => f.label === "Tipo")?.valor).toBe("Trading post");
  });

  it("un Estado, o sin tipo, no lleva fila de tipo", () => {
    for (const tipo of ["state", null, undefined]) {
      const f = construirFicha(ambito(), { nivelLabel: "País", vigencia: { ...vigencia, tipo } });
      expect(f.filas.some((x) => x.label === "Tipo"), String(tipo)).toBe(false);
    }
  });

  it("una subregión agrupada (`AGG:subregion:id:N`, fase 3, C4): su M49 en el subtítulo, nunca su clave", () => {
    const sub = (codigoMostrar?: { esquema: string; codigo: string }) =>
      ambito({ clave: "AGG:subregion:id:281382", nombre: "Asia Oriental", ...(codigoMostrar ? { codigoMostrar } : {}) });
    for (const locale of ["es", "en"] as const) {
      const con = construirFicha(sub({ esquema: "un_m49", codigo: "030" }), { nivelLabel: "País" }, locale);
      expect(con.subtitulo).toBe("País · 030");
      // Sin código para mostrar (la Antártida no tiene M49 propio), solo el nivel.
      const sin = construirFicha(sub(), { nivelLabel: "País" }, locale);
      expect(sin.subtitulo).toBe("País");
      for (const f of [con, sin]) expect(JSON.stringify(f)).not.toMatch(/id:\d/);
    }
    // Un país por su clave, igual: su ISO-3 o nada.
    expect(construirFicha(ambito({ clave: "id:281531" }), { nivelLabel: "País" }).subtitulo).toBe("País");
  });

  it("el código interno del mapa histórico no sale en el subtítulo; el ISO-3 sí", () => {
    expect(construirFicha(ambito({ clave: "entidad:id:282454" }), { nivelLabel: "País" }).subtitulo).toBe("País");
    expect(construirFicha(ambito({ clave: "hist_territory:abc" }), { nivelLabel: "País" }).subtitulo).toBe("País");
    expect(construirFicha(ambito({ clave: "YUG" }), { nivelLabel: "País" }).subtitulo).toBe("País · YUG");
  });
});

describe("core/tooltip · códigos de las fuentes históricas", () => {
  it("los de una interpretación son internos: la ficha flotante no los enseña", () => {
    for (const c of ["cliopatria:Roman Empire", "cshapes_gw:355", "hbm_name:Rome", "entidad:id:7", "hist_polity:x"]) {
      expect(esCodigoHistInterno(c)).toBe(true);
    }
    expect(esCodigoHistInterno("USA")).toBe(false);
  });

  it("el tipo de una unidad de dataset sale del diccionario: el catálogo de la BD no lo traduce", () => {
    expect(labelTipoEntidad("dataset_unit", "Unidad de un dataset", "es")).toBe("Unidad de un dataset");
    expect(labelTipoEntidad("dataset_unit", "Unidad de un dataset", "en")).toBe("Dataset unit");
  });
});
