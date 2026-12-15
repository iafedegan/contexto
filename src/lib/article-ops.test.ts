import test, { before } from "node:test";
import assert from "node:assert/strict";
import { eq } from "drizzle-orm";
import { prepararBd } from "@/test-utils/bd-memoria";

let ops: typeof import("@/lib/article-ops");
let bd: typeof import("@/db");
let schema: typeof import("@/db/schema");
let editorId: string;

before(async () => {
  await prepararBd();
  ops = await import("@/lib/article-ops");
  bd = await import("@/db");
  schema = await import("@/db/schema");
  const [u] = await bd.db.insert(schema.users).values({ email: "editor@example.com", name: "Editora", role: "editor", passwordHash: "x" }).returning({ id: schema.users.id });
  editorId = u.id;
});

// Inserta un borrador de IA pendiente.
async function borrador(titulo: string) {
  const [d] = await bd.db
    .insert(schema.agentDrafts)
    .values({ source: "comunicado", sourceRef: "ref", modelVersion: "test", title: titulo, excerpt: "resumen", body: "<p>cuerpo <script>alert(1)</script></p>" })
    .returning({ id: schema.agentDrafts.id });
  return d.id;
}

test("aprobar un borrador crea UNA nota en borrador, firmada por quien aprueba y con el cuerpo saneado", async () => {
  const id = await borrador("Precio del novillo sube");
  const articleId = await ops.aprobarBorradorCore(editorId, id);
  const [nota] = await bd.db.select().from(schema.articles).where(eq(schema.articles.id, articleId));
  assert.equal(nota.status, "borrador", "aprobar nunca publica");
  assert.equal(nota.createdBy, editorId);
  assert.ok(nota.authorId, "tiene firma humana");
  assert.ok(!nota.body.includes("<script"), "el cuerpo se sanea");
  const [d] = await bd.db.select().from(schema.agentDrafts).where(eq(schema.agentDrafts.id, id));
  assert.equal(d.status, "aprobado");
  assert.equal(d.approvedBy, editorId);
  assert.equal(d.publishedArticleId, articleId);
});

test("aprobar dos veces a la vez crea una sola nota; la segunda falla sin dejar nada a medias", async () => {
  const id = await borrador("Subasta de Medellín");
  const resultados = await Promise.allSettled([ops.aprobarBorradorCore(editorId, id), ops.aprobarBorradorCore(editorId, id), ops.aprobarBorradorCore(editorId, id)]);
  assert.equal(resultados.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal(resultados.filter((r) => r.status === "rejected").length, 2);
  const notas = await bd.db.select().from(schema.articles).where(eq(schema.articles.originDraftId, id));
  assert.equal(notas.length, 1);
});

test("un borrador ya aprobado o rechazado no se puede aprobar", async () => {
  const id = await borrador("Otro borrador");
  await bd.db.update(schema.agentDrafts).set({ status: "rechazado" }).where(eq(schema.agentDrafts.id, id));
  await assert.rejects(() => ops.aprobarBorradorCore(editorId, id), /no disponible/i);
});

test("dos borradores con el mismo título no chocan en el slug", async () => {
  const a = await ops.aprobarBorradorCore(editorId, await borrador("Título repetido"));
  const b = await ops.aprobarBorradorCore(editorId, await borrador("Título repetido"));
  const filas = await bd.db.select({ slug: schema.articles.slug }).from(schema.articles).where(eq(schema.articles.id, a));
  const filasB = await bd.db.select({ slug: schema.articles.slug }).from(schema.articles).where(eq(schema.articles.id, b));
  assert.notEqual(filas[0].slug, filasB[0].slug);
});

test("enviar a revisión solo vale para notas en borrador o revisión: una publicada no se retira del sitio (H-04)", async () => {
  const [pub] = await bd.db.insert(schema.articles).values({ slug: "ya-publicada", title: "a", excerpt: "e", body: "<p>x</p>", status: "publicado", publishedAt: new Date() }).returning({ id: schema.articles.id });
  await assert.rejects(() => ops.enviarARevisionCore(pub.id), /borrador/);
  assert.equal((await bd.db.select({ s: schema.articles.status }).from(schema.articles).where(eq(schema.articles.id, pub.id)))[0].s, "publicado");
  const [bor] = await bd.db.insert(schema.articles).values({ slug: "borrador-a-revision", title: "a", excerpt: "e", body: "<p>x</p>", status: "borrador" }).returning({ id: schema.articles.id });
  await ops.enviarARevisionCore(bor.id);
  assert.equal((await bd.db.select({ s: schema.articles.status }).from(schema.articles).where(eq(schema.articles.id, bor.id)))[0].s, "en_revision");
});

test("programar exige una fecha futura y válida", async () => {
  const [n] = await bd.db.insert(schema.articles).values({ slug: "a-programar", title: "a", excerpt: "e", body: "<p>x</p>", status: "borrador" }).returning({ id: schema.articles.id });
  await assert.rejects(() => ops.programarCore(n.id, new Date(Date.now() - 60_000).toISOString()), /futura/);
  await assert.rejects(() => ops.programarCore(n.id, "no es una fecha"), /futura/);
  // La fecha es válida, pero la nota no cumple los requisitos (portada y SEO): no se programa.
  await assert.rejects(() => ops.programarCore(n.id, new Date(Date.now() + 3600_000).toISOString()), /portada/);
  assert.equal((await bd.db.select({ s: schema.articles.status }).from(schema.articles).where(eq(schema.articles.id, n.id)))[0].s, "borrador");
});

// Una nota que cumple: portada con texto alternativo, firma, cuerpo con sustancia, ficha bien escrita y una fuente enlazada.
async function notaCompleta(slug: string) {
  const [autor] = await bd.db.insert(schema.authors).values({ name: "Autora de prueba", slug: `autora-${slug}` }).returning({ id: schema.authors.id });
  const frase = "El mercado del ganado gordo registró alzas esta semana en las principales subastas del país según los ganaderos consultados";
  const parrafos = Array.from({ length: 4 }, () => `<p>${frase}. ${frase}. ${frase}.</p>`).join("");
  const [n] = await bd.db
    .insert(schema.articles)
    .values({
      slug,
      title: "El precio del ganado gordo sube en las subastas",
      excerpt: "Los ganaderos reportan alzas sostenidas en las subastas de la semana y esperan que continúen durante el mes.",
      body: `${parrafos}<p>Fuente: <a href="https://www.fedegan.org.co">Fedegán</a>.</p>`,
      metaTitle: "Precio del ganado gordo sube en las subastas",
      metaDescription: "Los ganaderos reportan alzas sostenidas en las subastas de la semana y esperan que continúen durante el mes.",
      tags: ["ganado", "precios"],
      coverImageUrl: "https://example.com/portada.jpg",
      coverImageAlt: "Ganado gordo en una subasta",
      authorId: autor.id,
      status: "borrador",
    })
    .returning({ id: schema.articles.id });
  return n.id;
}

test("una nota sin imagen de portada o con SEO bajo no se publica ni se programa", async () => {
  const [n] = await bd.db.insert(schema.articles).values({ slug: "sin-requisitos", title: "a", excerpt: "e", body: "<p>x</p>", status: "borrador" }).returning({ id: schema.articles.id });
  const r = await ops.requisitosDePublicacion(n.id);
  assert.equal(r.ok, false);
  assert.ok(r.motivos.some((m) => /portada/.test(m)));
  await assert.rejects(() => ops.publicarCore(n.id), /No se puede publicar/);
  assert.equal((await bd.db.select({ s: schema.articles.status }).from(schema.articles).where(eq(schema.articles.id, n.id)))[0].s, "borrador");
});

test("una nota con portada y SEO de 80 o más sí cumple y se puede programar", async () => {
  const id = await notaCompleta("nota-completa");
  const r = await ops.requisitosDePublicacion(id);
  assert.ok(r.score >= 80, `el SEO debería ser ≥ 80 (es ${r.score}: ${r.motivos.join("; ")})`);
  assert.equal(r.ok, true);
  await ops.programarCore(id, new Date(Date.now() + 3600_000).toISOString());
  assert.equal((await bd.db.select({ s: schema.articles.status }).from(schema.articles).where(eq(schema.articles.id, id)))[0].s, "programado");
});

test("los distintivos avisan si la nota ya no existe", async () => {
  assert.equal(await ops.distintivosCore("00000000-0000-0000-0000-000000000000", { isLive: true }), false);
});

test("cada acción del panel que cambia el estado de una nota exige poder publicar y delega en la misma máquina de estados", async () => {
  const { readFileSync } = await import("node:fs");
  const codigo = readFileSync("src/app/panel/(app)/articulos/actions.ts", "utf8");
  for (const [accion, nucleo] of [["publishArticle", "publicarCore"], ["scheduleArticle", "programarCore"], ["unpublishArticle", "archivarCore"]] as const) {
    const cuerpo = codigo.match(new RegExp(`export async function ${accion}\\([^)]*\\)[^{]*\\{([\\s\\S]*?)\\n\\}`))?.[1] ?? "";
    // Publicar admite además a quien trabaja una nota «En revisión» que cumple los requisitos (`quienPublica`); programar y despublicar, solo editores.
    assert.match(cuerpo, accion === "publishArticle" ? /await quienPublica\(articleId\)/ : /await requirePublicador\(\)/, `${accion} debe exigir el permiso y el rol de publicación`);
    assert.ok(cuerpo.includes(nucleo), `${accion} debe delegar en ${nucleo}`);
  }
  // Borrar: cualquiera con acceso a artículos y cualquier nota, salvo el rol de diseño (`puedeBorrarNota`).
  const borrar = codigo.match(/export async function deleteArticle\([^)]*\)[^{]*\{([\s\S]*?)\n\}/)?.[1] ?? "";
  assert.match(borrar, /await requirePermiso\("articulos"\)/);
  assert.match(borrar, /puedeBorrarNota\(user, articleId\)/, "deleteArticle debe comprobar que la nota sea de quien la borra");
  for (const accion of ["setArticleFlag"]) {
    const cuerpo = codigo.match(new RegExp(`export async function ${accion}\\([^)]*\\)[^{]*\\{([\\s\\S]*?)\\n\\}`))?.[1] ?? "";
    assert.match(cuerpo, /await requirePublicador\(\)/, `${accion} debe exigir el permiso y el rol de publicación`);
  }
});

test("quienPublica: un editor con permiso publica cualquier nota; el resto, si está en borrador o revisión y cumple los requisitos", async () => {
  const { readFileSync } = await import("node:fs");
  const codigo = readFileSync("src/app/panel/(app)/articulos/actions.ts", "utf8");
  const cuerpo = codigo.match(/async function quienPublica\([^)]*\)[^{]*\{([\s\S]*?)\n\}/)?.[1] ?? "";
  assert.match(cuerpo, /canPublish\(user\.role\) && \(await tienePermiso\(user\.id, user\.role, "publicar"\)\)/);
  assert.match(cuerpo, /status !== "borrador" && n\?\.status !== "en_revision"/);
  assert.match(cuerpo, /requisitosDePublicacion/);
});

test("saveArticle: una nota publicada o programada la modifica quien puede publicar o su autora, no otra persona", async () => {
  const { readFileSync } = await import("node:fs");
  const codigo = readFileSync("src/app/panel/(app)/articulos/actions.ts", "utf8");
  const cuerpo = codigo.match(/export async function saveArticle\([^)]*\)[^{]*\{([\s\S]*?)\n\}/)?.[1] ?? "";
  assert.match(cuerpo, /if \(!puedePublicar && !\(await esAutoraDeNota\(user, id\)\)\) throw/);
  const propiedad = readFileSync("src/lib/propiedad-notas.ts", "utf8");
  const autora = propiedad.match(/export async function esAutoraDeNota\([^)]*\)[^{]*\{([\s\S]*?)\n\}/)?.[1] ?? "";
  // Solo quien la creó o la firma: las notas enviadas o asignadas no cuentan.
  assert.match(autora, /articles\.createdBy/);
  assert.match(autora, /articles\.authorId/);
  assert.doesNotMatch(autora, /notasAsignadasA/);
});

test("portada: un borrador elegido como principal no mueve a la principal de hoy; al publicarse sí; una nota vieja no se fija", async () => {
  const { articles } = schema;
  const pos = async (id: string) => (await bd.db.select({ p: articles.homePosition }).from(articles).where(eq(articles.id, id)))[0].p;
  const nota = async (slug: string, campos: Partial<typeof articles.$inferInsert>) =>
    (await bd.db.insert(articles).values({ slug, title: slug, excerpt: "e", body: "<p>x</p>", ...campos }).returning({ id: articles.id }))[0].id;
  const hoy = await nota("portada-hoy", { status: "publicado", publishedAt: new Date(Date.now() - 3600_000), homePosition: 0 });
  const segunda = await nota("portada-segunda", { status: "publicado", publishedAt: new Date(Date.now() - 7200_000), homePosition: 1 });
  const borrador = await nota("portada-borrador", { status: "borrador" });
  const vieja = await nota("portada-vieja", { status: "publicado", publishedAt: new Date(Date.now() - 10 * 86_400_000) });

  assert.equal(await ops.ubicarEnPortadaCore(borrador, 0), "guardada");
  assert.equal(await pos(borrador), 0);
  assert.equal(await pos(hoy), 0, "la principal publicada sigue arriba mientras el borrador no sale");
  assert.equal(await pos(segunda), 1);

  // Lo que hace publicarCore la primera vez: el borrador toma su lugar y corre a las demás.
  await ops.correrLugaresDePortada(borrador, 0);
  assert.equal(await pos(borrador), 0);
  assert.equal(await pos(hoy), 1);
  assert.equal(await pos(segunda), 2);

  assert.equal(await ops.ubicarEnPortadaCore(vieja, 0), "vencida");
  assert.equal(await pos(vieja), null);

  assert.equal(await ops.ubicarEnPortadaCore(hoy, 1), "igual");
  assert.equal(await ops.ubicarEnPortadaCore(segunda, 0), "aplicada", "una nota publicada reciente sí toma el lugar al momento");
  assert.equal(await pos(segunda), 0);
  assert.equal(await pos(borrador), 1);
  assert.equal(await ops.ubicarEnPortadaCore(segunda, null), "aplicada");
  assert.equal(await pos(segunda), null);
});

test("opinión: la columna no se firma sola con quien la crea y no se publica sin elegir al columnista", async () => {
  const { articles, authors, categories } = schema;
  const [cat] = await bd.db.insert(categories).values({ name: "Opinión", slug: "opinion" }).onConflictDoUpdate({ target: categories.slug, set: { name: "Opinión" } }).returning({ id: categories.id });
  const g = await ops.guardarBorradorCore(editorId, { title: "Mi columna de prueba", excerpt: "e", body: "<p>x</p>", tags: [], categoryId: cat.id });
  // Fuera de Next, `revalidatePath` falla después de escribir: se lee la fila guardada en vez de la respuesta.
  void g;
  const [fila] = await bd.db.select({ id: articles.id }).from(articles).where(eq(articles.title, "Mi columna de prueba"));
  assert.ok(fila, "el borrador se creó");
  const id = fila.id;
  const firma = async () => (await bd.db.select({ a: articles.authorId, c: articles.createdBy }).from(articles).where(eq(articles.id, id)))[0];
  assert.deepEqual(await firma(), { a: null, c: editorId }, "created_by no se usa como firma");
  assert.ok((await ops.requisitosDePublicacion(id)).motivos.includes("Elige quién firma la columna"));
  await assert.rejects(() => ops.publicarCore(id), /Elige quién firma la columna/);

  const [columnista] = await bd.db.insert(authors).values({ name: "Columnista invitado", slug: "columnista-invitado" }).returning({ id: authors.id });
  await ops.guardarBorradorCore(editorId, { id, title: "Mi columna de prueba", excerpt: "e", body: "<p>x</p>", tags: [], categoryId: cat.id, authorId: columnista.id });
  await ops.guardarBorradorCore(editorId, { id, title: "Mi columna de prueba", excerpt: "e", body: "<p>y</p>", tags: [], categoryId: cat.id });
  assert.equal((await firma()).a, columnista.id, "la firma elegida se conserva");
  assert.ok(!(await ops.requisitosDePublicacion(id)).motivos.includes("Elige quién firma la columna"));
});

test("revalidarNotas refresca la dirección con la que se publica cada nota: /columna/ en opinión, la del sitio anterior en una migrada", () => {
  const rutas = ops.rutasDeNotas([
    { slug: "la-columna-del-lunes", legacyPath: null, categorySlug: "opinion", authorSlug: "jose-felix-lafaurie" },
    { slug: "subasta-en-monteria", legacyPath: "/regiones/subasta-en-monteria", categorySlug: "regiones", authorSlug: null },
    { slug: "precio-del-novillo", legacyPath: null, categorySlug: "nacional", authorSlug: "redaccion" },
  ]);
  // Columna: /columna/<slug>, además de /articulo/<slug>, su sección y su columnista.
  assert.ok(rutas.has("/columna/la-columna-del-lunes"));
  assert.ok(rutas.has("/articulo/la-columna-del-lunes"));
  assert.ok(rutas.has("/categoria/opinion"));
  assert.ok(rutas.has("/autor/jose-felix-lafaurie"));
  // Migrada: su dirección del sitio anterior.
  assert.ok(rutas.has("/regiones/subasta-en-monteria"));
  assert.ok(rutas.has("/articulo/subasta-en-monteria"));
  assert.ok(!rutas.has("/columna/subasta-en-monteria"));
  // Normal: /articulo/<slug>, nunca /columna/.
  assert.ok(rutas.has("/articulo/precio-del-novillo"));
  assert.ok(!rutas.has("/columna/precio-del-novillo"));
  assert.ok(rutas.has("/categoria/nacional"));
  assert.ok(rutas.has("/autor/redaccion"));
});
