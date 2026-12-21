# Algoritmo D'Hondt

> **Alcance**: este documento describe un módulo **específico del dominio electoral**, no
> parte del núcleo de Histopos. El almacén genérico (dato × ubicación × tiempo) no sabe
> nada de escaños; el reparto solo aplica a `elections.*`. Ver
> [modelo-datos.md](modelo-datos.md) §7.

Implementación paralela en dos lenguajes:

- `ingest/datamaps_ingest/dhondt.py` (repo [histopos-ingest](https://github.com/jjenci/histopos-ingest))
  — para precomputar `resultado_provincia.escanos` durante el ingest.
- `web/lib/dominios/electoral/motor/apportion.ts` (método `dhondt`) — para la simulación en
  cliente (recálculo instantáneo). El motor del dominio electoral (`motor/apportion.ts`,
  `motor/swing.ts`, …) vive en `web/lib/dominios/electoral/motor/` desde la fase 2 de la
  generalización (E18).

Ambos deben dar el mismo resultado sobre las mismas entradas.

## Reglas (LOREG, Congreso)

1. **Por circunscripción**: cada provincia reparte su número fijo de escaños (`geo.provincia.escanos_congreso`) entre las candidaturas que se presentan en ella. No hay reparto a nivel nacional.
2. **Barrera del 3 %**: las candidaturas con menos del 3 % de los **votos válidos** (candidaturas + blancos) en la circunscripción no entran al reparto.
3. **D'Hondt**: para cada candidatura elegible, se calculan los cocientes `votos / 1`, `votos / 2`, … `votos / N` donde N = escaños totales. Se ordenan todos los cocientes globalmente y los N más altos se asignan a sus respectivas candidaturas.
4. **Ceuta y Melilla** asignan 1 escaño cada una por mayoría simple. D'Hondt con 1 escaño y barrera del 3 % equivale a "el más votado siempre que supere el 3 %", que es lo correcto en estas dos.

## Reparto de escaños 2023 (vigente)

Total: 350 (348 de provincias + 1 Ceuta + 1 Melilla). Ver `ingest/datamaps_ingest/seats.py`
en el repo de ingesta; el historial vive en `elections.escanos_circunscripcion`. Validado
contra el fichero 08 del MIR (`8022307.DAT`).

| Provincia | Escaños |
|---|---:|
| Madrid (28) | 37 |
| Barcelona (08) | 32 |
| Valencia (46) | 16 |
| Alicante (03), Sevilla (41) | 12 |
| Málaga (29) | 11 |
| Murcia (30) | 10 |
| Cádiz (11) | 9 |
| A Coruña (15), Asturias (33), Baleares (07), Bizkaia (48), Las Palmas (35) | 8 |
| Granada (18), Pontevedra (36), Tenerife (38), Zaragoza (50) | 7 |
| Almería (04), Badajoz (06), Córdoba (14), Gipuzkoa (20), Girona (17), Tarragona (43), Toledo (45) | 6 |
| Cantabria (39), Castellón (12), Ciudad Real (13), Huelva (21), Jaén (23), Navarra (31), Valladolid (47) | 5 |
| Resto | 2–4 |
| Ceuta (51), Melilla (52) | 1 |

## Verificación

```bash
docker exec datamaps-web sh -c "cd /app && npx vitest run"
```

Casos cubiertos en `web/lib/dominios/electoral/__tests__/dhondt.test.ts` (paridad con la ingesta):

1. 0 escaños → todo a 0.
2. Filtro por barrera del 3 %.
3. Ejemplo canónico de Wikipedia (4 listas, 10 escaños).
4. Madrid Generales 23J 2023 (37 escaños, datos reales): PP 16, PSOE 10, SUMAR 6, VOX 5.

## "Swing" de la simulación

La simulación es una cadena **edits estructurales → trasvases → swing → reparto**, resuelta
en `useTerritoryData` (ver [ux-workbench.md](ux-workbench.md)). Cuando el usuario mueve el
slider de un partido en ±X puntos porcentuales:

1. En **cada circunscripción**, `partido.votos += X · votos_validos / 100`.
2. La diferencia agregada se resta de los partidos no ajustados, **proporcionalmente** a su número de votos actual.
3. Si varios sliders están activos, los deltas se aplican primero (sumados) y el resto absorbe la suma neta.
4. Re-aplicamos D'Hondt en cada provincia.
5. Sumamos escaños a nivel nacional.

Implementación: [`web/lib/dominios/electoral/motor/swing.ts`](../web/lib/dominios/electoral/motor/swing.ts).
