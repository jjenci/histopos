/**
 * Foto del catálogo de desarrollo (2026-10-25) para `pib` y `poblacion`: sus
 * expresiones reales, con los periodos recortados al primero y al último de cada
 * nivel, y el vocabulario de dimensiones tal como queda tras la migración 145 del
 * repo de ingesta. Los rótulos NO van en la foto: se calculan con
 * `rotulosExpresiones`, que es justo lo que se prueba.
 *
 * Si el catálogo real cambia, esta foto no: es el caso que fija el comportamiento.
 */

import type { IndicadorDisponible, IndicadorExpresion, VocabularioDimensiones } from "@/lib/types";
import { rotulosExpresiones } from "@/lib/core/rotuloExpresion";

type Cruda = { dimensiones: Record<string, string>; unidad: string | null; niveles: { nivel: string; periodos: string[] }[] };

export const VOCABULARIO: VocabularioDimensiones = [
  {
    "clave": "normalizacion",
    "nombre": "Normalización",
    "ausencia": "sin normalizar",
    "orden": 1,
    "valores": [
      {
        "valor": "total",
        "nombre": "Total",
        "abrev": "Total",
        "orden": 1
      },
      {
        "valor": "per_capita",
        "nombre": "Per cápita",
        "abrev": "Per cápita",
        "orden": 2
      },
      {
        "valor": "por_km2",
        "nombre": "Por km²",
        "abrev": "Por km²",
        "orden": 3
      },
      {
        "valor": "pct_del_pib",
        "nombre": "% del PIB",
        "abrev": "% del PIB",
        "orden": 4
      },
      {
        "valor": "pct_de_poblacion",
        "nombre": "% de la población",
        "abrev": "% de la población",
        "orden": 5
      },
      {
        "valor": "indice",
        "nombre": "Índice de volumen",
        "abrev": "Índice de volumen",
        "orden": 6
      }
    ]
  },
  {
    "clave": "conversion",
    "nombre": "Conversión",
    "ausencia": "no aplica",
    "orden": 2,
    "valores": [
      {
        "valor": "mercado",
        "nombre": "Tipo de cambio de mercado",
        "abrev": "tipo de cambio de mercado",
        "orden": 1
      },
      {
        "valor": "ppa",
        "nombre": "Paridad de poder adquisitivo",
        "abrev": "PPA",
        "orden": 2
      },
      {
        "valor": "atlas",
        "nombre": "Método Atlas",
        "abrev": "método Atlas",
        "orden": 3
      },
      {
        "valor": "ninguna",
        "nombre": "Sin convertir",
        "abrev": "sin convertir",
        "orden": 4
      }
    ]
  },
  {
    "clave": "precios",
    "nombre": "Precios",
    "ausencia": "no aplica",
    "orden": 3,
    "valores": [
      {
        "valor": "corrientes",
        "nombre": "Corrientes",
        "abrev": "precios corrientes",
        "orden": 1
      },
      {
        "valor": "constantes",
        "nombre": "Constantes",
        "abrev": "precios constantes",
        "orden": 2
      },
      {
        "valor": "encadenados",
        "nombre": "Encadenados",
        "abrev": "precios encadenados",
        "orden": 3
      }
    ]
  },
  {
    "clave": "anyo_base",
    "nombre": "Año base",
    "ausencia": "sin año base",
    "orden": 4,
    "valores": [
      {
        "valor": "2011",
        "nombre": "2011",
        "abrev": "base 2011",
        "orden": 1
      },
      {
        "valor": "2015",
        "nombre": "2015",
        "abrev": "base 2015",
        "orden": 2
      },
      {
        "valor": "2017",
        "nombre": "2017",
        "abrev": "base 2017",
        "orden": 3
      },
      {
        "valor": "2021",
        "nombre": "2021",
        "abrev": "base 2021",
        "orden": 4
      },
      {
        "valor": "por_pais",
        "nombre": "Según el país",
        "abrev": "año base según el país",
        "orden": 5
      }
    ]
  },
  {
    "clave": "moneda",
    "nombre": "Moneda",
    "ausencia": "no aplica",
    "orden": 5,
    "valores": [
      {
        "valor": "USD",
        "nombre": "Dólar estadounidense (US$)",
        "abrev": "US$",
        "orden": 1
      },
      {
        "valor": "EUR",
        "nombre": "Euro (€)",
        "abrev": "€",
        "orden": 2
      },
      {
        "valor": "int$",
        "nombre": "Dólar internacional (int$)",
        "abrev": "int$",
        "orden": 3
      },
      {
        "valor": "LCU",
        "nombre": "Moneda local",
        "abrev": "moneda local",
        "orden": 4
      }
    ]
  },
  {
    "clave": "sexo",
    "nombre": "Sexo",
    "ausencia": "ambos sexos",
    "orden": 6,
    "valores": [
      {
        "valor": "mujeres",
        "nombre": "Mujeres",
        "abrev": "mujeres",
        "orden": 1
      },
      {
        "valor": "hombres",
        "nombre": "Hombres",
        "abrev": "hombres",
        "orden": 2
      }
    ]
  },
  {
    "clave": "frecuencia",
    "nombre": "Frecuencia",
    "ausencia": "principal",
    "orden": 7,
    "valores": [
      {
        "valor": "mensual",
        "nombre": "Mensual",
        "abrev": "mensual",
        "orden": 1
      },
      {
        "valor": "trimestral",
        "nombre": "Trimestral",
        "abrev": "trimestral",
        "orden": 2
      },
      {
        "valor": "semestral",
        "nombre": "Semestral",
        "abrev": "semestral",
        "orden": 3
      },
      {
        "valor": "anual",
        "nombre": "Anual",
        "abrev": "anual",
        "orden": 4
      },
      {
        "valor": "semanal",
        "nombre": "Semanal",
        "abrev": "semanal",
        "orden": 5
      }
    ]
  },
  {
    "clave": "grupo_edad",
    "nombre": "Grupo de edad",
    "ausencia": "todas las edades",
    "orden": 8,
    "valores": [
      {
        "valor": "0_14",
        "nombre": "De 0 a 14 años",
        "abrev": "0-14 años",
        "orden": 1
      },
      {
        "valor": "15_24",
        "nombre": "De 15 a 24 años",
        "abrev": "15-24 años",
        "orden": 2
      },
      {
        "valor": "15_64",
        "nombre": "De 15 a 64 años",
        "abrev": "15-64 años",
        "orden": 3
      },
      {
        "valor": "15_mas",
        "nombre": "15 años o más",
        "abrev": "15 años o más",
        "orden": 4
      },
      {
        "valor": "65_mas",
        "nombre": "65 años o más",
        "abrev": "65 años o más",
        "orden": 5
      }
    ]
  },
  {
    "clave": "zona",
    "nombre": "Zona",
    "ausencia": "urbana y rural",
    "orden": 9,
    "valores": [
      {
        "valor": "urbana",
        "nombre": "Urbana",
        "abrev": "urbana",
        "orden": 1
      },
      {
        "valor": "rural",
        "nombre": "Rural",
        "abrev": "rural",
        "orden": 2
      }
    ]
  },
  {
    "clave": "umbral_pobreza",
    "nombre": "Umbral de pobreza",
    "ausencia": "no aplica",
    "orden": 10,
    "valores": [
      {
        "valor": "3_00_ppa2021",
        "nombre": "3,00 $ diarios (PPA 2021)",
        "abrev": "3,00 $/día (PPA 2021)",
        "orden": 1
      },
      {
        "valor": "4_20_ppa2021",
        "nombre": "4,20 $ diarios (PPA 2021)",
        "abrev": "4,20 $/día (PPA 2021)",
        "orden": 2
      },
      {
        "valor": "8_30_ppa2021",
        "nombre": "8,30 $ diarios (PPA 2021)",
        "abrev": "8,30 $/día (PPA 2021)",
        "orden": 3
      },
      {
        "valor": "nacional",
        "nombre": "Líneas nacionales",
        "abrev": "líneas nacionales",
        "orden": 4
      }
    ]
  },
  {
    "clave": "sector",
    "nombre": "Sector",
    "ausencia": "no aplica",
    "orden": 11,
    "valores": [
      {
        "valor": "agricultura",
        "nombre": "Agricultura, silvicultura y pesca",
        "abrev": "agricultura",
        "orden": 1
      },
      {
        "valor": "industria",
        "nombre": "Industria (incluida construcción)",
        "abrev": "industria",
        "orden": 2
      },
      {
        "valor": "manufactura",
        "nombre": "Manufactura",
        "abrev": "manufactura",
        "orden": 3
      },
      {
        "valor": "servicios",
        "nombre": "Servicios",
        "abrev": "servicios",
        "orden": 4
      }
    ]
  },
  {
    "clave": "fuente_energia",
    "nombre": "Fuente de energía",
    "ausencia": "todas las fuentes",
    "orden": 12,
    "valores": [
      {
        "valor": "carbon",
        "nombre": "Carbón",
        "abrev": "carbón",
        "orden": 1
      },
      {
        "valor": "gas",
        "nombre": "Gas natural",
        "abrev": "gas",
        "orden": 2
      },
      {
        "valor": "petroleo",
        "nombre": "Petróleo",
        "abrev": "petróleo",
        "orden": 3
      },
      {
        "valor": "otros_fosiles",
        "nombre": "Otros fósiles",
        "abrev": "otros fósiles",
        "orden": 4
      },
      {
        "valor": "nuclear",
        "nombre": "Nuclear",
        "abrev": "nuclear",
        "orden": 5
      },
      {
        "valor": "hidroelectrica",
        "nombre": "Hidroeléctrica",
        "abrev": "hidro",
        "orden": 6
      },
      {
        "valor": "eolica",
        "nombre": "Eólica",
        "abrev": "eólica",
        "orden": 7
      },
      {
        "valor": "solar",
        "nombre": "Solar",
        "abrev": "solar",
        "orden": 8
      },
      {
        "valor": "bioenergia",
        "nombre": "Bioenergía",
        "abrev": "bioenergía",
        "orden": 9
      },
      {
        "valor": "geotermica",
        "nombre": "Geotérmica",
        "abrev": "geotérmica",
        "orden": 10
      },
      {
        "valor": "otras_renovables",
        "nombre": "Otras renovables",
        "abrev": "otras renovables",
        "orden": 11
      },
      {
        "valor": "fosil",
        "nombre": "Total fósil (agregado)",
        "abrev": "total fósil",
        "orden": 20
      },
      {
        "valor": "renovable",
        "nombre": "Total renovable (agregado)",
        "abrev": "total renovable",
        "orden": 21
      },
      {
        "valor": "limpia",
        "nombre": "Total limpia (agregado)",
        "abrev": "total limpia",
        "orden": 22
      }
    ]
  },
  {
    "clave": "carburante",
    "nombre": "Carburante",
    "ausencia": "no aplica",
    "orden": 13,
    "valores": [
      {
        "valor": "gasolina_95",
        "nombre": "Gasolina 95",
        "abrev": "gasolina 95",
        "orden": 1
      },
      {
        "valor": "gasoleo_auto",
        "nombre": "Gasóleo de automoción",
        "abrev": "gasóleo",
        "orden": 2
      },
      {
        "valor": "gasoleo_calefaccion",
        "nombre": "Gasóleo de calefacción",
        "abrev": "gasóleo calef.",
        "orden": 3
      }
    ]
  },
  {
    "clave": "metodo",
    "nombre": "Método",
    "ausencia": "estadística oficial",
    "orden": 14,
    "valores": [
      {
        "valor": "estimacion_historica",
        "nombre": "Estimación histórica",
        "abrev": "estimación histórica",
        "orden": 1
      }
    ]
  },
  {
    "clave": "referencia",
    "nombre": "Referencia territorial",
    "ausencia": "fronteras actuales",
    "orden": 15,
    "valores": [
      {
        "valor": "epoca",
        "nombre": "Fronteras de la época",
        "abrev": "fronteras de la época",
        "orden": 1
      },
      {
        "valor": "agente",
        "nombre": "Dato institucional del agente",
        "abrev": "dato institucional",
        "orden": 2
      }
    ]
  }
];

const clave = (d: Record<string, string>) => {
  const ks = Object.keys(d).sort();
  return ks.length === 0 ? "" : JSON.stringify(Object.fromEntries(ks.map((k) => [k, d[k]])));
};

function ficha(
  codigo: string,
  nombre: string,
  expresionDefecto: Record<string, string | null>,
  crudas: Cruda[],
): IndicadorDisponible {
  const rotulos = rotulosExpresiones(crudas.map((c) => c.dimensiones), VOCABULARIO);
  const expresiones: IndicadorExpresion[] = crudas.map((c, i) => ({
    clave: clave(c.dimensiones),
    label: rotulos[i],
    dimensiones: c.dimensiones,
    unidad: c.unidad,
    niveles: c.niveles,
  }));
  return { codigo, nombre, unidad: null, variantes: [], expresiones, expresionDefecto, fuentes: [] };
}

export const PIB: IndicadorDisponible = ficha("pib", "PIB", {"moneda": "USD", "precios": "corrientes", "conversion": "mercado", "normalizacion": "total"}, [
  { dimensiones: {"conversion": "mercado", "moneda": "USD", "normalizacion": "total", "precios": "corrientes"}, unidad: "M US$", niveles: [{"nivel": "adm1", "periodos": ["1997", "2025"]}, {"nivel": "pais", "periodos": ["1960", "2031"]}] },
  { dimensiones: {"anyo_base": "2015", "conversion": "mercado", "moneda": "USD", "normalizacion": "total", "precios": "constantes"}, unidad: "M US$ de 2015", niveles: [{"nivel": "pais", "periodos": ["1960", "2025"]}] },
  { dimensiones: {"anyo_base": "2017", "conversion": "mercado", "moneda": "USD", "normalizacion": "total", "precios": "constantes"}, unidad: "M US$ de 2017", niveles: [{"nivel": "adm1", "periodos": ["1997", "2025"]}] },
  { dimensiones: {"conversion": "ninguna", "moneda": "EUR", "normalizacion": "total", "precios": "corrientes"}, unidad: "M€", niveles: [{"nivel": "ccaa", "periodos": ["2000", "2024"]}, {"nivel": "pais", "periodos": ["1975", "2025"]}, {"nivel": "provincia", "periodos": ["2000", "2023"]}] },
  { dimensiones: {"conversion": "ninguna", "moneda": "LCU", "normalizacion": "total", "precios": "corrientes"}, unidad: "M LCU", niveles: [{"nivel": "pais", "periodos": ["1960", "2025"]}] },
  { dimensiones: {"conversion": "ppa", "moneda": "int$", "normalizacion": "total", "precios": "corrientes"}, unidad: "M int$", niveles: [{"nivel": "pais", "periodos": ["1980", "2031"]}] },
  { dimensiones: {"anyo_base": "por_pais", "conversion": "ninguna", "moneda": "LCU", "normalizacion": "total", "precios": "constantes"}, unidad: "M LCU", niveles: [{"nivel": "pais", "periodos": ["1960", "2025"]}] },
  { dimensiones: {"anyo_base": "2011", "conversion": "ppa", "moneda": "int$", "normalizacion": "total", "precios": "constantes", "referencia": "epoca"}, unidad: "M int$ de 2011", niveles: [{"nivel": "pais", "periodos": ["1", "2022"]}] },
  { dimensiones: {"anyo_base": "2011", "conversion": "ppa", "moneda": "int$", "normalizacion": "total", "precios": "constantes"}, unidad: "M int$ de 2011", niveles: [{"nivel": "pais", "periodos": ["1", "2022"]}] },
  { dimensiones: {"anyo_base": "2021", "conversion": "ppa", "moneda": "int$", "normalizacion": "total", "precios": "constantes"}, unidad: "M int$ de 2021", niveles: [{"nivel": "pais", "periodos": ["1990", "2025"]}] },
  { dimensiones: {"conversion": "mercado", "moneda": "USD", "normalizacion": "per_capita", "precios": "corrientes"}, unidad: "US$", niveles: [{"nivel": "pais", "periodos": ["1960", "2031"]}] },
  { dimensiones: {"anyo_base": "2015", "conversion": "mercado", "moneda": "USD", "normalizacion": "per_capita", "precios": "constantes"}, unidad: "US$ de 2015", niveles: [{"nivel": "pais", "periodos": ["1960", "2025"]}] },
  { dimensiones: {"conversion": "ninguna", "moneda": "EUR", "normalizacion": "per_capita", "precios": "corrientes"}, unidad: "€", niveles: [{"nivel": "ccaa", "periodos": ["2000", "2024"]}, {"nivel": "provincia", "periodos": ["2000", "2023"]}] },
  { dimensiones: {"conversion": "ninguna", "moneda": "LCU", "normalizacion": "per_capita", "precios": "corrientes"}, unidad: "LCU", niveles: [{"nivel": "pais", "periodos": ["1960", "2025"]}] },
  { dimensiones: {"conversion": "ppa", "moneda": "int$", "normalizacion": "per_capita", "precios": "corrientes"}, unidad: "int$", niveles: [{"nivel": "pais", "periodos": ["1980", "2031"]}] },
  { dimensiones: {"anyo_base": "por_pais", "conversion": "ninguna", "moneda": "LCU", "normalizacion": "per_capita", "precios": "constantes"}, unidad: "LCU", niveles: [{"nivel": "pais", "periodos": ["1960", "2025"]}] },
  { dimensiones: {"anyo_base": "2011", "conversion": "ppa", "moneda": "int$", "normalizacion": "per_capita", "precios": "constantes"}, unidad: "int$ de 2011", niveles: [{"nivel": "pais", "periodos": ["1", "2022"]}] },
  { dimensiones: {"anyo_base": "2021", "conversion": "ppa", "moneda": "int$", "normalizacion": "per_capita", "precios": "constantes"}, unidad: "int$ de 2021", niveles: [{"nivel": "pais", "periodos": ["1990", "2025"]}] },
  { dimensiones: {"conversion": "ninguna", "frecuencia": "trimestral", "moneda": "EUR", "normalizacion": "total", "precios": "corrientes"}, unidad: "M€", niveles: [{"nivel": "pais", "periodos": ["1978-T1", "2026-T2"]}] },
  { dimensiones: {"frecuencia": "trimestral", "normalizacion": "indice", "precios": "encadenados"}, unidad: "índice", niveles: [{"nivel": "nacion", "periodos": ["2023-T3", "2024-T2"]}] },
]);

export const POBLACION: IndicadorDisponible = ficha("poblacion", "Población", {"zona": null, "metodo": null, "grupo_edad": null, "normalizacion": "total"}, [
  { dimensiones: {"normalizacion": "total"}, unidad: "personas", niveles: [{"nivel": "adm1", "periodos": ["1929", "2025"]}, {"nivel": "ccaa", "periodos": ["2014", "2025"]}, {"nivel": "pais", "periodos": ["1950", "2100"]}, {"nivel": "provincia", "periodos": ["1996", "2025"]}, {"nivel": "nacion", "periodos": ["1996", "2021"]}] },
  { dimensiones: {"normalizacion": "total", "sexo": "hombres"}, unidad: "personas", niveles: [{"nivel": "pais", "periodos": ["1950", "2100"]}] },
  { dimensiones: {"normalizacion": "total", "sexo": "mujeres"}, unidad: "personas", niveles: [{"nivel": "pais", "periodos": ["1950", "2100"]}] },
  { dimensiones: {"metodo": "estimacion_historica", "normalizacion": "total", "referencia": "epoca"}, unidad: "personas", niveles: [{"nivel": "pais", "periodos": ["1", "2022"]}] },
  { dimensiones: {"metodo": "estimacion_historica", "normalizacion": "total"}, unidad: "personas", niveles: [{"nivel": "pais", "periodos": ["1", "2022"]}] },
  { dimensiones: {"normalizacion": "por_km2"}, unidad: "hab./km²", niveles: [{"nivel": "pais", "periodos": ["1961", "2023"]}] },
  { dimensiones: {"grupo_edad": "0_14", "normalizacion": "total"}, unidad: "personas", niveles: [{"nivel": "pais", "periodos": ["1960", "2025"]}] },
  { dimensiones: {"grupo_edad": "15_64", "normalizacion": "total"}, unidad: "personas", niveles: [{"nivel": "pais", "periodos": ["1960", "2025"]}] },
  { dimensiones: {"grupo_edad": "65_mas", "normalizacion": "total"}, unidad: "personas", niveles: [{"nivel": "pais", "periodos": ["1960", "2025"]}] },
  { dimensiones: {"normalizacion": "total", "zona": "urbana"}, unidad: "personas", niveles: [{"nivel": "pais", "periodos": ["1960", "2025"]}] },
  { dimensiones: {"grupo_edad": "0_14", "normalizacion": "pct_de_poblacion"}, unidad: "% de la población", niveles: [{"nivel": "pais", "periodos": ["1960", "2025"]}] },
  { dimensiones: {"grupo_edad": "15_64", "normalizacion": "pct_de_poblacion"}, unidad: "% de la población", niveles: [{"nivel": "pais", "periodos": ["1960", "2025"]}] },
  { dimensiones: {"grupo_edad": "65_mas", "normalizacion": "pct_de_poblacion"}, unidad: "% de la población", niveles: [{"nivel": "pais", "periodos": ["1960", "2025"]}] },
  { dimensiones: {"normalizacion": "pct_de_poblacion", "zona": "urbana"}, unidad: "% de la población", niveles: [{"nivel": "pais", "periodos": ["1960", "2025"]}] },
]);
