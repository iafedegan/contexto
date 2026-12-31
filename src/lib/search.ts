import "server-only";
import { sql } from "drizzle-orm";
import { db, rowsOf } from "@/db";
import { esDeOpinion } from "@/lib/ruta-nota";
import { cachear, TTL_LARGO } from "@/lib/data-cache";
import { embed, toVectorLiteral } from "./embeddings";

/**
 * Búsqueda híbrida sobre un índice UNIFICADO: `articles` (propios, publicados) +
 * `archive_index` (espejo de solo lectura del archivo histórico).
 *
 * El usuario final no distingue el origen. Combina:
 *  - similitud vectorial (pgvector, coseno) cuando hay embedding de la consulta
 *  - full-text en español (to_tsvector) como respaldo y refuerzo
 *
 * Reciprocal Rank Fusion (RRF) simple para mezclar ambos rankings.
 */

export type SearchHit = {
  kind: "articulo" | "archivo";
  id: string;
  title: string;
  summary: string;
  url: string;
  publishedAt: string | null;
  /** Miniatura del resultado (B-02). El archivo histórico no la expone. */
  image: string | null;
  /** Sección, para el filtro y el contexto del resultado. */
  categorySlug: string | null;
  categoryName: string | null;
  score: number;
};

// Dirección final de la nota: una columna nueva vive en `/columna/<slug>`; enlazarla por `/articulo/<slug>` obligaba a una redirección.
const urlDeFila = (r: Record<string, unknown>): string => {
  const url = String(r.url);
  return url.startsWith("/articulo/") && esDeOpinion(r.category_slug as string | null) ? url.replace("/articulo/", "/columna/") : url;
};

let embeddingsMemo: { hay: boolean; hasta: number } | null = null;
/** ¿Hay alguna nota con embedding? Se recuerda 10 minutos por instancia (la consulta recorre la tabla si no hay ninguna). */
async function hayEmbeddings(): Promise<boolean> {
  if (embeddingsMemo && embeddingsMemo.hasta > Date.now()) return embeddingsMemo.hay;
  try {
    const f = rowsOf(await db.execute(sql`select 1 as x from articles where embedding is not null limit 1`));
    embeddingsMemo = { hay: f.length > 0, hasta: Date.now() + 10 * 60_000 };
  } catch {
    return true; // ante la duda, se comporta como antes
  }
  return embeddingsMemo.hay;
}

// Constante de la fusión por rangos recíprocos (RRF) que mezcla los dos rankings.
const K = 60; // constante RRF

// Palabras vacías frecuentes en preguntas en español (no aportan a la búsqueda).
const STOPWORDS = new Set(
  "el la los las un una unos unas de del a al y o u en con por para que como cual cuales donde cuando cuanto cuanta cuantos cuantas se su sus mi mis tu tus lo le les es son está están va van hay muy más menos sobre entre desde hasta este esta estos estas ese esa esos esas".split(
    " ",
  ),
);

/**
 * Convierte una pregunta en lenguaje natural en una consulta OR para
 * `websearch_to_tsquery` (que entiende la palabra clave `or`). Así "¿cómo van
 * los precios del novillo en Medellín?" recupera artículos que contengan
 * cualquiera de los términos significativos.
 */
export function toOrQuery(input: string): string {
  const sinTilde = (t: string) => t.normalize("NFD").replace(/\p{Diacritic}/gu, "");
  const palabras = input
    .toLowerCase()
    .replace(/[^a-z0-9ñáéíóúü\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOPWORDS.has(sinTilde(w)));
  // El diccionario en español solo reduce bien a su raíz las palabras CON tilde («vacunación» → «vacun»; «vacunacion» se queda entera y no
  // encuentra nada): quien escribe sin tildes (o con un error) recibe también la forma con tilde de las terminaciones habituales.
  const salida = new Set<string>();
  for (const w of palabras) {
    salida.add(w);
    if (/[a-z]ion$/.test(w)) salida.add(w.replace(/ion$/, "ión"));
    if (/[a-z](ia|io)$/.test(w)) salida.add(w.replace(/(ia|io)$/, (m) => (m === "ia" ? "ía" : "ío")));
    // Las palabras agudas que acaban en «n» llevan tilde («Belén», «Medellín», «también», «Japón»): «belen» o «medellin» no encontraban nada.
    if (/[a-z][aeiou]n$/.test(w) && !/ion$/.test(w)) salida.add(w.replace(/([aeiou])n$/, (_, v: string) => `${{ a: "á", e: "é", i: "í", o: "ó", u: "ú" }[v]}n`));
  }
  return [...salida].join(" or ");
}

/**
 * La misma pregunta como consulta Y para `to_tsquery`: cada palabra significativa debe estar (con su variante con tilde, si la tiene). Sirve para
 * saber qué notas traen TODAS las palabras (y si las traen en el titular), que es lo que el lector espera ver primero. Solo letras y números.
 */
export function toAndQuery(input: string): string {
  const sinTilde = (w: string) => w.normalize("NFD").replace(/\p{Diacritic}/gu, "");
  const grupos: string[][] = [];
  for (const w of toOrQuery(input).split(" or ").filter(Boolean)) {
    if (!/^[a-z0-9ñáéíóúü]+$/.test(w)) continue;
    const g = grupos.find((x) => sinTilde(x[0]) === sinTilde(w));
    if (g) g.push(w);
    else grupos.push([w]);
  }
  return grupos.map((g) => (g.length > 1 ? `(${g.join(" | ")})` : g[0])).join(" & ");
}

/** Cómo se ordenan los resultados: lo más reciente entre lo que coincide de verdad, o solo por relevancia. */
export type OrdenBusqueda = "recientes" | "relevancia";

// Búsqueda híbrida: mezcla similitud vectorial y texto completo en español sobre las notas propias y el archivo histórico, en una sola consulta SQL.
export async function hybridSearch(
  query: string,
  limit = 20,
  opciones: { semantico?: boolean; terminosExtra?: string[]; orden?: OrdenBusqueda; seccion?: string; desde?: string; hasta?: string } = {},
): Promise<SearchHit[]> {
  // `terminosExtra`: sinónimos y términos del sector que una IA barata propone para la pregunta (ver `expandirConsulta`): se suman a las palabras de la
  // pregunta SOLO en la parte de texto completo, así una nota que dice «ganado gordo» aparece aunque el lector escribiera «novillo».
  const q = toOrQuery([query, ...(opciones.terminosExtra ?? [])].join(" "));
  if (!q) return [];
  // Consulta Y con las palabras del LECTOR (no las sugeridas por la IA): define qué notas coinciden de verdad.
  const qAnd = toAndQuery(query) || null;
  const orden: OrdenBusqueda = opciones.orden ?? "relevancia";
  const fecha = (v?: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
  const desde = fecha(opciones.desde);
  const hasta = fecha(opciones.hasta);
  const seccion = opciones.seccion && /^[a-z0-9-]{1,80}$/.test(opciones.seccion) ? opciones.seccion : null;
  // Sección y fechas se filtran en la base (antes se recortaba solo entre los 60 primeros resultados y casi siempre quedaba vacío).
  const filtroNota = sql`(${seccion}::text IS NULL OR c.slug = ${seccion} OR c.parent_id = (SELECT id FROM categories WHERE slug = ${seccion}))
    AND (${desde}::date IS NULL OR a.published_at >= (${desde}::date)::timestamp AT TIME ZONE 'America/Bogota')
    AND (${hasta}::date IS NULL OR a.published_at < ((${hasta}::date + 1))::timestamp AT TIME ZONE 'America/Bogota')`;
  const sinFiltros = sql`${seccion}::text IS NULL AND ${desde}::date IS NULL AND ${hasta}::date IS NULL`;

  // El embedding se calcula sobre la pregunta ORIGINAL, no sobre `q`: la lista «palabra or palabra» sin acentos ni palabras
  // vacías sirve para el texto completo, pero le quita al modelo justo lo que entiende (el orden, los matices, las
  // palabras que unen) y empeoraba la parte semántica (H-16).
  // Sin notas con embedding (o si quien llama solo quiere texto, como las «notas relacionadas») no se paga la llamada al proveedor de embeddings:
  // con el archivo migrado aún sin vectores, cada página nueva esperaba ~medio segundo a una API cuyo resultado no se usaba.
  const queryVec = opciones.semantico === false || !(await hayEmbeddings()) ? null : await embed(query);
  const vecLiteral = queryVec ? toVectorLiteral(queryVec) : null;

  // Un solo round-trip: CTEs para cada señal y fusión RRF en SQL.
  const rows = rowsOf(await db.execute(sql`
    WITH params AS (
      SELECT
        ${q} AS q,
        ${vecLiteral}::text AS vec,
        websearch_to_tsquery('spanish', ${q}) AS qry,
        CASE WHEN ${qAnd}::text IS NULL THEN NULL ELSE to_tsquery('spanish', ${qAnd}::text) END AS qand
    ),
    -- Candidatos del texto completo: se leen del índice sobre \`search_vec\` (ya calculado) y, si una consulta muy general coincide con
    -- decenas de miles de notas, se ordenan solo las 5.000 más recientes. Sin este tope, puntuar todas tardaba segundos con el archivo completo.
    candidatas AS (
      SELECT a.id
      FROM articles a
      LEFT JOIN categories c ON c.id = a.category_id
      CROSS JOIN params p
      WHERE a.status = 'publicado' AND a.search_vec @@ p.qry AND ${filtroNota}
      ORDER BY a.published_at DESC NULLS LAST
      LIMIT 5000
    ),
    lexical AS (
      SELECT 'articulo'::text AS kind, a.id::text AS id, a.title,
             a.excerpt AS summary, coalesce(a.legacy_path, '/articulo/' || a.slug) AS url,
             a.published_at, a.cover_image_url AS image,
             c.slug AS category_slug, c.name AS category_name,
             ts_rank(a.search_vec, p.qry) AS rank,
             -- Precisión: 2 = todas las palabras en el titular; 1 = todas en la nota; 0 = solo algunas.
             CASE WHEN p.qand IS NULL THEN 0
                  WHEN to_tsvector('spanish', a.title) @@ p.qand THEN 2
                  WHEN a.search_vec @@ p.qand THEN 1 ELSE 0 END AS nivel
      FROM candidatas
      JOIN articles a ON a.id = candidatas.id
      LEFT JOIN categories c ON c.id = a.category_id
      CROSS JOIN params p
      UNION ALL
      SELECT 'archivo'::text, ar.external_id, ar.title, ar.summary,
             ar.canonical_url, ar.published_at, NULL::text, NULL::text, NULL::text,
             ts_rank(
               to_tsvector('spanish', ar.title || ' ' || ar.summary),
               websearch_to_tsquery('spanish', (SELECT q FROM params))
             ) AS rank,
             0 AS nivel
      FROM archive_index ar
      WHERE ${sinFiltros} AND to_tsvector('spanish', ar.title || ' ' || ar.summary)
            @@ websearch_to_tsquery('spanish', (SELECT q FROM params))
    ),
    lexical_ranked AS (
      -- ORDER BY rn antes del LIMIT: sin él, Postgres no garantiza que las 50 filas sean las mejores.
      SELECT *, row_number() OVER (ORDER BY CASE WHEN ${orden} = 'recientes' THEN nivel ELSE 0 END DESC, rank DESC, id) AS rn FROM lexical ORDER BY rn LIMIT 200
    ),
    -- Cada rama ordena y corta por su cuenta: así usa el índice HNSW. Ordenar la unión recorría los 51.000 vectores en cada pregunta.
    semantic AS (
      (SELECT 'articulo'::text AS kind, a.id::text AS id, a.title,
             a.excerpt AS summary, coalesce(a.legacy_path, '/articulo/' || a.slug) AS url, a.published_at,
             a.cover_image_url AS image, c.slug AS category_slug, c.name AS category_name,
             a.embedding <=> (SELECT vec FROM params)::vector AS dist
      FROM articles a
      LEFT JOIN categories c ON c.id = a.category_id
      WHERE a.status = 'publicado' AND a.embedding IS NOT NULL
        AND (SELECT vec FROM params) IS NOT NULL AND ${filtroNota}
      ORDER BY a.embedding <=> (SELECT vec FROM params)::vector
      LIMIT 50)
      UNION ALL
      (SELECT 'archivo'::text, ar.external_id, ar.title, ar.summary,
             ar.canonical_url, ar.published_at, NULL::text, NULL::text, NULL::text,
             ar.embedding <=> (SELECT vec FROM params)::vector AS dist
      FROM archive_index ar
      WHERE ar.embedding IS NOT NULL AND (SELECT vec FROM params) IS NOT NULL AND ${sinFiltros}
      ORDER BY ar.embedding <=> (SELECT vec FROM params)::vector
      LIMIT 50)
    ),
    semantic_ranked AS (
      SELECT *, row_number() OVER (ORDER BY dist ASC, id) AS rn FROM semantic ORDER BY rn LIMIT 50
    ),
    fused AS (
      SELECT kind, id, title, summary, url, published_at, image, category_slug, category_name,
             SUM(w) AS score, MAX(nivel) AS nivel
      FROM (
        SELECT kind, id, title, summary, url, published_at, image, category_slug, category_name,
               1.0 / (${K} + rn) AS w, nivel FROM lexical_ranked
        UNION ALL
        SELECT kind, id, title, summary, url, published_at, image, category_slug, category_name,
               1.0 / (${K} + rn) AS w, 0 AS nivel FROM semantic_ranked
      ) s
      GROUP BY kind, id, title, summary, url, published_at, image, category_slug, category_name
    )
    SELECT kind, id, title, summary, url, published_at, image, category_slug, category_name, score
    FROM fused
    -- Las notas recientes pesan más: a igual coincidencia, la de hace un mes gana a la de hace diez años (hasta +80 %, decayendo con los años).
    ORDER BY
      -- «Recientes»: primero las que traen todas las palabras en el titular, luego las que las traen en el texto y luego el resto; dentro de
      -- cada grupo, la más nueva arriba. «Relevancia» (el asistente y las relacionadas): la fusión de siempre, con su empuje a lo reciente.
      CASE WHEN ${orden} = 'recientes' THEN nivel ELSE 0 END DESC,
      CASE WHEN ${orden} = 'recientes' THEN published_at END DESC NULLS LAST,
      score * (1 + 0.8 / (1 + coalesce(extract(epoch FROM now() - published_at), 0) / 31557600.0)) DESC
    LIMIT ${limit * 2}
  `));

  // Una nota repetida (mismo titular, publicada dos veces en el sitio anterior) sale una sola vez: la primera según el orden.
  const vistos = new Set<string>();
  const unicas = (rows as unknown as Array<Record<string, unknown>>).filter((r) => {
    const clave = String(r.title).toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "").replace(/\s+/g, " ").trim();
    if (vistos.has(clave)) return false;
    vistos.add(clave);
    return true;
  }).slice(0, limit);
  return unicas.map((r) => ({
    kind: r.kind as "articulo" | "archivo",
    id: String(r.id),
    title: String(r.title),
    summary: String(r.summary ?? ""),
    url: urlDeFila(r),
    publishedAt: r.published_at ? new Date(r.published_at as string).toISOString() : null,
    image: (r.image as string | null) ?? null,
    categorySlug: (r.category_slug as string | null) ?? null,
    categoryName: (r.category_name as string | null) ?? null,
    score: Number(r.score),
  }));
}

/** Contenido relacionado para la página de artículo (mismo índice unificado). */
export const TAG_RELACIONADAS = "relacionadas";

/**
 * Notas relacionadas de una nota, guardadas 30 días en la caché de datos. Antes se calculaban en cada página de nota que se generaba: con
 * 51 mil notas (y los robots recorriéndolas) era el 80 % del tiempo de la base (2,4 s por consulta). Su etiqueta es propia, así que
 * publicar una nota no borra las relacionadas de todas las demás. El TTL es el mismo de la página de la nota: uno más corto le bajaría el
 * `revalidate` a la nota y la haría regenerarse sola (ver data-cache.ts). Las relacionadas de una nota se renuevan cuando se edita esa nota.
 */
const relacionadasEnCache = cachear(
  "relacionadas",
  (seedText: string, excludeArticleId: string, limit: number, fallbackCategorySlug: string | null) =>
    calcularRelacionadas(seedText, excludeArticleId, limit, fallbackCategorySlug),
  { tags: [TAG_RELACIONADAS], segundos: TTL_LARGO },
);
export async function relatedContent(seedText: string, excludeArticleId: string, limit = 5, fallbackCategorySlug?: string | null): Promise<SearchHit[]> {
  let hits: SearchHit[];
  try {
    hits = await relacionadasEnCache(seedText, excludeArticleId, limit, fallbackCategorySlug ?? null);
  } catch (e) {
    // Fuera de Next (scripts y pruebas) no hay caché de datos: se calculan directo.
    if (!String(e).includes("incrementalCache missing")) throw e;
    hits = await calcularRelacionadas(seedText, excludeArticleId, limit, fallbackCategorySlug);
  }
  // La caché revive las fechas ISO como `Date`; aquí `publishedAt` es texto.
  return hits.map((h) => ({ ...h, publishedAt: (h.publishedAt as unknown) instanceof Date ? (h.publishedAt as unknown as Date).toISOString() : h.publishedAt }));
}

// Cuántas vecinas se miran (el índice HNSW devuelve hasta 40 por defecto) y cuánto acerca a una nota ser reciente (en distancia coseno).
const VECINAS = 40;
const EMPUJE_RECIENTE = 0.06;

/**
 * Las notas más parecidas por el vector que la nota YA tiene guardado: con el índice HNSW son ~10-40 ms. La búsqueda de texto con el titular
 * (que reúne y puntúa hasta 5.000 candidatas) tardaba ~200 ms y sumaba la mayor parte del tiempo de la base cuando los robots recorren el archivo.
 * `[]` si la nota no tiene vector todavía: quien llama usa entonces el texto.
 */
async function vecinasPorVector(articleId: string, limit: number): Promise<SearchHit[]> {
  const rows = rowsOf(await db.execute(sql`
    WITH base AS MATERIALIZED (SELECT embedding, title FROM articles WHERE id = ${articleId}::uuid AND embedding IS NOT NULL),
    cerca AS MATERIALIZED (
      SELECT a.id, a.embedding <=> (SELECT embedding FROM base) AS dist
      FROM articles a
      WHERE (SELECT count(*) FROM base) = 1 AND a.status = 'publicado' AND a.published_at <= now() AND a.embedding IS NOT NULL
      ORDER BY a.embedding <=> (SELECT embedding FROM base)
      LIMIT ${VECINAS}
    )
    SELECT a.id::text AS id, a.title, a.excerpt AS summary, coalesce(a.legacy_path, '/articulo/' || a.slug) AS url,
           a.published_at, a.cover_image_url AS image, c.slug AS category_slug, c.name AS category_name, 1 - cerca.dist AS cercania
    FROM cerca
    JOIN articles a ON a.id = cerca.id
    LEFT JOIN categories c ON c.id = a.category_id
    WHERE a.id <> ${articleId}::uuid AND lower(trim(a.title)) <> (SELECT lower(trim(title)) FROM base)
    ORDER BY cerca.dist - ${EMPUJE_RECIENTE}::float8 / (1 + greatest(extract(epoch FROM now() - a.published_at), 0) / 31557600.0), a.id
  `));
  const vistos = new Set<string>();
  return aResultados(rows, (r) => Number(r.cercania))
    .filter((h) => {
      const clave = h.title.toLowerCase().trim();
      if (vistos.has(clave)) return false;
      vistos.add(clave);
      return true;
    })
    .slice(0, limit);
}

async function calcularRelacionadas(
  seedText: string,
  excludeArticleId: string,
  limit = 5,
  fallbackCategorySlug?: string | null,
): Promise<SearchHit[]> {
  const vecinas = await vecinasPorVector(excludeArticleId, limit);
  if (vecinas.length >= Math.min(3, limit)) return vecinas;
  // Sin vector (nota recién creada, o sin proveedor de embeddings): por las palabras del titular, como antes.
  const hits = await hybridSearch(seedText, limit + 3, { semantico: false });
  let out = hits.filter((h) => !(h.kind === "articulo" && h.id === excludeArticleId)).slice(0, limit);

  // Respaldo por categoría cuando la búsqueda no arroja suficientes resultados.
  if (out.length < 3 && fallbackCategorySlug) {
    const rows = rowsOf(await db.execute(sql`
      SELECT a.id::text AS id, a.title, a.excerpt AS summary,
             coalesce(a.legacy_path, '/articulo/' || a.slug) AS url, a.published_at,
             a.cover_image_url AS image, c.slug AS category_slug, c.name AS category_name
      FROM articles a
      JOIN categories c ON c.id = a.category_id
      WHERE c.slug = ${fallbackCategorySlug}
        AND a.status = 'publicado'
        AND a.id <> ${excludeArticleId}::uuid
      ORDER BY a.published_at DESC
      LIMIT ${limit}
    `));
    const extra: SearchHit[] = (rows as unknown as Array<Record<string, unknown>>).map((r) => ({
      kind: "articulo" as const,
      id: String(r.id),
      title: String(r.title),
      summary: String(r.summary ?? ""),
      url: urlDeFila(r),
      publishedAt: r.published_at ? new Date(r.published_at as string).toISOString() : null,
      image: (r.image as string | null) ?? null,
      categorySlug: (r.category_slug as string | null) ?? null,
      categoryName: (r.category_name as string | null) ?? null,
      score: 0,
    }));
    const seen = new Set(out.map((h) => h.url));
    out = [...out, ...extra.filter((h) => !seen.has(h.url))].slice(0, limit);
  }
  return out;
}

/**
 * Último recurso cuando el texto completo no encuentra nada, casi siempre por un error de escritura («vaxunacion» por «vacunación»):
 * se comparan las palabras de la pregunta con los títulos por parecido de letras (pg_trgm). Solo se usa sin resultados: recorre los títulos.
 */
export async function buscarParecidas(query: string, limit = 8): Promise<SearchHit[]> {
  const palabras = toOrQuery(query).split(" or ").filter(Boolean).slice(0, 3);
  if (!palabras.length) return [];
  const rows = rowsOf(await db.execute(sql`
    SELECT a.id::text AS id, a.title, a.excerpt AS summary, coalesce(a.legacy_path, '/articulo/' || a.slug) AS url,
           a.published_at, a.cover_image_url AS image, c.slug AS category_slug, c.name AS category_name,
           max(word_similarity(w, translate(lower(a.title), 'áéíóúü', 'aeiouu'))) AS score
    FROM articles a
    LEFT JOIN categories c ON c.id = a.category_id
    CROSS JOIN unnest(${palabras}::text[]) AS w
    WHERE a.status = 'publicado' AND word_similarity(w, translate(lower(a.title), 'áéíóúü', 'aeiouu')) >= 0.5
    GROUP BY a.id, a.title, a.excerpt, a.legacy_path, a.slug, a.published_at, a.cover_image_url, c.slug, c.name
    ORDER BY score DESC, a.published_at DESC NULLS LAST
    LIMIT ${limit}
  `));
  return (rows as unknown as Array<Record<string, unknown>>).map((r) => ({
    kind: "articulo" as const,
    id: String(r.id),
    title: String(r.title),
    summary: String(r.summary ?? ""),
    url: urlDeFila(r),
    publishedAt: r.published_at ? new Date(r.published_at as string).toISOString() : null,
    image: (r.image as string | null) ?? null,
    categorySlug: (r.category_slug as string | null) ?? null,
    categoryName: (r.category_name as string | null) ?? null,
    score: Number(r.score),
  }));
}

/**
 * Búsqueda por palabra clave: las notas publicadas que contienen TODAS las palabras de la consulta (con su forma con tilde, ver `toOrQuery`).
 * Primero las que las tienen en el título o el resumen (`score` 1: tratan del tema) y después las que solo las mencionan en el texto (`score` 0);
 * dentro de cada grupo, de lo más nuevo a lo más viejo. Es determinista y no depende de ninguna IA. Con más de 5 palabras (una pregunta larga, no
 * una palabra clave) o si ninguna nota las tiene todas, devuelve `[]` y manda el buscador por relevancia. `desde` limita a las publicadas desde esa fecha.
 */
export async function buscarRecientes(query: string, limit = 6, desde?: Date): Promise<SearchHit[]> {
  const grupos = toOrQuery(query).split(" or ");
  // Cada palabra con su variante con tilde forma un grupo «a or b»; los grupos se unen con AND.
  const palabras = [...new Set(query.toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "").replace(/[^a-z0-9ñ\s]/g, " ").split(/\s+/).filter((w) => w.length >= 3))].filter((w) => grupos.some((g) => g.normalize("NFD").replace(/\p{Diacritic}/gu, "") === w));
  if (!palabras.length || palabras.length > 5) return [];
  // Solo letras y números (sin operadores): se arma con la sintaxis de `to_tsquery`, donde «&» une las palabras y «|» sus variantes.
  // `query` conserva las tildes del lector: cada grupo se arma desde ella para no perder la forma que el diccionario sí reduce a su raíz.
  const conTilde = query.toLowerCase().replace(/[^a-z0-9ñáéíóúü\s]/g, " ").split(/\s+/).filter(Boolean);
  const original = (w: string) => conTilde.find((t) => t.normalize("NFD").replace(/\p{Diacritic}/gu, "") === w) ?? w;
  const consulta = palabras.map((w) => `(${toOrQuery(original(w)).split(" or ").join(" | ")})`).join(" & ");
  const rows = rowsOf(await db.execute(sql`
    WITH candidatas AS (
      -- Las 3.000 más nuevas bastan: una palabra muy general coincide con decenas de miles de notas y mirar el título de todas tardaría segundos.
      SELECT a.id
      FROM articles a
      WHERE a.status = 'publicado' AND a.search_vec @@ to_tsquery('spanish', ${consulta})
        ${desde ? sql`AND a.published_at >= ${desde.toISOString()}::timestamptz` : sql``}
      ORDER BY a.published_at DESC NULLS LAST
      LIMIT 3000
    )
    SELECT a.id::text AS id, a.title, a.excerpt AS summary, coalesce(a.legacy_path, '/articulo/' || a.slug) AS url,
           a.published_at, a.cover_image_url AS image, c.slug AS category_slug, c.name AS category_name,
           to_tsvector('spanish', a.title || ' ' || a.excerpt) @@ to_tsquery('spanish', ${consulta}) AS del_tema
    FROM candidatas
    JOIN articles a ON a.id = candidatas.id
    LEFT JOIN categories c ON c.id = a.category_id
    ORDER BY del_tema DESC, a.published_at DESC NULLS LAST
    LIMIT ${limit}
  `));
  return aResultados(rows, (r) => (r.del_tema ? 1 : 0));
}

/** Las últimas notas publicadas, para «últimas noticias», donde no hay tema que buscar. */
export async function ultimasNotas(limit = 6, desde?: Date): Promise<SearchHit[]> {
  const rows = rowsOf(await db.execute(sql`
    SELECT a.id::text AS id, a.title, a.excerpt AS summary, coalesce(a.legacy_path, '/articulo/' || a.slug) AS url,
           a.published_at, a.cover_image_url AS image, c.slug AS category_slug, c.name AS category_name
    FROM articles a
    LEFT JOIN categories c ON c.id = a.category_id
    WHERE a.status = 'publicado' ${desde ? sql`AND a.published_at >= ${desde.toISOString()}::timestamptz` : sql``}
    ORDER BY a.published_at DESC NULLS LAST
    LIMIT ${limit}
  `));
  return aResultados(rows, () => 1);
}

/** Las palabras que salen en al menos 3 títulos: lo que se sabe escrito bien. Recorrer los títulos tarda cerca de un segundo y cambia poco: se guarda un día. */
export const palabrasDeTitulos = cachear(
  "asistente-palabras-titulos-v1",
  async (): Promise<Array<{ palabra: string; notas: number }>> => {
    const filas = rowsOf(await db.execute(sql`
      SELECT word AS palabra, ndoc AS notas
      FROM ts_stat($$SELECT to_tsvector('simple', title) FROM articles WHERE status = 'publicado'$$)
      WHERE ndoc >= 3 AND length(word) >= 4
    `));
    return (filas as unknown as Array<{ palabra: string; notas: number }>).map((f) => ({ palabra: String(f.palabra), notas: Number(f.notas) }));
  },
  { tags: ["asistente-palabras-titulos"], segundos: 86_400 },
);

/** En cuántas notas sale la palabra, con un tope: solo interesa si es rara o no. */
export async function notasConPalabra(palabra: string, tope = 5): Promise<number> {
  const consulta = toOrQuery(palabra).split(" or ").filter(Boolean).join(" | ");
  if (!consulta) return 0;
  const filas = rowsOf(await db.execute(sql`
    SELECT count(*) AS n FROM (SELECT 1 FROM articles WHERE status = 'publicado' AND search_vec @@ to_tsquery('spanish', ${consulta}) LIMIT ${tope}) x
  `));
  return Number((filas[0] as { n?: unknown } | undefined)?.n ?? 0);
}

function aResultados(rows: unknown, puntaje: (r: Record<string, unknown>) => number): SearchHit[] {
  return (rows as Array<Record<string, unknown>>).map((r) => ({
    kind: "articulo" as const,
    id: String(r.id),
    title: String(r.title),
    summary: String(r.summary ?? ""),
    url: urlDeFila(r),
    publishedAt: r.published_at ? new Date(r.published_at as string).toISOString() : null,
    image: (r.image as string | null) ?? null,
    categorySlug: (r.category_slug as string | null) ?? null,
    categoryName: (r.category_name as string | null) ?? null,
    score: puntaje(r),
  }));
}
