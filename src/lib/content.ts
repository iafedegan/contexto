import "server-only";
import { cache } from "react";
import { departamentoPorSlug, regionPorSlug } from "@/lib/regiones-colombia";
import { SECCIONES_COLUMNA } from "@/lib/ruta-nota";
import { and, desc, eq, gt, gte, ilike, inArray, isNull, lte, notInArray, or, sql, type SQL } from "drizzle-orm";
import { db, rowsOf } from "@/db";
import { conReintento } from "@/db/reintento";
import {
  articles,
  articleViewsDaily,
  authors,
  categories,
  siteSettings,
  type HomeLayoutConfig,
  type HomeStyle,
} from "@/db/schema";
import { DEFAULT_HOME_LAYOUT } from "@/lib/home-layout";
import { DIAS_FIJADA_PORTADA, posicionesDePortada, type PosicionPortada } from "@/lib/ubicacion-nota";
import { getPreviewDraft } from "@/lib/preview-draft";
import type { PortadaDraft } from "@/lib/portada-draft";
import { cachear, TAG_CONTENIDO, TAG_MENU, TAG_SITIO, TTL_LARGO } from "@/lib/data-cache";

/** Disposición y plantilla de la portada, configuradas en /panel/portada. */
/** Fila `home_layout` de site_settings, cacheada 30 días entre peticiones: la leen TODAS las páginas (también las notas estáticas), así que solo la invalida el panel cuando el diseño cambió de verdad. */
const leerLayoutHome = cachear(
  "home-layout-v2",
  async () => {
    const [row] = await db
      .select({ value: siteSettings.value })
      .from(siteSettings)
      .where(eq(siteSettings.key, "home_layout"))
      .limit(1);
    return (row?.value as HomeLayoutConfig | undefined) ?? null;
  },
  { tags: [TAG_SITIO], segundos: TTL_LARGO },
);

// Configuración visual de la portada: la del borrador en la vista previa o la guardada (con caché entre peticiones).
// La memoria va por borrador: el layout del panel pide el diseño antes de que la vista previa fije el suyo, y sin esto la vista previa pintaba lo publicado.
const layoutDe = cache(async (draft: PortadaDraft | null): Promise<Required<HomeLayoutConfig>> => {
  // Vista previa del editor: el diseño sin publicar (ver src/lib/preview-draft.ts). Nunca pasa por la caché.
  if (draft) return { ...DEFAULT_HOME_LAYOUT, ...draft.layout };
  return { ...DEFAULT_HOME_LAYOUT, ...((await leerLayoutHome()) ?? {}) };
});
export const getHomeLayoutConfig = () => layoutDe(getPreviewDraft());

/**
 * Consultas de lectura del portal público. Todas filtran por estado "publicado"
 * y publishedAt <= now. Las lecturas NO escriben: los "programado" los pasa a
 * "publicado" `procesarProgramadas` (src/lib/scheduled.ts), que además
 * revalida el sitio; lo ejecutan el cron y el aviso del navegador.
 */

const publishedCondition = and(
  eq(articles.status, "publicado"),
  lte(articles.publishedAt, sql`now()`),
);

// Datos de una nota para listados y tarjetas.
export type ArticleListItem = {
  slug: string;
  /** Dirección original del sitio anterior (las notas migradas se sirven ahí); null en las notas nuevas. */
  legacyPath?: string | null;
  title: string;
  excerpt: string;
  coverImageUrl: string | null;
  coverImageAlt: string | null;
  publishedAt: Date | null;
  categoryName: string | null;
  categorySlug: string | null;
  authorName: string | null;
  authorSlug: string | null;
  authorAvatarUrl: string | null;
  /** Estilo manual fijado en /panel/portada. null = todo por defecto. */
  homeStyle: HomeStyle | null;
  /** Etiqueta "En Vivo" activada por la redacción (AI-03 / FM-06). */
  isLive: boolean;
  /** Lugar fijado a mano por un editor (0 = principal, 1 = segunda); null si entra por fecha. */
  homePosition?: number | null;
};

// Columnas que se leen de la base para armar un listado de notas.
// Un publirreportaje se anuncia como tal donde las tarjetas ponen el nombre de la sección.
const nombreVisible = sql<string | null>`case when ${articles.secciones} ? 'publirreportaje' then 'Publirreportaje' else ${categories.name} end`;

const listSelection = {
  homePosition: articles.homePosition,
  slug: articles.slug,
  legacyPath: articles.legacyPath,
  title: articles.title,
  excerpt: articles.excerpt,
  coverImageUrl: articles.coverImageUrl,
  coverImageAlt: articles.coverImageAlt,
  publishedAt: articles.publishedAt,
  categoryName: nombreVisible,
  categorySlug: categories.slug,
  authorName: authors.name,
  authorSlug: authors.slug,
  authorAvatarUrl: authors.avatarUrl,
  homeStyle: articles.homeStyle,
  isLive: articles.isLive,
};

// Últimas notas publicadas, de la más reciente a la más antigua.
export async function getRecentArticles(limit = 12): Promise<ArticleListItem[]> {
  return db
    .select(listSelection)
    .from(articles)
    .leftJoin(categories, eq(articles.categoryId, categories.id))
    .leftJoin(authors, eq(articles.authorId, authors.id))
    .where(publishedCondition)
    .orderBy(desc(articles.publishedAt))
    .limit(limit);
}

/**
 * Orden de la portada: primero las notas de «Última hora» (la más reciente arriba; al llegar otra pasa a segunda y así) y después TODO lo demás por
 * orden de llegada: fecha, hora, minuto y segundo de publicación, la más nueva primero. Salvo lo que un editor fijó a mano como «Principal» o «Segunda»
 * (`homePosition` 0 y 1), que va primero, y la última hora, una nota normal nueva no desplaza a las de arriba.
 */
const ordenPortada = [
  // Lo que un editor fijó como «Principal» (0) o «Segunda» (1) en el editor de notas va primero, pero solo mientras la nota es reciente (3 días): una nota vieja
  // no se queda arriba para siempre. Lo demás, por última hora y fecha.
  sql`case when ${articles.homePosition} in (0, 1) and ${articles.publishedAt} > now() - make_interval(days => ${DIAS_FIJADA_PORTADA}) then ${articles.homePosition} end asc nulls last`,
  desc(articles.isBreaking),
  desc(articles.publishedAt),
] as const;

/** Consulta de la portada con el orden manual, cacheada entre peticiones (la invalida el panel al publicar). */
const leerPortada = cachear(
  "portada",
  (limit: number): Promise<ArticleListItem[]> =>
    db
      .select(listSelection)
      .from(articles)
      .leftJoin(categories, eq(articles.categoryId, categories.id))
      .leftJoin(authors, eq(articles.authorId, authors.id))
      .where(publishedCondition)
      .orderBy(...ordenPortada)
      .limit(limit),
  { tags: [TAG_CONTENIDO], segundos: 60 },
);

/**
 * Como getRecentArticles, pero con la última hora primero: la última hora va arriba (la más reciente primero) y el resto por fecha y hora de llegada. Solo lo usa la
 * portada; RSS, llms.txt y el cintillo siguen el orden cronológico real.
 */
export async function getHomepageArticles(limit = 13): Promise<ArticleListItem[]> {
  // Vista previa del editor: el orden y estilo de tarjetas sin publicar.
  const draft = getPreviewDraft();
  if (draft) {
    const rows = await db
      .select(listSelection)
      .from(articles)
      .leftJoin(categories, eq(articles.categoryId, categories.id))
      .leftJoin(authors, eq(articles.authorId, authors.id))
      .where(publishedCondition)
      .orderBy(desc(articles.publishedAt))
      .limit(80);
    const bySlug = new Map(rows.map((r) => [r.slug, r]));
    const ordered = draft.items.flatMap((d) => {
      const r = bySlug.get(d.slug);
      return r ? [{ ...r, homeStyle: d.homeStyle }] : [];
    });
    const seen = new Set(draft.items.map((d) => d.slug));
    return [...ordered, ...rows.filter((r) => !seen.has(r.slug))].slice(0, limit);
  }
  return sinOpinionArriba(await leerPortada(limit));
}

// Las columnas y notas de opinión no abren la portada: tienen su propio recuadro («Columna destacada») y su sección.
const SECCIONES_DE_OPINION = new Set(["opinion", "columnas", "columnistas", "editorial", "blogs", "columna"]);

/** Deja las dos primeras plazas (principal y segunda) a notas que no son de opinión; las de opinión bajan al resto de la portada, sin cambiar su orden. */
export function sinOpinionArriba<T extends { categorySlug: string | null }>(notas: T[]): T[] {
  const esOpinion = (n: T & { homePosition?: number | null }) => n.homePosition == null && !!n.categorySlug && SECCIONES_DE_OPINION.has(n.categorySlug);
  const arriba = notas.filter((n) => !esOpinion(n)).slice(0, 2);
  if (arriba.length < 2) return notas;
  return [...arriba, ...notas.filter((n) => !arriba.includes(n))];
}
// Filtros de una página de categoría: paginación, subcategoría y rango de fechas.
export type CategoryFilters = {
  limit?: number;
  offset?: number;
  /** Slug de una subcategoría (hija directa) para restringir el listado a ella. */
  subcategorySlug?: string;
  /** Fecha mínima de publicación, formato "YYYY-MM-DD" (inclusive). */
  dateFrom?: string;
  /** Fecha máxima de publicación, formato "YYYY-MM-DD" (inclusive). */
  dateTo?: string;
  /** Slug de un autor para listar solo sus notas de la sección. */
  authorSlug?: string;
  /** Región natural (ver regiones-colombia.ts): notas que mencionan sus departamentos o ciudades en el título, resumen o etiquetas. */
  regionSlug?: string;
  /** Departamento (ver regiones-colombia.ts): notas que lo mencionan o su capital. */
  departamentoSlug?: string;
  /** C-11: `recientes` (por defecto) o `leidos` (más vistas primero). */
  sort?: "recientes" | "leidos";
  /** Notas (por slug) que no salen en la lista: las que el editor quitó desde la portada de la sección. */
  excluirSlugs?: string[];
};

/** Solo nombre y descripción de la sección (metadatos): sin listado ni count(*). */
export const getCategoryMeta = cache((slug: string) => conReintento(async () => {
  const [cat] = await db
    .select({ name: categories.name, description: categories.description })
    .from(categories)
    .where(eq(categories.slug, slug))
    .limit(1);
  return cat ?? null;
}));

// Resultado de leer una categoría: su ficha, subcategorías, notas de la página y total.
type ListadoCategoria = {
  /** `parentSlug`: la sección madre (decide el formato de TV, Radio y Especiales en sus subsecciones). */
  category: { name: string; description: string | null; parentSlug?: string | null } | null;
  subcategories: { slug: string; name: string }[];
  items: ArticleListItem[];
  total: number;
  /** El total es un mínimo («más de N»): con filtro de región o departamento no se cuentan todas las coincidencias (ver TOPE_CONTEO_TEXTO). */
  totalAproximado?: boolean;
};

/**
 * Con filtro de región o departamento la coincidencia se busca en el texto de cada nota: traer las 24 de la página es rápido (se recorren
 * por fecha y se para al tener suficientes), pero CONTARLAS todas obligaba a leer las 51 mil notas en cada visita sin caché (7,5 s en
 * «Caribe»). Se cuenta como mucho hasta este tope y la página dice «más de N».
 */
const TOPE_CONTEO_TEXTO = 1200;

/**
 * Condición «la nota es de una de estas categorías o aparece en una de estas secciones». La categoría principal de cada nota es una sola,
 * pero el sitio anterior mostraba una misma nota en varias secciones (una de «Regiones» también en «Gremialidad»): esas otras secciones
 * se guardan en `articles.secciones` y las páginas de categoría y sus feeds las incluyen por aquí.
 */
export function enCategorias(ids: string[], slugs: string[]): SQL {
  if (ids.length === 0 && slugs.length === 0) return sql`false`;
  const lista = slugs.length ? sql`${articles.secciones} ?| array[${sql.join(slugs.map((s) => sql`${s}`), sql`, `)}]::text[]` : undefined;
  const porId = ids.length ? inArray(articles.categoryId, ids) : undefined;
  return (or(porId, lista) ?? sql`false`) as SQL;
}

/**
 * Total de notas de una sección con sus filtros (sin página ni orden). Contar las 51 mil notas tardaba 0,4–0,9 s y se repetía por cada
 * página y cada orden de la misma sección; ahora se cuenta una vez cada 10 minutos por combinación de filtros.
 */
const contarCategoria = cachear(
  "categoria-total",
  async (categorySlug: string, filters: Omit<CategoryFilters, "limit" | "offset" | "sort">): Promise<number> => {
    const { subcategorySlug, dateFrom, dateTo, authorSlug, regionSlug, departamentoSlug, excluirSlugs } = filters;
    const [cat] = await db.select({ id: categories.id }).from(categories).where(eq(categories.slug, categorySlug)).limit(1);
    if (!cat) return 0;
    const children = await db.select({ id: categories.id, slug: categories.slug }).from(categories).where(eq(categories.parentId, cat.id));
    let categoryIds = [cat.id, ...children.map((c) => c.id)];
    let seccionesSlugs = [categorySlug, ...children.map((c) => c.slug)];
    if (subcategorySlug) {
      const match = children.find((c) => c.slug === subcategorySlug);
      categoryIds = match ? [match.id] : [];
      seccionesSlugs = match ? [match.slug] : [];
    }
    if (!categoryIds.length) return 0;
    const where = and(...condicionesListado(categoryIds, seccionesSlugs, { dateFrom, dateTo, authorSlug, regionSlug, departamentoSlug, excluirSlugs }));
    if (regionPorSlug(regionSlug) || departamentoPorSlug(departamentoSlug)) {
      const r = await db.execute(sql`select count(*)::int as count from (select 1 from ${articles} where ${where} limit ${TOPE_CONTEO_TEXTO}) t`);
      return Number(rowsOf<{ count: number }>(r)[0]?.count ?? 0);
    }
    const [{ count }] = await db.select({ count: sql<number>`count(*)::int` }).from(articles).where(where);
    return Number(count);
  },
  { tags: [TAG_CONTENIDO], segundos: 600 },
);

/** Condiciones del listado de una sección: publicada, de sus categorías y con los filtros pedidos. */
function condicionesListado(
  categoryIds: string[],
  seccionesSlugs: string[],
  f: Pick<CategoryFilters, "dateFrom" | "dateTo" | "authorSlug" | "regionSlug" | "departamentoSlug" | "excluirSlugs">,
): SQL[] {
  const conditions: SQL[] = [publishedCondition as SQL, enCategorias(categoryIds, seccionesSlugs)];
  if (f.dateFrom) conditions.push(gte(articles.publishedAt, sql`${f.dateFrom}::date`));
  if (f.dateTo) conditions.push(lte(articles.publishedAt, sql`(${f.dateTo}::date + interval '1 day')`));
  if (f.authorSlug) conditions.push(sql`${articles.authorId} in (select id from authors where slug = ${f.authorSlug})`);
  if (f.excluirSlugs?.length) conditions.push(notInArray(articles.slug, f.excluirSlugs));
  // La región que fija el editor al clasificar la nota (`secciones`) manda; si no, vale la que reconoció la base en su texto (`zonas`, con índice).
  const region = regionPorSlug(f.regionSlug);
  if (region) conditions.push(sql`(${articles.secciones} ? ${`region-${region.slug}`} or ${articles.zonas} ? ${`region-${region.slug}`})`);
  const depto = departamentoPorSlug(f.departamentoSlug);
  if (depto) conditions.push(sql`(${articles.secciones} ? ${`depto-${depto.slug}`} or ${articles.zonas} ? ${`depto-${depto.slug}`})`);
  return conditions;
}

/** Lectura de una categoría con sus filtros, cacheada entre peticiones (cada combinación de filtros es una entrada). */
const leerCategoria = cachear(
  "categoria",
  async (categorySlug: string, filters: CategoryFilters): Promise<ListadoCategoria> => {
  const { limit = 20, offset = 0, subcategorySlug, dateFrom, dateTo, authorSlug, regionSlug, departamentoSlug, sort = "recientes", excluirSlugs } = filters;

  const [cat] = await db
    .select({ id: categories.id, name: categories.name, description: categories.description, parentId: categories.parentId })
    .from(categories)
    .where(eq(categories.slug, categorySlug))
    .limit(1);
  if (!cat) return { category: null, subcategories: [], items: [], total: 0 };
  const [madre] = cat.parentId ? await db.select({ slug: categories.slug }).from(categories).where(eq(categories.id, cat.parentId)).limit(1) : [];

  const children = await db
    .select({ id: categories.id, slug: categories.slug, name: categories.name })
    .from(categories)
    .where(eq(categories.parentId, cat.id))
    .orderBy(categories.sortOrder, categories.name);

  // Por defecto se listan los artículos de la categoría y de sus subcategorías
  // directas; si se pide una subcategoría concreta, se restringe a esa sola.
  let categoryIds = [cat.id, ...children.map((c) => c.id)];
  let seccionesSlugs = [categorySlug, ...children.map((c) => c.slug)];
  if (subcategorySlug) {
    const match = children.find((c) => c.slug === subcategorySlug);
    categoryIds = match ? [match.id] : [];
    seccionesSlugs = match ? [match.slug] : [];
  }

  const region = regionPorSlug(regionSlug);
  const depto = departamentoPorSlug(departamentoSlug);
  const where = and(...condicionesListado(categoryIds, seccionesSlugs, { dateFrom, dateTo, authorSlug, regionSlug, departamentoSlug, excluirSlugs }));

  const [items, [{ count }]] = await Promise.all([
    categoryIds.length === 0
      ? Promise.resolve([])
      : db
          .select(listSelection)
          .from(articles)
          .leftJoin(categories, eq(articles.categoryId, categories.id))
          .leftJoin(authors, eq(articles.authorId, authors.id))
          .where(where)
          .orderBy(...(sort === "leidos" ? [desc(articles.views), desc(articles.publishedAt)] : [desc(articles.publishedAt)]))
          .limit(limit)
          .offset(offset),
    categoryIds.length === 0
      ? Promise.resolve([{ count: 0 }])
      : // El total no cambia con la página ni con el orden: se guarda aparte, 10 minutos, una vez por combinación de filtros.
        contarCategoria(categorySlug, { subcategorySlug, dateFrom, dateTo, authorSlug, regionSlug, departamentoSlug, excluirSlugs }).then((count) => [{ count }]),
  ]);

  return {
    category: { name: cat.name, description: cat.description, parentSlug: madre?.slug ?? null },
    subcategories: children,
    items,
    total: count,
    totalAproximado: Boolean(region || depto) && count >= TOPE_CONTEO_TEXTO,
  };
  },
  { tags: [TAG_CONTENIDO], segundos: 120 },
);

/** Autores con notas publicadas en una sección (y sus subsecciones), por nombre: alimentan el filtro «Nombre autor». */
const leerAutoresDeSeccion = cachear(
  "autores-seccion",
  async (categorySlug: string): Promise<{ slug: string; name: string }[]> => {
    const [cat] = await db.select({ id: categories.id }).from(categories).where(eq(categories.slug, categorySlug)).limit(1);
    if (!cat) return [];
    const hijas = await db.select({ id: categories.id, slug: categories.slug }).from(categories).where(eq(categories.parentId, cat.id));
    const filas = await db
      .selectDistinct({ slug: authors.slug, name: authors.name })
      .from(articles)
      .innerJoin(authors, eq(articles.authorId, authors.id))
      .where(and(publishedCondition, enCategorias([cat.id, ...hijas.map((h) => h.id)], [categorySlug, ...hijas.map((h) => h.slug)])))
      .orderBy(authors.name);
    return filas;
  },
  { tags: [TAG_CONTENIDO], segundos: 600 },
);
export const getAutoresDeSeccion = (slug: string) => leerAutoresDeSeccion(slug);

export type Columnista = { slug: string; name: string; foto: string | null; notas: number };

/** Directorio de columnistas: los autores ACTIVOS con notas publicadas en Opinión (y sus subsecciones), el más reciente primero, con su foto (la de su última columna). */
const leerColumnistas = cachear(
  "columnistas",
  async (): Promise<Columnista[]> => {
    const [cat] = await db.select({ id: categories.id }).from(categories).where(eq(categories.slug, "opinion")).limit(1);
    if (!cat) return [];
    const hijas = await db.select({ id: categories.id, slug: categories.slug }).from(categories).where(eq(categories.parentId, cat.id));
    const ultima = sql<Date>`max(${articles.publishedAt})`;
    const filas = await db
      .select({
        slug: authors.slug,
        name: authors.name,
        avatar: authors.avatarUrl,
        notas: sql<number>`count(*)::int`,
        foto: sql<string | null>`(array_agg(${articles.coverImageUrl} order by ${articles.publishedAt} desc) filter (where ${articles.coverImageUrl} is not null))[1]`,
      })
      .from(articles)
      .innerJoin(authors, eq(articles.authorId, authors.id))
      // Solo las firmas ACTIVAS: al inactivar a un columnista en /panel/comentaristas deja de salir en el directorio, y al activarlo vuelve.
      .where(and(publishedCondition, eq(authors.active, true), enCategorias([cat.id, ...hijas.map((h) => h.id)], ["opinion", ...hijas.map((h) => h.slug)])))
      .groupBy(authors.id)
      .orderBy(desc(ultima));
    return filas.map((f) => ({ slug: f.slug, name: f.name, foto: f.avatar ?? f.foto, notas: f.notas }));
  },
  { tags: [TAG_CONTENIDO], segundos: 600 },
);
export const getColumnistas = () => leerColumnistas();

// Listado de una categoría (con sus subcategorías) leído de la caché; en la vista previa aplica el estilo de bloque sin publicar.
export async function getArticlesByCategory(categorySlug: string, filters: CategoryFilters = {}): Promise<ListadoCategoria> {
  const listado = await leerCategoria(categorySlug, filters);
  // Vista previa del editor: el estilo de bloque sin publicar de cada nota (nunca entra en la caché).
  const draft = getPreviewDraft();
  const draftStyle = draft ? new Map(draft.items.map((d) => [d.slug, d.homeStyle])) : null;
  if (!draftStyle) return listado;
  return {
    ...listado,
    items: listado.items.map((r) => (draftStyle.has(r.slug) ? { ...r, homeStyle: draftStyle.get(r.slug) ?? null } : r)),
  };
}

// Nota completa tal como la necesita la página de artículo.
export type FullArticle = {
  id: string;
  slug: string;
  legacyPath: string | null;
  title: string;
  excerpt: string;
  body: string;
  metaTitle: string | null;
  metaDescription: string | null;
  coverImageUrl: string | null;
  coverImageAlt: string | null;
  /** Pie de foto de la portada, con su crédito. */
  coverImageCaption: string | null;
  tags: string[];
  publishedAt: Date | null;
  updatedAt: Date;
  categoryName: string | null;
  categorySlug: string | null;
  authorName: string | null;
  authorSlug: string | null;
  authorBio: string | null;
  isLive: boolean;
  patrocinado?: boolean;
};

// Busca una nota publicada por su dirección y la devuelve con su categoría y autor.
// Con `cache`: los metadatos y la página la piden en la misma visita y comparten UNA consulta (y su resultado o su fallo).
// Un corte pasajero de la conexión se reintenta una vez; si persiste, falla (nunca se responde «no existe» a una nota que existe).
export const getPublishedArticleBySlug = cache(async (slug: string): Promise<FullArticle | null> => conReintento(async () => {
  const [row] = await db
    .select({
      id: articles.id,
      slug: articles.slug,
      legacyPath: articles.legacyPath,
      title: articles.title,
      excerpt: articles.excerpt,
      body: articles.body,
      metaTitle: articles.metaTitle,
      metaDescription: articles.metaDescription,
      coverImageUrl: articles.coverImageUrl,
      coverImageAlt: articles.coverImageAlt,
      coverImageCaption: articles.coverImageCaption,
      tags: articles.tags,
      publishedAt: articles.publishedAt,
      updatedAt: articles.updatedAt,
      categoryName: categories.name,
      categorySlug: categories.slug,
      authorName: authors.name,
      authorSlug: authors.slug,
      authorBio: authors.bio,
      patrocinado: sql<boolean>`${articles.secciones} ? 'publirreportaje'`,
      isLive: articles.isLive,
    })
    .from(articles)
    .leftJoin(categories, eq(articles.categoryId, categories.id))
    .leftJoin(authors, eq(articles.authorId, authors.id))
    .where(and(eq(articles.slug, slug), publishedCondition))
    .limit(1);
  return row ?? null;
}));

/**
 * Igual que la anterior pero SIN filtro de estado: la usa la vista previa del
 * panel para que el redactor vea su borrador tal y como quedará publicado.
 * Nunca se expone en rutas públicas.
 */
export async function getArticleForPreview(
  id: string,
): Promise<(FullArticle & { status: string }) | null> {
  const [row] = await db
    .select({
      id: articles.id,
      slug: articles.slug,
      legacyPath: articles.legacyPath,
      title: articles.title,
      excerpt: articles.excerpt,
      body: articles.body,
      metaTitle: articles.metaTitle,
      metaDescription: articles.metaDescription,
      coverImageUrl: articles.coverImageUrl,
      coverImageAlt: articles.coverImageAlt,
      coverImageCaption: articles.coverImageCaption,
      tags: articles.tags,
      publishedAt: articles.publishedAt,
      updatedAt: articles.updatedAt,
      status: articles.status,
      categoryName: categories.name,
      categorySlug: categories.slug,
      authorName: authors.name,
      authorSlug: authors.slug,
      authorBio: authors.bio,
      patrocinado: sql<boolean>`${articles.secciones} ? 'publirreportaje'`,
      isLive: articles.isLive,
    })
    .from(articles)
    .leftJoin(categories, eq(articles.categoryId, categories.id))
    .leftJoin(authors, eq(articles.authorId, authors.id))
    .where(eq(articles.id, id))
    .limit(1);
  return row ?? null;
}

// Ficha de un autor con sus notas publicadas; null si no existe.
// Con `cache`: los metadatos y la página comparten la consulta. Un corte pasajero se reintenta; si persiste, falla (no se responde «no existe»).
export const getAuthorWithArticles = cache((slug: string) => conReintento(async () => {
  const [a] = await db.select().from(authors).where(eq(authors.slug, slug)).limit(1);
  if (!a) return null;
  const items = await db
    .select(listSelection)
    .from(articles)
    .leftJoin(categories, eq(articles.categoryId, categories.id))
    .leftJoin(authors, eq(articles.authorId, authors.id))
    .where(and(publishedCondition, eq(articles.authorId, a.id)))
    .orderBy(desc(articles.publishedAt))
    .limit(30);
  return { author: a, items };
}));

// Todas las categorías, subcategorías incluidas, en su orden.
export async function getAllCategories() {
  return db.select().from(categories).orderBy(categories.sortOrder, categories.name);
}

// Categorías de primer nivel leídas de la caché de datos: las lee el menú de todas las páginas, así que duran 30 días y solo las renuevan las acciones de secciones (TAG_MENU).
const leerCategoriasPrincipales = cachear(
  "categorias-principales",
  () => db.select().from(categories).where(isNull(categories.parentId)).orderBy(categories.sortOrder, categories.name),
  { tags: [TAG_MENU], segundos: TTL_LARGO },
);
/** Solo las categorías de primer nivel (sin padre) — para el navbar. */
export const getTopLevelCategories = cache(() => leerCategoriasPrincipales());

/** Una franja del inicio: una sección con sus notas más recientes (la primera va grande y las demás como tarjetas). */
export type BandaDeSeccion = { slug: string; nombre: string; notas: ArticleListItem[] };

/**
 * Franjas por sección para el inicio (como una portada «sección por sección»): las secciones de primer nivel, en el orden del menú, que tengan
 * notas recientes. De cada una se toman las `porBanda` más nuevas (incluidas las de sus subsecciones). Una sección necesita al menos `minimo` notas
 * para tener franja: no se pintan bloques medio vacíos. Se guarda 5 minutos y se renueva al publicar (TAG_CONTENIDO).
 */
export const getBandasDeSecciones = cachear(
  "bandas-secciones",
  async (max: number, porBanda: number, minimo: number): Promise<BandaDeSeccion[]> => {
    const raices = await leerCategoriasPrincipales();
    const salida: BandaDeSeccion[] = [];
    for (const c of raices) {
      if (salida.length >= max) break;
      const { items } = await getArticlesByCategory(c.slug, { limit: porBanda });
      if (items.length >= minimo) salida.push({ slug: c.slug, nombre: c.name, notas: items });
    }
    return salida;
  },
  { tags: [TAG_CONTENIDO], segundos: 300 },
);

/** Subsección del menú; `children` son las de tercer nivel (por ejemplo, los países de Sur América). */
export type NavHija = { slug: string; name: string; children?: { slug: string; name: string }[] };

// Subsecciones de cada sección de primer nivel (por slug del padre), en su orden, leídas de la caché de datos (30 días; las renuevan las acciones de secciones).
const leerHijasDelMenu = cachear(
  "menu-hijas",
  async (): Promise<Record<string, NavHija[]>> => {
    const filas = await db
      .select({ id: categories.id, slug: categories.slug, name: categories.name, parentId: categories.parentId })
      .from(categories)
      .orderBy(categories.sortOrder, categories.name);
    const porId = new Map(filas.map((f) => [f.id, f]));
    const salida: Record<string, NavHija[]> = {};
    const hijaDe = new Map<string, NavHija>();
    // Primero las subsecciones (nivel 2) bajo su sección principal; luego las de tercer nivel, dentro de su subsección.
    for (const f of filas) {
      const padre = f.parentId ? porId.get(f.parentId) : undefined;
      if (padre && !padre.parentId) {
        const h: NavHija = { slug: f.slug, name: f.name, children: [] };
        hijaDe.set(f.id, h);
        (salida[padre.slug] ??= []).push(h);
      }
    }
    for (const f of filas) {
      const h = f.parentId ? hijaDe.get(f.parentId) : undefined;
      if (h) h.children!.push({ slug: f.slug, name: f.name });
    }
    return salida;
  },
  { tags: [TAG_MENU], segundos: TTL_LARGO },
);
/** Subsecciones de cada sección de primer nivel: alimentan los menús desplegables de la barra de navegación. */
export const getNavChildren = cache(() => leerHijasDelMenu());

/**
 * Última hora (H-05): la nota marcada como `is_breaking` más reciente. Solo
 * una: la barra pierde su fuerza si se usa para todo. Dura 60 s: NUNCA la lee una página estática (ahí se pide desde el navegador a
 * `/api/ultima-hora`), solo la portada, las secciones y la API.
 */
export const getBreakingArticle = cachear(
  "ultima-hora",
  async (): Promise<{ slug: string; title: string } | null> => {
    const [row] = await db
      .select({ slug: articles.slug, title: articles.title })
      .from(articles)
      .where(and(publishedCondition, eq(articles.isBreaking, true)))
      .orderBy(desc(articles.publishedAt))
      .limit(1);
    return row ?? null;
  },
  { tags: [TAG_CONTENIDO], segundos: 60 },
);

/** Direcciones de las notas de «Última hora» que están a la vista (las 8 más recientes): cada una lleva su insignia, no solo la última. */
export const getBreakingSlugs = cachear(
  "ultima-hora-slugs",
  async (): Promise<string[]> => {
    const rows = await db
      .select({ slug: articles.slug })
      .from(articles)
      .where(and(publishedCondition, eq(articles.isBreaking, true)))
      .orderBy(desc(articles.publishedAt))
      .limit(8);
    return rows.map((r) => r.slug);
  },
  { tags: [TAG_CONTENIDO], segundos: 60 },
);

/** Última nota publicada del Dr. Lafaurie: la columna que la portada fija arriba de la barra lateral. */
export const getUltimaColumnaLafaurie = cachear(
  "ultima-columna-lafaurie",
  async (): Promise<ArticleListItem | null> => {
    // Si un editor eligió una columna destacada (paso «Sección» del editor de notas) y sigue publicada, esa va primero.
    const [elegida] = await db.select({ value: siteSettings.value }).from(siteSettings).where(eq(siteSettings.key, "columna_destacada")).limit(1);
    const idElegida = (elegida?.value as { articleId?: unknown } | undefined)?.articleId;
    if (typeof idElegida === "string" && idElegida) {
      const [fija] = await db
        .select(listSelection)
        .from(articles)
        .leftJoin(authors, eq(articles.authorId, authors.id))
        .leftJoin(categories, eq(articles.categoryId, categories.id))
        .where(and(publishedCondition, eq(articles.id, idElegida)))
        .limit(1);
      if (fija) return fija;
    }
    const [row] = await db
      .select(listSelection)
      .from(articles)
      .innerJoin(authors, eq(articles.authorId, authors.id))
      .leftJoin(categories, eq(articles.categoryId, categories.id))
      .where(and(publishedCondition, ilike(authors.name, "%lafaurie%")))
      .orderBy(desc(articles.publishedAt))
      .limit(1);
    return row ?? null;
  },
  { tags: [TAG_CONTENIDO], segundos: 300 },
);

/** Cuántas notas muestra la portada: 1 principal, 1 secundaria, 4 «en breve» y el resto en el río (los cortes de `splitHomeSlots`). */
export const PORTADA_NOTAS = 13;

// El orden de la portada (primero la última hora, luego por fecha y hora), solo con lo necesario para saber dónde queda cada nota.
const leerOrdenPortada = cachear(
  "portada-orden",
  async (): Promise<{ slug: string; fijada: boolean }[]> => {
    const filas = await db
      .select({ slug: articles.slug, ultimaHora: articles.isBreaking })
      .from(articles)
      .where(publishedCondition)
      .orderBy(...ordenPortada)
      .limit(PORTADA_NOTAS);
    // Lo único que queda fijo arriba es la última hora.
    return filas.map((f) => ({ slug: f.slug, fijada: f.ultimaHora }));
  },
  { tags: [TAG_CONTENIDO], segundos: 60 },
);

/**
 * Dónde está cada nota en la portada AHORA MISMO: slug → hueco, posición y si la fijó un editor. Las notas que no salen en la
 * portada no aparecen en el mapa. El orden del mapa es el de la portada. Lo usa la API pública (`ubicacion`).
 */
export async function getPosicionesPortada(): Promise<Map<string, PosicionPortada>> {
  return posicionesDePortada(await leerOrdenPortada());
}

/** Días que cuenta «Más leídas»: las lecturas de la última semana (la de hoy incluida). */
export const DIAS_MAS_LEIDAS = 7;

/**
 * Notas que la redacción pidió sacar por ahora de «Más leídas» (por slug). Siguen publicadas y sumando lecturas; solo no salen en la
 * lista, y su puesto lo toma la siguiente. Para devolver una, se borra de aquí.
 */
export const FUERA_DE_MAS_LEIDAS: string[] = ["la-gratitud-de-lo-construido"];

/**
 * Más leídas (H-04), de verdad: las notas con más lecturas REALES en los últimos 7 días, de cualquier fecha de publicación (una
 * nota vieja que la gente vuelve a leer cuenta). Las lecturas salen del contador diario que alimenta el beacon del cliente
 * (`article_views_daily`, días en hora de Colombia). Solo entran notas con al menos una lectura: no se rellena con notas que
 * nadie ha leído, así que puede haber menos de `limit` (o ninguna, y el bloque no se pinta). Empata por el total histórico y
 * luego por la más reciente. Sin la tabla diaria (migración 0006 sin aplicar) usa el contador total de los últimos 30 días,
 * también solo con lecturas.
 *
 * Es la lectura sin caché: `getMostReadArticles` la guarda 5 minutos.
 */
export async function leerMasLeidas(limit: number = 5): Promise<ArticleListItem[]> {
  try {
    const semana = db
      .select({
        articleId: articleViewsDaily.articleId,
        lecturas: sql<number>`sum(${articleViewsDaily.views})::int`.as("lecturas"),
      })
      .from(articleViewsDaily)
      .where(sql`${articleViewsDaily.day} > (now() at time zone 'America/Bogota')::date - ${DIAS_MAS_LEIDAS}::int`)
      .groupBy(articleViewsDaily.articleId)
      .as("semana");
    return await db
      .select(listSelection)
      .from(articles)
      .innerJoin(semana, eq(semana.articleId, articles.id))
      .leftJoin(categories, eq(articles.categoryId, categories.id))
      .leftJoin(authors, eq(articles.authorId, authors.id))
      .where(and(publishedCondition, gt(semana.lecturas, 0), notInArray(articles.slug, FUERA_DE_MAS_LEIDAS)))
      .orderBy(desc(semana.lecturas), desc(articles.views), desc(articles.publishedAt))
      .limit(limit);
  } catch {
    // Todavía no existe la tabla diaria: el total histórico de los últimos 30 días, solo con lecturas.
    return db
      .select(listSelection)
      .from(articles)
      .leftJoin(categories, eq(articles.categoryId, categories.id))
      .leftJoin(authors, eq(articles.authorId, authors.id))
      .where(and(publishedCondition, gt(articles.views, 0), gte(articles.publishedAt, sql`now() - interval '30 days'`), notInArray(articles.slug, FUERA_DE_MAS_LEIDAS)))
      .orderBy(desc(articles.views), desc(articles.publishedAt))
      .limit(limit);
  }
}

export const getMostReadArticles = cachear("mas-leidas-v3", leerMasLeidas, { tags: [TAG_CONTENIDO], segundos: 300 });


/** Dirección (slug) de la nota publicada cuya dirección original del sitio anterior es `ruta` (`/seccion/titulo`); null si no hay. */
// Con `cache` y reintento por la misma razón que `getPublishedArticleBySlug`.
export const getSlugPorRutaOriginal = cache(async (ruta: string): Promise<string | null> => conReintento(async () => {
  // Las columnas nuevas viven en `/columna/<slug>` sin guardar esa dirección: se resuelven por el título si la nota es de una sección de opinión.
  const col = /^\/columna\/([^/]+)$/.exec(ruta);
  if (col) {
    const [nueva] = await db
      .select({ slug: articles.slug })
      .from(articles)
      .innerJoin(categories, eq(articles.categoryId, categories.id))
      .where(and(eq(articles.slug, col[1]), inArray(categories.slug, [...SECCIONES_COLUMNA]), publishedCondition))
      .limit(1);
    if (nueva) return nueva.slug;
  }
  const [row] = await db
    .select({ slug: articles.slug })
    .from(articles)
    .where(and(eq(articles.legacyPath, ruta), publishedCondition))
    .limit(1);
  return row?.slug ?? null;
}));
