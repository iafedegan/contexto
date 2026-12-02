import "server-only";
import { and, eq, gte, inArray, sql } from "drizzle-orm";
import { db, rowsOf } from "@/db";
import { articles, articleViewsDaily } from "@/db/schema";
import { cachear, TAG_CONTENIDO } from "@/lib/data-cache";

/**
 * Analítica de lecturas para el panel. Las cifras salen del beacon de
 * `/api/vista`: `articles.views` (total histórico) y `article_views_daily`
 * (un entero por artículo y día, en hora de Colombia).
 */

/** "Hoy" en Colombia, calculado por la base para no depender del reloj del servidor. */
export const TODAY_CO = sql`(now() at time zone 'America/Bogota')::date`;

/**
 * La tabla diaria llega con la migración 0006. Mientras no esté aplicada en un
 * entorno, el panel sigue funcionando con el total histórico en vez de romperse.
 */
let tablaDiariaExiste = false;
export async function hasDailyViews(): Promise<boolean> {
  // Una vez creada, la tabla no desaparece: se recuerda (el listado lo preguntaba tres veces por carga, cada una un viaje a la base).
  if (tablaDiariaExiste) return true;
  try {
    const res = await db.execute(sql`select to_regclass('public.article_views_daily') is not null as ok`);
    tablaDiariaExiste = Boolean(rowsOf<{ ok: boolean }>(res)[0]?.ok);
    return tablaDiariaExiste;
  } catch {
    return false;
  }
}

/** Lista de fechas ISO (YYYY-MM-DD) de los últimos `days` días, terminando hoy. */
function lastDays(todayIso: string, days: number): string[] {
  const end = new Date(`${todayIso}T00:00:00Z`).getTime();
  return Array.from({ length: days }, (_, i) =>
    new Date(end - (days - 1 - i) * 86_400_000).toISOString().slice(0, 10),
  );
}

// Fecha de hoy en hora de Colombia (AAAA-MM-DD): la misma zona con la que la base agrupa las lecturas, sin ir a preguntársela.
async function todayIso(): Promise<string> {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

/** Serie diaria (rellena con ceros) de varios artículos a la vez. */
export async function dailySeries(
  articleIds: string[],
  days: number,
): Promise<{ days: string[]; byArticle: Map<string, number[]> }> {
  const today = await todayIso();
  const range = lastDays(today, days);
  const byArticle = new Map<string, number[]>();
  if (articleIds.length === 0 || !(await hasDailyViews())) return { days: range, byArticle };

  const rows = await db
    .select({
      articleId: articleViewsDaily.articleId,
      day: articleViewsDaily.day,
      views: articleViewsDaily.views,
    })
    .from(articleViewsDaily)
    .where(
      and(
        inArray(articleViewsDaily.articleId, articleIds),
        gte(articleViewsDaily.day, range[0]),
      ),
    );

  const index = new Map(range.map((d, i) => [d, i]));
  for (const r of rows) {
    const i = index.get(String(r.day).slice(0, 10));
    if (i === undefined) continue;
    let serie = byArticle.get(r.articleId);
    if (!serie) {
      serie = new Array(days).fill(0);
      byArticle.set(r.articleId, serie);
    }
    serie[i] += r.views;
  }
  return { days: range, byArticle };
}

/** Serie diaria del SITIO completo (suma de todos los artículos), para el
 * resumen editorial — a diferencia de `dailySeries`, que es por artículo. */
export async function siteDailySeries(days: number): Promise<{ days: string[]; views: number[] }> {
  const today = await todayIso();
  const range = lastDays(today, days);
  if (!(await hasDailyViews())) return { days: range, views: new Array(days).fill(0) };

  const rows = await db
    .select({ day: articleViewsDaily.day, views: sql<number>`sum(${articleViewsDaily.views})::int` })
    .from(articleViewsDaily)
    .where(gte(articleViewsDaily.day, range[0]))
    .groupBy(articleViewsDaily.day);

  const index = new Map(range.map((d, i) => [d, i]));
  const views = new Array(days).fill(0);
  for (const r of rows) {
    const i = index.get(String(r.day).slice(0, 10));
    if (i !== undefined) views[i] = r.views;
  }
  return { days: range, views };
}

export type Agrupacion = "dia" | "semana" | "mes";

/** Primer día con lecturas registradas (para el rango «Desde el comienzo»); null si aún no hay ninguna. */
export async function primerDiaLecturas(): Promise<string | null> {
  if (!(await hasDailyViews())) return null;
  const [r] = await db.select({ d: sql<string | null>`min(${articleViewsDaily.day})::text` }).from(articleViewsDaily);
  return r?.d ? String(r.d).slice(0, 10) : null;
}

/**
 * Lecturas del sitio entre dos fechas (inclusive), agrupadas por día, semana (lunes) o mes, y opcionalmente solo de una sección
 * (incluye sus subsecciones). Rellena con ceros los periodos sin lecturas para que la línea no salte.
 */
export async function siteSeriesFiltrada(f: { desde: string; hasta: string; agrupar: Agrupacion; categoriaId?: string | null }): Promise<{ periodos: string[]; views: number[] }> {
  const unidad = f.agrupar === "mes" ? "month" : f.agrupar === "semana" ? "week" : "day";
  const paso = f.agrupar === "mes" ? "1 month" : f.agrupar === "semana" ? "1 week" : "1 day";
  const periodos = rowsOf<{ p: string }>(
    await db.execute(sql`select to_char(g, 'YYYY-MM-DD') as p from generate_series(date_trunc(${unidad}, ${f.desde}::date), ${f.hasta}::date, ${paso}::interval) g`),
  ).map((r) => r.p);
  const views = new Array(periodos.length).fill(0);
  if (!periodos.length || !(await hasDailyViews())) return { periodos, views };
  const seccion = f.categoriaId
    ? sql`and ${articleViewsDaily.articleId} in (select a.id from articles a join categories c on c.id = a.category_id where c.id = ${f.categoriaId} or c.parent_id = ${f.categoriaId})`
    : sql``;
  const filas = rowsOf<{ p: string; n: number }>(
    await db.execute(sql`
      select to_char(date_trunc(${unidad}, ${articleViewsDaily.day}::timestamp), 'YYYY-MM-DD') as p, sum(${articleViewsDaily.views})::int as n
      from ${articleViewsDaily}
      where ${articleViewsDaily.day} between ${f.desde}::date and ${f.hasta}::date ${seccion}
      group by 1`),
  );
  const index = new Map(periodos.map((p, i) => [p, i]));
  for (const r of filas) {
    const i = index.get(r.p);
    if (i !== undefined) views[i] = Number(r.n);
  }
  return { periodos, views };
}

/**
 * Detalle de un punto de la tendencia (un día, una semana o un mes): las notas más leídas en ese periodo, cuántas notas distintas
 * se leyeron y cuántas se publicaron. Respeta el filtro de sección. `hasta` es inclusive.
 */
export async function detallePeriodo(f: { desde: string; hasta: string; categoriaId?: string | null }) {
  const seccion = f.categoriaId ? sql`and (c.id = ${f.categoriaId} or c.parent_id = ${f.categoriaId})` : sql``;
  const [notas, resumen, publicadas] = await Promise.all([
    hasDailyViews().then(async (hay) =>
      hay
        ? rowsOf<{ id: string; title: string; lecturas: number }>(
            await db.execute(sql`
              select a.id, a.title, sum(v.views)::int as lecturas
              from ${articleViewsDaily} v join articles a on a.id = v.article_id left join categories c on c.id = a.category_id
              where v.day between ${f.desde}::date and ${f.hasta}::date ${seccion}
              group by a.id, a.title order by lecturas desc limit 5`),
          )
        : [],
    ),
    hasDailyViews().then(async (hay) =>
      hay
        ? rowsOf<{ notas: number }>(
            await db.execute(sql`
              select count(distinct v.article_id)::int as notas
              from ${articleViewsDaily} v join articles a on a.id = v.article_id left join categories c on c.id = a.category_id
              where v.day between ${f.desde}::date and ${f.hasta}::date and v.views > 0 ${seccion}`),
          )[0]
        : { notas: 0 },
    ),
    db.execute(sql`
      select count(*)::int as n from articles a left join categories c on c.id = a.category_id
      where a.status = 'publicado'
        and (a.published_at at time zone 'America/Bogota')::date between ${f.desde}::date and ${f.hasta}::date ${seccion}`),
  ]);
  return {
    notas: notas.map((n) => ({ ...n, lecturas: Number(n.lecturas) })),
    notasLeidas: Number(resumen?.notas ?? 0),
    publicadas: Number(rowsOf<{ n: number }>(publicadas)[0]?.n ?? 0),
  };
}

/** Totales del sitio: lecturas de los últimos 7 días y de los 7 anteriores. */
export async function siteWeekTotals(): Promise<{ last7: number; prev7: number } | null> {
  if (!(await hasDailyViews())) return null;
  const [row] = await db
    .select({
      last7: sql<number>`coalesce(sum(${articleViewsDaily.views}) filter (where ${articleViewsDaily.day} > ${TODAY_CO} - 7), 0)::int`,
      prev7: sql<number>`coalesce(sum(${articleViewsDaily.views}) filter (where ${articleViewsDaily.day} <= ${TODAY_CO} - 7), 0)::int`,
    })
    .from(articleViewsDaily)
    .where(gte(articleViewsDaily.day, sql`${TODAY_CO} - 13`));
  return { last7: Number(row?.last7 ?? 0), prev7: Number(row?.prev7 ?? 0) };
}

/** Serie diaria de un artículo, con los últimos `days` días. */
export async function articleSeries(articleId: string, days: number) {
  const { days: range, byArticle } = await dailySeries([articleId], days);
  return { days: range, views: byArticle.get(articleId) ?? new Array(days).fill(0) };
}

/** Día con más lecturas de un artículo (histórico completo). */
export async function bestDay(articleId: string): Promise<{ day: string; views: number } | null> {
  if (!(await hasDailyViews())) return null;
  const [row] = await db
    .select({ day: articleViewsDaily.day, views: articleViewsDaily.views })
    .from(articleViewsDaily)
    .where(eq(articleViewsDaily.articleId, articleId))
    .orderBy(sql`${articleViewsDaily.views} desc`)
    .limit(1);
  return row ? { day: String(row.day).slice(0, 10), views: row.views } : null;
}

/** Variación porcentual redondeada; null si no hay base con la que comparar. */
export function pctChange(current: number, previous: number): number | null {
  if (previous <= 0) return null;
  return Math.round(((current - previous) / previous) * 100);
}


/**
 * Totales de TODAS las notas (por estado y lecturas) para la cabecera del listado de artículos. Recorre las 51 mil filas de la tabla, así que se
 * guarda un minuto (y se renueva al instante al publicar o editar): antes cada carga del listado la leía de nuevo y, con el disco frío, tardaba segundos.
 */
export const resumenGlobalNotas = cachear(
  "panel-resumen-notas",
  async () => {
    const [r] = await db
      .select({
        total: sql<number>`count(*)::int`,
        publicados: sql<number>`count(*) filter (where ${articles.status} = 'publicado')::int`,
        pendientes: sql<number>`count(*) filter (where ${articles.status} in ('borrador', 'en_revision'))::int`,
        programados: sql<number>`count(*) filter (where ${articles.status} = 'programado')::int`,
        lecturas: sql<number>`coalesce(sum(${articles.views}), 0)::int`,
      })
      .from(articles);
    return r;
  },
  { tags: [TAG_CONTENIDO], segundos: 60 },
);
