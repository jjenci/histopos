import { describe, expect, it } from "vitest";
import { conColumnas } from "@/lib/__tests__/_columnas";
import { comparar } from "@/lib/core/compare";
import { medidaDeLente, vistaParaCartografia } from "@/lib/core/datoActivo";
import { metricLabel, rotuloValor } from "@/lib/core/metrics";
import { idDominioActivo } from "@/lib/core/dominioActivo";
import { FUENTE_FRONTERAS_HIST } from "@/lib/__tests__/fixtures/cartografiasConFecha";
import { reconstruido } from "@/lib/core/procedencia";
import { construirFicha, type ComparacionFicha, type DatoFicha } from "@/lib/core/tooltip";
import type { IdDominio } from "@/lib/core/medida";
import { crearInterfaz, INTERFAZ, type InterfazRegistrada } from "@/lib/dominios/interfaz";
import { crearRegistro, TODOS } from "@/lib/dominios/registro";
import { fichaElectoral } from "@/lib/dominios/electoral/ficha";
import { manifiestoElectoral } from "@/lib/dominios/electoral/manifiesto";
import type { VotosPartido } from "@/lib/types";
import "@/lib/i18n/en/registro";
import type { ResultadoAmbito, ResultadoPlano } from "@/lib/dominios/electoral/tipos";
import { conBloque } from "@/lib/__tests__/_bloque";

// Lo que el dominio electoral pone en la ficha de hover (fase 2, E15; antes, el camino por
// defecto de `construirFicha`). Se compone como en `MapCanvas`: el núcleo con lo que aporta el
// dominio que se mira (`INTERFAZ.ficha(activo, fila, ctx)`).

const ELECTORAL = manifiestoElectoral.id;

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

/** La ficha como la compone `MapCanvas` mirando el dominio `activo`. */
function ficha(
  fila: ResultadoAmbito,
  activo: IdDominio | null = ELECTORAL,
  opts: { dato?: DatoFicha | null; comparacion?: ComparacionFicha | null; nivelLabel?: string } = {},
  interfaz: InterfazRegistrada = INTERFAZ,
) {
  const dato = opts.dato ?? null;
  const comparacion = opts.comparacion ?? null;
  return construirFicha(fila, {
    nivelLabel: opts.nivelLabel ?? "Provincia",
    dato,
    comparacion,
    aportacion: interfaz.ficha(activo, fila, { dato, comparacion, locale: "es" }),
  });
}

describe("ficha electoral · mirando una elección", () => {
  it("resume la elección: ganador, ventaja sobre el 2º y participación", () => {
    const f = ficha(ambito());
    expect(f.filas.map((x) => x.label)).toEqual(["Ganador", "Ventaja sobre el 2º", "Participación"]);
    expect(f.filas[0].valor).toBe("PP · 40,0 %");
    // 40 % − 32 % = 8 pp sobre el segundo.
    expect(f.filas[1].valor).toBe("8,0 %");
    expect(f.filas[1].nota).toContain("PSOE");
    expect(f.filas[2].valor).toBe("60,0 %");
  });

  it("el detalle (solo visible al fijar) lleva el reparto, el censo y los escaños en juego", () => {
    const f = ficha(ambito({ escanos_circunscripcion: 32 }));
    expect(f.extra.map((x) => x.label)).toEqual(["PP", "PSOE", "VOX", "Censo", "Escaños en juego"]);
    expect(f.extra[0].nota).toBe("40.000 votos · 3 esc.");
    // Cuántos partidos: cinco por defecto, o los que se pidan.
    const dos = fichaElectoral(ambito(), { dato: null, comparacion: null, locale: "es" }, 2);
    expect(dos?.extra.slice(0, 3).map((x) => x.label)).toEqual(["PP", "PSOE", "Censo"]);
  });

  it("con una coropleta electoral, el dato primero y el resumen de la elección detrás", () => {
    const f = ficha(ambito(), ELECTORAL, { dato: { label: "% PSOE", valor: 0.32, tipo: "porcentaje" } });
    expect(f.filas.map((x) => x.label)).toEqual(["% PSOE", "Ganador", "Ventaja sobre el 2º", "Participación"]);
  });

  it("sin dato activo, el aviso lo pone la procedencia del propio resultado", () => {
    const f = ficha(ambito({ procedencia: reconstruido({ nivelOrigen: "municipio", nHijos: 8, nHijosTotal: 8 }) }));
    expect(f.aviso).toContain("8 de 8 municipios");
  });

  it("sin dato activo compara el ganador: quién ganó en la B y si cambió", () => {
    const comparacion = {
      etiquetaB: "Generales 2019", valorB: "PSOE", delta: comparar("PP", "PSOE", "texto"), tipo: "texto" as const,
    };
    const f = ficha(ambito({ partidos: [], ganador: partido("PP", 0.4, 10, 1) }), ELECTORAL, { comparacion });
    expect(f.filas.find((x) => x.label === "Ganador en Generales 2019")).toMatchObject({ valor: "PSOE", nota: "PP → PSOE" });
    // Con un dato, la comparación es la del dato y la pone el núcleo.
    const conDato = ficha(ambito(), ELECTORAL, { comparacion, dato: { label: "% PP", valor: 0.4, tipo: "porcentaje" } });
    expect(conDato.filas.some((x) => x.label === "Ganador en Generales 2019")).toBe(false);
  });

  it("agregado del Senado (tarea 11): ganador por escaños y «votos no sumables» en el detalle", () => {
    const f = ficha(
      ambito({
        nombre: "España",
        partidos: [partido("PSOE", 0, 0, 93), partido("PP", 0, 0, 84)],
        ganador: partido("PSOE", 0, 0, 93),
        participacion: null,
        votos_no_aditivos: true,
        votos_sin_sumar: true,
      }),
      ELECTORAL,
      { nivelLabel: "País" },
    );
    expect(f.filas).toEqual([{ label: "Ganador", valor: "PSOE · 93 esc.", color: expect.any(String) }]);
    expect(f.extra[0]).toMatchObject({ label: "PSOE", valor: "93 esc.", nota: "votos no sumables (voto limitado) · 93 esc." });
  });

  it("en inglés, el plural de los escaños", () => {
    const valor = (escanos: number) =>
      fichaElectoral(
        ambito({ ganador: partido("PSC", 0.125, 1, escanos), votos_sin_sumar: true }),
        { dato: null, comparacion: null, locale: "en" },
      )?.filas[0].valor;
    expect(valor(1)).toBe("PSC · 1 seat");
    expect(valor(3)).toBe("PSC · 3 seats");
  });

  it("una fila sin bloque electoral no aporta nada", () => {
    const neutra = conColumnas({ id: 1, clave: "ESP", nombre: "España", indicadores: { pib: 1 } });
    expect(fichaElectoral(neutra, { dato: null, comparacion: null, locale: "es" })).toBeNull();
  });
});

describe("ficha electoral · sin mirar una elección no cuenta nada electoral", () => {
  const ETIQUETAS_ELECTORALES = ["Ganador", "Ventaja sobre el 2º", "Participación", "Censo", "Escaños en juego", "PP", "PSOE"];
  const sinElectoral = (f: ReturnType<typeof ficha>) =>
    [...f.filas, ...f.extra].every((x) => !ETIQUETAS_ELECTORALES.includes(x.label));

  it("con un indicador (ningún dominio) o sin dato, aunque la fila traiga el resultado", () => {
    expect(sinElectoral(ficha(ambito({ escanos_circunscripcion: 32 }), null, { dato: { label: "Paro", valor: 1, tipo: "numero" } }))).toBe(true);
    expect(sinElectoral(ficha(ambito(), null))).toBe(true);
    // Mirando lo del histórico (la lente Gobierno), tampoco.
    expect(sinElectoral(ficha(ambito(), "historico"))).toBe(true);
  });

  it("#51: con el dominio activo de las fronteras históricas no toma el camino electoral", () => {
    const sobre = (fuente: string | null) => {
      const v = vistaParaCartografia({ kind: "resultado" }, { kind: "ganador" }, fuente);
      return idDominioActivo(v.metrica, v.lens);
    };
    expect(sinElectoral(ficha(ambito(), sobre(FUENTE_FRONTERAS_HIST), { nivelLabel: "Entidad" }))).toBe(true);
    // Control: el mismo item con las fronteras de hoy sí cuenta el ganador.
    expect(ficha(ambito(), sobre(null)).filas.map((x) => x.label)).toContain("Ganador");
  });

  it("con el dominio electoral apagado, ni mirando «lo electoral» (una vista rancia)", () => {
    const registro = crearRegistro(TODOS, new Set([ELECTORAL]));
    const interfaz = crearInterfaz(registro, TODOS.map((d) => d.id));
    expect(interfaz.ficha(ELECTORAL, ambito(), { dato: null, comparacion: null, locale: "es" })).toBeNull();
    expect(sinElectoral(ficha(ambito(), ELECTORAL, {}, interfaz))).toBe(true);
  });
});

describe("el valor legible de lo electoral lo dan sus descriptores", () => {
  it("exportación: el resultado vale su ganador, y así se llama su columna; lo demás, por su etiqueta", () => {
    expect(rotuloValor({ kind: "resultado" }, "es")).toBe("ganador");
    expect(rotuloValor({ kind: "resultado" }, "en")).toBe("winner");
    expect(rotuloValor({ kind: "participacion" }, "es")).toBe(metricLabel({ kind: "participacion" }, "es"));
  });

  it("avisos: la medida que pinta cada lente (el ganador, la participación); el podio, ninguna", () => {
    expect(medidaDeLente({ kind: "ganador" })).toEqual({ kind: "ganador" });
    expect(medidaDeLente({ kind: "ganador-gradual" })).toEqual({ kind: "ganador" });
    expect(medidaDeLente({ kind: "participacion" })).toEqual({ kind: "participacion" });
    expect(medidaDeLente({ kind: "podio", rank: 1 })).toBeNull();
    expect(medidaDeLente({ kind: "politico" })).toBeNull();
  });
});
