// @vitest-environment node
/**
 * La barrera de escritura de la web es de la BD, no del código: conectada como
 * `app_web` (migración 148 de datamaps-ingest), cada escritura que la app hace de
 * verdad funciona y lo que queda fuera de la matriz falla en Postgres con 42501.
 *
 * Se llama a las funciones reales de la app (no a SQL copiado), así que un permiso
 * que falte en la 148 sale aquí como 42501 en la llamada que lo necesita.
 *
 * OPT-IN: necesita una BD con la 148 aplicada y el rol con LOGIN. Corre con
 * `DATABASE_URL_APP_WEB_TEST=postgres://app_web:…@host/<bd de prueba>`; sin la
 * variable (la suite normal, el CI) se salta.
 *
 * ESCRIBE DE VERDAD (fuera de transacción, como la app): altas que luego se borran o
 * se dan de baja, pero también filas que `app_web` no puede borrar (un job `ping`
 * cancelado, evidencias de licencia, auditoría, metamodelo desactivado). Apúntalo solo
 * a una BD desechable: contra una BD llamada `datamaps`, `beforeAll` lanza y no corre
 * ningún test.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const url = process.env.DATABASE_URL_APP_WEB_TEST;

type Sql = (typeof import("@/lib/db"))["sql"];

/** El SQLSTATE con el que falla `p`, o `undefined` si no falla. */
async function codigoDe(p: PromiseLike<unknown>): Promise<string | undefined> {
  try {
    await p;
    return undefined;
  } catch (e) {
    return typeof e === "object" && e !== null && "code" in e ? String(e.code) : String(e);
  }
}

describe.skipIf(!url)("rol app_web (BD real)", { timeout: 30_000 }, () => {
  let sql: Sql;
  const s = `t${Date.now().toString(36)}`;

  beforeAll(async () => {
    vi.stubEnv("DATABASE_URL", url!);
    vi.resetModules();
    globalThis._sql = undefined;
    ({ sql } = await import("@/lib/db"));
    // Antes de cualquier escritura: si `beforeAll` lanza, vitest no corre ningún test.
    const [{ bd }] = await sql<{ bd: string }[]>`SELECT current_database() AS bd`;
    if (bd === "datamaps") {
      await sql.end();
      throw new Error("rolAppWeb escribe de verdad: no se corre contra la BD «datamaps», usa una desechable");
    }
  });

  afterAll(async () => {
    await sql?.end();
    globalThis._sql = undefined;
    vi.unstubAllEnvs();
  });

  it("la conexión de la app es app_web, sin superusuario, y no contra la BD de verdad", async () => {
    const [r] = await sql<{ yo: string; bd: string; su: boolean; bypass: boolean }[]>`
      SELECT current_user AS yo, current_database() AS bd, r.rolsuper AS su, r.rolbypassrls AS bypass
        FROM pg_roles r WHERE r.rolname = current_user`;
    expect(r.yo).toBe("app_web");
    expect(r.su).toBe(false);
    expect(r.bypass).toBe(false);
    expect(r.bd).not.toBe("datamaps");
  });

  // ── Lo que la app escribe: tiene que funcionar ────────────────────────────────

  it("vistas guardadas y escenarios (analysis.*)", async () => {
    const q = await import("@/lib/queries");
    const v = await q.createSavedView("query", `${s} vista`, { a: 1 });
    expect((await q.updateSavedView(v.id, `${s} vista 2`, { a: 2 }))?.label).toBe(`${s} vista 2`);
    expect(await q.deleteSavedView(v.id)).toBe(true);

    const e = await q.createEscenario(`${s} escenario`, null, { v: 1 }, "escenario");
    expect(e.tipo).toBe("escenario");
    expect(await q.addEscenarioVersion(e.id, { v: 2 })).toBe(2);
    expect((await q.updateEscenario(e.id, { descripcion: "x" }))?.descripcion).toBe("x");
    // Una vista guardada es otra fila de la misma tabla, con su tipo (migración 165).
    const vg = await q.createEscenario(`${s} vista`, null, { v: 1 }, "vista");
    expect((await q.listEscenarios("vista")).map((x) => x.id)).toContain(vg.id);
    expect((await q.listEscenarios("escenario")).map((x) => x.id)).not.toContain(vg.id);
    expect(await q.deleteEscenario(vg.id)).toBe(true);
    expect(await q.deleteEscenario(e.id)).toBe(true);
  });

  it("partidos, con los triggers de entidad, historia y auditoría", async () => {
    const q = await import("@/lib/dominios/electoral/servidor/admin");
    const p = await q.createPartido({ sigla: `${s}`.slice(0, 12).toUpperCase(), nombre: `${s} partido`, color_hex: "#123456" });
    expect(p.canonico_id).toBe(p.id);
    // Cambiar nombre y color dispara `partido_historia_track` (cierra y abre historia).
    const u = await q.updatePartido(p.id, { sigla: p.sigla, nombre: `${s} partido 2`, color_hex: "#654321", canonico_id: p.id });
    expect(u?.nombre).toBe(`${s} partido 2`);
    expect(await q.deletePartido(p.id)).toBe(true);
  });

  it("bloques y espectro (con SELECT … FOR UPDATE)", async () => {
    const q = await import("@/lib/dominios/electoral/servidor/admin");
    const a = `${s}_a`;
    const b = `${s}_b`;
    await q.createBloque({ id: a, label: "A", color_hex: "#111111", orden: 900 });
    await q.createBloque({ id: b, label: "B", color_hex: "#222222", orden: 901 });
    expect((await q.updateBloque(a, { label: "A2", color_hex: "#111112", orden: 902 }))?.label).toBe("A2");
    const familia = `${s.toUpperCase()}_FAM`;
    await q.setEspectro(familia, a); // INSERT
    await q.setEspectro(familia, b); // misma fecha: UPDATE en el sitio
    expect(await q.clearEspectro(familia)).toBe(true); // empezó hoy: DELETE
    expect(await q.deleteBloque(a)).toBe(true);
    expect(await q.deleteBloque(b)).toBe(true);
  });

  it("taxonomía de indicadores", async () => {
    const q = await import("@/lib/queries");
    const codigo = `${s}_ind`;
    const regla = {
      magnitud: "extensiva", agregacion: "suma", peso_indicador: null, peso_dimensiones: {}, peso_hereda: [],
    } as const;
    await q.createIndicador({ codigo, nombre: "x", unidad_defecto: "u", descripcion: "", ...regla });
    expect(await q.updateIndicador(codigo, { nombre: "y", unidad_defecto: "u", descripcion: "d", ...regla })).toBe(true);
    expect(await q.deleteIndicador(codigo)).toBe(true);
  });

  it("atributos de ubicaciones (/admin/ubicaciones) y CRUD genérico de municipio", async () => {
    const q = await import("@/lib/queries");
    const { actualizarRegistro } = await import("@/lib/ingesta/queries/meta");
    const [m] = await sql<{ id: number; nombre: string; poblacion: number | null }[]>`
      SELECT id, nombre, poblacion FROM geo.municipio WHERE deleted_at IS NULL ORDER BY id LIMIT 1`;
    expect(m, "la BD de prueba no tiene municipios").toBeDefined();
    // Mismo valor: escribe (y audita) sin cambiar nada.
    expect(await q.updateUbicacion("municipio", m.id, { nombre: m.nombre, extra: m.poblacion })).toBe(true);
    await actualizarRegistro("municipio", { id: m.id }, { nombre: m.nombre });
  });

  it("cola de jobs: encolar y pedir la cancelación", async () => {
    const { encolarJob, pedirCancelacion } = await import("@/lib/ingesta/queries/jobs");
    const job = await encolarJob("ping", {}, `test ${s}`);
    expect(job.estado).toBe("queued");
    expect(await pedirCancelacion(job.id)).toBe(true);
  });

  it("fuentes: estado y licencia, evidencia; revisión de sin mapear", async () => {
    const { actualizarFuente, registrarEvidencia } = await import("@/lib/ingesta/queries/fuentes");
    const { marcarRevisadas, marcarGrupoRevisado } = await import("@/lib/ingesta/queries/revision");
    const [f] = await sql<{ source_id: string; ingestion_status: string; license: string | null }[]>`
      SELECT source_id, ingestion_status, license FROM raw.raw_sources
       WHERE ingestion_status <> 'descartada' ORDER BY source_id LIMIT 1`;
    expect(f, "la BD de prueba no tiene fuentes").toBeDefined();
    await actualizarFuente(f.source_id, {
      ingestion_status: f.ingestion_status as never,
      ...(f.license ? { licencia: f.license } : {}),
    });
    await registrarEvidencia(f.source_id, {
      evidence_url: "https://example.org/licencia",
      license_name: "CC BY 4.0",
      license_text: "prueba",
      captured_by: `test ${s}`,
    });
    expect(await marcarRevisadas([])).toBe(0);
    // Un uuid que no existe: el UPDATE corre (y se comprueba el permiso) sin tocar filas.
    expect(await marcarRevisadas(["00000000-0000-0000-0000-000000000000"])).toBe(0);
    expect(await marcarGrupoRevisado(`${s}_fuente`, "motivo")).toBe(0);
  });

  it("metamodelo, registros nativos y relaciones del grafo", async () => {
    const m = await import("@/lib/ingesta/queries/meta");
    const r = await import("@/lib/ingesta/queries/relaciones");
    const clave = `${s}_obj`;
    const objeto = await m.crearObjetoNativo({ clave, label_sing: "Prueba", label_plur: "Pruebas" });
    expect(objeto?.clave).toBe(clave);
    await m.crearCampo(clave, { clave: "nombre", label: "Nombre", tipo: "texto" });
    await m.crearCampo(clave, { clave: "sobra", label: "Sobra", tipo: "texto" });
    const campos = await m.listarCampos(objeto!.id);
    await m.actualizarCampo(campos.find((c) => c.clave === "nombre")!.id, { ayuda: "x" });
    await m.borrarCampo(campos.find((c) => c.clave === "sobra")!.id);

    // `registro_auto_register` da a cada registro su fila en `public.entities`.
    const uno = await m.crearRegistro(clave, { nombre: "uno" });
    const dos = await m.crearRegistro(clave, { nombre: "dos" });
    expect(uno.entity_id).toBeTruthy();
    await m.actualizarRegistro(clave, { id: String(uno.id) }, { nombre: "uno bis" });

    const tipo = `${s}_rel`;
    await r.crearTipo({ clave: tipo, label: "liga", label_inversa: "ligada por" });
    const [t] = await sql<{ id: number }[]>`SELECT id FROM meta.tipo_relacion WHERE clave = ${tipo}`;
    await r.actualizarTipo(t.id, { descripcion: "prueba" });
    await r.crearRelacion({ from_entity_id: String(uno.entity_id), to_entity_id: String(dos.entity_id), rel_type: tipo });
    const [rel] = await r.listarDeEntidad(String(uno.entity_id));
    expect(await r.cerrarRelacion(rel.id)).toBe(true);
    await r.borrarRelacion(rel.id);

    // Sin `borrarRegistro`: en un objeto nativo falla antes de llegar a la BD («no declara
    // clave primaria», `pk_fisica` vacía), con cualquier rol. Es un fallo aparte del rol.
    await r.actualizarTipo(t.id, { activo: false });
    await m.actualizarObjeto(clave, { activo: false });
  });

  it("gestión de territorios en simulación: corre como definer y registra a quien llama", async () => {
    const g = await import("@/lib/territorios/gestion");
    const res = await g.crear(
      { nombre: `${s} territorio`, tipo: "territorio", desde: null, padre: null, fuente: null, codigos: [] },
      true,
    );
    expect(res.simulado).toBe(true);

    // Lo mismo a mano, para mirar `geo.entidad_cambio.usuario` antes de deshacer: con la
    // función SECURITY DEFINER, `current_user` sería el dueño; la 148 pone `session_user`.
    let usuario: string | undefined;
    await codigoDe(
      sql.begin(async (tx) => {
        await tx`SELECT geo.gestion_crear(${`${s} territorio`}, 'territorio') AS r`;
        [{ usuario }] = await tx<{ usuario: string }[]>`
          SELECT usuario FROM geo.entidad_cambio ORDER BY id DESC LIMIT 1`;
        throw new Error("deshacer");
      }),
    );
    expect(usuario).toBe("app_web");
  });

  it("refresco de subregiones por world.refrescar_subregiones()", async () => {
    const { refrescarSubregiones } = await import("@/lib/territorios/gestion");
    const [f] = await sql<{ hay: boolean }[]>`
      SELECT to_regprocedure('world.refrescar_subregiones()') IS NOT NULL AS hay`;
    expect(f.hay).toBe(true);
    // Si la vista estaba sin poblar (BD de prueba recién creada), la función refresca
    // sin CONCURRENTLY; en los dos casos la deja poblada.
    await refrescarSubregiones();
    const [v] = await sql<{ poblada: boolean }[]>`
      SELECT ispopulated AS poblada FROM pg_matviews
       WHERE schemaname = 'world' AND matviewname = 'subregion_boundary'`;
    expect(v.poblada).toBe(true);
  });

  // ── Lo que la app no escribe: Postgres lo rechaza ─────────────────────────────

  it("INSERT en indicadores.observacion → 42501", async () => {
    expect(await codigoDe(sql`INSERT INTO indicadores.observacion DEFAULT VALUES`)).toBe("42501");
  });

  it("UPDATE de ops.job.estado (columna del worker) → 42501", async () => {
    expect(await codigoDe(sql`UPDATE ops.job SET estado = 'failed' WHERE false`)).toBe("42501");
  });

  it("UPDATE de raw.raw_sources.name (fuera de las columnas permitidas) → 42501", async () => {
    expect(await codigoDe(sql`UPDATE raw.raw_sources SET name = name WHERE false`)).toBe("42501");
  });

  it("REFRESH directo de world.subregion_boundary → 42501", async () => {
    expect(await codigoDe(sql`REFRESH MATERIALIZED VIEW world.subregion_boundary`)).toBe("42501");
  });

  it("escritura directa en geo.entidad → 42501", async () => {
    expect(await codigoDe(sql`UPDATE geo.entidad SET nombre = nombre WHERE false`)).toBe("42501");
  });

  it("alta genérica en geo.municipio (CRUD de /ingesta/datos) → 42501", async () => {
    const { crearRegistro } = await import("@/lib/ingesta/queries/meta");
    const [p] = await sql<{ id: number }[]>`SELECT id FROM geo.provincia ORDER BY id LIMIT 1`;
    const codigo = await codigoDe(
      crearRegistro("municipio", {
        nombre: `${s} municipio`,
        provincia_id: p.id,
        entity_id: "00000000-0000-0000-0000-000000000000",
      }),
    );
    expect(codigo).toBe("42501");
  });
});
