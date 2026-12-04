import "server-only";
import { eq, sql } from "drizzle-orm";
import { db, rowsOf } from "@/db";
import { siteSettings } from "@/db/schema";
import { esSeccionDeOpinion } from "@/lib/ubicacion-nota";

/**
 * La columna que la portada muestra como «Columna destacada». Se anota en `site_settings` (sin migración): `{ articleId }`.
 * Sin una elegida, la portada usa la última columna del Dr. Lafaurie (ver `getUltimaColumnaLafaurie`).
 */
export const COLUMNA_KEY = "columna_destacada";

export async function columnaDestacadaId(): Promise<string | null> {
  const [row] = await db.select({ value: siteSettings.value }).from(siteSettings).where(eq(siteSettings.key, COLUMNA_KEY)).limit(1);
  const id = (row?.value as { articleId?: unknown } | undefined)?.articleId;
  return typeof id === "string" && id ? id : null;
}

/** Fija la columna destacada (la nueva reemplaza a la anterior), o la quita si `articleId` es null y la elegida era esa. */
export async function fijarColumnaDestacada(articleId: string, activa: boolean): Promise<void> {
  if (activa) {
    await db.insert(siteSettings).values({ key: COLUMNA_KEY, value: { articleId } }).onConflictDoUpdate({ target: siteSettings.key, set: { value: { articleId }, updatedAt: new Date() } });
  } else if ((await columnaDestacadaId()) === articleId) {
    await db.delete(siteSettings).where(eq(siteSettings.key, COLUMNA_KEY));
  }
}

/** ¿La nota es de una sección de opinión (Opinión o sus subsecciones)? Solo esas pueden ser la columna destacada de la portada. */
export async function esNotaDeOpinion(articleId: string): Promise<boolean> {
  const [f] = rowsOf<{ seccion: string | null; madre: string | null }>(
    await db.execute(sql`select c.slug seccion, p.slug madre from articles a left join categories c on c.id = a.category_id left join categories p on p.id = c.parent_id where a.id = ${articleId} limit 1`),
  );
  return esSeccionDeOpinion(f?.seccion, f?.madre);
}

/** ¿La sección con ese id es de opinión? Sin sección, no. */
export async function esCategoriaDeOpinion(categoryId: string | null | undefined): Promise<boolean> {
  if (!categoryId) return false;
  const [f] = rowsOf<{ seccion: string | null; madre: string | null }>(
    await db.execute(sql`select c.slug seccion, p.slug madre from categories c left join categories p on p.id = c.parent_id where c.id = ${categoryId} limit 1`),
  );
  return esSeccionDeOpinion(f?.seccion, f?.madre);
}
