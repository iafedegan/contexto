import test, { before, mock } from "node:test";
import assert from "node:assert/strict";
import { prepararBd } from "@/test-utils/bd-memoria";

let search: typeof import("@/lib/search");
let bd: typeof import("@/db");
let schema: typeof import("@/db/schema");

before(async () => {
  await prepararBd();
  search = await import("@/lib/search");
  bd = await import("@/db");
  schema = await import("@/db/schema");
});

// Responde a la API de embeddings con un vector fijo y guarda lo que se le pidió.
function simularEmbeddings() {
  const pedidos: string[] = [];
  const vec = Array.from({ length: schema.EMBEDDING_DIMENSIONS }, (_, i) => (i === 0 ? 1 : 0));
  process.env.EMBEDDING_PROVIDER = "openai";
  process.env.OPENAI_API_KEY = "clave-de-prueba";
  const m = mock.method(globalThis, "fetch", async (_url: unknown, init?: RequestInit) => {
    pedidos.push(String((JSON.parse(String(init?.body)) as { input: string }).input));
    return new Response(JSON.stringify({ data: [{ embedding: vec }] }), { status: 200, headers: { "content-type": "application/json" } });
  });
  return { pedidos, restaurar: () => { m.mock.restore(); delete process.env.OPENAI_API_KEY; delete process.env.EMBEDDING_PROVIDER; } };
}

test("el embedding se calcula sobre la pregunta original y no sobre la lista de palabras de la consulta de texto", async () => {
  const { pedidos, restaurar } = simularEmbeddings();
  try {
    // Solo se pide el embedding si hay alguna nota con vector (sin ninguna, la llamada al proveedor se ahorra).
    await bd.db.insert(schema.articles).values({
      slug: "con-embedding", title: "Con embedding", excerpt: "x", body: "<p>x</p>", status: "publicado", publishedAt: new Date(),
      embedding: Array.from({ length: schema.EMBEDDING_DIMENSIONS }, (_, i) => (i === 0 ? 1 : 0)),
    });
    const pregunta = "¿Cómo van los precios del novillo en Medellín?";
    await search.hybridSearch(pregunta);
    assert.equal(pedidos.length, 1);
    assert.equal(pedidos[0], pregunta);
    assert.ok(!/ or /.test(pedidos[0]), "no debe ser la lista «palabra or palabra»");
  } finally {
    restaurar();
  }
});

test("las notas relacionadas y las búsquedas sin ningún embedding no llaman al proveedor de embeddings", async () => {
  const { pedidos, restaurar } = simularEmbeddings();
  try {
    await search.hybridSearch("novillo", 5, { semantico: false });
    await search.relatedContent("Precios del novillo", "00000000-0000-0000-0000-000000000000", 3);
    assert.equal(pedidos.length, 0);
  } finally {
    restaurar();
  }
});

test("con más de 50 coincidencias devuelve las mejores, en orden de relevancia", async () => {
  // 60 notas publicadas: la n repite la palabra n veces, así que cuanto más alta es n, más relevante es.
  await bd.db.insert(schema.articles).values(
    Array.from({ length: 60 }, (_, i) => ({
      slug: `novillo-${i + 1}`,
      title: `Nota ${i + 1}`,
      excerpt: "Mercado ganadero",
      body: `<p>${"novillo ".repeat(i + 1)}</p>`,
      status: "publicado" as const,
      publishedAt: new Date(),
    })),
  );
  const hits = await search.hybridSearch("novillo", 20);
  assert.equal(hits.length, 20);
  for (let i = 1; i < hits.length; i++) assert.ok(hits[i - 1].score >= hits[i].score, "puntuaciones no crecientes");
  // La nota con más repeticiones está entre las primeras: antes el recorte a 50 podía dejarla fuera.
  assert.ok(hits.slice(0, 5).some((h) => h.url === "/articulo/novillo-60"), "la más relevante debe estar arriba");
});

test("los términos extra de la IA permiten encontrar una nota que usa otras palabras que la pregunta", async () => {
  await bd.db.insert(schema.articles).values({
    slug: "ganado-gordo-sube", title: "El ganado gordo sube de precio por kilo en las subastas", excerpt: "Precio por kilo en pie del ganado de ceba.",
    body: "<p>El ganado gordo cerró la semana al alza en las subastas ganaderas.</p>", status: "publicado", publishedAt: new Date(),
  });
  // Sin términos extra, «novillo» no aparece en la nota: la búsqueda por palabras no la encuentra.
  const sin = await search.hybridSearch("cómo va el novillo", 8, { semantico: false });
  assert.ok(!sin.some((h) => h.url.includes("ganado-gordo-sube")));
  // Con los términos que propondría la IA (sinónimos del sector), sí.
  const con = await search.hybridSearch("cómo va el novillo", 8, { semantico: false, terminosExtra: ["ganado gordo", "precio por kilo", "subasta ganadera"] });
  assert.ok(con.some((h) => h.url.includes("ganado-gordo-sube")));
});

test("toOrQuery junta pregunta y términos extra sin repetir ni dejar palabras vacías", () => {
  assert.equal(search.toOrQuery("¿Cómo va el novillo? ganado gordo, novillo"), "novillo or ganado or gordo");
});

test("buscarRecientes: primero las que tratan del tema, aunque otra más nueva lo mencione en el texto", async () => {
  const categoria = (await bd.db.select().from(schema.categories).limit(1))[0];
  const nota = (slug: string, title: string, body: string, dias: number) => ({ slug, title, excerpt: "Resumen", body, status: "publicado" as const, categoryId: categoria?.id, publishedAt: new Date(Date.now() - dias * 86_400_000) });
  await bd.db.insert(schema.articles).values([
    nota("mencion-brucelosis", "Otra cosa distinta", "De paso se menciona la brucelosis aquí.", 1),
    nota("tema-brucelosis", "Brucelosis en el hato", "Texto de la nota.", 20),
  ]);
  const r = await search.buscarRecientes("brucelosis", 6);
  assert.deepEqual(r.map((n) => [n.title, n.score]), [["Brucelosis en el hato", 1], ["Otra cosa distinta", 0]]);
  const recientes = await search.buscarRecientes("brucelosis", 6, new Date(Date.now() - 5 * 86_400_000));
  assert.deepEqual(recientes.map((n) => n.title), ["Otra cosa distinta"]);
});

test("consulta Y: cada palabra debe estar, con su variante con tilde, y sin palabras vacías", async () => {
  const { toAndQuery } = await import("./search");
  assert.equal(toAndQuery("vacunacion"), "(vacunacion | vacunación)");
  assert.equal(toAndQuery("novillo gordo en Medellín"), "novillo & gordo & medellín");
  assert.equal(toAndQuery("¿qué?"), "");
  // Sin tilde también se encuentra «Belén» y «Medellín».
  assert.equal(toAndQuery("belen"), "(belen | belén)");
  assert.equal(toAndQuery("feria Medellin"), "(feria | fería) & (medellin | medellín)");
});

test("buscar por «recientes»: primero las que traen la palabra en el titular, y entre ellas la más nueva", async () => {
  const hoy = Date.now();
  await bd.db.insert(schema.articles).values([
    { slug: "leptospirosis-vieja", title: "Leptospirosis: guía completa", excerpt: "R", body: "<p>leptospirosis leptospirosis leptospirosis</p>", status: "publicado", publishedAt: new Date(hoy - 900 * 86_400_000) },
    { slug: "leptospirosis-nueva", title: "Nuevo ciclo contra la leptospirosis", excerpt: "R", body: "<p>Ciclo.</p>", status: "publicado", publishedAt: new Date(hoy - 2 * 86_400_000) },
    { slug: "leptospirosis-mencion", title: "Precios del ganado", excerpt: "R", body: "<p>Habla de leptospirosis de paso.</p>", status: "publicado", publishedAt: new Date(hoy - 86_400_000) },
  ]);
  const r = await search.hybridSearch("leptospirosis", 10, { semantico: false, orden: "recientes" });
  assert.deepEqual(r.map((h) => h.url.split("/").pop()), ["leptospirosis-nueva", "leptospirosis-vieja", "leptospirosis-mencion"]);
});

test("relacionadas: por el vector guardado de la nota, sin ella misma, sin copias y sin notas que no están publicadas", async () => {
  const vec = (a: number, b: number) => Array.from({ length: schema.EMBEDDING_DIMENSIONS }, (_, i) => (i === 700 ? a : i === 701 ? b : 0));
  const base = { excerpt: "x", body: "<p>x</p>", status: "publicado" as const, publishedAt: new Date(Date.now() - 86_400_000) };
  const [origen] = await bd.db.insert(schema.articles).values([
    { ...base, slug: "rel-origen", title: "Origen", embedding: vec(1, 0) },
    { ...base, slug: "rel-copia", title: "Origen ", embedding: vec(1, 0) },
    { ...base, slug: "rel-lejos", title: "Tercera", embedding: vec(0.5, 0.9) },
    { ...base, slug: "rel-cerca", title: "Primera", embedding: vec(1, 0.05) },
    { ...base, slug: "rel-media", title: "Segunda", embedding: vec(1, 0.6) },
    { ...base, slug: "rel-borrador", title: "Borrador", status: "borrador" as const, embedding: vec(1, 0) },
    { ...base, slug: "rel-futura", title: "Programada", publishedAt: new Date(Date.now() + 86_400_000), embedding: vec(1, 0) },
  ]).returning({ id: schema.articles.id });
  const r = await search.relatedContent("Origen", origen.id, 3);
  assert.deepEqual(r.map((h) => h.url), ["/articulo/rel-cerca", "/articulo/rel-media", "/articulo/rel-lejos"]);
  assert.equal(typeof r[0].publishedAt, "string");
});

test("relacionadas: una nota sin vector usa las palabras del titular", async () => {
  const base = { excerpt: "x", body: "<p>x</p>", status: "publicado" as const, publishedAt: new Date() };
  const [origen] = await bd.db.insert(schema.articles).values([
    { ...base, slug: "sv-origen", title: "Garrapatas resistentes" },
    { ...base, slug: "sv-otra", title: "Garrapatas en el trópico" },
  ]).returning({ id: schema.articles.id });
  const r = await search.relatedContent("Garrapatas resistentes", origen.id, 3);
  assert.deepEqual(r.map((h) => h.url), ["/articulo/sv-otra"]);
});
