# Respuestas grabadas de la API

Respuestas reales de la API, grabadas con `scripts/nucleo/grabar-api.mjs` (solo GET) contra
la producción local, que sirve el mismo código de API que `main`. Las leen los tests dorados
del núcleo: `jerarquiaDorada.test.tsx` (fase 0, P2) y las URLs doradas (P4,
`urlsPuntoUnico.test.tsx`, que las sirve por URL con el doble de `_redDoble.ts`). Desde la fase 3
(C9b) la jerarquía del cliente sale solo de `/api/ubicaciones`: las respuestas de las que se compone
(`ubicaciones__nivel=0__campos=padre__propios=2.json`, con la raíz y su segundo nivel dentro desde C9c,
`ubicaciones__nivel=-1.json`, y las mismas de la raíz sueltas, `ubicaciones__ambito=id_281531.json` y
`ubicaciones__ambito=id_281531__nivel=2.json`) las lee `../../_jerarquia.ts`, y `paridad.mjs comparar`
comprueba que el servidor las da byte a byte.

| Fichero | Ruta |
|---|---|
| `ubicaciones__nivel=0__campos=padre__propios=2.json` | `/api/ubicaciones?nivel=0&campos=padre&propios=2` (la petición de la jerarquía, C9c: el mundo con sus niveles, los países con solo su clave y su padre —las aristas de los países— y los ámbitos con cartografía propia, `ambitosPropios`, con lo que servirían `?ambito=<él>` y `?ambito=<él>&nivel=2` dentro; sustituye a `ubicaciones__nivel=0.json` de C9b, que a su vez sustituyó a `hierarchy.json`) |
| `simulador-baseline__eleccion=generales-2023-07-23__entidad=1.json` | `/api/simulador-baseline?eleccion=generales-2023-07-23&entidad=1` (P4: la guarda de España; desde C6a con la entidad de cada circunscripción, que el cliente nombra por la clave de su provincia) |
| `ubicaciones.json`, `ubicaciones__cartografia=natural_earth.json` | `/api/ubicaciones[?cartografia=natural_earth]` (fase 3, C2b: los niveles servidos del mundo, los que cuelga la jerarquía en el mapa mundial) |
| `ubicaciones__ambito=id_281571.json`, `…__cartografia=natural_earth.json`, `ubicaciones__ambito=id_281570.json`, `ubicaciones__ambito=id_566721.json` | `/api/ubicaciones?ambito=…` (C2b: los niveles de un país y el nombre del ámbito; desde C3 el país se pide por su clave: Francia `id:281571`, Alemania `id:281570`) |
| `ubicaciones__nivel=-1.json`, `ubicaciones__nivel=-1__cartografia=natural_earth.json` | `/api/ubicaciones?nivel=-1[&cartografia=natural_earth]` (C4: las subregiones por su clave, con su nombre, para la ficha Ámbito y el diálogo de reasignar) |
| `ubicaciones__ambito=id_281531.json` | `/api/ubicaciones?ambito=id:281531` (C5a: la raíz, España, con sus niveles: la etiqueta de `geo.nivel_local` de las comunidades y el ámbito con el que el cargador las pide; desde C5b, también sus comunidades con su nombre, lo que daba `/api/ccaa`) |
| `ubicaciones__ambito=id_283077.json` | `/api/ubicaciones?ambito=id:283077` (C5a, ronda 1: una comunidad por su clave en un enlace, `a=id:283077`: su profundidad y su clave canónica) |
| `ubicaciones__ambito=id_281531__nivel=2.json` | `/api/ubicaciones?ambito=id:281531&nivel=2` (C6a: las 52 provincias por su clave, sin geometría: sus filas fuera del electoral) |
| `ubicaciones__ambito=id_283955.json`, `ubicaciones__ambito=id_286011.json`, `ubicaciones__ambito=id_283977.json` | `/api/ubicaciones?ambito=id:N` de tres municipios (Burgos, Madrid y el Condado de Treviño; C7: el `padre` de su ámbito, el padre servido con el que la jerarquía sabe de quién cuelga un municipio suelto). Las dos primeras, con sus tres primeras secciones (la respuesta entera lista todas: 147 y 2.450) |

Primera grabación: 2026-11-08, BD del PC en la migración 160, imagen `prod-5798616`. Las tres del
P4, el mismo día contra la misma imagen. Las de `/api/ubicaciones` (C2b): 2026-11-14, BD en la 173,
`prod-0146abc`. Fase 3, C3 (2026-11-15, el build del paso): `hierarchy.json` y las dos de
`/api/subregiones` regrabadas (los países por su clave, `id:N`; la raíz con `codigoMapa` = su clave y
`codigoPais`); las de un país por `/api/ubicaciones` son las de C2b renombradas a su clave (la misma
respuesta: el servidor resuelve `pais:FRA` e `id:281571` a la misma entidad). Fase 3, C4 (2026-11-16, el
build del paso): `hierarchy.json` regrabada (las subregiones por su clave en las aristas; `ccaa.json`,
la misma byte a byte), las dos de `/api/ubicaciones?nivel=-1` nuevas y fuera las de `/api/subregiones` y
`/api/geom/fuentes?nivel=subregion` (sin consumidor: la ruta se fue y el cliente ya no pregunta qué
fuente sirve subregiones). Fase 3, C5a (2026-11-17): `hierarchy.json` y `ccaa.json` con las comunidades
por su clave (las aristas de hija de la raíz y de madre de sus provincias, y `/api/ccaa`): las mismas que
da el build del paso byte a byte (`paridad.mjs comparar` lo comprueba); `ubicaciones__ambito=id_281531.json`
nueva, grabada contra `prod-41199d4`. C5a, ronda 1 (2026-11-17), con la migración 174 de la ingesta aplicada (la
comunidad 20 fuera de `geo.ubicacion_nivel` de `ign_es`): `hierarchy.json`, `ccaa.json`,
`ubicaciones__ambito=id_281531.json` y la nueva `ubicaciones__ambito=id_283077.json`, regrabadas contra el build del paso
(`grabar-api.mjs`): la raíz con 19 comunidades y sin la arista de la 20. Fase 3, C5b (2026-11-17): fuera
`ccaa.json` (la ruta se fue: las comunidades y su nombre salen de `ubicaciones__ambito=id_281531.json` y sus
provincias, de las aristas de `hierarchy.json`). Fase 3, C6a (2026-11-18, el build del paso): `hierarchy.json`
regrabada (las provincias por su clave en las aristas y `codigos`, el código INE de cada comunidad y provincia
por su clave), la baseline con `entidad=1` (fuera la de sin ella: ya no se pide) y la nueva
`ubicaciones__ambito=id_281531__nivel=2.json`. Fase 3, C9b (2026-11-22, el build del paso): fuera
`hierarchy.json` (la ruta se fue) y nueva `ubicaciones__nivel=0.json`. Fase 3, C9c (2026-11-23, el build del
paso): fuera `ubicaciones__nivel=0.json`, nueva `ubicaciones__nivel=0__campos=padre__propios=2.json` (la jerarquía
en una petición) y `ubicaciones__nivel=-1.json` regrabada (sin `ambitosPropios`: solo van con `propios`).

## Regenerar

```sh
docker run --rm --user 1001:1001 --network datamaps_net -v <checkout>:/repo -w /repo/web \
  node:22-alpine node scripts/nucleo/grabar-api.mjs http://datamaps-web-prod:3000 \
  '/api/ubicaciones?nivel=0' '/api/ubicaciones?nivel=-1' '/api/ubicaciones?nivel=-1&cartografia=natural_earth' \
  '/api/simulador-baseline?eleccion=generales-2023-07-23&entidad=1' '/api/ubicaciones?ambito=id:281531&nivel=2' \
  /api/ubicaciones '/api/ubicaciones?cartografia=natural_earth' '/api/ubicaciones?ambito=id:281571' \
  '/api/ubicaciones?ambito=id:281571&cartografia=natural_earth' '/api/ubicaciones?ambito=id:281570' \
  '/api/ubicaciones?ambito=id:566721' '/api/ubicaciones?ambito=id:281531'
```

Otra ruta se añade igual (`/api/ubicaciones?nivel=-1` → `ubicaciones__nivel=-1.json`). Después, regenera los dorados que las leen
(`vitest run -u lib/__tests__/jerarquiaDorada.test.tsx lib/__tests__/urlsPuntoUnico.test.tsx`) y
revisa el diff: cada línea que cambie es un hecho de la jerarquía, o una petición del pipeline,
que ha cambiado con la BD. Fase 3, C7 (2026-11-19, el build del paso): `hierarchy.json` regrabada (los
tres niveles bajo la raíz se nombran por su clave, `porEntidad`: también los municipios, que no tienen
aristas) y las tres de los municipios, nuevas. (`hierarchy.json` se fue en C9b con su ruta.)

Fase 4, D14 (2026-12-05): `ubicaciones__nivel=0__campos=padre__propios=2.json` gana, en su ámbito propio,
`nivel` y `nivelDato` (la raíz como una sola unidad que ahora declara el servidor: `nacion` y `nacional`
con la BD de hoy), añadidos a mano con los valores que da `/api/ubicaciones` en el build del paso.
