import "server-only";
import { sql } from "drizzle-orm";
import { db, rowsOf } from "@/db";
import { borrarMedia, listarMedia } from "@/lib/media-storage";

/**
 * Limpieza de medios huérfanos (H-22): el almacenamiento solo crecía porque nada borraba las imágenes de una nota
 * eliminada ni las que se subieron y nunca se usaron. Cada día se listan los archivos del bucket y se borran los que
 * llevan más de `dias` días Y no aparecen citados en ninguna parte (notas, borradores de IA, anuncios, autores, ediciones
 * del boletín, ajustes del sitio ni la biblioteca de imágenes, que incluyen el estado de las conversaciones de Telegram).
 */

/** Días que un archivo sin uso se conserva antes de borrarse: margen para borradores que aún no se guardan. */
export const DIAS_DE_GRACIA = 7;
// Tope de borrados por ejecución: una limpieza descontrolada nunca vacía el bucket de golpe.
const MAX_BORRADOS = 200;

// Todas las tablas donde puede quedar guardada la dirección de un archivo. `media_assets`: lo que está en la biblioteca cuenta como usado SIEMPRE.
// `paginas` y `article_versions`: las páginas del constructor y las versiones que se pueden restaurar también muestran imágenes.
const TABLAS = ["articles", "ads_zones", "authors", "agent_drafts", "newsletter_editions", "site_settings", "media_assets", "paginas", "article_versions", "editorial_slots", "editorial_plans"];
// Notas por consulta: todas de una vez rozaba el límite de 25 s de la conexión y la limpieza fallaba según el día; 4.000 tardan unos 3 s.
const NOTAS_POR_LOTE = 4000;

/** Nombres de archivo del bucket «media» que aparecen en cualquier tabla que pueda guardar una dirección. Si una consulta falla, falla todo: nunca una lista a medias. */
export async function nombresReferenciados(lote = NOTAS_POR_LOTE): Promise<Set<string>> {
  // `to_jsonb(fila)` evita enumerar columnas (y sigue valiendo si se añaden); los vectores de búsqueda se descartan por pesados.
  const patron = "/object/public/media/([A-Za-z0-9._/-]+)";
  const nombres = new Set<string>();
  for (const t of TABLAS) {
    if (t === "articles") continue;
    const filas = rowsOf<{ name: string }>(
      await db.execute(sql.raw(`select distinct (m)[1] as name from (select regexp_matches(to_jsonb(x)::text, '${patron}', 'g') as m from ${t} x) s`)),
    );
    for (const f of filas) nombres.add(f.name);
  }
  // Las notas, por lotes en orden de `id`: cada lote sigue donde terminó el anterior.
  for (let desde = "00000000-0000-0000-0000-000000000000"; ; ) {
    const [r] = rowsOf<{ ultimo: string | null; nombres: string[] | null }>(
      await db.execute(sql`
        with lote as materialized (select * from articles where id > ${desde}::uuid order by id limit ${lote})
        select (select id::text from lote order by id desc limit 1) as ultimo,
               (select array_agg(distinct m[1]) from (
                  select regexp_matches((to_jsonb(l) - 'embedding' - 'search_vec')::text, ${patron}, 'g') as m from lote l
                ) s) as nombres
      `),
    );
    if (!r?.ultimo) return nombres;
    for (const n of r.nombres ?? []) nombres.add(n);
    desde = r.ultimo;
  }
}

/** Resultado de una limpieza. */
export type ResultadoLimpieza = { revisados: number; borrados: number; omitida?: string };

/** Borra los medios huérfanos con más de `dias` días. Se omite sola si algo no cuadra. */
export async function limpiarMediaHuerfana(opciones: { dias?: number; ahora?: Date } = {}): Promise<ResultadoLimpieza> {
  // Válvula de seguridad: borrar archivos es irreversible, así que se puede detener sin tocar código.
  if (process.env.MEDIA_CLEANUP === "off") return { revisados: 0, borrados: 0, omitida: "desactivada con MEDIA_CLEANUP=off" };
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) return { revisados: 0, borrados: 0, omitida: "sin almacenamiento configurado" };
  const limite = (opciones.ahora ?? new Date()).getTime() - (opciones.dias ?? DIAS_DE_GRACIA) * 24 * 3600_000;
  const objetos = await listarMedia();
  const refs = await nombresReferenciados();
  // Si no se encuentra NINGUNA referencia pero hay archivos, lo más probable es que la consulta falle o cambie el formato
  // de las direcciones: antes que borrar todo, no se borra nada.
  if (refs.size === 0 && objetos.length > 20) return { revisados: objetos.length, borrados: 0, omitida: "no se encontró ninguna referencia: no se borra nada" };

  let borrados = 0;
  for (const o of objetos) {
    if (borrados >= MAX_BORRADOS) break;
    if (refs.has(o.name) || Date.parse(o.createdAt) > limite) continue;
    if (await borrarMedia(o.name)) borrados++;
  }
  return { revisados: objetos.length, borrados };
}
